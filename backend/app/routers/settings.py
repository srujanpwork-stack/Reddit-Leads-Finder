from typing import Dict, Any, List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.ai import AIProviderConfig
from app.models.notification import TelegramConfig
from app.models.audit import SourceScanState
from app.schemas.settings import (
    RedditSettingsUpdate,
    RedditSettingsOut,
    AIProviderSettingsUpdate,
    AIProviderSettingsOut,
    TelegramSettingsUpdate,
    TelegramSettingsOut,
    SubredditEvaluationRequest,
    SubredditEvaluationResponse
)
from app.routers.auth import get_current_user
from app.security import encrypt_secret, decrypt_secret, mask_secret
from app.config import settings
from app.services.reddit_client import reddit_client
from app.services.ai.openrouter import OpenRouterProvider, POPULAR_MODELS
from app.services.ai.antigravity import AntigravityOAuthProvider
from app.services.ai.typesafe_jev import TypeSafeJevClient, typesafe_jev
from app.services.telegram_service import TelegramService

router = APIRouter(prefix="/settings", tags=["Application & Integration Settings"])


# 1. Reddit Settings
@router.get("/reddit", response_model=RedditSettingsOut)
async def get_reddit_settings(db: AsyncSession = Depends(get_db)):
    """Returns current Reddit API connection status and scanner metrics."""
    stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db.execute(stmt)).scalar_one_or_none()

    return RedditSettingsOut(
        client_id_configured=bool(settings.REDDIT_CLIENT_ID),
        user_agent=settings.REDDIT_USER_AGENT,
        demo_mode=settings.REDDIT_DEMO_MODE or not bool(settings.REDDIT_CLIENT_ID),
        scan_interval_minutes=settings.SCAN_INTERVAL_MINUTES,
        health_status=scan_state.health_status if scan_state else "healthy",
        last_successful_scan_at=scan_state.last_successful_scan_at if scan_state else None,
        next_scheduled_scan_at=scan_state.next_scheduled_scan_at if scan_state else None,
        posts_examined_count=scan_state.posts_examined_count if scan_state else 0,
        rate_limit_remaining=scan_state.rate_limit_remaining if scan_state else 100,
        last_error=scan_state.last_error if scan_state else None
    )


@router.put("/reddit", response_model=RedditSettingsOut)
async def update_reddit_settings(
    req: RedditSettingsUpdate,
    db: AsyncSession = Depends(get_db)
):
    """Updates runtime Reddit credentials and polling settings."""
    if req.client_id is not None:
        settings.REDDIT_CLIENT_ID = req.client_id.strip()
        reddit_client.client_id = req.client_id.strip()
    if req.client_secret is not None:
        settings.REDDIT_CLIENT_SECRET = req.client_secret.strip()
        reddit_client.client_secret = req.client_secret.strip()
    if req.user_agent is not None:
        settings.REDDIT_USER_AGENT = req.user_agent.strip()
        reddit_client.user_agent = req.user_agent.strip()
    if req.demo_mode is not None:
        settings.REDDIT_DEMO_MODE = req.demo_mode
        reddit_client.demo_mode = req.demo_mode
    if req.scan_interval_minutes is not None:
        settings.SCAN_INTERVAL_MINUTES = max(1, req.scan_interval_minutes)

    # Re-evaluate client status
    reddit_client.demo_mode = settings.REDDIT_DEMO_MODE or not bool(reddit_client.client_id and reddit_client.client_secret)
    return await get_reddit_settings(db)


