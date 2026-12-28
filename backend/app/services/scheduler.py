import asyncio
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_
from app.database import AsyncSessionLocal
from app.config import settings
from app.models.user import User
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.post import DiscoveredPost
from app.models.lead import Lead, GeneratedMessage
from app.models.audit import SourceScanState, SourceHealthLog, ScheduledJobRun
from app.models.pipeline import PipelineStageLog
from app.models.notification import TelegramConfig, NotificationOutbox
from app.models.ai import AIProviderConfig, AIUsageRecord
from app.models.market import MarketResearchRun
from app.services.reddit_client import reddit_client
from app.services.scoring_engine import LeadScoringEngine
from app.services.ai.generator import ProposalGenerator
from app.services.ai.openrouter import OpenRouterProvider
from app.services.market_research import MarketResearchEngine
from app.services.telegram_service import TelegramService
from app.services.ai.typesafe_jev import TypeSafeJevClient, typesafe_jev
from app.services.demand_signal_engine import DemandSignalEngine
from app.services.adapters import adapter_registry, NormalizedPost, SourceFetchResult
from app.security import decrypt_secret

logger = logging.getLogger(__name__)


def log_pipeline_stage(
    db: AsyncSession,
    stage: str,
    status: str,
    post_id: Optional[int] = None,
    user_id: Optional[int] = None,
    lead_id: Optional[int] = None,
    reason_code: Optional[str] = None,
    reason_details: Optional[str] = None,
    metrics: Optional[Dict[str, Any]] = None
) -> PipelineStageLog:
    """Helper to record a standardized stage-by-stage pipeline decision log."""
    log_entry = PipelineStageLog(
        post_id=post_id,
        user_id=user_id,
        lead_id=lead_id,
        stage=stage,
        status=status,
        reason_code=reason_code,
        reason_details=reason_details,
        metrics=metrics or {}
    )
    db.add(log_entry)
    return log_entry



