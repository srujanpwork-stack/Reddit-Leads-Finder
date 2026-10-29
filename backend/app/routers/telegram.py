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


@router.post("/sync-commands")
async def sync_telegram_commands(
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """
    Syncs and registers all 19 bot commands directly with Telegram API via setMyCommands.
    """
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()

    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram bot token is not configured in database or environment variables."
        )

    res = await TelegramService.register_bot_commands(bot_token)
    return res


@router.get("/status")
async def get_telegram_status(
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """
    Returns current Telegram connection, bot commands status, and webhook metadata.
    """
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()

    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    chat_id = tg_cfg.chat_id if tg_cfg else settings.TELEGRAM_DEFAULT_CHAT_ID

    return {
        "is_configured": bool(bot_token and chat_id),
        "is_enabled": bool(tg_cfg and tg_cfg.is_enabled),
        "has_bot_token": bool(bot_token),
        "has_chat_id": bool(chat_id),
        "chat_id": chat_id or "",
        "commands_count": len(TelegramService.DEFAULT_BOT_COMMANDS),
        "commands": TelegramService.DEFAULT_BOT_COMMANDS
    }


@router.post("/setup-webhook")
async def setup_telegram_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """
    Configures webhook URL and registers bot commands with Telegram API.
    Accepts optional custom 'webhook_url' in request JSON body.
    """
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()

    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Telegram bot token is not configured in database or environment variables."
        )

    custom_url = None
    try:
        body = await request.json()
        if isinstance(body, dict) and body.get("webhook_url"):
            custom_url = str(body["webhook_url"]).strip()
    except Exception:
        pass

    origin_url = str(request.base_url).rstrip("/")
    res = await TelegramService.setup_webhook(bot_token, origin_url, custom_webhook_url=custom_url)
    return res


@router.get("/webhook-info")
async def get_telegram_webhook_info(
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """Returns current webhook registration, pending update count, and last delivery errors from Telegram."""
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()
    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(status_code=400, detail="Telegram bot token not configured.")
    return await TelegramService.get_webhook_info(bot_token)


@router.post("/delete-webhook")
async def delete_telegram_webhook(
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """Deletes webhook registration from Telegram so long-polling works in local dev."""
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()
    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(status_code=400, detail="Telegram bot token not configured.")
    return await TelegramService.delete_webhook(bot_token)


@router.post("/poll-now")
async def poll_telegram_now(
    db: AsyncSession = Depends(get_db)
) -> Dict[str, Any]:
    """Triggers an immediate poll of Telegram getUpdates for pending incoming commands."""
    stmt = select(TelegramConfig).limit(1)
    tg_cfg = (await db.execute(stmt)).scalar_one_or_none()
    bot_token = decrypt_secret(tg_cfg.bot_token_encrypted) if (tg_cfg and tg_cfg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    if not bot_token:
        raise HTTPException(status_code=400, detail="Telegram bot token not configured.")
    count = await TelegramService.poll_telegram_updates(db, bot_token)
    return {"ok": True, "processed_updates": count}
