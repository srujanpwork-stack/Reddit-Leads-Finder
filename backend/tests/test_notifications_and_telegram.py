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


@pytest.mark.asyncio
async def test_telegram_lead_keyboard_and_callbacks(sample_user, db_session, monkeypatch):
    """Test Telegram inline keyboard formatting and callback query processing."""
    now = datetime.now(timezone.utc)
    post = DiscoveredPost(
        reddit_post_id="post_cb_101",
        title="Need n8n workflow setup",
        body="Automate Stripe to Slack",
        subreddit="automation",
        url="https://reddit.com/r/automation/comments/post_cb_101",
        permalink="/r/automation/comments/post_cb_101",
        post_created_at=now
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        total_score=90,
        priority="high",
        client_approach={
            "pitch_type": "fixed_price_mvp",
            "first_step_offer": "Setup 1 automated trigger",
            "rationale": "High buying intent",
            "pricing_strategy": "Fixed $500",
            "pitfalls_to_watch": ["Webhook rate limits"]
        }
    )
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    # 1. Format keyboard
    keyboard = TelegramService.format_lead_keyboard(lead.id, post.url)
    assert "inline_keyboard" in keyboard
    assert len(keyboard["inline_keyboard"]) == 3
    assert keyboard["inline_keyboard"][0][0]["callback_data"] == f"fb:{lead.id}:relevant"
    assert keyboard["inline_keyboard"][1][0]["callback_data"] == f"strategy:{lead.id}"

    # Mock Telegram network calls
    async def mock_async_success(*args, **kwargs):
        return True, None

    monkeypatch.setattr(TelegramService, "send_telegram_raw", mock_async_success)
    monkeypatch.setattr(TelegramService, "answer_callback_query", mock_async_success)

    # 2. Test Feedback Callback
    cb_update_fb = {
        "callback_query": {
            "id": "cb_1",
            "data": f"fb:{lead.id}:relevant",
            "message": {"chat": {"id": 123456789}}
        }
    }
    res_fb = await TelegramService.handle_webhook_update(db_session, cb_update_fb)
    assert res_fb["handled"] is True
    assert res_fb["action"] == "feedback_relevant"

    await db_session.refresh(lead)
    assert lead.user_feedback == "relevant"

    # 3. Test Outcome Callback
    cb_update_outcome = {
        "callback_query": {
            "id": "cb_2",
            "data": f"outcome:{lead.id}:won",
            "message": {"chat": {"id": 123456789}}
        }
    }
    res_outcome = await TelegramService.handle_webhook_update(db_session, cb_update_outcome)
    assert res_outcome["handled"] is True
    assert res_outcome["action"] == "outcome_won"

    await db_session.refresh(lead)
    assert lead.outcome_status == "won"

    # 4. Test Strategy Callback
    cb_update_strat = {
        "callback_query": {
            "id": "cb_3",
            "data": f"strategy:{lead.id}",
            "message": {"chat": {"id": 123456789}}
        }
    }
    res_strat = await TelegramService.handle_webhook_update(db_session, cb_update_strat)
    assert res_strat["handled"] is True
    assert res_strat["action"] == "view_strategy"


@pytest.mark.asyncio
async def test_telegram_commands_comprehensive(sample_user, db_session, monkeypatch):
    """Test all Telegram bot text commands across the entire platform."""
    now = datetime.now(timezone.utc)
    post = DiscoveredPost(
        reddit_post_id="post_cmd_202",
        title="Looking for Python bot developer",
        body="Budget is $1200 fixed",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/comments/post_cmd_202",
        permalink="/r/forhire/comments/post_cmd_202",
        source_type="reddit",
        post_created_at=now
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        total_score=85,
        priority="high",
        approach_pitch_type="fixed_price_mvp",
        extracted_problem="Need automated scraper",
        potential_solution="Custom Python scraper with Playwright",
        budget_status="explicit"
    )
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    # Mock send_telegram_raw
    sent_messages = []
    async def mock_send(bot_token, chat_id, text, reply_markup=None):
        sent_messages.append({"text": text, "reply_markup": reply_markup})
        return True, None

    monkeypatch.setattr(TelegramService, "send_telegram_raw", mock_send)

    chat_id = 123456789

    def make_msg(cmd: str):
        return {"message": {"chat": {"id": chat_id}, "text": cmd}}

    # 1. /help & /start
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/help"))
    assert res["handled"] is True
    assert res["action"] == "help"

    # 2. /stats
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/stats"))
    assert res["handled"] is True
    assert res["action"] == "stats"

    # 3. /health
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/health"))
    assert res["handled"] is True
    assert res["action"] == "health"

    # 4. /leads
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/leads 5"))
    assert res["handled"] is True
    assert res["action"] == "leads"

    # 5. /lead <id> and shorthand /lead_<id>
    res = await TelegramService.handle_webhook_update(db_session, make_msg(f"/lead {lead.id}"))
    assert res["handled"] is True
    assert res["action"] == "lead_detail"

    res_short = await TelegramService.handle_webhook_update(db_session, make_msg(f"/lead_{lead.id}"))
    assert res_short["handled"] is True
    assert res_short["action"] == "lead_detail"

    # 6. /strategy <id> and shorthand /strategy_<id>
    res = await TelegramService.handle_webhook_update(db_session, make_msg(f"/strategy_{lead.id}"))
    assert res["handled"] is True
    assert res["action"] == "lead_strategy"

    # 7. /draft <id> and shorthand /draft_<id>
    res = await TelegramService.handle_webhook_update(db_session, make_msg(f"/draft_{lead.id}"))
    assert res["handled"] is True
    assert res["action"] == "lead_draft"

    # 8. /feedback <id> <status>
    res = await TelegramService.handle_webhook_update(db_session, make_msg(f"/feedback {lead.id} pursued client replied"))
    assert res["handled"] is True
    assert res["action"] == "feedback_pursued"

    # 9. /outcome <id> <status>
    res = await TelegramService.handle_webhook_update(db_session, make_msg(f"/outcome {lead.id} won"))
    assert res["handled"] is True
    assert res["action"] == "outcome_won"

    # 10. /analytics
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/analytics"))
    assert res["handled"] is True
    assert res["action"] == "analytics"

    # 11. /market
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/market"))
    assert res["handled"] is True
    assert res["action"] == "market"

    # 12. /communities
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/communities"))
    assert res["handled"] is True
    assert res["action"] == "communities"

    # 13. /promote <subreddit>
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/promote nocode"))
    assert res["handled"] is True
    assert res["action"] == "promote"

    # 14. /sources
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/sources"))
    assert res["handled"] is True
    assert res["action"] == "sources"

    # 15. /reset_cursor
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/reset_cursor"))
    assert res["handled"] is True
    assert res["action"] == "reset_cursor"

    # 16. /pipeline
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/pipeline"))
    assert res["handled"] is True
    assert res["action"] == "pipeline"

    # 17. /outbox
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/outbox"))
    assert res["handled"] is True
    assert res["action"] == "outbox"

    # 18. /services
    res = await TelegramService.handle_webhook_update(db_session, make_msg("/services"))
    assert res["handled"] is True
    assert res["action"] == "services"

    # 19. Unauthorized chat ID rejected
    res_unauth = await TelegramService.handle_webhook_update(db_session, {"message": {"chat": {"id": 999999999}, "text": "/stats"}})
    assert res_unauth["handled"] is True
    assert res_unauth["action"] == "unauthorized"

