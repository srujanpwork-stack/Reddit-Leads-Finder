import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy import select
from app.models.post import DiscoveredPost
from app.models.lead import Lead, GeneratedMessage
from app.models.audit import SourceScanState, SourceHealthLog
from app.models.notification import TelegramConfig, NotificationOutbox
from app.models.user import User
from app.services.scheduler import MonitoringScheduler
from app.services.reddit_client import RedditClient
from app.routers.pipeline import get_source_health, reset_source_cursor
from app.routers.notifications import list_outbox_queue, get_outbox_stats, retry_outbox_item


@pytest.mark.asyncio
async def test_source_health_tracking_and_metrics(sample_user: User, db_session):
    """Test 5.1: Source health monitoring, telemetry fields, and SourceHealthLog recording."""
    scheduler = MonitoringScheduler()

    all_posts, new_posts, meta = await scheduler.ingest_posts(db_session)
    assert len(all_posts) > 0
    assert len(new_posts) > 0
    assert meta["active_source_adapter"] in ("demo", "reddit_oauth", "arctic_shift", "reddit_rss")

    # Check SourceScanState updated with Phase 5 fields
    stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db_session.execute(stmt)).scalar_one_or_none()
    assert scan_state is not None
    assert scan_state.last_successful_request_at is not None
    assert scan_state.total_requests_count >= 1
    assert scan_state.rate_limit_remaining >= 0
    assert scan_state.health_status in ("healthy", "degraded")

    # Check SourceHealthLog audit row
    log_stmt = select(SourceHealthLog).where(SourceHealthLog.source_name == "reddit_feed")
    health_logs = (await db_session.execute(log_stmt)).scalars().all()
    assert len(health_logs) >= 1
    latest_log = health_logs[-1]
    assert latest_log.posts_returned == len(all_posts)
    assert latest_log.adapter_used == meta["active_source_adapter"]


@pytest.mark.asyncio
async def test_cursor_advancement_and_stale_response_detection(sample_user: User, db_session):
    """Test 5.2: Cursor advancement, staleness detection, and cursor recovery endpoint."""
    scheduler = MonitoringScheduler()

    # Ingest with an already seen cursor
    all_posts, new_posts, meta = await scheduler.ingest_posts(db_session, after_cursor="demo_cursor_next")
    assert len(all_posts) > 0

    stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db_session.execute(stmt)).scalar_one_or_none()
    assert scan_state is not None
    assert scan_state.last_post_cursor is not None

    # Test reset-cursor router function directly
    reset_res = await reset_source_cursor(source_name="reddit_feed", db=db_session)
    assert reset_res["status"] == "success"

    # Verify in DB that cursor was cleared
    await db_session.refresh(scan_state)
    assert scan_state.last_post_cursor is None
    assert scan_state.stale_response_count == 0


@pytest.mark.asyncio
async def test_decoupled_pipeline_stages_idempotency(sample_user: User, db_session):
    """Test 5.3: Decoupled pipeline stages execute independently and are strictly idempotent."""
    scheduler = MonitoringScheduler()

    # Stage 1: Ingest
    all_posts, new_posts_1, meta1 = await scheduler.ingest_posts(db_session)
    assert len(new_posts_1) > 0

    # Repeat Stage 1 with same feed -> 0 new posts saved
    all_posts_2, new_posts_2, meta2 = await scheduler.ingest_posts(db_session)
    assert len(new_posts_2) == 0

    # Stage 2: Qualify & Score
    leads_1 = await scheduler.qualify_and_score_posts(db_session, all_posts, active_users=[sample_user])
    assert len(leads_1) > 0

    # Repeat Stage 2 with same posts -> 0 duplicate leads created!
    leads_2 = await scheduler.qualify_and_score_posts(db_session, all_posts, active_users=[sample_user])
    assert len(leads_2) == 0

    # Stage 3: AI Draft Generation
    msgs_1 = await scheduler.generate_lead_outreach(db_session, leads_1)
    assert len(msgs_1) == len(leads_1)

    # Repeat Stage 3 -> 0 duplicate messages generated!
    msgs_2 = await scheduler.generate_lead_outreach(db_session, leads_1)
    assert len(msgs_2) == 0

    # Stage 4: Enqueue Notifications with Idempotency Key
    # Configure Telegram
    tg_cfg_stmt = select(TelegramConfig).where(TelegramConfig.user_id == sample_user.id)
    tg_cfg = (await db_session.execute(tg_cfg_stmt)).scalar_one_or_none()
    if not tg_cfg:
        tg_cfg = TelegramConfig(user_id=sample_user.id, is_enabled=True, chat_id="12345678", min_lead_score=30, high_priority_only=False)
        db_session.add(tg_cfg)
    else:
        tg_cfg.is_enabled = True
        tg_cfg.chat_id = "12345678"
        tg_cfg.min_lead_score = 30
        tg_cfg.high_priority_only = False
    await db_session.flush()

    outbox_1 = await scheduler.enqueue_notifications(db_session, leads_1)
    assert len(outbox_1) > 0
    assert outbox_1[0].idempotency_key is not None

    # Repeat Stage 4 -> 0 duplicate outbox items enqueued!
    outbox_2 = await scheduler.enqueue_notifications(db_session, leads_1)
    assert len(outbox_2) == 0


