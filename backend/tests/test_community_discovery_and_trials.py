import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import select

from app.models.user import User
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.community import DemandSignal, CandidateCommunity, CommunityTrialRun
from app.services.demand_signal_engine import DemandSignalEngine
from app.services.community_trial_service import CommunityTrialService


@pytest.mark.asyncio
async def test_extract_demand_signals_direct():
    """Verifies demand signal extraction on explicit direct-hiring opportunity."""
    title = "[Hiring] Python / FastAPI developer needed to automate invoice parsing into PostgreSQL"
    body = "Looking for a freelancer to build an n8n or Python script that extracts invoices with Claude API. Budget is $800 fixed price. Paying half upfront."
    subreddit = "forhire"

    signals = DemandSignalEngine.extract_signals_from_text(
        title=title,
        body=body,
        subreddit=subreddit,
        opportunity_class="direct"
    )

    assert signals["community_source"] == "forhire"
    assert signals["opportunity_class"] == "direct"
    assert signals["solution_category"] in ["automation_workflows", "api_integration"]
    assert "Python" in signals["technologies_involved"]
    assert "FastAPI" in signals["technologies_involved"]
    assert "PostgreSQL" in signals["technologies_involved"]
    assert "n8n" in signals["technologies_involved"]
    assert "Claude" in signals["technologies_involved"]
    assert "800" in signals["buying_intent_evidence"] or "hiring" in signals["buying_intent_evidence"].lower()


@pytest.mark.asyncio
async def test_extract_demand_signals_emerging():
    """Verifies demand signal extraction on emerging operational bottleneck."""
    title = "Our sales team spends 15 hours a week manually retyping Typeform leads into HubSpot"
    body = "Every morning leads sit unattended because reps forget to copy fields. It's causing customer dropoff and errors in our Airtable sync."
    subreddit = "smallbusiness"

    signals = DemandSignalEngine.extract_signals_from_text(
        title=title,
        body=body,
        subreddit=subreddit,
        opportunity_class="emerging"
    )

    assert signals["community_source"] == "smallbusiness"
    assert signals["opportunity_class"] == "emerging"
    assert signals["solution_category"] in ["automation_workflows", "api_integration"]
    assert any(t in signals["technologies_involved"] for t in ["HubSpot", "Airtable"])
    assert "retyping" in signals["business_problem"].lower() or "leads" in signals["business_problem"].lower()


@pytest.mark.asyncio
async def test_record_demand_signal_and_recurrence(db_session):
    """Verifies that recording similar demand signals increments recurrence count."""
    post1 = DiscoveredPost(
        reddit_post_id="sig_test_001",
        title="Need to automate webhook error logging in Stripe",
        body="Stripe webhooks are silently failing. Need Python script with Slack alerts.",
        subreddit="smallbusiness",
        url="https://reddit.com/r/smallbusiness/sig1",
        permalink="/r/smallbusiness/sig1",
        author="biz_owner",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post1)
    await db_session.flush()

    # Record first signal
    sig1 = await DemandSignalEngine.record_demand_signal(
        db=db_session,
        post=post1,
        opportunity_class="direct"
    )
    await db_session.commit()
    assert sig1.recurrence_count == 1
    assert "Stripe" in sig1.technologies_involved

    # Record second similar signal in same subreddit & category
    post2 = DiscoveredPost(
        reddit_post_id="sig_test_002",
        title="Need to automate webhook error logging in Stripe for Shopify store",
        body="Another case where Stripe webhooks drop charges silently.",
        subreddit="smallbusiness",
        url="https://reddit.com/r/smallbusiness/sig2",
        permalink="/r/smallbusiness/sig2",
        author="biz_owner_2",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post2)
    await db_session.flush()

    sig2 = await DemandSignalEngine.record_demand_signal(
        db=db_session,
        post=post2,
        opportunity_class="direct"
    )
    await db_session.commit()

    # Should reuse and increment recurrence count
    assert sig2.recurrence_count >= 2


@pytest.mark.asyncio
async def test_candidate_suggestion_generation(db_session, sample_user):
    """Verifies that candidate suggestions are generated from catalog and demand patterns."""
    candidates = await CommunityTrialService.generate_candidate_suggestions(db_session, sample_user.id)
    assert len(candidates) >= 5

    subreddits = [c.subreddit.lower() for c in candidates]
    assert "nocode" in subreddits
    assert "ecommerce" in subreddits

    # Check that rationales are present
    for c in candidates:
        assert len(c.discovery_rationale) > 10
        assert len(c.matched_solution_categories) > 0


@pytest.mark.asyncio
async def test_execute_candidate_trial_run(db_session, sample_user):
    """Verifies empirical trial execution on a candidate subreddit."""
    trial_run = await CommunityTrialService.execute_candidate_trial(
        db=db_session,
        subreddit="nocode",
        sample_size=20,
        user_id=sample_user.id
    )

    assert trial_run.subreddit == "nocode"
    assert trial_run.posts_retrieved > 0
    assert trial_run.passed_prefilter >= 0
    assert trial_run.yield_per_100 >= 0.0
    assert trial_run.median_age_hours >= 0.0
    assert trial_run.status == "completed"

    # Verify candidate community record was updated
    c_stmt = select(CandidateCommunity).where(CandidateCommunity.subreddit == "nocode")
    candidate = (await db_session.execute(c_stmt)).scalar_one()
    assert candidate.status == "trialed"
    assert candidate.trial_posts_examined >= trial_run.posts_retrieved
    assert candidate.last_trialed_at is not None
    assert candidate.exploration_cost_units >= trial_run.posts_retrieved


@pytest.mark.asyncio
async def test_controlled_promotion_to_target_subreddits(db_session, sample_user):
    """Verifies 1-click promotion adds subreddit to user's keyword rules."""
    promoted = await CommunityTrialService.promote_candidate_to_target_subreddits(
        db=db_session,
        user_id=sample_user.id,
        subreddit="realestateinvesting"
    )

    assert promoted.status == "promoted"
    assert promoted.promoted_at is not None

    # Check user keyword rules
    r_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == sample_user.id)
    rule = (await db_session.execute(r_stmt)).scalar_one_or_none()
    assert rule is not None
    assert "realestateinvesting" in [s.lower() for s in rule.target_subreddits]


@pytest.mark.asyncio
async def test_community_discovery_summary(db_session, sample_user):
    """Verifies the discovery summary aggregation and exploration budget tracking."""
    # Ensure candidates exist
    await CommunityTrialService.generate_candidate_suggestions(db_session, sample_user.id)

    summary = await CommunityTrialService.get_discovery_summary(db_session, sample_user.id)
    assert summary["total_candidates"] >= 5
    assert "exploration_budget_used" in summary
    assert summary["exploration_budget_limit"] == 500
    assert isinstance(summary["top_demanded_categories"], list)
