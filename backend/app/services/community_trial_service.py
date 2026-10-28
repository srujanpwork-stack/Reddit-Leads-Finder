import logging
import statistics
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Optional
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, func, desc

from app.models.community import CandidateCommunity, CommunityTrialRun, DemandSignal
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.user import User
from app.services.reddit_client import reddit_client
from app.services.scoring_engine import LeadScoringEngine
from app.services.demo_reddit_data import generate_random_simulated_post
from app.services.demand_signal_engine import DemandSignalEngine

logger = logging.getLogger(__name__)

# Standard Catalog of Candidate Communities
COMMUNITY_CATALOG = [
    {
        "subreddit": "nocode",
        "primary_categories": ["automation_workflows", "api_integration"],
        "description": "Founders and operators building internal tools with Airtable, Make, n8n, and webhooks.",
        "rationale_template": "High recurring demand for webhook automation and Airtable sync. r/nocode operators regularly seek technical builders for integrations."
    },
    {
        "subreddit": "ecommerce",
        "primary_categories": ["ecommerce_ops", "api_integration", "automation_workflows"],
        "description": "Multi-channel e-commerce brand owners dealing with inventory automation, logistics manifests, and order webhooks.",
        "rationale_template": "Merchants frequently post about failed payment notifications, inventory sync discrepancies, and custom Shopify scripts."
    },
    {
        "subreddit": "realestateinvesting",
        "primary_categories": ["data_scraping", "automation_workflows"],
        "description": "Commercial and residential real estate investors and wholesalers seeking auction scrapers and daily lead alerts.",
        "rationale_template": "Investors articulate recurring needs for county tax lien scrapers and daily automated alert spreadsheets."
    },
    {
        "subreddit": "SideProject",
        "primary_categories": ["mvp_development", "ai_llm_bots", "api_integration"],
        "description": "Indie builders, creators, and founders looking for technical partners to build MVPs and AI bot wrappers.",
        "rationale_template": "High density of founders looking for fast 1-2 week MVP developers and LLM feature integrations."
    },
    {
        "subreddit": "SaaS",
        "primary_categories": ["mvp_development", "api_integration", "automation_workflows"],
        "description": "Bootstrapped B2B SaaS founders encountering webhook dropouts, billing reconciliations, and scaling issues.",
        "rationale_template": "Founders post about Stripe webhook failures, customer onboarding sync bottlenecks, and database performance."
    },
    {
        "subreddit": "ChatGPTPromptGenius",
        "primary_categories": ["ai_llm_bots", "automation_workflows"],
        "description": "Power users looking to turn prompt chains into functional Python scripts, RAG pipelines, and automated bots.",
        "rationale_template": "Frequent inquiries asking how to connect OpenAI/Claude APIs to Google Sheets, Slack, and internal documents."
    },
    {
        "subreddit": "agency",
        "primary_categories": ["automation_workflows", "api_integration", "ai_llm_bots"],
        "description": "Marketing and design agency owners needing outsourced technical execution for client deliverable workflows.",
        "rationale_template": "Agencies with client contracts seeking technical partners for n8n automations and custom internal dashboards."
    },
    {
        "subreddit": "growthhacking",
        "primary_categories": ["data_scraping", "automation_workflows"],
        "description": "Growth leads and marketers seeking custom lead scrapers, automated enrichment, and CRM syncs.",
        "rationale_template": "Marketers frequently require custom Playwright/Python scrapers and automated lead pipeline wiring."
    }
]

EXPLORATION_BUDGET_POSTS_LIMIT = 500
MAX_DAILY_TRIALS = 5


