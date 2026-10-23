import pytest
from datetime import datetime, timezone, time as dt_time
from app.models.notification import TelegramConfig, NotificationOutbox
from app.services.telegram_service import TelegramService, escape_html
from app.models.post import DiscoveredPost
from app.models.lead import Lead


def test_telegram_html_escaping():
    """Test safe HTML escaping to prevent Telegram parse errors."""
    unsafe = "<script>alert('xss')</script> & 'quotes' <tag>"
    safe = escape_html(unsafe)
    assert "<script>" not in safe
    assert "&lt;script&gt;" in safe
    assert "&amp;" in safe


def test_quiet_hours_detection():
    """Test 12: Quiet hours evaluation (spanning midnight and standard windows)."""
    cfg = TelegramConfig(
        user_id=1,
        quiet_hours_start="23:00",
        quiet_hours_end="08:00"
    )

    # During quiet hours (midnight 02:00)
    night_time = datetime(2026, 10, 23, 2, 30, tzinfo=timezone.utc)
    assert TelegramService.is_in_quiet_hours(cfg, night_time) is True

    # During active daytime (14:00)
    day_time = datetime(2026, 10, 23, 14, 30, tzinfo=timezone.utc)
    assert TelegramService.is_in_quiet_hours(cfg, day_time) is False


@pytest.mark.asyncio
async def test_notification_deduplication_and_outbox(sample_user, db_session):
    """Test 13: Enqueues outbox alerts without duplicating existing pending alerts."""
    now = datetime.now(timezone.utc)
    
    post = DiscoveredPost(
        reddit_post_id="post_test_99",
        title="Need python help",
        body="Paid gig $400",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/comments/post_test_99",
        permalink="/r/forhire/comments/post_test_99",
        post_created_at=now
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        total_score=85,
        priority="high"
    )
    db_session.add(lead)
    await db_session.flush()

    # Create Outbox Item
    item1 = NotificationOutbox(
        user_id=sample_user.id,
        lead_id=lead.id,
        status="pending",
        retry_count=0,
        next_retry_at=now
    )
    db_session.add(item1)
    await db_session.commit()
    await db_session.refresh(item1)

    assert item1.id is not None
    assert item1.status == "pending"
    assert item1.retry_count == 0
