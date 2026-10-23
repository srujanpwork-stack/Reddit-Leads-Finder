import html
import logging
from datetime import datetime, timezone, time as dt_time
from typing import Optional, Dict, Any, Tuple
import httpx
from app.models.notification import TelegramConfig, NotificationOutbox
from app.models.lead import Lead
from app.models.post import DiscoveredPost
from app.models.service import UserServiceProfile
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
        priority_emoji = "🔥" if lead.priority == "high" else "⚡"
        service_name = escape_html(service.service_name if service else "General Freelance")
        subreddit = escape_html(post.subreddit)
        score = lead.total_score
        
        # Calculate human age
        created_dt = post.post_created_at if post.post_created_at.tzinfo else post.post_created_at.replace(tzinfo=timezone.utc)
        age_minutes = int(max(0, (datetime.now(timezone.utc) - created_dt).total_seconds() / 60))
        age_str = f"{age_minutes}m ago" if age_minutes < 60 else f"{age_minutes // 60}h {age_minutes % 60}m ago"

        why_matched = "Explicit client request, relevant service match, and high buying intent."
        if lead.score_explanation and "evidence_quotes" in lead.score_explanation:
            quotes = lead.score_explanation["evidence_quotes"]
            if quotes:
                why_matched = quotes[0]

        msg_parts = [
            f"<b>{priority_emoji} New Freelance Lead — {lead.priority.upper()} PRIORITY</b>\n",
            f"<b>Service:</b> {service_name}",
            f"<b>Subreddit:</b> r/{subreddit}",
            f"<b>Posted:</b> {age_str}",
            f"<b>Lead Score:</b> {score}/100\n",
            f"<b>Post:</b> {escape_html(post.title)}\n",
            f"<b>Why it matched:</b> {escape_html(why_matched)}\n",
            f"<b>Original Post:</b> <a href=\"{escape_html(post.url)}\">View on Reddit</a>"
        ]

        # Add suggested DM draft if enabled
        if include_draft and lead.generated_messages:
            latest_msg = lead.generated_messages[0]
            dm_text = latest_msg.user_edited_dm if latest_msg.is_edited else latest_msg.reddit_dm_draft
            # Truncate if draft is excessively long for Telegram
            if len(dm_text) > 600:
                dm_text = dm_text[:590] + "..."
            msg_parts.append(f"\n<b>Suggested DM:</b>\n<i>\"{escape_html(dm_text)}\"</i>")

        dashboard_url = f"{web_base_url}/leads/{lead.id}"
        msg_parts.append(f"\n<b>Dashboard:</b> <a href=\"{dashboard_url}\">Open Lead Details</a>")

        return "\n".join(msg_parts)

    @classmethod
    async def send_telegram_raw(
        cls,
        bot_token: str,
        chat_id: str,
        text: str
    ) -> Tuple[bool, Optional[str]]:
        """Sends raw text via Telegram Bot API with error handling."""
        if not bot_token or not chat_id:
            return False, "Missing bot token or chat ID"

        url = f"{cls.API_BASE}/bot{bot_token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": "HTML",
            "disable_web_page_preview": True
        }

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(url, json=payload)
                if res.status_code == 200:
                    return True, None
                else:
                    return False, f"Telegram API error ({res.status_code}): {res.text[:200]}"
        except Exception as e:
            return False, f"Network error sending Telegram message: {str(e)}"

    @classmethod
    async def send_test_message(cls, bot_token: str, chat_id: str) -> Tuple[bool, str]:
        """Validates Telegram credentials by sending an immediate test ping."""
        test_msg = (
            "🚀 <b>Reddit Freelance Lead Finder</b>\n\n"
            "Telegram notification test successful! Your bot is correctly connected and will receive "
            "alerts for high-priority leads matching your service profiles."
        )
        success, err = await cls.send_telegram_raw(bot_token, chat_id, test_msg)
        if success:
            return True, "Test message delivered successfully to Telegram!"
        return False, err or "Failed to deliver test message"