# 2. AI Provider Settings
@router.get("/ai", response_model=AIProviderSettingsOut)
async def get_ai_settings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns user's AI provider configuration with masked credentials and Antigravity status."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    
    raw_key = ""
    if ai_cfg and ai_cfg.api_key_encrypted:
        raw_key = decrypt_secret(ai_cfg.api_key_encrypted)
    elif settings.OPENROUTER_API_KEY:
        raw_key = settings.OPENROUTER_API_KEY

    provider_status = "unconfigured"
    if raw_key:
        provider_status = "configured"

    antigravity_adapter = AntigravityOAuthProvider()
    antigravity_status = await antigravity_adapter.health_check()

    raw_jev_key = ""
    if ai_cfg and ai_cfg.typesafe_api_key_encrypted:
        raw_jev_key = decrypt_secret(ai_cfg.typesafe_api_key_encrypted)
    elif settings.TYPESAFE_API_KEY:
        raw_jev_key = settings.TYPESAFE_API_KEY

    typesafe_status = "live_configured" if raw_jev_key else "calibrated_simulation"
    typesafe_live = bool(raw_jev_key)

    return AIProviderSettingsOut(
        provider_type=ai_cfg.provider_type if ai_cfg else "openrouter",
        api_key_masked=mask_secret(raw_key),
        selected_model_classification=ai_cfg.selected_model_classification if ai_cfg else settings.DEFAULT_MODEL_CLASSIFICATION,
        selected_model_proposal=ai_cfg.selected_model_proposal if ai_cfg else settings.DEFAULT_MODEL_PROPOSAL,
        daily_token_limit=ai_cfg.daily_token_limit if ai_cfg else 250000,
        daily_spend_limit=ai_cfg.daily_spend_limit if ai_cfg else 10.0,
        is_active=ai_cfg.is_active if ai_cfg else True,
        status=provider_status,
        antigravity_status=antigravity_status,
        typesafe_api_key_masked=mask_secret(raw_jev_key),
        use_jev_filtering=ai_cfg.use_jev_filtering if (ai_cfg and ai_cfg.use_jev_filtering is not None) else True,
        jev_model=ai_cfg.jev_model if (ai_cfg and ai_cfg.jev_model) else (settings.JEV_MODEL or "jev-latest"),
        typesafe_status=typesafe_status,
        typesafe_live=typesafe_live
    )