class MonitoringScheduler:
    """
    Continuous monitoring, lead discovery, AI generation,
    outbox delivery, and daily research coordinator.
    Persists state to database to survive process restarts safely.
    """

    def __init__(self):
        self._is_running = False
        self._background_task: Optional[asyncio.Task] = None

    async def ingest_posts(
        self,
        db: AsyncSession,
        subreddits: Optional[List[str]] = None,
        after_cursor: Optional[str] = None,
        enabled_sources: Optional[List[str]] = None
    ) -> Tuple[List[DiscoveredPost], List[DiscoveredPost], Dict[str, Any]]:
        """
        Stage 1: Multi-Source Modular Ingestion & Source-Health Telemetry (Idempotent).
        Fetches newest posts across configured adapters (Reddit, Hacker News, Job Feeds),
        deduplicates or updates DiscoveredPost, records per-source health metrics and audit logs,
        and returns (all_posts, new_posts, primary_or_summary_meta).
        """
        source_name_map = {
            "reddit": "reddit_feed",
            "reddit_feed": "reddit_feed",
            "hacker_news": "hacker_news"
        }
        sources_to_run = [s for s in (enabled_sources if enabled_sources is not None else ["reddit"]) if s]
        if not sources_to_run:
            sources_to_run = ["reddit"]

        # Fetch or initialize SourceScanState for each source
        scan_states: Dict[str, SourceScanState] = {}
        cursors: Dict[str, Optional[str]] = {}

        for src in sources_to_run:
            s_name = source_name_map.get(src, src)
            state_stmt = select(SourceScanState).where(SourceScanState.source_name == s_name)
            st = (await db.execute(state_stmt)).scalar_one_or_none()
            if not st:
                st = SourceScanState(source_name=s_name, health_status="healthy")
                db.add(st)
                await db.flush()
            scan_states[src] = st
            if src in ("reddit", "reddit_feed") and after_cursor is not None:
                cursors[src] = after_cursor
            else:
                cursors[src] = st.last_post_cursor

        if subreddits is None:
            # Gather active target subreddits across all active users
            users_stmt = select(User).where(User.is_active == True)
            users = (await db.execute(users_stmt)).scalars().all()
            all_target_subs = set()
            for u in users:
                rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == u.id)
                rule = (await db.execute(rule_stmt)).scalar_one_or_none()
                if rule and rule.target_subreddits:
                    all_target_subs.update(rule.target_subreddits)
            target_subreddits = list(all_target_subs) if all_target_subs else [
                "forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"
            ]
        else:
            target_subreddits = subreddits

        # Fetch across enabled source adapters in parallel
        results = await adapter_registry.fetch_all_enabled(
            enabled_sources=sources_to_run,
            cursors=cursors,
            subreddits=target_subreddits
        )

        all_examined_posts: List[DiscoveredPost] = []
        newly_saved_posts: List[DiscoveredPost] = []
        now = datetime.now(timezone.utc)
        source_metas: Dict[str, Any] = {}
        primary_meta: Dict[str, Any] = {}

        for src in sources_to_run:
            res = results.get(src)
            if not res:
                continue

            s_name = source_name_map.get(src, src)
            scan_state = scan_states[src]
            meta = res.health_meta.to_dict()
            source_metas[src] = meta
            if src in ("reddit", "reddit_feed") or not primary_meta:
                primary_meta = meta

            new_for_source: List[DiscoveredPost] = []
            for p in res.posts:
                ext_id = p.external_id
                exist_stmt = select(DiscoveredPost).where(
                    or_(
                        DiscoveredPost.external_id == ext_id,
                        DiscoveredPost.reddit_post_id == ext_id
                    )
                )
                existing_post = (await db.execute(exist_stmt)).scalar_one_or_none()

                if existing_post:
                    existing_post.score = p.score
                    existing_post.num_comments = p.num_comments
                    existing_post.last_checked_at = now
                    if not existing_post.source_type:
                        existing_post.source_type = p.source_type
                    if not existing_post.external_id:
                        existing_post.external_id = ext_id
                    all_examined_posts.append(existing_post)
                else:
                    discovered_post = DiscoveredPost(
                        reddit_post_id=ext_id,
                        source_type=p.source_type,
                        external_id=ext_id,
                        title=p.title,
                        body=p.body,
                        subreddit=p.community,
                        url=p.url,
                        permalink=p.permalink,
                        author=p.author,
                        post_created_at=p.post_created_at,
                        discovered_at=now,
                        score=p.score,
                        num_comments=p.num_comments,
                        is_deleted=getattr(p, "is_deleted", False),
                        raw_metadata=p.raw_metadata or {}
                    )
                    db.add(discovered_post)
                    await db.flush()
                    all_examined_posts.append(discovered_post)
                    newly_saved_posts.append(discovered_post)
                    new_for_source.append(discovered_post)
                    log_pipeline_stage(db, stage="retrieval", status="passed", post_id=discovered_post.id)

            # Update persistent source health tracking
            scan_state.last_successful_scan_at = now
            if not meta.get("error"):
                scan_state.last_successful_request_at = now
            if meta.get("newest_timestamp"):
                scan_state.last_post_retrieved_at = meta.get("newest_timestamp")
            scan_state.next_scheduled_scan_at = now + timedelta(minutes=settings.SCAN_INTERVAL_MINUTES)
            scan_state.last_post_cursor = res.next_cursor or cursors.get(src)
            scan_state.posts_examined_count += len(res.posts)
            scan_state.total_requests_count += 1
            if meta.get("error"):
                scan_state.failed_requests_count += 1
            scan_state.rate_limit_events_count += meta.get("rate_limit_events", 0)
            scan_state.rate_limit_remaining = meta.get("rate_limit_remaining", 100)
            scan_state.last_http_status = meta.get("http_status", 200)
            if meta.get("oldest_timestamp"):
                scan_state.oldest_post_timestamp = meta.get("oldest_timestamp")
            if meta.get("newest_timestamp"):
                scan_state.newest_post_timestamp = meta.get("newest_timestamp")
            scan_state.active_source_adapter = meta.get("active_source_adapter", f"{src}_adapter")
            scan_state.fallback_triggered = meta.get("fallback_triggered", False)
            scan_state.fallback_source = meta.get("fallback_source")
            scan_state.fallback_latency_ms = meta.get("fallback_latency_ms", 0)
            if meta.get("is_stale"):
                scan_state.stale_response_count += 1
            scan_state.health_status = "healthy" if not meta.get("error") else "degraded"
            scan_state.last_error = meta.get("error")

            # Record fine-grained source health log
            health_log = SourceHealthLog(
                source_name=s_name,
                adapter_used=meta.get("active_source_adapter", f"{src}_adapter"),
                http_status=meta.get("http_status", 200),
                response_time_ms=meta.get("response_time_ms", 0),
                posts_returned=len(res.posts),
                new_posts_discovered=len(new_for_source),
                oldest_timestamp=meta.get("oldest_timestamp"),
                newest_timestamp=meta.get("newest_timestamp"),
                cursor_in=cursors.get(src),
                cursor_out=res.next_cursor,
                is_stale=meta.get("is_stale", False),
                error_message=meta.get("error")
            )
            db.add(health_log)
            await db.flush()

        combined_meta = dict(primary_meta)
        combined_meta["sources"] = source_metas
        return all_examined_posts, newly_saved_posts, combined_meta

    async def qualify_and_score_posts(
        self,
        db: AsyncSession,
        posts: List[DiscoveredPost],
        active_users: Optional[List[User]] = None
    ) -> List[Lead]:
        """
        Stage 2: Qualification & Scoring (Idempotent).
        Evaluates posts against user opportunity profiles and keyword rules,
        differentiates Class A vs Class B, extracts demand signals, and creates Leads.
        """
        if active_users is None:
            users_stmt = select(User).where(User.is_active == True)
            active_users = (await db.execute(users_stmt)).scalars().all()

        if not active_users or not posts:
            return []

        created_leads: List[Lead] = []

        for post in posts:
            for user in active_users:
                # Idempotency check: does lead already exist for (user_id, post_id)?
                lead_stmt = select(Lead).where(
                    and_(Lead.user_id == user.id, Lead.post_id == post.id)
                )
                existing_lead = (await db.execute(lead_stmt)).scalar_one_or_none()
                if existing_lead:
                    log_pipeline_stage(
                        db,
                        stage="deduplication",
                        status="rejected",
                        post_id=post.id,
                        user_id=user.id,
                        reason_code="duplicate",
                        reason_details="Lead already exists for this post and user"
                    )
                    continue

                # Load user keyword rules
                rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == user.id)
                keyword_rule = (await db.execute(rule_stmt)).scalar_one_or_none()

                # Load user AI provider config for Jev decision model
                ai_cfg_stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == user.id)
                ai_cfg = (await db.execute(ai_cfg_stmt)).scalar_one_or_none()

                use_jev = (ai_cfg.use_jev_filtering if (ai_cfg and ai_cfg.use_jev_filtering is not None) else settings.USE_JEV_FILTER)
                jev_client = None
                if use_jev:
                    raw_jev_key = decrypt_secret(ai_cfg.typesafe_api_key_encrypted) if (ai_cfg and ai_cfg.typesafe_api_key_encrypted) else settings.TYPESAFE_API_KEY
                    jev_client = TypeSafeJevClient(api_key=raw_jev_key, model=ai_cfg.jev_model if ai_cfg else settings.JEV_MODEL)

                jev_decision = None
                if use_jev:
                    eligible, disqual_reason, jev_decision = await LeadScoringEngine.evaluate_with_jev(
                        title=post.title,
                        body=post.body or "",
                        subreddit=post.subreddit,
                        author=post.author,
                        keyword_rule=keyword_rule,
                        jev_client=jev_client
                    )
                    if not eligible:
                        log_pipeline_stage(
                            db,
                            stage="jev_classification",
                            status="rejected",
                            post_id=post.id,
                            user_id=user.id,
                            reason_code="classified_ineligible",
                            reason_details=disqual_reason
                        )
                        continue
                    else:
                        log_pipeline_stage(
                            db,
                            stage="jev_classification",
                            status="passed",
                            post_id=post.id,
                            user_id=user.id,
                            reason_details="Validated by Jev model"
                        )
                else:
                    eligible, disqual_reason, reason_code = LeadScoringEngine.evaluate_pre_filter_with_code(
                        post.title,
                        post.body or "",
                        keyword_rule
                    )
                    if not eligible:
                        log_pipeline_stage(
                            db,
                            stage="heuristic_filter",
                            status="rejected",
                            post_id=post.id,
                            user_id=user.id,
                            reason_code=reason_code or "heuristic_disqualified",
                            reason_details=disqual_reason
                        )
                        continue
                    else:
                        log_pipeline_stage(
                            db,
                            stage="heuristic_filter",
                            status="passed",
                            post_id=post.id,
                            user_id=user.id
                        )

                # Load active service profiles
                srv_stmt = select(UserServiceProfile).where(
                    and_(UserServiceProfile.user_id == user.id, UserServiceProfile.is_active == True)
                )
                services = (await db.execute(srv_stmt)).scalars().all()
                if not services:
                    log_pipeline_stage(
                        db,
                        stage="qualification",
                        status="rejected",
                        post_id=post.id,
                        user_id=user.id,
                        reason_code="no_service_match",
                        reason_details="User has no active service profiles"
                    )
                    continue

                best_service = None
                best_score_data = None
                highest_score = -1

                for srv in services:
                    score_res = LeadScoringEngine.score_post(
                        title=post.title,
                        body=post.body or "",
                        subreddit=post.subreddit,
                        post_created_at=post.post_created_at,
                        service=srv,
                        keyword_rule=keyword_rule,
                        jev_decision=jev_decision
                    )
                    if score_res["total_score"] > highest_score:
                        highest_score = score_res["total_score"]
                        best_score_data = score_res
                        best_service = srv

                log_pipeline_stage(
                    db,
                    stage="scoring",
                    status="passed",
                    post_id=post.id,
                    user_id=user.id,
                    metrics={
                        "highest_score": highest_score,
                        "matched_service_id": best_service.id if best_service else None
                    }
                )

                if not best_score_data:
                    continue

                min_threshold = keyword_rule.min_intent_score if keyword_rule else 50
                opp_class = best_score_data.get("opportunity_class", "direct")
                min_intent_req = 8 if opp_class == "direct" else 6

                if best_score_data.get("buying_intent_score", 0) < min_intent_req or best_score_data.get("total_score", 0) == 0:
                    log_pipeline_stage(
                        db,
                        stage="qualification",
                        status="rejected",
                        post_id=post.id,
                        user_id=user.id,
                        reason_code="low_buying_intent",
                        reason_details=f"Intent score {best_score_data.get('buying_intent_score', 0)} < {min_intent_req} threshold for {opp_class} opportunity",
                        metrics=best_score_data
                    )
                    continue

                if services and best_score_data.get("service_match_score", 0) < 4:
                    log_pipeline_stage(
                        db,
                        stage="qualification",
                        status="rejected",
                        post_id=post.id,
                        user_id=user.id,
                        reason_code="low_service_match",
                        reason_details=f"Service match score {best_score_data.get('service_match_score', 0)} < 4 threshold",
                        metrics=best_score_data
                    )
                    continue

                if highest_score < min_threshold:
                    log_pipeline_stage(
                        db,
                        stage="qualification",
                        status="rejected",
                        post_id=post.id,
                        user_id=user.id,
                        reason_code="below_scoring_threshold",
                        reason_details=f"Score {highest_score} < min_threshold {min_threshold}",
                        metrics=best_score_data
                    )
                    continue

                # Create qualified lead
                post_src = getattr(post, "source_type", None) or "reddit"
                source_label = f"r/{post.subreddit}" if post_src == "reddit" else f"{post_src}: {post.subreddit}"
                new_lead = Lead(
                    user_id=user.id,
                    post_id=post.id,
                    source_type=post_src,
                    service_id=best_service.id if best_service else None,
                    status="new",
                    priority=best_score_data["priority"],
                    opportunity_class=opp_class,
                    budget_status=best_score_data.get("budget_status", "unstated"),
                    deadline_status=best_score_data.get("deadline_status", "unstated"),
                    client_approach=best_score_data.get("client_approach", {}),
                    extracted_problem=best_score_data.get("extracted_problem"),
                    potential_solution=best_score_data.get("potential_solution"),
                    technologies_involved=best_score_data.get("technologies_involved", []),
                    approach_pitch_type=best_score_data.get("approach_pitch_type"),
                    total_score=best_score_data["total_score"],
                    buying_intent_score=best_score_data["buying_intent_score"],
                    service_match_score=best_score_data["service_match_score"],
                    recency_score=best_score_data["recency_score"],
                    specificity_score=best_score_data["specificity_score"],
                    payment_evidence_score=best_score_data["payment_evidence_score"],
                    feasibility_score=best_score_data["feasibility_score"],
                    score_explanation=best_score_data["score_explanation"],
                    notes=f"Auto-discovered via {source_label} ({opp_class.capitalize()})"
                )
                db.add(new_lead)
                await db.flush()
                created_leads.append(new_lead)

                log_pipeline_stage(
                    db,
                    stage="qualification",
                    status="qualified",
                    post_id=post.id,
                    user_id=user.id,
                    lead_id=new_lead.id,
                    metrics={
                        "total_score": new_lead.total_score,
                        "priority": new_lead.priority,
                        "opportunity_class": new_lead.opportunity_class
                    }
                )

                # Record demand signal for community discovery
                try:
                    await DemandSignalEngine.record_demand_signal(
                        db=db,
                        post=post,
                        lead=new_lead,
                        opportunity_class=opp_class
                    )
                except Exception as d_err:
                    logger.debug(f"Failed to record demand signal: {d_err}")

        return created_leads

    async def generate_lead_outreach(
        self,
        db: AsyncSession,
        leads: List[Lead]
    ) -> List[GeneratedMessage]:
        """
        Stage 3: AI Outreach Generation (Idempotent).
        Generates personalized proposals for newly qualified leads only if not yet generated.
        """
        messages_created: List[GeneratedMessage] = []

        for lead in leads:
            # Check existing message for lead
            msg_stmt = select(GeneratedMessage).where(GeneratedMessage.lead_id == lead.id)
            existing_msg = (await db.execute(msg_stmt)).scalar_one_or_none()
            if existing_msg:
                continue

            # Load post, service, and user AI config
            post_stmt = select(DiscoveredPost).where(DiscoveredPost.id == lead.post_id)
            post = (await db.execute(post_stmt)).scalar_one_or_none()

            srv_stmt = select(UserServiceProfile).where(UserServiceProfile.id == lead.service_id)
            service = (await db.execute(srv_stmt)).scalar_one_or_none()

            ai_cfg_stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == lead.user_id)
            ai_cfg = (await db.execute(ai_cfg_stmt)).scalar_one_or_none()

            ai_provider = None
            chosen_model = settings.DEFAULT_MODEL_PROPOSAL
            if ai_cfg and ai_cfg.is_active:
                raw_key = decrypt_secret(ai_cfg.api_key_encrypted) if ai_cfg.api_key_encrypted else settings.OPENROUTER_API_KEY
                if raw_key:
                    ai_provider = OpenRouterProvider(api_key=raw_key)
                    chosen_model = ai_cfg.selected_model_proposal or chosen_model

            if not post:
                continue

            proposal_data, prompt_toks, comp_toks, cost, model_used = await ProposalGenerator.generate_proposal(
                title=post.title,
                body=post.body or "",
                subreddit=post.subreddit,
                author=post.author,
                service=service,
                ai_provider=ai_provider,
                model=chosen_model
            )

            gen_msg = GeneratedMessage(
                lead_id=lead.id,
                version=1,
                reddit_dm_draft=proposal_data.get("reddit_dm_draft", ""),
                detailed_proposal=proposal_data.get("detailed_proposal", ""),
                why_relevant=proposal_data.get("why_relevant", ""),
                suggested_deliverables=proposal_data.get("suggested_deliverables", []),
                clarification_questions=proposal_data.get("clarification_questions", []),
                confidence_note=proposal_data.get("confidence_note", ""),
                model_used=model_used,
                tokens_used=prompt_toks + comp_toks,
                cost=cost,
                is_edited=False
            )
            db.add(gen_msg)
            messages_created.append(gen_msg)

            if prompt_toks + comp_toks > 0:
                usage_rec = AIUsageRecord(
                    user_id=lead.user_id,
                    lead_id=lead.id,
                    provider_type="openrouter",
                    model=model_used,
                    call_type="proposal",
                    prompt_tokens=prompt_toks,
                    completion_tokens=comp_toks,
                    total_tokens=prompt_toks + comp_toks,
                    estimated_cost=cost
                )
                db.add(usage_rec)

        await db.flush()
        return messages_created

    async def enqueue_notifications(
        self,
        db: AsyncSession,
        leads: List[Lead]
    ) -> List[NotificationOutbox]:
        """
        Stage 4: Observable Notification Enqueuing (Idempotent).
        Checks Telegram criteria and enqueues alerts using an idempotency key.
        """
        enqueued_items: List[NotificationOutbox] = []
        now = datetime.now(timezone.utc)

        for lead in leads:
            tg_stmt = select(TelegramConfig).where(TelegramConfig.user_id == lead.user_id)
            tg_cfg = (await db.execute(tg_stmt)).scalar_one_or_none()

            if not tg_cfg or not tg_cfg.is_enabled or not tg_cfg.chat_id:
                log_pipeline_stage(
                    db,
                    stage="notification_eligibility",
                    status="rejected",
                    post_id=lead.post_id,
                    user_id=lead.user_id,
                    lead_id=lead.id,
                    reason_code="telegram_disabled",
                    reason_details="Telegram alerts disabled or unconfigured"
                )
                continue

            should_notify = True
            # Class filter check
            if lead.opportunity_class == "direct" and not getattr(tg_cfg, "notify_direct_opportunities", True):
                should_notify = False
            elif lead.opportunity_class == "emerging" and not getattr(tg_cfg, "notify_emerging_opportunities", True):
                should_notify = False

            # Score threshold check
            min_score_for_class = tg_cfg.min_lead_score
            if lead.opportunity_class == "direct" and getattr(tg_cfg, "min_direct_score", None) is not None:
                min_score_for_class = tg_cfg.min_direct_score
            elif lead.opportunity_class == "emerging" and getattr(tg_cfg, "min_emerging_score", None) is not None:
                min_score_for_class = tg_cfg.min_emerging_score

            if lead.total_score < min_score_for_class:
                should_notify = False

            if tg_cfg.high_priority_only and lead.priority != "high":
                should_notify = False

            if not should_notify:
                log_pipeline_stage(
                    db,
                    stage="notification_eligibility",
                    status="rejected",
                    post_id=lead.post_id,
                    user_id=lead.user_id,
                    lead_id=lead.id,
                    reason_code="below_notification_threshold",
                    reason_details="Did not meet Telegram minimum score, priority settings, or class filter"
                )
                continue

            # Idempotency key prevents duplicate enqueueing
            idempotency_key = f"tg_{lead.user_id}_{lead.id}_lead_alert"
            existing_outbox_stmt = select(NotificationOutbox).where(
                NotificationOutbox.idempotency_key == idempotency_key
            )
            existing_outbox = (await db.execute(existing_outbox_stmt)).scalar_one_or_none()

            if existing_outbox:
                log_pipeline_stage(
                    db,
                    stage="notification_eligibility",
                    status="deduplicated",
                    post_id=lead.post_id,
                    user_id=lead.user_id,
                    lead_id=lead.id,
                    reason_code="duplicate",
                    reason_details="Notification already enqueued for this lead"
                )
                continue

            outbox_item = NotificationOutbox(
                user_id=lead.user_id,
                lead_id=lead.id,
                channel="telegram",
                message_type="lead_alert",
                idempotency_key=idempotency_key,
                payload={
                    "lead_id": lead.id,
                    "include_draft": tg_cfg.include_ai_draft
                },
                status="pending",
                retry_count=0,
                max_retries=5,
                backoff_factor=2,
                next_retry_at=now,
                status_history=[{
                    "status": "pending",
                    "timestamp": now.isoformat()
                }]
            )
            db.add(outbox_item)
            enqueued_items.append(outbox_item)

            log_pipeline_stage(
                db,
                stage="notification_eligibility",
                status="queued",
                post_id=lead.post_id,
                user_id=lead.user_id,
                lead_id=lead.id,
                reason_details="Queued to Telegram notification outbox"
            )

        await db.flush()
        return enqueued_items

    async def scan_and_qualify_leads(self, db: AsyncSession, force_demo_sim: bool = False) -> Dict[str, Any]:
        """
        Decoupled Pipeline Coordinator.
        Executes Stage 1 (Ingestion) -> Stage 2 (Qualification) -> Stage 3 (AI Outreach) -> Stage 4 (Notification Outbox).
        Records audit run metrics and commits changes safely.
        """
        start_time = datetime.now(timezone.utc)
        logger.info("Executing decoupled lead discovery pipeline...")

        # 1. Determine active users and enabled sources across user keyword rules
        users_stmt = select(User).where(User.is_active == True)
        active_users = (await db.execute(users_stmt)).scalars().all()
        enabled_sources_set = set()
        for u in active_users:
            rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == u.id)
            rule = (await db.execute(rule_stmt)).scalar_one_or_none()
            if rule and rule.enabled_sources:
                enabled_sources_set.update(rule.enabled_sources)

        sources_to_scan = list(enabled_sources_set) if enabled_sources_set else None

        # Ingest posts & record source health across enabled sources
        all_posts, new_posts, meta = await self.ingest_posts(db, enabled_sources=sources_to_scan)

        # 2. Qualify & score posts
        created_leads = await self.qualify_and_score_posts(db, all_posts, active_users=active_users)

        # 3. Generate AI outreach drafts for newly created leads
        await self.generate_lead_outreach(db, created_leads)

        # 4. Enqueue notifications with idempotency keys
        await self.enqueue_notifications(db, created_leads)

        # Record scheduled job execution history
        end_time = datetime.now(timezone.utc)
        duration_ms = int((end_time - start_time).total_seconds() * 1000)

        job_run = ScheduledJobRun(
            job_name="reddit_lead_scan",
            status="success" if not meta.get("error") else "degraded",
            started_at=start_time,
            completed_at=end_time,
            duration_ms=duration_ms,
            items_processed=len(all_posts),
            error_details=meta.get("error")
        )
        db.add(job_run)
        await db.commit()

        # Load scan state for return status
        state_stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
        scan_state = (await db.execute(state_stmt)).scalar_one_or_none()

        return {
            "status": "success",
            "posts_examined": meta.get("examined_count", len(all_posts)),
            "new_posts_saved": len(new_posts),
            "leads_created": len(created_leads),
            "health_status": scan_state.health_status if scan_state else "healthy",
            "mode": meta.get("mode", "demo"),
            "active_adapter": meta.get("active_source_adapter", "reddit_oauth"),
            "fallback_triggered": meta.get("fallback_triggered", False),
            "fallback_latency_ms": meta.get("fallback_latency_ms", 0)
        }

    async def process_notification_outbox(self, db: AsyncSession) -> int:
        """
        Stage 5: Observable Outbox Dispatcher.
        Dispatches pending notifications from the durable outbox queue.
        Enforces quiet hours, exponential backoff retries, and lifecycle state tracking:
        pending -> sending -> delivered / retry_scheduled / failed_permanently.
        """
        now = datetime.now(timezone.utc)
        stmt = select(NotificationOutbox).where(
            and_(
                NotificationOutbox.status.in_(["pending", "retry_scheduled"]),
                NotificationOutbox.next_retry_at <= now
            )
        ).order_by(NotificationOutbox.created_at.asc()).limit(10)

        outbox_items = (await db.execute(stmt)).scalars().all()
        delivered_count = 0

        for item in outbox_items:
            # Transition to sending
            item.status = "sending"
            item.last_attempt_at = now
            if not isinstance(item.status_history, list):
                item.status_history = []
            item.status_history.append({
                "status": "sending",
                "attempt": item.retry_count + 1,
                "timestamp": now.isoformat()
            })

            # Load telegram configuration
            tg_stmt = select(TelegramConfig).where(TelegramConfig.user_id == item.user_id)
            tg_cfg = (await db.execute(tg_stmt)).scalar_one_or_none()

            if not tg_cfg or not tg_cfg.is_enabled or not tg_cfg.chat_id:
                item.status = "discarded"
                item.error_message = "Telegram disabled or unconfigured"
                item.status_history.append({
                    "status": "discarded",
                    "reason": "Telegram disabled or unconfigured",
                    "timestamp": now.isoformat()
                })
                continue

            # Check Quiet Hours
            if TelegramService.is_in_quiet_hours(tg_cfg, now):
                # Defer execution by 15 minutes
                item.status = "retry_scheduled"
                item.next_retry_at = now + timedelta(minutes=15)
                item.status_history.append({
                    "status": "retry_scheduled",
                    "reason": "quiet_hours_deferred",
                    "next_retry_at": item.next_retry_at.isoformat(),
                    "timestamp": now.isoformat()
                })
                logger.info(f"Notification {item.id} deferred due to active quiet hours")
                log_pipeline_stage(
                    db,
                    stage="notification_dispatch",
                    status="retried",
                    user_id=item.user_id,
                    lead_id=item.lead_id,
                    reason_code="quiet_hours_deferred",
                    reason_details="Deferred due to quiet hours window"
                )
                continue

            # Decrypt bot token
            raw_bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if tg_cfg.bot_token_encrypted else settings.TELEGRAM_BOT_TOKEN
            if not raw_bot_token:
                item.status = "failed_permanently"
                item.error_message = "No valid bot token found"
                item.status_history.append({
                    "status": "failed_permanently",
                    "error": "No valid bot token found",
                    "timestamp": now.isoformat()
                })
                continue

            # Load lead data
            if item.lead_id:
                lead_stmt = select(Lead).where(Lead.id == item.lead_id)
                lead = (await db.execute(lead_stmt)).scalar_one_or_none()
                if not lead:
                    item.status = "discarded"
                    continue

                post_stmt = select(DiscoveredPost).where(DiscoveredPost.id == lead.post_id)
                post = (await db.execute(post_stmt)).scalar_one_or_none()

                srv_stmt = select(UserServiceProfile).where(UserServiceProfile.id == lead.service_id)
                service = (await db.execute(srv_stmt)).scalar_one_or_none()

                msg_text = TelegramService.format_lead_message(
                    lead=lead,
                    post=post,
                    service=service,
                    include_draft=item.payload.get("include_draft", True)
                )

                inline_keyboard = TelegramService.format_lead_keyboard(lead.id, post.url if post else None)
                success, err = await TelegramService.send_telegram_raw(
                    bot_token=raw_bot_token,
                    chat_id=tg_cfg.chat_id,
                    text=msg_text,
                    reply_markup=inline_keyboard
                )

                if success:
                    item.status = "delivered"
                    item.sent_at = datetime.now(timezone.utc)
                    delivered_count += 1
                    item.status_history.append({
                        "status": "delivered",
                        "timestamp": item.sent_at.isoformat()
                    })
                    log_pipeline_stage(
                        db,
                        stage="notification_dispatch",
                        status="delivered",
                        post_id=post.id if post else None,
                        user_id=item.user_id,
                        lead_id=item.lead_id,
                        reason_details="Delivered via Telegram bot"
                    )
                else:
                    item.retry_count += 1
                    item.error_message = err
                    is_perm_failed = item.retry_count >= item.max_retries
                    if is_perm_failed:
                        item.status = "failed_permanently"
                        item.status_history.append({
                            "status": "failed_permanently",
                            "error": err,
                            "attempts": item.retry_count,
                            "timestamp": datetime.now(timezone.utc).isoformat()
                        })
                    else:
                        backoff_minutes = min(60, (2 ** item.retry_count) * (item.backoff_factor or 2) // 2)
                        item.status = "retry_scheduled"
                        item.next_retry_at = datetime.now(timezone.utc) + timedelta(minutes=backoff_minutes)
                        item.status_history.append({
                            "status": "retry_scheduled",
                            "error": err,
                            "retry_count": item.retry_count,
                            "next_retry_at": item.next_retry_at.isoformat(),
                            "timestamp": datetime.now(timezone.utc).isoformat()
                        })

                    log_pipeline_stage(
                        db,
                        stage="notification_dispatch",
                        status="failed" if is_perm_failed else "retried",
                        post_id=post.id if post else None,
                        user_id=item.user_id,
                        lead_id=item.lead_id,
                        reason_code="notification_failed",
                        reason_details=err or "Delivery failed"
                    )
            else:
                item.status = "discarded"

        await db.commit()
        return delivered_count

    async def check_and_run_daily_market_research(self, db: AsyncSession):
        """Runs market research if more than 24 hours have elapsed since last run."""
        latest_stmt = select(MarketResearchRun).where(
            MarketResearchRun.status == "completed"
        ).order_by(MarketResearchRun.run_date.desc()).limit(1)
        
        last_run = (await db.execute(latest_stmt)).scalar_one_or_none()
        now = datetime.now(timezone.utc)

        if not last_run or (now - last_run.run_date).total_seconds() > (settings.MARKET_RESEARCH_INTERVAL_HOURS * 3600):
            logger.info("Triggering scheduled daily market research...")
            try:
                await MarketResearchEngine.run_daily_research(db)
            except Exception as e:
                logger.error(f"Error executing scheduled market research: {e}")

    async def poll_telegram(self, db: AsyncSession):
        """Polls Telegram for incoming text commands and callbacks when webhook is not active."""
        stmt = select(TelegramConfig)
        configs = (await db.execute(stmt)).scalars().all()
        tokens = set()
        for cfg in configs:
            t = decrypt_secret(cfg.bot_token_encrypted) if cfg.bot_token_encrypted else None
            if t:
                tokens.add(t)
        if not tokens and settings.TELEGRAM_BOT_TOKEN:
            tokens.add(settings.TELEGRAM_BOT_TOKEN)

        for bot_token in tokens:
            await TelegramService.poll_telegram_updates(db, bot_token)

    async def _loop(self):
        """Main 24/7 background worker loop."""
        logger.info("24/7 Monitoring Scheduler background worker started.")
        while self._is_running:
            try:
                async with AsyncSessionLocal() as db:
                    # 1. Lead Scan
                    await self.scan_and_qualify_leads(db)
                    
                    # 2. Outbox Dispatch
                    await self.process_notification_outbox(db)
                    
                    # 3. Market Research
                    await self.check_and_run_daily_market_research(db)
            except Exception as e:
                logger.error(f"Unexpected error in scheduler loop: {e}", exc_info=True)

            # Sleep in short slices to allow responsive Telegram command polling
            elapsed = 0.0
            total_sleep = float(settings.SCAN_INTERVAL_MINUTES * 60)
            while elapsed < total_sleep and self._is_running:
                await asyncio.sleep(2.5)
                elapsed += 2.5
                try:
                    async with AsyncSessionLocal() as db:
                        await self.poll_telegram(db)
                except Exception:
                    pass

    def start(self):
        """Starts background worker task."""
        if not self._is_running:
            self._is_running = True
            self._background_task = asyncio.create_task(self._loop())

    def stop(self):
        """Gracefully halts worker loop."""
        self._is_running = False
        if self._background_task:
            self._background_task.cancel()


# Global scheduler instance
scheduler = MonitoringScheduler()