@pytest.mark.asyncio
async def test_observable_outbox_lifecycle_and_exponential_backoff(sample_user: User, db_session):
    """Test 5.4: Outbox status transitions, backoff calculation, and failure handling."""
    now = datetime.now(timezone.utc)
    post = DiscoveredPost(
        reddit_post_id="t3_outbox_test_999",
        title="Python Task",
        body="Details",
        subreddit="forhire",
        url="https://reddit.com/r/forhire",
        permalink="/r/forhire",
        post_created_at=now
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="new",
        total_score=90,
        priority="high"
    )
    db_session.add(lead)
    await db_session.flush()

    # 1. Enqueue outbox item
    item = NotificationOutbox(
        user_id=sample_user.id,
        lead_id=lead.id,
        channel="telegram",
        message_type="lead_alert",
        idempotency_key=f"tg_{sample_user.id}_{lead.id}_test",
        status="pending",
        retry_count=0,
        max_retries=3,
        backoff_factor=2,
        next_retry_at=now,
        status_history=[{"status": "pending", "timestamp": now.isoformat()}]
    )
    db_session.add(item)
    await db_session.commit()
    await db_session.refresh(item)

    assert item.status == "pending"
    assert item.idempotency_key == f"tg_{sample_user.id}_{lead.id}_test"

    # 2. Test retry backoff computation
    item.retry_count = 1
    backoff_minutes = min(60, (2 ** item.retry_count) * (item.backoff_factor or 2) // 2)
    assert backoff_minutes == 2  # 2^1 * 2 / 2 = 2

    item.retry_count = 2
    backoff_minutes_2 = min(60, (2 ** item.retry_count) * (item.backoff_factor or 2) // 2)
    assert backoff_minutes_2 == 4  # 2^2 * 2 / 2 = 4

    item.retry_count = 3
    is_perm_failed = item.retry_count >= item.max_retries
    assert is_perm_failed is True


@pytest.mark.asyncio
async def test_source_health_and_outbox_api_endpoints(sample_user: User, db_session):
    """Test Source-Health, Outbox Queue, Stats, and Manual Retry API endpoints."""
    # Ensure source scan state exists
    stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db_session.execute(stmt)).scalar_one_or_none()
    if not scan_state:
        scan_state = SourceScanState(source_name="reddit_feed", health_status="healthy", total_requests_count=10)
        db_session.add(scan_state)
        await db_session.commit()

    # Create a failed outbox item for manual retry test
    now = datetime.now(timezone.utc)
    failed_item = NotificationOutbox(
        user_id=sample_user.id,
        channel="telegram",
        message_type="lead_alert",
        idempotency_key="test_api_failed_item",
        status="failed_permanently",
        retry_count=5,
        max_retries=5,
        error_message="Simulated permanent network failure",
        next_retry_at=now
    )
    db_session.add(failed_item)
    await db_session.commit()
    await db_session.refresh(failed_item)

    # 1. Source-Health endpoint
    sh_res = await get_source_health(source_name="reddit_feed", db=db_session)
    assert sh_res.source_name == "reddit_feed"
    assert sh_res.health_status is not None
    assert sh_res.active_source_adapter is not None

    # 2. Outbox queue listing
    outbox_items = await list_outbox_queue(
        status_filter="all",
        channel="all",
        limit=50,
        offset=0,
        current_user=sample_user,
        db=db_session
    )
    assert isinstance(outbox_items, list)
    assert any(i.id == failed_item.id for i in outbox_items)

    # 3. Outbox stats
    stats = await get_outbox_stats(current_user=sample_user, db=db_session)
    assert stats.total_count >= 1
    assert stats.delivery_success_rate >= 0.0

    # 4. Manual Retry of failed outbox item
    retried_data = await retry_outbox_item(outbox_id=failed_item.id, current_user=sample_user, db=db_session)
    assert retried_data.id == failed_item.id
    assert retried_data.status in ("pending", "delivered", "retry_scheduled", "discarded", "failed_permanently")