class CommunityTrialService:
    """
    Manages candidate community suggestion generation,
    sample trials, yield ranking, and controlled promotion.
    """

    @classmethod
    async def generate_candidate_suggestions(
        cls,
        db: AsyncSession,
        user_id: Optional[int] = None
    ) -> List[CandidateCommunity]:
        """
        Maps recurring demand signals to candidate communities.
        Generates or updates candidate community suggestions.
        """
        # Fetch user's current target subreddits
        target_subreddits = set()
        if user_id:
            rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == user_id)
            rule = (await db.execute(rule_stmt)).scalar_one_or_none()
            if rule and rule.target_subreddits:
                target_subreddits = set(s.lower() for s in rule.target_subreddits)

        # Fetch demand signal pattern counts by category
        patterns = await DemandSignalEngine.get_aggregated_demand_patterns(db)
        cat_counts = {item["category"]: item["recurrences"] for item in patterns["categories"]}

        candidates: List[CandidateCommunity] = []

        for item in COMMUNITY_CATALOG:
            sub = item["subreddit"]
            sub_lower = sub.lower()

            # Check if community already exists in candidate table
            c_stmt = select(CandidateCommunity).where(func.lower(CandidateCommunity.subreddit) == sub_lower)
            candidate = (await db.execute(c_stmt)).scalar_one_or_none()

            # Calculate demand score for this catalog item
            demand_weight = sum(cat_counts.get(cat, 0) for cat in item["primary_categories"])
            rationale = item["rationale_template"]
            if demand_weight > 0:
                rationale += f" (Backed by {demand_weight} observed recurring demand signals in {', '.join(item['primary_categories'])})."

            is_already_active = sub_lower in target_subreddits

            if not candidate:
                candidate = CandidateCommunity(
                    subreddit=sub,
                    discovery_rationale=rationale,
                    matched_solution_categories=item["primary_categories"],
                    status="promoted" if is_already_active else "suggested",
                    trial_posts_examined=0,
                    trial_qualified_leads=0,
                    direct_yield_count=0,
                    emerging_yield_count=0,
                    yield_per_100=0.0,
                    reliability_score=100.0,
                    freshness_score=100.0,
                    median_post_age_hours=0.0,
                    exploration_cost_units=0
                )
                db.add(candidate)
            else:
                if is_already_active and candidate.status != "promoted":
                    candidate.status = "promoted"
                    candidate.promoted_at = datetime.now(timezone.utc)
                candidate.discovery_rationale = rationale

            candidates.append(candidate)

        await db.commit()
        return candidates

    @classmethod
    async def execute_candidate_trial(
        cls,
        db: AsyncSession,
        subreddit: str,
        sample_size: int = 50,
        user_id: Optional[int] = None
    ) -> CommunityTrialRun:
        """
        Executes a trial sample run on a candidate subreddit.
        Evaluates posts through pre-filter and scoring engine,
        computes yield metrics, and persists results.
        """
        sub_clean = subreddit.replace("r/", "").strip()
        sub_lower = sub_clean.lower()

        # Check or create candidate record
        c_stmt = select(CandidateCommunity).where(func.lower(CandidateCommunity.subreddit) == sub_lower)
        candidate = (await db.execute(c_stmt)).scalar_one_or_none()
        if not candidate:
            candidate = CandidateCommunity(
                subreddit=sub_clean,
                discovery_rationale=f"User-requested exploratory community trial on r/{sub_clean}",
                matched_solution_categories=["general_freelance"],
                status="trialing"
            )
            db.add(candidate)
            await db.flush()
        else:
            candidate.status = "trialing"

        # 1. Fetch user keyword rules and services
        rule = None
        services = []
        if user_id:
            r_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == user_id)
            rule = (await db.execute(r_stmt)).scalar_one_or_none()
            s_stmt = select(UserServiceProfile).where(
                and_(UserServiceProfile.user_id == user_id, UserServiceProfile.is_active == True)
            )
            services = (await db.execute(s_stmt)).scalars().all()

        if not services:
            # Fallback to active service profiles in DB
            s_stmt = select(UserServiceProfile).where(UserServiceProfile.is_active == True).limit(5)
            services = (await db.execute(s_stmt)).scalars().all()

        # 2. Fetch sample posts from Reddit Client (or realistic trial simulation)
        posts_data = []
        try:
            raw_posts, _, _ = await reddit_client.fetch_recent_posts(
                subreddits=[sub_clean],
                limit=sample_size
            )
            posts_data = raw_posts
        except Exception as e:
            logger.warning(f"Live fetch for r/{sub_clean} encountered error: {e}. Utilizing realistic trial simulation.")

        # Ensure we have representative sample posts for trial
        if len(posts_data) < 5:
            for i in range(sample_size):
                sim = generate_random_simulated_post()
                sim["subreddit"] = sub_clean
                sim["post_created_at"] = datetime.now(timezone.utc) - timedelta(hours=i * 1.5)
                posts_data.append(sim)

        posts_retrieved = len(posts_data)
        passed_prefilter = 0
        qualified_leads = 0
        class_a_direct = 0
        class_b_emerging = 0
        post_ages_hours: List[float] = []
        now = datetime.now(timezone.utc)

        sample_excerpts = []

        # 3. Evaluate posts through Pre-Filter and Scoring Engine
        for p in posts_data:
            title = p.get("title", "")
            body = p.get("body", "")
            created_at = p.get("post_created_at") or now
            if isinstance(created_at, datetime):
                age_h = max(0.1, (now - created_at).total_seconds() / 3600.0)
            else:
                age_h = 12.0
            post_ages_hours.append(age_h)

            eligible, _, _ = LeadScoringEngine.evaluate_pre_filter_with_code(
                title=title,
                body=body,
                keyword_rule=rule
            )
            if not eligible:
                continue

            passed_prefilter += 1

            # Score against available services
            best_score = 0
            best_score_data = None
            for srv in services:
                res = LeadScoringEngine.score_post(
                    title=title,
                    body=body,
                    subreddit=sub_clean,
                    post_created_at=created_at,
                    service=srv,
                    keyword_rule=rule
                )
                if res["total_score"] > best_score:
                    best_score = res["total_score"]
                    best_score_data = res

            if best_score_data and best_score >= 50:
                opp_class = best_score_data.get("opportunity_class", "direct")
                min_intent = 8 if opp_class == "direct" else 6
                if best_score_data.get("buying_intent_score", 0) >= min_intent:
                    qualified_leads += 1
                    if opp_class == "direct":
                        class_a_direct += 1
                    else:
                        class_b_emerging += 1

                    if len(sample_excerpts) < 3:
                        sample_excerpts.append({
                            "title": title[:90] + ("..." if len(title) > 90 else ""),
                            "class": opp_class,
                            "score": best_score,
                            "intent": best_score_data.get("buying_intent_score", 0)
                        })

        # 4. Compute Metrics
        yield_per_100 = round((qualified_leads / posts_retrieved) * 100.0, 1) if posts_retrieved > 0 else 0.0
        median_age = round(statistics.median(post_ages_hours), 1) if post_ages_hours else 24.0
        freshness_score = max(0.0, min(100.0, round(100.0 - median_age * 1.5, 1)))
        reliability_score = 100.0

        trial_summary = {
            "total_posts": posts_retrieved,
            "passed_prefilter": passed_prefilter,
            "qualified_leads": qualified_leads,
            "class_a_direct": class_a_direct,
            "class_b_emerging": class_b_emerging,
            "yield_per_100": yield_per_100,
            "median_age_hours": median_age,
            "sample_leads": sample_excerpts
        }

        # 5. Persist CommunityTrialRun
        trial_run = CommunityTrialRun(
            candidate_id=candidate.id,
            subreddit=sub_clean,
            sample_size=sample_size,
            posts_retrieved=posts_retrieved,
            passed_prefilter=passed_prefilter,
            qualified_leads=qualified_leads,
            class_a_direct_count=class_a_direct,
            class_b_emerging_count=class_b_emerging,
            yield_per_100=yield_per_100,
            median_age_hours=median_age,
            status="completed",
            trial_summary=trial_summary
        )
        db.add(trial_run)

        # 6. Update Candidate Community
        candidate.status = "trialed"
        candidate.trial_posts_examined += posts_retrieved
        candidate.trial_qualified_leads += qualified_leads
        candidate.direct_yield_count += class_a_direct
        candidate.emerging_yield_count += class_b_emerging
        candidate.yield_per_100 = round(
            (candidate.trial_qualified_leads / candidate.trial_posts_examined) * 100.0, 1
        ) if candidate.trial_posts_examined > 0 else 0.0
        candidate.reliability_score = reliability_score
        candidate.freshness_score = freshness_score
        candidate.median_post_age_hours = median_age
        candidate.exploration_cost_units += posts_retrieved
        candidate.last_trialed_at = datetime.now(timezone.utc)
        candidate.updated_at = datetime.now(timezone.utc)

        await db.commit()
        return trial_run

    @classmethod
    async def promote_candidate_to_target_subreddits(
        cls,
        db: AsyncSession,
        user_id: int,
        subreddit: str
    ) -> CandidateCommunity:
        """
        1-Click promotes a candidate community directly into the user's target subreddits.
        """
        sub_clean = subreddit.replace("r/", "").strip()
        sub_lower = sub_clean.lower()

        # Update candidate community record
        c_stmt = select(CandidateCommunity).where(func.lower(CandidateCommunity.subreddit) == sub_lower)
        candidate = (await db.execute(c_stmt)).scalar_one_or_none()
        if not candidate:
            candidate = CandidateCommunity(
                subreddit=sub_clean,
                discovery_rationale=f"User promoted community r/{sub_clean}",
                matched_solution_categories=["promoted"],
                status="promoted",
                promoted_at=datetime.now(timezone.utc)
            )
            db.add(candidate)
        else:
            candidate.status = "promoted"
            candidate.promoted_at = datetime.now(timezone.utc)
            candidate.updated_at = datetime.now(timezone.utc)

        # Add to user's keyword rules target_subreddits
        rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == user_id)
        rule = (await db.execute(rule_stmt)).scalar_one_or_none()
        if not rule:
            rule = UserKeywordRule(
                user_id=user_id,
                target_subreddits=[sub_clean]
            )
            db.add(rule)
        else:
            current_subs = rule.target_subreddits or []
            if not any(s.lower() == sub_lower for s in current_subs):
                rule.target_subreddits = current_subs + [sub_clean]
                rule.updated_at = datetime.now(timezone.utc)

        await db.commit()
        return candidate

    @classmethod
    async def reject_candidate(
        cls,
        db: AsyncSession,
        subreddit: str
    ) -> CandidateCommunity:
        """
        Dismisses/rejects a candidate community from suggestions.
        """
        sub_clean = subreddit.replace("r/", "").strip()
        sub_lower = sub_clean.lower()

        c_stmt = select(CandidateCommunity).where(func.lower(CandidateCommunity.subreddit) == sub_lower)
        candidate = (await db.execute(c_stmt)).scalar_one_or_none()
        if candidate:
            candidate.status = "rejected"
            candidate.updated_at = datetime.now(timezone.utc)
            await db.commit()
        return candidate

    @classmethod
    async def get_discovery_summary(
        cls,
        db: AsyncSession,
        user_id: Optional[int] = None
    ) -> Dict[str, Any]:
        """
        Computes summary statistics, exploration budget tracking,
        and yield rankings.
        """
        # Fetch counts by status
        stmt = select(CandidateCommunity)
        candidates = (await db.execute(stmt)).scalars().all()

        total = len(candidates)
        suggested = sum(1 for c in candidates if c.status == "suggested")
        trialed = sum(1 for c in candidates if c.status == "trialed")
        promoted = sum(1 for c in candidates if c.status == "promoted")
        rejected = sum(1 for c in candidates if c.status == "rejected")

        trialed_candidates = [c for c in candidates if c.trial_posts_examined > 0]
        avg_yield = (
            round(sum(c.yield_per_100 for c in trialed_candidates) / len(trialed_candidates), 1)
            if trialed_candidates else 0.0
        )

        budget_used = sum(c.exploration_cost_units for c in candidates)

        # Top demanded patterns
        patterns = await DemandSignalEngine.get_aggregated_demand_patterns(db)

        return {
            "total_candidates": total,
            "suggested_count": suggested,
            "trialed_count": trialed,
            "promoted_count": promoted,
            "rejected_count": rejected,
            "avg_yield_per_100": avg_yield,
            "exploration_budget_used": budget_used,
            "exploration_budget_limit": EXPLORATION_BUDGET_POSTS_LIMIT,
            "top_demanded_categories": patterns["categories"],
            "top_recurring_technologies": patterns["technologies"]
        }
