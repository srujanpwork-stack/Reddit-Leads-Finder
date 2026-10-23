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
from app.models.audit import SourceScanState, ScheduledJobRun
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
from app.security import decrypt_secret

logger = logging.getLogger(__name__)


class MonitoringScheduler:
    """
    Continuous monitoring, lead discovery, AI generation,
    outbox delivery, and daily research coordinator.
    Persists state to database to survive process restarts safely.
    """

    def __init__(self):
        self._is_running = False
        self._background_task: Optional[asyncio.Task] = None

    async def scan_and_qualify_leads(self, db: AsyncSession, force_demo_sim: bool = False) -> Dict[str, Any]:
        """
        Executes one incremental discovery cycle across configured subreddits.
        Deduplicates posts, scores opportunities, generates drafts, and enqueues alerts.
        """
        start_time = datetime.now(timezone.utc)
        logger.info("Executing lead discovery cycle...")

        # 1. Fetch Source Scan State
        state_stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
        scan_state = (await db.execute(state_stmt)).scalar_one_or_none()
        if not scan_state:
            scan_state = SourceScanState(source_name="reddit_feed", health_status="healthy")
            db.add(scan_state)
            await db.flush()

        # 2. Gather active target subreddits and users
        users_stmt = select(User).where(User.is_active == True)
        users = (await db.execute(users_stmt)).scalars().all()
        if not users:
            return {"status": "no_active_users", "posts_discovered": 0, "leads_created": 0}

        all_target_subs = set()
        for u in users:
            rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == u.id)
            rule = (await db.execute(rule_stmt)).scalar_one_or_none()
            if rule and rule.target_subreddits:
                all_target_subs.update(rule.target_subreddits)

        target_subreddits = list(all_target_subs) if all_target_subs else ["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"]

        # 3. Fetch recent posts from Reddit Client
        cursor = scan_state.last_post_cursor
        posts_data, next_cursor, meta = await reddit_client.fetch_recent_posts(
            subreddits=target_subreddits,
            limit=25,
            after_cursor=cursor
        )

        posts_discovered = 0
        leads_created = 0

        for p_data in posts_data:
            reddit_id = p_data["reddit_post_id"]
            
            # Check duplicate post
            exist_stmt = select(DiscoveredPost).where(DiscoveredPost.reddit_post_id == reddit_id)
            existing_post = (await db.execute(exist_stmt)).scalar_one_or_none()
            
            if existing_post:
                # Update score and comments count if updated
                existing_post.score = p_data.get("score", existing_post.score)
                existing_post.num_comments = p_data.get("num_comments", existing_post.num_comments)
                existing_post.last_checked_at = datetime.now(timezone.utc)
                discovered_post = existing_post
            else:
                # Save new discovered post
                discovered_post = DiscoveredPost(
                    reddit_post_id=reddit_id,
                    title=p_data["title"],
                    body=p_data["body"],
                    subreddit=p_data["subreddit"],
                    url=p_data["url"],
                    permalink=p_data["permalink"],
                    author=p_data.get("author", "[deleted]"),
                    post_created_at=p_data["post_created_at"],
                    discovered_at=p_data.get("discovered_at", datetime.now(timezone.utc)),
                    score=p_data.get("score", 1),
                    num_comments=p_data.get("num_comments", 0),
                    is_deleted=p_data.get("is_deleted", False),
                    raw_metadata=p_data.get("raw_metadata", {})
                )
                db.add(discovered_post)
                await db.flush()
                posts_discovered += 1

            # 4. Evaluate and score for each active user
            for user in users:
                # Check if lead already created for this user + post
                lead_stmt = select(Lead).where(
                    and_(Lead.user_id == user.id, Lead.post_id == discovered_post.id)
                )
                existing_lead = (await db.execute(lead_stmt)).scalar_one_or_none()
                if existing_lead:
                    continue  # Deduplicated: do not create or alert again!

                # Load user keyword rules
                rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == user.id)
                keyword_rule = (await db.execute(rule_stmt)).scalar_one_or_none()

                # Load user AI provider configuration
                ai_cfg_stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == user.id)
                ai_cfg = (await db.execute(ai_cfg_stmt)).scalar_one_or_none()

                # Initialize TypeSafe Jev decision client for user
                use_jev = (ai_cfg.use_jev_filtering if (ai_cfg and ai_cfg.use_jev_filtering is not None) else settings.USE_JEV_FILTER)
                jev_client = None
                if use_jev:
                    raw_jev_key = decrypt_secret(ai_cfg.typesafe_api_key_encrypted) if (ai_cfg and ai_cfg.typesafe_api_key_encrypted) else settings.TYPESAFE_API_KEY
                    jev_client = TypeSafeJevClient(api_key=raw_jev_key, model=ai_cfg.jev_model if ai_cfg else settings.JEV_MODEL)

                # TypeSafe Jev Non-Autoregressive Decision Evaluation & Post Filtering
                jev_decision = None
                if use_jev:
                    eligible, disqual_reason, jev_decision = await LeadScoringEngine.evaluate_with_jev(
                        title=discovered_post.title,
                        body=discovered_post.body or "",
                        subreddit=discovered_post.subreddit,
                        author=discovered_post.author,
                        keyword_rule=keyword_rule,
                        jev_client=jev_client
                    )
                    if not eligible:
                        logger.debug(f"Post {discovered_post.reddit_post_id} disqualified: {disqual_reason}")
                        continue
                else:
                    eligible, disqual_reason = LeadScoringEngine.evaluate_pre_filter(
                        discovered_post.title,
                        discovered_post.body or "",
                        keyword_rule
                    )
                    if not eligible:
                        continue

                # Load user's active service profiles
                srv_stmt = select(UserServiceProfile).where(
                    and_(UserServiceProfile.user_id == user.id, UserServiceProfile.is_active == True)
                )
                services = (await db.execute(srv_stmt)).scalars().all()
                if not services:
                    continue

                # Score against each service and select the best matching service
                best_service = None
                best_score_data = None
                highest_score = -1

                for srv in services:
                    score_res = LeadScoringEngine.score_post(
                        title=discovered_post.title,
                        body=discovered_post.body or "",
                        subreddit=discovered_post.subreddit,
                        post_created_at=discovered_post.post_created_at,
                        service=srv,
                        keyword_rule=keyword_rule,
                        jev_decision=jev_decision
                    )
                    if score_res["total_score"] > highest_score:
                        highest_score = score_res["total_score"]
                        best_score_data = score_res
                        best_service = srv

                min_threshold = keyword_rule.min_intent_score if keyword_rule else 50
                if highest_score < min_threshold or not best_score_data:
                    continue  # Below user's acceptable quality threshold

                # Create Qualified Lead
                new_lead = Lead(
                    user_id=user.id,
                    post_id=discovered_post.id,
                    service_id=best_service.id if best_service else None,
                    status="new",
                    priority=best_score_data["priority"],
                    total_score=best_score_data["total_score"],
                    buying_intent_score=best_score_data["buying_intent_score"],
                    service_match_score=best_score_data["service_match_score"],
                    recency_score=best_score_data["recency_score"],
                    specificity_score=best_score_data["specificity_score"],
                    payment_evidence_score=best_score_data["payment_evidence_score"],
                    feasibility_score=best_score_data["feasibility_score"],
                    score_explanation=best_score_data["score_explanation"],
                    notes=f"Auto-discovered via r/{discovered_post.subreddit}"
                )
                db.add(new_lead)
                await db.flush()
                leads_created += 1

                # Generate AI Proposal & Outreach Draft
                ai_provider = None
                chosen_model = settings.DEFAULT_MODEL_PROPOSAL
                if ai_cfg and ai_cfg.is_active:
                    raw_key = decrypt_secret(ai_cfg.api_key_encrypted) if ai_cfg.api_key_encrypted else settings.OPENROUTER_API_KEY
                    if raw_key:
                        ai_provider = OpenRouterProvider(api_key=raw_key)
                        chosen_model = ai_cfg.selected_model_proposal or chosen_model

                proposal_data, prompt_toks, comp_toks, cost, model_used = await ProposalGenerator.generate_proposal(
                    title=discovered_post.title,
                    body=discovered_post.body or "",
                    subreddit=discovered_post.subreddit,
                    author=discovered_post.author,
                    service=best_service,
                    ai_provider=ai_provider,
                    model=chosen_model
                )

                gen_msg = GeneratedMessage(
                    lead_id=new_lead.id,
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

                # Record AI usage if tokens consumed
                if prompt_toks + comp_toks > 0:
                    usage_rec = AIUsageRecord(
                        user_id=user.id,
                        lead_id=new_lead.id,
                        provider_type="openrouter",
                        model=model_used,
                        call_type="proposal",
                        prompt_tokens=prompt_toks,
                        completion_tokens=comp_toks,
                        total_tokens=prompt_toks + comp_toks,
                        estimated_cost=cost
                    )
                    db.add(usage_rec)

                # 5. Check Telegram Notification Outbox
                tg_stmt = select(TelegramConfig).where(TelegramConfig.user_id == user.id)
                tg_cfg = (await db.execute(tg_stmt)).scalar_one_or_none()

                if tg_cfg and tg_cfg.is_enabled and tg_cfg.chat_id:
                    should_notify = True
                    if tg_cfg.high_priority_only and new_lead.priority != "high":
                        should_notify = False
                    if new_lead.total_score < tg_cfg.min_lead_score:
                        should_notify = False

                    if should_notify:
                        # Enqueue in persistent outbox
                        outbox_item = NotificationOutbox(
                            user_id=user.id,
                            lead_id=new_lead.id,
                            channel="telegram",
                            message_type="lead_alert",
                            payload={
                                "lead_id": new_lead.id,
                                "include_draft": tg_cfg.include_ai_draft
                            },
                            status="pending",
                            retry_count=0,
                            next_retry_at=datetime.now(timezone.utc)
                        )
                        db.add(outbox_item)

        # Update Scan State
        end_time = datetime.now(timezone.utc)
        scan_state.last_successful_scan_at = end_time
        scan_state.next_scheduled_scan_at = end_time + timedelta(minutes=settings.SCAN_INTERVAL_MINUTES)
        scan_state.last_post_cursor = next_cursor
        scan_state.posts_examined_count += len(posts_data)
        scan_state.rate_limit_remaining = meta.get("rate_limit_remaining", 100)
        scan_state.health_status = "healthy" if not meta.get("error") else "degraded"
        scan_state.last_error = meta.get("error")

        # Record Scheduled Job Run
        job_run = ScheduledJobRun(
            job_name="reddit_lead_scan",
            status="success" if not meta.get("error") else "degraded",
            started_at=start_time,
            completed_at=end_time,
            duration_ms=int((end_time - start_time).total_seconds() * 1000),
            items_processed=len(posts_data),
            error_details=meta.get("error")
        )
        db.add(job_run)
        await db.commit()

        return {
            "status": "success",
            "posts_examined": len(posts_data),
            "new_posts_saved": posts_discovered,
            "leads_created": leads_created,
            "health_status": scan_state.health_status,
            "mode": meta.get("mode", "demo")
        }

    async def process_notification_outbox(self, db: AsyncSession) -> int:
        """
        Dispatches pending notifications from the durable outbox queue.
        Enforces quiet hours, backoff retries, and records delivery status.
        """
        now = datetime.now(timezone.utc)
        stmt = select(NotificationOutbox).where(
            and_(
                NotificationOutbox.status == "pending",
                NotificationOutbox.next_retry_at <= now
            )
        ).order_by(NotificationOutbox.created_at.asc()).limit(10)

        outbox_items = (await db.execute(stmt)).scalars().all()
        delivered_count = 0

        for item in outbox_items:
            # Load user and telegram configuration
            user_stmt = select(User).where(User.id == item.user_id)
            user = (await db.execute(user_stmt)).scalar_one_or_none()
            
            tg_stmt = select(TelegramConfig).where(TelegramConfig.user_id == item.user_id)
            tg_cfg = (await db.execute(tg_stmt)).scalar_one_or_none()

            if not tg_cfg or not tg_cfg.is_enabled or not tg_cfg.chat_id:
                item.status = "discarded"
                item.error_message = "Telegram disabled or unconfigured"
                continue

            # Check Quiet Hours
            if TelegramService.is_in_quiet_hours(tg_cfg, now):
                # Defer execution by 15 minutes
                item.next_retry_at = now + timedelta(minutes=15)
                logger.info(f"Notification {item.id} deferred due to active quiet hours")
                continue

            # Decrypt bot token
            raw_bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if tg_cfg.bot_token_encrypted else settings.TELEGRAM_BOT_TOKEN
            if not raw_bot_token:
                item.status = "failed"
                item.error_message = "No valid bot token found"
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

                success, err = await TelegramService.send_telegram_raw(
                    bot_token=raw_bot_token,
                    chat_id=tg_cfg.chat_id,
                    text=msg_text
                )

                if success:
                    item.status = "sent"
                    item.sent_at = datetime.now(timezone.utc)
                    delivered_count += 1
                else:
                    item.retry_count += 1
                    item.error_message = err
                    if item.retry_count >= item.max_retries:
                        item.status = "failed"
                    else:
                        backoff_minutes = 2 ** item.retry_count
                        item.next_retry_at = datetime.now(timezone.utc) + timedelta(minutes=backoff_minutes)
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

            # Sleep until next scan cycle
            sleep_sec = settings.SCAN_INTERVAL_MINUTES * 60
            await asyncio.sleep(sleep_sec)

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