@router.put("/ai", response_model=AIProviderSettingsOut)
async def update_ai_settings(
    req: AIProviderSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates AI provider keys and model preferences."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    if not ai_cfg:
        ai_cfg = AIProviderConfig(user_id=current_user.id)
        db.add(ai_cfg)

    if req.provider_type is not None:
        if req.provider_type == "antigravity":
            raise HTTPException(
                status_code=400,
                detail=AntigravityOAuthProvider.UNAVAILABLE_REASON
            )
        ai_cfg.provider_type = req.provider_type

    if req.api_key is not None:
        if req.api_key.strip():
            ai_cfg.api_key_encrypted = encrypt_secret(req.api_key.strip())
        else:
            ai_cfg.api_key_encrypted = None

    if req.selected_model_classification is not None:
        ai_cfg.selected_model_classification = req.selected_model_classification
    if req.selected_model_proposal is not None:
        ai_cfg.selected_model_proposal = req.selected_model_proposal
    if req.daily_token_limit is not None:
        ai_cfg.daily_token_limit = req.daily_token_limit
    if req.daily_spend_limit is not None:
        ai_cfg.daily_spend_limit = req.daily_spend_limit
    if req.is_active is not None:
        ai_cfg.is_active = req.is_active

    if req.typesafe_api_key is not None:
        if req.typesafe_api_key.strip():
            ai_cfg.typesafe_api_key_encrypted = encrypt_secret(req.typesafe_api_key.strip())
        else:
            ai_cfg.typesafe_api_key_encrypted = None

    if req.use_jev_filtering is not None:
        ai_cfg.use_jev_filtering = req.use_jev_filtering

    if req.jev_model is not None:
        ai_cfg.jev_model = req.jev_model.strip()

    db.add(ai_cfg)
    await db.commit()
    await db.refresh(ai_cfg)
    return await get_ai_settings(current_user, db)


@router.post("/ai/test")
async def test_ai_connection(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Tests the OpenRouter API key and validates model generation capability."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    
    raw_key = decrypt_secret(ai_cfg.api_key_encrypted) if (ai_cfg and ai_cfg.api_key_encrypted) else settings.OPENROUTER_API_KEY
    if not raw_key:
        raise HTTPException(status_code=400, detail="No OpenRouter API key configured to test.")

    provider = OpenRouterProvider(api_key=raw_key)
    health = await provider.health_check()
    if health.get("status") != "healthy":
        raise HTTPException(status_code=400, detail=health.get("message", "API Key validation failed."))

    return {"status": "success", "message": "OpenRouter API connection verified successfully!"}


@router.post("/ai/test-typesafe")
async def test_typesafe_connection(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Validates the TypeSafe AI Jev decision model API credentials or calibrated simulation."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    
    raw_jev_key = decrypt_secret(ai_cfg.typesafe_api_key_encrypted) if (ai_cfg and ai_cfg.typesafe_api_key_encrypted) else settings.TYPESAFE_API_KEY
    client = TypeSafeJevClient(api_key=raw_jev_key, model=ai_cfg.jev_model if ai_cfg else settings.JEV_MODEL)

    if not client.is_configured:
        return {
            "status": "simulation_active",
            "is_live": False,
            "message": "TypeSafe Jev running in calibrated non-autoregressive local simulation mode (zero hallucination, deterministic lead qualification)."
        }

    is_valid = await client.validate_credentials()
    if not is_valid:
        raise HTTPException(
            status_code=400,
            detail="TypeSafe AI API key validation failed against /v1/systemone. Please check your credentials or base URL."
        )

    return {
        "status": "success",
        "is_live": True,
        "message": f"TypeSafe AI Jev System One decision model ({client.model}) connected and active!"
    }


@router.post("/ai/evaluate-subreddit", response_model=SubredditEvaluationResponse)
async def evaluate_subreddit(
    req: SubredditEvaluationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Evaluates subreddit suitability using TypeSafe Jev criteria."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    raw_jev_key = decrypt_secret(ai_cfg.typesafe_api_key_encrypted) if (ai_cfg and ai_cfg.typesafe_api_key_encrypted) else settings.TYPESAFE_API_KEY
    client = TypeSafeJevClient(api_key=raw_jev_key, model=ai_cfg.jev_model if ai_cfg else settings.JEV_MODEL)

    res = await client.evaluate_subreddit_relevance(req.subreddit)
    return SubredditEvaluationResponse(**res)


@router.get("/ai/models")
async def list_available_models(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Fetches list of available models from OpenRouter."""
    stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(stmt)).scalar_one_or_none()
    raw_key = decrypt_secret(ai_cfg.api_key_encrypted) if (ai_cfg and ai_cfg.api_key_encrypted) else settings.OPENROUTER_API_KEY

    provider = OpenRouterProvider(api_key=raw_key)
    models = await provider.list_models()
    return models


# 3. Telegram Settings
@router.get("/telegram", response_model=TelegramSettingsOut)
async def get_telegram_settings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns Telegram notification configuration."""
    stmt = select(TelegramConfig).where(TelegramConfig.user_id == current_user.id)
    tg = (await db.execute(stmt)).scalar_one_or_none()
    if not tg:
        tg = TelegramConfig(user_id=current_user.id)
        db.add(tg)
        await db.commit()
        await db.refresh(tg)

    raw_token = decrypt_secret(tg.bot_token_encrypted) if tg.bot_token_encrypted else settings.TELEGRAM_BOT_TOKEN
    return TelegramSettingsOut(
        is_enabled=tg.is_enabled,
        bot_token_masked=mask_secret(raw_token),
        chat_id=tg.chat_id or settings.TELEGRAM_DEFAULT_CHAT_ID,
        min_lead_score=tg.min_lead_score,
        high_priority_only=tg.high_priority_only,
        priority_filter=getattr(tg, "priority_filter", None) or ("high" if tg.high_priority_only else "medium_high"),
        notify_direct_opportunities=getattr(tg, "notify_direct_opportunities", True) if getattr(tg, "notify_direct_opportunities", None) is not None else True,
        notify_emerging_opportunities=getattr(tg, "notify_emerging_opportunities", True) if getattr(tg, "notify_emerging_opportunities", None) is not None else True,
        min_direct_score=getattr(tg, "min_direct_score", 50) or 50,
        min_emerging_score=getattr(tg, "min_emerging_score", 55) or 55,
        include_ai_draft=tg.include_ai_draft,
        send_daily_market_report=tg.send_daily_market_report,
        quiet_hours_start=tg.quiet_hours_start,
        quiet_hours_end=tg.quiet_hours_end,
        cooldown_seconds=tg.cooldown_seconds,
        daily_limit=tg.daily_limit,
        last_sent_at=tg.last_sent_at
    )


@router.put("/telegram", response_model=TelegramSettingsOut)
async def update_telegram_settings(
    req: TelegramSettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates Telegram bot token and alerting rules."""
    stmt = select(TelegramConfig).where(TelegramConfig.user_id == current_user.id)
    tg = (await db.execute(stmt)).scalar_one_or_none()
    if not tg:
        tg = TelegramConfig(user_id=current_user.id)
        db.add(tg)

    if req.bot_token is not None:
        if req.bot_token.strip():
            tg.bot_token_encrypted = encrypt_secret(req.bot_token.strip())
        else:
            tg.bot_token_encrypted = None

    if req.chat_id is not None:
        tg.chat_id = req.chat_id.strip()
    if req.is_enabled is not None:
        tg.is_enabled = req.is_enabled
    if req.min_lead_score is not None:
        tg.min_lead_score = req.min_lead_score
    if req.priority_filter is not None:
        tg.priority_filter = req.priority_filter
        tg.high_priority_only = (req.priority_filter == "high")
    elif req.high_priority_only is not None:
        tg.high_priority_only = req.high_priority_only
        tg.priority_filter = "high" if req.high_priority_only else "medium_high"
    if req.notify_direct_opportunities is not None:
        tg.notify_direct_opportunities = req.notify_direct_opportunities
    if req.notify_emerging_opportunities is not None:
        tg.notify_emerging_opportunities = req.notify_emerging_opportunities
    if req.min_direct_score is not None:
        tg.min_direct_score = req.min_direct_score
    if req.min_emerging_score is not None:
        tg.min_emerging_score = req.min_emerging_score
    if req.include_ai_draft is not None:
        tg.include_ai_draft = req.include_ai_draft
    if req.send_daily_market_report is not None:
        tg.send_daily_market_report = req.send_daily_market_report
    if req.quiet_hours_start is not None:
        tg.quiet_hours_start = req.quiet_hours_start
    if req.quiet_hours_end is not None:
        tg.quiet_hours_end = req.quiet_hours_end
    if req.cooldown_seconds is not None:
        tg.cooldown_seconds = req.cooldown_seconds
    if req.daily_limit is not None:
        tg.daily_limit = req.daily_limit

    db.add(tg)
    await db.commit()
    await db.refresh(tg)

    raw_token = decrypt_secret(tg.bot_token_encrypted) if tg.bot_token_encrypted else settings.TELEGRAM_BOT_TOKEN
    if raw_token and tg.is_enabled:
        try:
            await TelegramService.register_bot_commands(raw_token)
        except Exception:
            pass

    return await get_telegram_settings(current_user, db)


@router.post("/telegram/test")
async def test_telegram_notification(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Sends a live test notification to verify Telegram Bot API configuration."""
    stmt = select(TelegramConfig).where(TelegramConfig.user_id == current_user.id)
    tg = (await db.execute(stmt)).scalar_one_or_none()

    raw_token = decrypt_secret(tg.bot_token_encrypted) if (tg and tg.bot_token_encrypted) else settings.TELEGRAM_BOT_TOKEN
    chat_id = tg.chat_id if (tg and tg.chat_id) else settings.TELEGRAM_DEFAULT_CHAT_ID

    if not raw_token or not chat_id:
        raise HTTPException(
            status_code=400,
            detail="Both Telegram Bot Token and Chat ID must be configured before testing."
        )

    success, msg = await TelegramService.send_test_message(raw_token, chat_id)
    if not success:
        raise HTTPException(status_code=400, detail=msg)

    return {"status": "success", "message": msg}
