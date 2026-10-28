from typing import Dict, Any
from fastapi import APIRouter, Depends, Request, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.notification import TelegramConfig
from app.services.telegram_service import TelegramService
from app.security import decrypt_secret
from app.config import settings

router = APIRouter(prefix="/telegram", tags=["Telegram Bot Webhook & Commands"])


@router.post("/webhook")
async def telegram_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """
    Receives and processes inbound updates from Telegram Bot API.
    Handles text commands (/health, /scan, /stats, /leads, /lead, /strategy, /draft,
    /feedback, /outcome, /analytics, /market, /communities, /promote, /sources,
    /reset_cursor, /pipeline, /outbox, /retry_outbox, /services, /help) and callback queries.
    """
    try:
        update = await request.json()
        result = await TelegramService.handle_webhook_update(db, update)
        return {"ok": True, "handled": result.get("handled", False), "action": result.get("action")}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@router.post("/setup-webhook")
async def setup_telegram_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """
    Configures webhook URL and registers bot commands with Telegram API.
    """
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()

    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram bot token is not configured in database or environment variables."
        )

    origin_url = str(request.base_url).rstrip("/")
    res = await TelegramService.setup_webhook(bot_token, origin_url)
    return res
