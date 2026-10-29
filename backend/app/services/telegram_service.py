import html
import logging
from datetime import datetime, timezone, time as dt_time
from typing import Optional, Dict, Any, Tuple
import httpx
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func, desc
from app.config import settings
from app.models.notification import TelegramConfig, NotificationOutbox
from app.models.lead import Lead, LeadFeedback, GeneratedMessage
from app.models.post import DiscoveredPost
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.community import CandidateCommunity
from app.models.market import MarketResearchRun, MarketNiche
from app.models.audit import SourceScanState, ScheduledJobRun
from app.models.pipeline import PipelineStageLog
from app.security import decrypt_secret

logger = logging.getLogger(__name__)


def escape_html(text: Optional[str]) -> str:
    """Escapes HTML special characters for Telegram HTML parse_mode."""
    if not text:
        return ""
    return html.escape(str(text))


class TelegramService:
    """Delivers formatted, rate-limited alerts via Telegram Bot API."""

    API_BASE = "https://api.telegram.org"

    @classmethod
    def is_in_quiet_hours(cls, config: TelegramConfig, current_dt: Optional[datetime] = None) -> bool:
        """Checks if current time falls within user's configured quiet hours."""
        if not config.quiet_hours_start or not config.quiet_hours_end:
            return False

        now = current_dt or datetime.now(timezone.utc)
        current_time = now.time()

        try:
            start_parts = [int(p) for p in config.quiet_hours_start.split(":")]
            end_parts = [int(p) for p in config.quiet_hours_end.split(":")]
            start_t = dt_time(start_parts[0], start_parts[1])
            end_t = dt_time(end_parts[0], end_parts[1])

            if start_t <= end_t:
                return start_t <= current_time <= end_t
            else:
                # Spans midnight (e.g., 23:00 to 08:00)
                return current_time >= start_t or current_time <= end_t
        except Exception as e:
            logger.warning(f"Error checking quiet hours: {e}")
            return False

    @classmethod
    def format_lead_message(
        cls,
        lead: Lead,
        post: DiscoveredPost,
        service: Optional[UserServiceProfile],
        include_draft: bool = True,
        web_base_url: str = "http://localhost:3000"
    ) -> str:
        """
        Formats lead alert using Telegram HTML markup.
        Section 10.1 specification format.
        """
        opp_class = getattr(lead, "opportunity_class", "direct") or "direct"
        budget_status = getattr(lead, "budget_status", "unstated") or "unstated"
        deadline_status = getattr(lead, "deadline_status", "unstated") or "unstated"

        if opp_class == "emerging":
            header_line = f"<b>💡 Class B: Emerging Opportunity (Hypothesis) — {lead.priority.upper()} PRIORITY</b>\n"
        else:
            header_line = f"<b>🔥 Class A: Direct Opportunity — {lead.priority.upper()} PRIORITY</b>\n"

        service_name = escape_html(service.service_name if service else "General Freelance")
        subreddit = escape_html(post.subreddit)
        score = lead.total_score
        
        # Calculate human age
        created_dt = post.post_created_at if post.post_created_at.tzinfo else post.post_created_at.replace(tzinfo=timezone.utc)
        age_minutes = int(max(0, (datetime.now(timezone.utc) - created_dt).total_seconds() / 60))
        age_str = f"{age_minutes}m ago" if age_minutes < 60 else f"{age_minutes // 60}h {age_minutes % 60}m ago"

        if budget_status == "explicit":
            budget_badge = "Explicit (Stated in post)"
        elif budget_status == "unpaid":
            budget_badge = "Unpaid / Equity (Proceed with caution)"
        else:
            budget_badge = "Unstated (Inquire during discovery)"

        why_matched = "Explicit client request, relevant service match, and high buying intent."
        if lead.score_explanation and "evidence_quotes" in lead.score_explanation:
            quotes = lead.score_explanation["evidence_quotes"]
            if quotes:
                why_matched = quotes[0]

        hypothesis_line = ""
        if opp_class == "emerging" and lead.score_explanation and lead.score_explanation.get("opportunity_rationale"):
            hypothesis_line = f"<b>Hypothesis:</b> {escape_html(lead.score_explanation['opportunity_rationale'])}\n"

        msg_parts = [
            header_line,
            f"<b>Service:</b> {service_name}",
            f"<b>Subreddit:</b> r/{subreddit}",
            f"<b>Posted:</b> {age_str}",
            f"<b>Lead Score:</b> {score}/100",
            f"<b>Budget:</b> {budget_badge}",
        ]

        if deadline_status == "explicit":
            msg_parts.append("<b>Timeline:</b> Explicit deadline stated")

        msg_parts.extend([
            f"\n<b>Post:</b> {escape_html(post.title)}\n",
            hypothesis_line if hypothesis_line else "",
            f"<b>Why it matched:</b> {escape_html(why_matched)}\n",
            f"<b>Original Post:</b> <a href=\"{escape_html(post.url)}\">View on Reddit</a>"
        ])

        # Filter out any blank strings
        msg_parts = [p for p in msg_parts if p != ""]

        # Add suggested DM draft if enabled
        if include_draft and lead.generated_messages:
            latest_msg = lead.generated_messages[0]
            dm_text = latest_msg.user_edited_dm if latest_msg.is_edited else latest_msg.reddit_dm_draft
            # Truncate if draft is excessively long for Telegram
            if len(dm_text) > 600:
                dm_text = dm_text[:590] + "..."
            msg_parts.append(f"\n<b>Suggested DM:</b>\n<i>\"{escape_html(dm_text)}\"</i>")

        dashboard_url = f"{web_base_url}/leads/{lead.id}"
        msg_parts.append("\n<b>Quick Feedback:</b>")
        msg_parts.append(
            f"<a href=\"{dashboard_url}?action=feedback&feedback=relevant\">[👍 Relevant]</a>  "
            f"<a href=\"{dashboard_url}?action=feedback&feedback=not_relevant\">[👎 Not Relevant]</a>  "
            f"<a href=\"{dashboard_url}?action=feedback&feedback=pursued\">[🚀 Pursued]</a>"
        )
        msg_parts.append(f"<b>Quick Actions:</b> /lead_{lead.id} · /strategy_{lead.id} · /draft_{lead.id}")
        msg_parts.append(f"<b>Dashboard:</b> <a href=\"{dashboard_url}\">Open Lead Details</a>")

        return "\n".join(msg_parts)

    @classmethod
    def format_lead_keyboard(cls, lead_id: int, post_url: Optional[str] = None) -> Dict[str, Any]:
        """Formats interactive inline keyboard for lead alert."""
        rows = [
            [
                {"text": "👍 Relevant", "callback_data": f"fb:{lead_id}:relevant"},
                {"text": "👎 Not Relevant", "callback_data": f"fb:{lead_id}:not_relevant"},
                {"text": "🚀 Pursued", "callback_data": f"fb:{lead_id}:pursued"}
            ],
            [
                {"text": "🎯 View Strategy", "callback_data": f"strategy:{lead_id}"},
                {"text": "📝 Outreach Draft", "callback_data": f"draft:{lead_id}"}
            ]
        ]
        if post_url:
            rows.append([{"text": "🔗 Open Post", "url": post_url}])
        return {"inline_keyboard": rows}

    @classmethod
    async def answer_callback_query(
        cls,
        bot_token: str,
        callback_query_id: str,
        text: Optional[str] = None
    ) -> Tuple[bool, Optional[str]]:
        """Answers a Telegram callback query to dismiss client spinners."""
        if not bot_token or not callback_query_id:
            return False, "Missing bot token or callbackQueryId"
        url = f"{cls.API_BASE}/bot{bot_token}/answerCallbackQuery"
        payload = {
            "callback_query_id": callback_query_id,
            "text": text or "Action processed!",
            "show_alert": False
        }
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(url, json=payload)
                return res.status_code == 200, None if res.status_code == 200 else res.text
        except Exception as e:
            return False, str(e)

    @classmethod
    async def send_telegram_raw(
        cls,
        bot_token: str,
        chat_id: str,
        text: str,
        reply_markup: Optional[Dict[str, Any]] = None
    ) -> Tuple[bool, Optional[str]]:
        """Sends raw text via Telegram Bot API with optional inline keyboard."""
        if not bot_token or not chat_id:
            return False, "Missing bot token or chat ID"

        url = f"{cls.API_BASE}/bot{bot_token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True
        }
        if reply_markup:
            payload["reply_markup"] = reply_markup

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, json=payload)
                if res.status_code == 200:
                    return True, None
                else:
                    return False, f"Telegram API error ({res.status_code}): {res.text[:200]}"
        except Exception as e:
            return False, f"Network error sending Telegram message: {str(e)}"

    DEFAULT_BOT_COMMANDS = [
        {"command": "health", "description": "System health, APIs status & past scan cycles"},
        {"command": "scan", "description": "Trigger an immediate live scan for leads"},
        {"command": "leads", "description": "View latest qualified freelance leads"},
        {"command": "stats", "description": "Leads count, priorities & source breakdown"},
        {"command": "analytics", "description": "Outcome conversion funnels & win rates"},
        {"command": "market", "description": "Market research niches & demand gaps"},
        {"command": "communities", "description": "Candidate communities & yield rankings"},
        {"command": "sources", "description": "Multi-source adapter health & telemetry"},
        {"command": "pipeline", "description": "Decision funnel & rejection reasons breakdown"},
        {"command": "outbox", "description": "Notification outbox queue delivery status"},
        {"command": "services", "description": "Active service profiles & preferences"},
        {"command": "help", "description": "Show complete bot commands & action guide"}
    ]

    _last_update_id: int = 0

    @classmethod
    async def register_bot_commands(cls, bot_token: str) -> Dict[str, Any]:
        """
        Registers the bot command autocomplete menu and sets the Chat Menu Button
        across default and private chat scopes with Telegram Bot API.
        """
        if not bot_token:
            return {"success": False, "error": "Missing bot token"}
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                # 1. Register default commands
                cmd_res = await client.post(
                    f"{cls.API_BASE}/bot{bot_token}/setMyCommands",
                    json={"commands": cls.DEFAULT_BOT_COMMANDS}
                )
                cmd_data = cmd_res.json()

                # 2. Register for private chats explicitly
                await client.post(
                    f"{cls.API_BASE}/bot{bot_token}/setMyCommands",
                    json={
                        "commands": cls.DEFAULT_BOT_COMMANDS,
                        "scope": {"type": "all_private_chats"}
                    }
                )

                # 3. Explicitly activate Menu Button to open commands
                await client.post(
                    f"{cls.API_BASE}/bot{bot_token}/setChatMenuButton",
                    json={"menu_button": {"type": "commands"}}
                )

                return {
                    "success": bool(cmd_data.get("ok")),
                    "commands_count": len(cls.DEFAULT_BOT_COMMANDS),
                    "result": cmd_data
                }
        except Exception as e:
            return {"success": False, "error": str(e)}

    @classmethod
    async def get_webhook_info(cls, bot_token: str) -> Dict[str, Any]:
        """Inspects current webhook status, URL, pending update count, and last delivery errors."""
        if not bot_token:
            return {"success": False, "error": "Missing bot token"}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(f"{cls.API_BASE}/bot{bot_token}/getWebhookInfo")
                data = res.json()
                return {
                    "success": bool(data.get("ok")),
                    "webhook_info": data.get("result", {})
                }
        except Exception as e:
            return {"success": False, "error": str(e)}

    @classmethod
    async def delete_webhook(cls, bot_token: str) -> Dict[str, Any]:
        """Deletes webhook registration so long polling (getUpdates) can operate without 409 conflict."""
        if not bot_token:
            return {"success": False, "error": "Missing bot token"}
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.post(
                    f"{cls.API_BASE}/bot{bot_token}/deleteWebhook",
                    json={"drop_pending_updates": False}
                )
                data = res.json()
                return {
                    "success": bool(data.get("ok")),
                    "result": data
                }
        except Exception as e:
            return {"success": False, "error": str(e)}

    @classmethod
    async def send_test_message(cls, bot_token: str, chat_id: str) -> Tuple[bool, str]:
        """Validates Telegram credentials by sending an immediate test ping and registering commands."""
        # Auto-register commands whenever a test ping is sent
        await cls.register_bot_commands(bot_token)

        test_msg = (
            "🚀 <b>Reddit Freelance Lead Finder</b>\n\n"
            "Telegram notification test successful! Your bot is correctly connected and will receive "
            "alerts for high-priority leads matching your service profiles.\n\n"
            "💡 <b>All Bot Commands Are Active:</b> Type /help or tap the Menu button to see /scan, /leads, /health, /strategy, and more!"
        )
        success, err = await cls.send_telegram_raw(bot_token, chat_id, test_msg)
        if success:
            return True, "Test message delivered successfully and bot commands synced with Telegram!"
        return False, err or "Failed to deliver test message"

    @classmethod
    async def setup_webhook(cls, bot_token: str, origin_url: str, custom_webhook_url: Optional[str] = None) -> Dict[str, Any]:
        """Sets up Telegram webhook and registers bot commands with Telegram API."""
        if not bot_token:
            return {"success": False, "error": "Missing bot token"}

        webhook_url = custom_webhook_url or f"{origin_url.rstrip('/')}/api/v1/telegram/webhook"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                wh_res = await client.post(
                    f"{cls.API_BASE}/bot{bot_token}/setWebhook",
                    json={"url": webhook_url, "allowed_updates": ["message", "callback_query"]}
                )
                wh_data = wh_res.json()

                cmd_data = await cls.register_bot_commands(bot_token)

                return {
                    "success": bool(wh_data.get("ok")),
                    "webhook_url": webhook_url,
                    "webhook_result": wh_data,
                    "commands_result": cmd_data
                }
        except Exception as e:
            return {"success": False, "error": str(e)}

    @classmethod
    async def poll_telegram_updates(cls, db: AsyncSession, bot_token: str) -> int:
        """
        Polls Telegram getUpdates for local development or environments without a public webhook URL.
        Dispatches all incoming text commands and inline button callbacks seamlessly.
        """
        if not bot_token:
            return 0
        url = f"{cls.API_BASE}/bot{bot_token}/getUpdates"
        params = {"timeout": 0}
        if cls._last_update_id > 0:
            params["offset"] = cls._last_update_id

        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                res = await client.get(url, params=params)
                if res.status_code == 409:
                    # Webhook is active, polling is safely bypassed
                    return 0
                if res.status_code != 200:
                    return 0
                data = res.json()
                updates = data.get("result", [])
                processed = 0
                for up in updates:
                    up_id = up.get("update_id", 0)
                    if up_id >= cls._last_update_id:
                        cls._last_update_id = up_id + 1
                    try:
                        await cls.handle_webhook_update(db, up)
                        processed += 1
                    except Exception as err:
                        logger.warning(f"Error processing polled Telegram update {up_id}: {err}")
                return processed
        except Exception as e:
            logger.debug(f"Telegram polling skipped: {e}")
            return 0

    @classmethod
    async def handle_webhook_update(cls, db: AsyncSession, update: Dict[str, Any]) -> Dict[str, Any]:
        """
        Processes inbound Telegram webhook updates (text commands and button callbacks).
        """
        # 1. Callback Query Handler
        if "callback_query" in update:
            cb = update["callback_query"]
            cb_id = cb.get("id")
            cb_chat_id = str(cb.get("message", {}).get("chat", {}).get("id") or cb.get("from", {}).get("id") or "")
            data = str(cb.get("data", ""))

            # Resolve bot token
            stmt = select(TelegramConfig).where(TelegramConfig.chat_id == cb_chat_id)
            tg_cfg = (await db.execute(stmt)).scalar_one_or_none()
            if not tg_cfg:
                stmt_any = select(TelegramConfig).limit(1)
                tg_cfg = (await db.execute(stmt_any)).scalar_one_or_none()

            bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
            default_chat_id = tg_cfg.chat_id if tg_cfg else settings.TELEGRAM_DEFAULT_CHAT_ID

            if cb_chat_id != default_chat_id and default_chat_id:
                await cls.answer_callback_query(bot_token, cb_id, "Unauthorized chat ID")
                return {"handled": True, "action": "unauthorized_callback"}

            if data.startswith("fb:"):
                parts = data.split(":")
                lead_id = int(parts[1]) if parts[1].isdigit() else 0
                feedback = parts[2]
                if lead_id and feedback in ("relevant", "not_relevant", "pursued"):
                    lead = (await db.execute(select(Lead).where(Lead.id == lead_id))).scalar_one_or_none()
                    if lead:
                        lead.user_feedback = feedback
                        lead.feedback_reason = "telegram_button"
                        lead.feedback_notes = "Recorded via Telegram inline button"
                        fb_log = LeadFeedback(
                            lead_id=lead_id,
                            user_id=lead.user_id,
                            feedback=feedback,
                            reason="telegram_button",
                            notes="Recorded via Telegram inline button"
                        )
                        db.add(fb_log)
                        await db.commit()
                        await cls.answer_callback_query(bot_token, cb_id, f"Recorded: {feedback.upper()}! 👍")
                        await cls.send_telegram_raw(bot_token, cb_chat_id, f"✅ <b>Feedback Recorded:</b> Lead #{lead_id} marked as <b>{feedback}</b>.")
                        return {"handled": True, "action": f"feedback_{feedback}"}

            elif data.startswith("outcome:"):
                parts = data.split(":")
                lead_id = int(parts[1]) if parts[1].isdigit() else 0
                outcome = parts[2]
                if lead_id:
                    lead = (await db.execute(select(Lead).where(Lead.id == lead_id))).scalar_one_or_none()
                    if lead:
                        now = datetime.now(timezone.utc)
                        lead.outcome_status = outcome
                        lead.outcome_updated_at = now
                        if outcome == "won":
                            lead.status = "converted"
                            lead.converted_at = now
                        fb_log = LeadFeedback(
                            lead_id=lead.id,
                            user_id=lead.user_id,
                            feedback=lead.user_feedback or "pursued",
                            outcome_status=outcome,
                            reason=lead.feedback_reason,
                            notes="Recorded via Telegram inline button"
                        )
                        db.add(fb_log)
                        await db.commit()
                        await cls.answer_callback_query(bot_token, cb_id, f"Outcome set: {outcome}!")
                        emoji = "🎉🍾" if outcome == "won" else "✅"
                        await cls.send_telegram_raw(bot_token, cb_chat_id, f"{emoji} <b>Outcome Updated:</b> Lead #{lead_id} is now <b>{outcome.replace('_', ' ')}</b>!")
                        return {"handled": True, "action": f"outcome_{outcome}"}

            elif data.startswith("strategy:"):
                lead_id = int(data.split(":")[1]) if data.split(":")[1].isdigit() else 0
                await cls.answer_callback_query(bot_token, cb_id, "Loading strategy...")
                await cls._send_lead_strategy(db, bot_token, cb_chat_id, lead_id)
                return {"handled": True, "action": "view_strategy"}

            elif data.startswith("draft:"):
                lead_id = int(data.split(":")[1]) if data.split(":")[1].isdigit() else 0
                await cls.answer_callback_query(bot_token, cb_id, "Loading outreach proposal...")
                await cls._send_lead_draft(db, bot_token, cb_chat_id, lead_id)
                return {"handled": True, "action": "view_draft"}

            await cls.answer_callback_query(bot_token, cb_id, "Processed")
            return {"handled": True, "action": "callback_processed"}

        # 2. Text Command Handler
        message = update.get("message")
        if not message or "text" not in message:
            return {"handled": False}

        chat_id = str(message.get("chat", {}).get("id") or "")
        raw_text = message["text"].strip()
        parts = raw_text.split()
        command = parts[0].lower().split("@")[0]
        command_arg = " ".join(parts[1:]).strip()

        # Handle shorthand like /lead_12, /strategy_12, /draft_12, /promote_nocode
        if command.startswith("/lead_"):
            command_arg = command[6:]
            command = "/lead"
        elif command.startswith("/strategy_"):
            command_arg = command[10:]
            command = "/strategy"
        elif command.startswith("/draft_"):
            command_arg = command[7:]
            command = "/draft"
        elif command.startswith("/promote_"):
            command_arg = command[9:]
            command = "/promote"

        # Resolve credentials
        stmt = select(TelegramConfig).where(TelegramConfig.chat_id == chat_id)
        tg_cfg = (await db.execute(stmt)).scalar_one_or_none()
        if not tg_cfg:
            stmt_any = select(TelegramConfig).limit(1)
            tg_cfg = (await db.execute(stmt_any)).scalar_one_or_none()

        bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
        default_chat_id = tg_cfg.chat_id if tg_cfg else settings.TELEGRAM_DEFAULT_CHAT_ID

        if chat_id != default_chat_id and default_chat_id:
            await cls.send_telegram_raw(
                bot_token,
                chat_id,
                f"🔒 <b>Unauthorized Chat ID:</b> <code>{chat_id}</code>\nPlease configure this chat ID in your settings dashboard."
            )
            return {"handled": True, "action": "unauthorized"}

        # Route text commands
        if command == "/health":
            await cls._send_health(db, bot_token, chat_id)
            return {"handled": True, "action": "health"}

        elif command == "/scan":
            await cls.send_telegram_raw(
                bot_token,
                chat_id,
                "🔍 <b>Initiating live scan across target subreddits & sources...</b>\n<i>Please wait a few seconds.</i>"
            )
            from app.services.scheduler import scheduler
            res = await scheduler.scan_and_qualify_leads(db)
            await scheduler.process_notification_outbox(db)
            leads_created = res.get("leads_created", 0) if isinstance(res, dict) else 0
            posts_examined = res.get("posts_examined", 0) if isinstance(res, dict) else 0

            reply = (
                f"✅ <b>Live Scan Complete</b>\n\n"
                f"• <b>Posts Examined:</b> {posts_examined} posts\n"
                f"• <b>New Qualified Leads:</b> {leads_created}\n"
            )
            if leads_created > 0:
                reply += "\n🚀 <i>High-priority leads have been queued & dispatched to Telegram!</i>"
            else:
                reply += "\n<i>No new matching freelance opportunities in this window. Filtered out showcases, jobs, and irrelevant posts.</i>"

            await cls.send_telegram_raw(bot_token, chat_id, reply)
            return {"handled": True, "action": "scan"}

        elif command in ("/leads", "/latest"):
            limit = 5
            if command_arg and command_arg.isdigit():
                limit = max(1, min(10, int(command_arg)))
            await cls._send_leads_list(db, bot_token, chat_id, limit)
            return {"handled": True, "action": "leads"}

        elif command == "/lead":
            lead_id = int(command_arg) if command_arg.isdigit() else 0
            if not lead_id:
                await cls.send_telegram_raw(bot_token, chat_id, "⚠️ <b>Usage:</b> <code>/lead &lt;id&gt;</code> (e.g. <code>/lead 12</code>)")
                return {"handled": True, "action": "lead_missing_id"}
            await cls._send_lead_card(db, bot_token, chat_id, lead_id)
            return {"handled": True, "action": "lead_detail"}

        elif command == "/strategy":
            lead_id = int(command_arg) if command_arg.isdigit() else 0
            if not lead_id:
                await cls.send_telegram_raw(bot_token, chat_id, "⚠️ <b>Usage:</b> <code>/strategy &lt;id&gt;</code> (e.g. <code>/strategy 12</code>)")
                return {"handled": True, "action": "strategy_missing_id"}
            await cls._send_lead_strategy(db, bot_token, chat_id, lead_id)
            return {"handled": True, "action": "lead_strategy"}

        elif command == "/draft":
            lead_id = int(command_arg) if command_arg.isdigit() else 0
            if not lead_id:
                await cls.send_telegram_raw(bot_token, chat_id, "⚠️ <b>Usage:</b> <code>/draft &lt;id&gt;</code> (e.g. <code>/draft 12</code>)")
                return {"handled": True, "action": "draft_missing_id"}
            await cls._send_lead_draft(db, bot_token, chat_id, lead_id)
            return {"handled": True, "action": "lead_draft"}

        elif command == "/feedback":
            parts_cmd = command_arg.split(maxsplit=2)
            lead_id = int(parts_cmd[0]) if (parts_cmd and parts_cmd[0].isdigit()) else 0
            feedback = parts_cmd[1].lower() if len(parts_cmd) > 1 else ""
            reason = parts_cmd[2] if len(parts_cmd) > 2 else None

            if not lead_id or feedback not in ("relevant", "not_relevant", "pursued"):
                await cls.send_telegram_raw(
                    bot_token,
                    chat_id,
                    "⚠️ <b>Usage:</b> <code>/feedback &lt;lead_id&gt; &lt;relevant|not_relevant|pursued&gt; [reason]</code>"
                )
                return {"handled": True, "action": "feedback_invalid"}

            lead = (await db.execute(select(Lead).where(Lead.id == lead_id))).scalar_one_or_none()
            if lead:
                lead.user_feedback = feedback
                lead.feedback_reason = reason
                lead.feedback_notes = "Recorded via Telegram command"
                fb_log = LeadFeedback(
                    lead_id=lead_id,
                    user_id=lead.user_id,
                    feedback=feedback,
                    reason=reason,
                    notes="Recorded via Telegram command"
                )
                db.add(fb_log)
                await db.commit()
                await cls.send_telegram_raw(
                    bot_token,
                    chat_id,
                    f"✅ <b>Feedback Recorded:</b> Lead #{lead_id} marked as <b>{feedback}</b>"
                    f"{f' ({escape_html(reason)})' if reason else ''}.\n"
                    f"<i>Your feedback actively personalizes future scoring recommendations.</i>"
                )
            return {"handled": True, "action": f"feedback_{feedback}"}

        elif command == "/outcome":
            parts_cmd = command_arg.split(maxsplit=1)
            lead_id = int(parts_cmd[0]) if (parts_cmd and parts_cmd[0].isdigit()) else 0
            outcome = parts_cmd[1].lower() if len(parts_cmd) > 1 else ""
            valid_outcomes = ("replied", "discussion_started", "proposal_requested", "won", "lost", "closed_no_response")

            if not lead_id or outcome not in valid_outcomes:
                await cls.send_telegram_raw(
                    bot_token,
                    chat_id,
                    "⚠️ <b>Usage:</b> <code>/outcome &lt;id&gt; &lt;status&gt;</code>\n\n"
                    "<b>Valid statuses:</b> <code>replied</code>, <code>discussion_started</code>, "
                    "<code>proposal_requested</code>, <code>won</code>, <code>lost</code>, <code>closed_no_response</code>"
                )
                return {"handled": True, "action": "outcome_invalid"}

            lead = (await db.execute(select(Lead).where(Lead.id == lead_id))).scalar_one_or_none()
            if lead:
                now = datetime.now(timezone.utc)
                lead.outcome_status = outcome
                lead.outcome_updated_at = now
                if outcome == "won":
                    lead.status = "converted"
                    lead.converted_at = now
                fb_log = LeadFeedback(
                    lead_id=lead.id,
                    user_id=lead.user_id,
                    feedback=lead.user_feedback or "pursued",
                    outcome_status=outcome,
                    reason=lead.feedback_reason,
                    notes="Recorded via Telegram command"
                )
                db.add(fb_log)
                await db.commit()
                emoji = "🎉🍾" if outcome == "won" else "✅"
                await cls.send_telegram_raw(
                    bot_token,
                    chat_id,
                    f"{emoji} <b>Outcome Updated:</b> Lead #{lead_id} status set to <b>{outcome.replace('_', ' ')}</b>!"
                )
            return {"handled": True, "action": f"outcome_{outcome}"}

        elif command == "/analytics":
            await cls._send_analytics(db, bot_token, chat_id)
            return {"handled": True, "action": "analytics"}

        elif command in ("/market", "/niches"):
            await cls._send_market_report(db, bot_token, chat_id)
            return {"handled": True, "action": "market"}

        elif command in ("/communities", "/candidates"):
            await cls._send_communities_report(db, bot_token, chat_id)
            return {"handled": True, "action": "communities"}

        elif command == "/promote":
            sub = command_arg.lower().replace("r/", "").strip()
            if not sub:
                await cls.send_telegram_raw(bot_token, chat_id, "⚠️ <b>Usage:</b> <code>/promote &lt;subreddit&gt;</code> (e.g. <code>/promote nocode</code>)")
                return {"handled": True, "action": "promote_missing"}
            await cls._promote_community(db, bot_token, chat_id, sub)
            return {"handled": True, "action": "promote"}

        elif command == "/sources":
            await cls._send_sources_report(db, bot_token, chat_id)
            return {"handled": True, "action": "sources"}

        elif command == "/reset_cursor":
            await cls._reset_source_cursor(db, bot_token, chat_id, command_arg)
            return {"handled": True, "action": "reset_cursor"}

        elif command == "/pipeline":
            await cls._send_pipeline_report(db, bot_token, chat_id)
            return {"handled": True, "action": "pipeline"}

        elif command == "/outbox":
            await cls._send_outbox_report(db, bot_token, chat_id)
            return {"handled": True, "action": "outbox"}

        elif command == "/retry_outbox":
            await cls._retry_outbox(db, bot_token, chat_id)
            return {"handled": True, "action": "retry_outbox"}

        elif command == "/services":
            await cls._send_services_report(db, bot_token, chat_id)
            return {"handled": True, "action": "services"}

        elif command == "/stats":
            await cls._send_stats(db, bot_token, chat_id)
            return {"handled": True, "action": "stats"}

        elif command in ("/start", "/help"):
            await cls._send_help(bot_token, chat_id)
            return {"handled": True, "action": "help"}

        return {"handled": False}

    # -------------------------------------------------------------------------
    # Helper Subroutines
    # -------------------------------------------------------------------------
    @classmethod
    async def _send_leads_list(cls, db: AsyncSession, bot_token: str, chat_id: str, limit: int) -> None:
        stmt = (
            select(Lead, DiscoveredPost)
            .join(DiscoveredPost, Lead.post_id == DiscoveredPost.id)
            .order_by(desc(Lead.id))
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()

        if not rows:
            await cls.send_telegram_raw(bot_token, chat_id, "📭 <i>No qualified leads discovered yet. Send /scan to run an immediate scan!</i>")
            return

        lines = [f"📋 <b>Latest {len(rows)} Qualified Opportunities:</b>\n"]
        for lead, post in rows:
            score_badge = "🔥" if lead.priority == "high" else "⚡"
            source_tag = "HN" if post.source_type == "hacker_news" else ("Job" if post.source_type == "job_feed" else f"r/{post.subreddit}")
            pitch = (getattr(lead, "approach_pitch_type", None) or "fixed_price_mvp").replace("_", " ")
            title_trunc = post.title[:72] + "..." if len(post.title) > 75 else post.title

            lines.append(
                f"<b>#{lead.id}</b> {score_badge} <b>{lead.total_score}/100</b> [{source_tag}]\n"
                f"<b>{escape_html(title_trunc)}</b>\n"
                f"🎯 Pitch: <code>{pitch}</code> | Status: <code>{lead.status}</code>\n"
                f"👉 /lead_{lead.id} · /strategy_{lead.id} · /draft_{lead.id}\n"
            )

        lines.append("<i>Tap any /lead_ID link above to view full proposal and strategy.</i>")
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_lead_card(cls, db: AsyncSession, bot_token: str, chat_id: str, lead_id: int) -> None:
        stmt = (
            select(Lead, DiscoveredPost)
            .join(DiscoveredPost, Lead.post_id == DiscoveredPost.id)
            .where(Lead.id == lead_id)
        )
        row = (await db.execute(stmt)).first()
        if not row:
            await cls.send_telegram_raw(bot_token, chat_id, f"❌ <b>Lead #{lead_id} not found.</b> Send /leads to see recent items.")
            return

        lead, post = row
        opp_class = "💡 Class B (Emerging)" if lead.opportunity_class == "emerging" else "🔥 Class A (Direct)"
        source_tag = f"Hacker News ({post.subreddit})" if post.source_type == "hacker_news" else (f"Job Feed ({post.subreddit})" if post.source_type == "job_feed" else f"r/{post.subreddit}")
        author_tag = f"u/{post.author or 'anon'}" if post.source_type == "reddit" else f"@{post.author or 'anon'}"
        pitch = (getattr(lead, "approach_pitch_type", None) or "fixed_price_mvp").replace("_", " ")

        lines = [
            f"🎯 <b>Lead #{lead.id} — {opp_class}</b>\n",
            f"• <b>Score:</b> <b>{lead.total_score}/100</b> ({lead.priority.upper()} priority)",
            f"• <b>Source:</b> {escape_html(source_tag)} by {escape_html(author_tag)}",
            f"• <b>Budget Status:</b> {lead.budget_status or 'unstated'}",
            f"• <b>Recommended Pitch:</b> <code>{pitch}</code>",
            f"• <b>User Feedback:</b> {lead.user_feedback or 'unreviewed'}",
            f"• <b>Outcome Status:</b> {lead.outcome_status or 'pending'}\n",
            f"<b>Title:</b> {escape_html(post.title)}\n"
        ]

        if getattr(lead, "extracted_problem", None):
            lines.append(f"<b>Identified Problem:</b>\n<i>{escape_html(lead.extracted_problem)}</i>\n")
        if getattr(lead, "potential_solution", None):
            lines.append(f"<b>Suggested Solution:</b>\n<i>{escape_html(lead.potential_solution)}</i>\n")

        lines.extend([
            f"🔗 <a href=\"{escape_html(post.url)}\">Open Original Post</a>\n\n",
            "<b>Quick Commands:</b>\n",
            f"• /strategy_{lead.id} — View pricing & low-risk offer\n",
            f"• /draft_{lead.id} — View ready-to-copy client proposal\n",
            f"• <code>/feedback {lead.id} relevant</code>\n",
            f"• <code>/outcome {lead.id} won</code>"
        ])

        keyboard = cls.format_lead_keyboard(lead.id, post.url)
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines), reply_markup=keyboard)

    @classmethod
    async def _send_lead_strategy(cls, db: AsyncSession, bot_token: str, chat_id: str, lead_id: int) -> None:
        lead = (await db.execute(select(Lead).where(Lead.id == lead_id))).scalar_one_or_none()
        if not lead:
            await cls.send_telegram_raw(bot_token, chat_id, f"❌ <b>Lead #{lead_id} not found.</b>")
            return

        approach = lead.client_approach or (lead.score_explanation.get("client_approach") if isinstance(lead.score_explanation, dict) else None) or {}
        pitch_type = getattr(lead, "approach_pitch_type", None) or approach.get("pitch_type", "fixed_price_mvp")
        first_step = approach.get("first_step_offer") or approach.get("low_risk_first_step") or "Propose a discovery spike to de-risk delivery."
        rationale = approach.get("rationale") or approach.get("tactical_rationale") or "Direct engagement aligned with stated deliverables."
        pricing = approach.get("pricing_strategy") or "Quote with 50% upfront milestone deposit."
        warnings = approach.get("pitfalls_to_watch") or approach.get("scope_creep_warnings") or []
        tech = ", ".join(approach.get("technologies_involved", [])) or "General Stack"

        lines = [
            f"🎯 <b>Strategic Client Approach — Lead #{lead_id}</b>\n",
            f"• <b>Recommended Pitch Strategy:</b> <code>{pitch_type.replace('_', ' ')}</code>",
            f"• <b>Technologies:</b> <code>{escape_html(tech)}</code>\n",
            f"<b>💡 Tactical Rationale:</b>",
            f"<i>{escape_html(rationale)}</i>\n",
            f"<b>🚀 Low-Risk First-Step Offer:</b>",
            f"<i>{escape_html(first_step)}</i>\n",
            f"<b>💰 Pricing Strategy & Framing:</b>",
            f"<i>{escape_html(pricing)}</i>\n"
        ]

        if warnings:
            lines.append("<b>⚠️ Scope Creep Warnings & Red Flags:</b>")
            for w in warnings:
                lines.append(f"• <i>{escape_html(str(w))}</i>")
            lines.append("")

        lines.append(f"👉 Tap /draft_{lead_id} to view the ready-to-copy client outreach message.")
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_lead_draft(cls, db: AsyncSession, bot_token: str, chat_id: str, lead_id: int) -> None:
        stmt = select(GeneratedMessage).where(GeneratedMessage.lead_id == lead_id).order_by(desc(GeneratedMessage.id)).limit(1)
        msg = (await db.execute(stmt)).scalar_one_or_none()
        if not msg:
            await cls.send_telegram_raw(bot_token, chat_id, f"<i>No outreach draft generated yet for Lead #{lead_id}. Check back in a moment.</i>")
            return

        draft_text = msg.user_edited_dm if msg.is_edited else msg.reddit_dm_draft
        model = (msg.model_used or "OpenRouter").split("/")[-1]

        lines = [
            f"📝 <b>Client Outreach Proposal — Lead #{lead_id}</b>",
            f"<i>Model: {escape_html(model)} ({len(draft_text.split())} words)</i>\n",
            f"<code>{escape_html(draft_text)}</code>\n",
            "<i>Tip: Tap the text block above to copy the message in one click!</i>"
        ]
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_analytics(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        total = (await db.execute(select(func.count(Lead.id)))).scalar() or 0
        reviewed = (await db.execute(select(func.count(Lead.id)).where(and_(Lead.user_feedback.isnot(None), Lead.user_feedback != "unreviewed")))).scalar() or 0
        pursued = (await db.execute(select(func.count(Lead.id)).where(Lead.user_feedback == "pursued"))).scalar() or 0
        replied = (await db.execute(select(func.count(Lead.id)).where(Lead.outcome_status.in_(["replied", "discussion_started", "proposal_requested", "won"])))).scalar() or 0
        won = (await db.execute(select(func.count(Lead.id)).where(Lead.outcome_status == "won"))).scalar() or 0

        review_rate = f"{(reviewed / total * 100):.1f}" if total > 0 else "0.0"
        pursuit_rate = f"{(pursued / reviewed * 100):.1f}" if reviewed > 0 else "0.0"
        response_rate = f"{(replied / pursued * 100):.1f}" if pursued > 0 else "0.0"
        win_rate = f"{(won / pursued * 100):.1f}" if pursued > 0 else "0.0"

        top_pitch_stmt = (
            select(Lead.approach_pitch_type, func.count(Lead.id).label("cnt"))
            .where(Lead.approach_pitch_type.isnot(None))
            .group_by(Lead.approach_pitch_type)
            .order_by(desc("cnt"))
            .limit(1)
        )
        top_pitch_row = (await db.execute(top_pitch_stmt)).first()
        top_pitch = (top_pitch_row[0] if top_pitch_row else "fixed_price_mvp").replace("_", " ")

        lines = [
            "📈 <b>Lead Intelligence & Outcome Analytics</b>\n",
            "<b>Funnel Telemetry:</b>",
            f"• Discovered Leads: <b>{total}</b>",
            f"• Human Reviewed: <b>{reviewed}</b> ({review_rate}%)",
            f"• Actively Pursued: <b>{pursued}</b> ({pursuit_rate}%)",
            f"• Client Replied: <b>{replied}</b> ({response_rate}%)",
            f"• Deals Won: <b>{won}</b> 🎉 (Win Rate: {win_rate}%)\n",
            f"<b>Top Strategic Pitch:</b> <code>{top_pitch}</code>\n",
            "<i>Send /leads to view active qualified opportunities.</i>"
        ]
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_market_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        run = (await db.execute(select(MarketResearchRun).order_by(desc(MarketResearchRun.id)).limit(1))).scalar_one_or_none()
        if not run:
            await cls.send_telegram_raw(bot_token, chat_id, "📊 <i>No market research runs recorded yet.</i>")
            return

        niches = (await db.execute(
            select(MarketNiche).where(MarketNiche.run_id == run.id).order_by(desc(MarketNiche.overall_score)).limit(5)
        )).scalars().all()

        lines = [
            "📊 <b>Market Niche Intelligence</b>",
            f"<i>Run Date: {run.run_date or 'Recent'} ({len(niches)} top ranked niches)</i>\n"
        ]
        for idx, n in enumerate(niches):
            lines.append(
                f"<b>#{idx + 1} {escape_html(n.niche_name)}</b> ({escape_html(n.target_customer)})\n"
                f"• Opportunity: <b>{n.overall_score}/100</b> | Demand: {n.demand_score}/100 | Supply: {n.supply_score}/100\n"
                f"• Pricing: <b>{escape_html(n.starter_price_estimate or '$250 - $750')}</b>\n"
                f"• Deliverable: <i>{escape_html(n.suggested_package or 'Custom deliverable package')}</i>\n"
            )
        lines.append("<i>Send /communities to see empirical yield from candidate subreddits.</i>")
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_communities_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        candidates = (await db.execute(
            select(CandidateCommunity).order_by(desc(CandidateCommunity.yield_per_100)).limit(6)
        )).scalars().all()

        budget_used = (await db.execute(select(func.coalesce(func.sum(CandidateCommunity.exploration_cost_units), 0)))).scalar() or 0

        lines = [
            "🌐 <b>Community Discovery & Candidate Yield</b>",
            f"Exploration Budget: <b>{budget_used} / 500 trial posts</b>\n"
        ]
        if not candidates:
            lines.append("<i>No candidate communities trialed yet.</i>")
        else:
            for c in candidates:
                sub_clean = c.subreddit.replace("r/", "")
                status_badge = "✅ Promoted" if c.status == "promoted" else ("🧪 Trialing" if c.status == "trialing" else "Candidate")
                lines.append(
                    f"• <b>r/{escape_html(sub_clean)}</b> — <b>{c.yield_per_100} leads/100</b> [{status_badge}]\n"
                    f"  ↳ <i>{escape_html(c.discovery_rationale or 'Demand signal observed')}</i>\n"
                    f"  ↳ Promote: /promote_{sub_clean}\n"
                )

        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _promote_community(cls, db: AsyncSession, bot_token: str, chat_id: str, subreddit: str) -> None:
        sub_clean = subreddit.lower().replace("r/", "").strip()
        from app.services.community_trial_service import CommunityTrialService
        await CommunityTrialService.promote_candidate_to_target_subreddits(db, 1, sub_clean)
        await cls.send_telegram_raw(
            bot_token,
            chat_id,
            f"🚀 <b>Promoted r/{escape_html(sub_clean)} to Active Target Communities!</b>\n\n"
            f"The scanner will now monitor <b>r/{escape_html(sub_clean)}</b> automatically."
        )

    @classmethod
    async def _send_sources_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        states = (await db.execute(select(SourceScanState))).scalars().all()
        lines = ["📡 <b>Multi-Source Ingestion Telemetry</b>\n"]
        if not states:
            lines.append("<i>No source scan state records found.</i>")
        else:
            for s in states:
                is_healthy = s.health_status == "healthy" and not s.last_error
                emoji = "🟢" if is_healthy else "🟡"
                lines.extend([
                    f"{emoji} <b>{escape_html(s.source_name)}</b> [{s.health_status or 'active'}]",
                    f"• Posts Examined: <b>{s.posts_examined_count or 0}</b>",
                    f"• Last Scan: {s.last_successful_scan_at or 'Never'}",
                    f"• Stale Responses: {s.stale_response_count or 0}"
                ])
                if s.last_error:
                    lines.append(f"• <i>Last issue: {escape_html(str(s.last_error)[:80])}</i>")
                lines.append("")

        lines.append("<i>Send /reset_cursor to force a fresh ingestion window.</i>")
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _reset_source_cursor(cls, db: AsyncSession, bot_token: str, chat_id: str, source_name: Optional[str] = None) -> None:
        target = source_name.strip() if source_name else None
        if target:
            stmt = select(SourceScanState).where(SourceScanState.source_name == target)
            states = (await db.execute(stmt)).scalars().all()
        else:
            states = (await db.execute(select(SourceScanState))).scalars().all()

        for s in states:
            s.last_post_cursor = None
            s.stale_response_count = 0
            s.health_status = "healthy"
            s.last_error = None
        await db.commit()

        name_str = f"<code>{escape_html(target)}</code>" if target else "all sources"
        await cls.send_telegram_raw(bot_token, chat_id, f"🔄 <b>Cursor Reset:</b> Ingestion cursor cleared for {name_str}.")

    @classmethod
    async def _send_pipeline_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        stage_counts = (await db.execute(select(PipelineStageLog.stage, func.count(PipelineStageLog.id)).group_by(PipelineStageLog.stage))).all()
        top_reasons = (await db.execute(
            select(PipelineStageLog.reason_code, func.count(PipelineStageLog.id).label("cnt"))
            .where(PipelineStageLog.reason_code.isnot(None))
            .group_by(PipelineStageLog.reason_code)
            .order_by(desc("cnt"))
            .limit(5)
        )).all()

        lines = [
            "⚙️ <b>Pipeline Decision Observability</b>",
            "Specification: <code>scoring_rules.json (v1.0.0)</code>\n",
            "<b>Stage Funnel Counts:</b>"
        ]
        for stage, cnt in stage_counts:
            lines.append(f"• <b>{stage}:</b> {cnt} evaluations")

        lines.append("\n<b>Top Disqualification Reasons:</b>")
        for reason, cnt in top_reasons:
            lines.append(f"• <code>{reason}</code>: {cnt} posts discarded")

        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_outbox_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        counts = (await db.execute(select(NotificationOutbox.status, func.count(NotificationOutbox.id)).group_by(NotificationOutbox.status))).all()
        total = 0
        delivered = 0
        lines = ["📬 <b>Notification Outbox Delivery Status</b>\n"]
        for stat, cnt in counts:
            total += cnt
            if stat in ("sent", "delivered"):
                delivered += cnt
            lines.append(f"• <b>{stat}:</b> {cnt}")

        success_rate = f"{(delivered / total * 100):.1f}" if total > 0 else "100.0"
        lines.append(f"\n<b>Delivery Success Rate:</b> {success_rate}%")
        lines.append("\n<i>Send /retry_outbox to retry any pending or failed alerts.</i>")
        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _retry_outbox(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        from app.services.scheduler import scheduler
        stmt = select(NotificationOutbox).where(NotificationOutbox.status.in_(["failed", "failed_permanently", "retry_scheduled"]))
        items = (await db.execute(stmt)).scalars().all()
        for item in items:
            item.status = "pending"
            item.next_retry_at = datetime.now(timezone.utc)
        await db.commit()

        re_dispatched = await scheduler.process_notification_outbox(db)
        await cls.send_telegram_raw(
            bot_token,
            chat_id,
            f"📬 <b>Outbox Retried:</b> Re-queued failed alerts. Dispatched <b>{re_dispatched}</b> notifications to Telegram!"
        )

    @classmethod
    async def _send_services_report(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        services = (await db.execute(select(UserServiceProfile).where(UserServiceProfile.is_active == True))).scalars().all()
        rule = (await db.execute(select(UserKeywordRule).where(UserKeywordRule.user_id == 1))).scalar_one_or_none()

        lines = ["🛠️ <b>Active Service Profiles & Preferences</b>\n"]
        if not services:
            lines.append("<i>No active service profiles found.</i>\n")
        else:
            for s in services:
                problems_txt = ", ".join(s.problems_solved or []) if s.problems_solved else s.description
                engagement = ", ".join(s.preferred_engagement_types or []) if s.preferred_engagement_types else "Fixed / Hourly"
                lines.extend([
                    f"• <b>{escape_html(s.service_name)}</b> ({escape_html(s.category)})",
                    f"  ↳ Min Budget: ${s.min_budget or 0} | Level: {escape_html(s.experience_level or 'Senior')}",
                    f"  ↳ Engagement: <code>{escape_html(engagement)}</code>",
                    f"  ↳ Problems: <i>{escape_html(problems_txt[:70])}</i>\n"
                ])

        if rule:
            sources_txt = ", ".join(rule.enabled_sources or ["reddit"])
            subs_txt = ", ".join(rule.target_subreddits[:5]) if rule.target_subreddits else "Default"
            lines.append("<b>Global Scanner Preferences:</b>")
            lines.append(f"• Enabled Sources: <code>{sources_txt}</code>")
            lines.append(f"• Target Subreddits ({len(rule.target_subreddits or [])}): <code>{subs_txt}...</code>")
            lines.append(f"• Min Score Threshold: <b>{rule.min_intent_score}</b>")

        await cls.send_telegram_raw(bot_token, chat_id, "\n".join(lines))

    @classmethod
    async def _send_stats(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        total_leads = (await db.execute(select(func.count(Lead.id)))).scalar() or 0
        high_leads = (await db.execute(select(func.count(Lead.id)).where(Lead.priority == "high"))).scalar() or 0
        med_leads = (await db.execute(select(func.count(Lead.id)).where(Lead.priority == "medium"))).scalar() or 0
        delivered = (await db.execute(select(func.count(NotificationOutbox.id)).where(NotificationOutbox.status.in_(["sent", "delivered"])))).scalar() or 0
        scan_state = (await db.execute(select(SourceScanState).where(SourceScanState.source_name == "reddit_feed"))).scalar_one_or_none()
        posts_analyzed = scan_state.posts_examined_count if scan_state else 0
        last_scan = scan_state.last_successful_scan_at if scan_state else "Never"

        stats_msg = (
            f"📊 <b>Freelance Leads Finder — Stats</b>\n\n"
            f"• <b>Total Discovered Leads:</b> {total_leads}\n"
            f"• <b>High Priority Leads:</b> 🔥 {high_leads}\n"
            f"• <b>Medium Priority Leads:</b> ⚡ {med_leads}\n"
            f"• <b>Alerts Delivered to Telegram:</b> 📬 {delivered}\n"
            f"• <b>Total Posts Analyzed:</b> 📡 {posts_analyzed}\n"
            f"• <b>Last Scan:</b> {last_scan}\n\n"
            f"<i>Send /analytics for conversion funnels or /leads for recent opportunities.</i>"
        )
        await cls.send_telegram_raw(bot_token, chat_id, stats_msg)

    @classmethod
    async def _send_health(cls, db: AsyncSession, bot_token: str, chat_id: str) -> None:
        scan_state = (await db.execute(select(SourceScanState).where(SourceScanState.source_name == "reddit_feed"))).scalar_one_or_none()
        recent_runs = (await db.execute(
            select(ScheduledJobRun).where(ScheduledJobRun.job_name == "reddit_feed_scan").order_by(desc(ScheduledJobRun.id)).limit(10)
        )).scalars().all()

        total_leads = (await db.execute(select(func.count(Lead.id)))).scalar() or 0
        delivered = (await db.execute(select(func.count(NotificationOutbox.id)).where(NotificationOutbox.status.in_(["sent", "delivered"])))).scalar() or 0
        services_cnt = (await db.execute(select(func.count(UserServiceProfile.id)).where(UserServiceProfile.is_active == True))).scalar() or 0

        runs_text = []
        for r in recent_runs:
            status_icon = "✅" if r.status == "completed" else "⚠️"
            runs_text.append(f"• {r.started_at.strftime('%H:%M')} — {r.items_processed or 0} posts [{status_icon} {r.status}]")

        health_msg = (
            f"🩺 <b>Freelance Leads Finder — Health Diagnostics</b>\n\n"
            f"• <b>Reddit Source:</b> {'🟢 Operational' if (scan_state and not scan_state.last_error) else '🟡 Warning/Degraded'}\n"
            f"• <b>Telegram Alerts:</b> 🟢 Connected ({delivered} delivered)\n"
            f"• <b>Total Active Services:</b> {services_cnt}\n"
            f"• <b>Total Discovered Leads:</b> {total_leads}\n\n"
            f"<b>Recent Scan Cycles:</b>\n" + ("\n".join(runs_text) if runs_text else "<i>No recent scan runs recorded.</i>")
        )
        await cls.send_telegram_raw(bot_token, chat_id, health_msg)

    @classmethod
    async def _send_help(cls, bot_token: str, chat_id: str) -> None:
        msg = (
            "🤖 <b>Freelance Leads Finder Bot — Commands Guide</b>\n\n"
            "<b>⚡ Discovery & Live Control</b>\n"
            "• /scan — Trigger an immediate live scan across all sources\n"
            "• /health — Check bot health, external APIs & recent scan runs\n"
            "• /sources — View multi-source status (Reddit, HN, Job Feed)\n"
            "• /reset_cursor — Reset stuck scan cursors to pull fresh posts\n\n"
            "<b>📋 Leads & Client Strategy</b>\n"
            "• /leads [limit] — View latest qualified freelance opportunities\n"
            "• /lead &lt;id&gt; — View full details & strategy for a specific lead\n"
            "• /strategy &lt;id&gt; — View low-risk first offer & pricing tactics\n"
            "• /draft &lt;id&gt; — View ready-to-copy client outreach message\n\n"
            "<b>🏷️ Lead Feedback & Outcomes</b>\n"
            "• <code>/feedback &lt;id&gt; &lt;relevant|not_relevant|pursued&gt;</code>\n"
            "• <code>/outcome &lt;id&gt; &lt;replied|won|lost...&gt;</code>\n\n"
            "<b>📊 Market & Intelligence</b>\n"
            "• /analytics — Full-funnel conversion rates & win rates\n"
            "• /market — Daily market research niches & pricing gaps\n"
            "• /communities — Candidate subreddits & yield rankings\n"
            "• /promote &lt;sub&gt; — Promote a candidate subreddit to scanner\n\n"
            "<b>⚙️ Observability & Settings</b>\n"
            "• /stats — Quick count of discovered leads & priorities\n"
            "• /pipeline — Decision funnel & top rejection reasons\n"
            "• /outbox — Notification queue delivery status\n"
            "• /retry_outbox — 1-Click retry all failed notifications\n"
            "• /services — View active service profiles & preferences\n"
            "• /help — Show this commands menu\n\n"
            "<i>Tip: In any lead alert or list, tap /lead_ID to inspect that opportunity!</i>"
        )
        await cls.send_telegram_raw(bot_token, chat_id, msg)

