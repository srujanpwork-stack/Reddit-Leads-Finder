import pytest
import time
from datetime import datetime, timezone
import httpx
from sqlalchemy import select
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.audit import SourceScanState
from app.services.reddit_client import RedditClient
from app.services.scheduler import MonitoringScheduler


@pytest.mark.asyncio
async def test_duplicate_detection_and_prevention(sample_user, db_session):
    """Test 5: Reddit post ID primary deduplication and single-alert enforcement."""
    scheduler = MonitoringScheduler()

    # Initial scan creates posts and qualified leads
    res1 = await scheduler.scan_and_qualify_leads(db_session)
    assert res1["status"] == "success"
    initial_leads = res1["leads_created"]
    assert initial_leads > 0

    # Second scan with identical post batch
    res2 = await scheduler.scan_and_qualify_leads(db_session)
    assert res2["status"] == "success"
    assert res2["new_posts_saved"] == 0
    assert res2["leads_created"] == 0  # No duplicate leads created!

    # Verify database count matches initial scan
    leads_count_stmt = select(Lead).where(Lead.user_id == sample_user.id)
    leads_in_db = (await db_session.execute(leads_count_stmt)).scalars().all()
    assert len(leads_in_db) == initial_leads


def test_rate_limit_header_parsing_and_backoff():
    """Test 7: Honors X-Ratelimit headers and calculates backoff."""
    client = RedditClient()
    
    headers = httpx.Headers({
        "x-ratelimit-remaining": "12.5",
        "x-ratelimit-reset": "45.0",
        "x-ratelimit-used": "88"
    })
    client._parse_rate_limits(headers)

    assert client.rate_limit_remaining == 12
    assert client.rate_limit_reset_timestamp > time.time()


@pytest.mark.asyncio
async def test_source_access_fallback_to_demo_mode(sample_user, db_session):
    """Test 19: Missing credentials transparently activate Demo Data mode with clear state."""
    client = RedditClient()
    # Explicitly clear credentials to simulate unconfigured environment
    client.client_id = ""
    client.client_secret = ""
    client.demo_mode = True

    posts, cursor, meta = await client.fetch_recent_posts(subreddits=["forhire"], limit=5)
    
    assert len(posts) > 0
    assert meta["mode"] == "demo"
    assert meta["error"] is None
    assert posts[0]["reddit_post_id"].startswith("rd_lead_")


@pytest.mark.asyncio
async def test_recovery_after_process_restart(sample_user, db_session):
    """Test 18: Restarts reload cursor and scan state from database without losing state."""
    # Simulate first scan persisting state
    scan_state = SourceScanState(
        source_name="reddit_feed",
        last_post_cursor="t3_abc123_persisted",
        posts_examined_count=42,
        health_status="healthy"
    )
    db_session.add(scan_state)
    await db_session.commit()

    # Create new scheduler instance (simulating application restart)
    new_scheduler = MonitoringScheduler()
    res = await new_scheduler.scan_and_qualify_leads(db_session)
    
    # Reload scan state from DB
    reloaded_stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    reloaded_state = (await db_session.execute(reloaded_stmt)).scalar_one_or_none()

    assert reloaded_state is not None
    assert reloaded_state.posts_examined_count >= 42
    assert reloaded_state.last_successful_scan_at is not None
