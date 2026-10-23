from datetime import datetime, timezone, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, and_
from app.database import get_db
from app.models.user import User
from app.models.lead import Lead
from app.models.post import DiscoveredPost
from app.models.audit import SourceScanState
from app.models.ai import AIUsageRecord
from app.models.notification import TelegramConfig, NotificationOutbox
from app.schemas.stats import DashboardStatsOut
from app.routers.auth import get_current_user
from app.config import settings

router = APIRouter(tags=["Health & Dashboard Stats"])


@router.get("/health")
async def health_check():
    """Basic service liveness check for Render / Docker orchestration."""
    return {
        "status": "healthy",
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "service": "Reddit Freelance Lead Finder API",
        "demo_mode": settings.REDDIT_DEMO_MODE or not bool(settings.REDDIT_CLIENT_ID)
    }


@router.get("/stats", response_model=DashboardStatsOut)
async def get_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Calculates top-level KPI metrics for the main dashboard overview."""
    # Lead breakdown for the user
    total_leads_q = select(func.count(Lead.id)).where(Lead.user_id == current_user.id)
    total_leads = (await db.execute(total_leads_q)).scalar() or 0

    high_priority_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.priority == "high")
    )
    high_priority = (await db.execute(high_priority_q)).scalar() or 0

    new_leads_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "new")
    )
    new_leads = (await db.execute(new_leads_q)).scalar() or 0

    saved_leads_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "saved")
    )
    saved_leads = (await db.execute(saved_leads_q)).scalar() or 0

    contacted_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "contacted")
    )
    contacted = (await db.execute(contacted_q)).scalar() or 0

    responded_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "responded")
    )
    responded = (await db.execute(responded_q)).scalar() or 0

    converted_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "converted")
    )
    converted = (await db.execute(converted_q)).scalar() or 0

    dismissed_q = select(func.count(Lead.id)).where(
        and_(Lead.user_id == current_user.id, Lead.status == "dismissed")
    )
    dismissed = (await db.execute(dismissed_q)).scalar() or 0

    # Scan health
    scan_state_q = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db.execute(scan_state_q)).scalar_one_or_none()

    # AI usage today
    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    ai_calls_q = select(func.count(AIUsageRecord.id), func.sum(AIUsageRecord.estimated_cost)).where(
        and_(AIUsageRecord.user_id == current_user.id, AIUsageRecord.created_at >= today_start)
    )
    ai_res = (await db.execute(ai_calls_q)).first()
    ai_calls_today = ai_res[0] or 0
    ai_cost_today = float(ai_res[1] or 0.0)

    # Notifications sent today
    notif_q = select(func.count(NotificationOutbox.id)).where(
        and_(
            NotificationOutbox.user_id == current_user.id,
            NotificationOutbox.status == "sent",
            NotificationOutbox.sent_at >= today_start
        )
    )
    notif_count = (await db.execute(notif_q)).scalar() or 0

    # Telegram status
    tg_q = select(TelegramConfig).where(TelegramConfig.user_id == current_user.id)
    tg = (await db.execute(tg_q)).scalar_one_or_none()
    tg_enabled = bool(tg and tg.is_enabled)

    return DashboardStatsOut(
        total_leads=total_leads,
        high_priority_leads=high_priority,
        new_leads=new_leads,
        saved_leads=saved_leads,
        contacted_leads=contacted,
        responded_leads=responded,
        converted_leads=converted,
        dismissed_leads=dismissed,
        last_successful_scan_at=scan_state.last_successful_scan_at if scan_state else None,
        next_scheduled_scan_at=scan_state.next_scheduled_scan_at if scan_state else None,
        scan_health_status=scan_state.health_status if scan_state else "healthy",
        demo_mode=settings.REDDIT_DEMO_MODE or not bool(settings.REDDIT_CLIENT_ID),
        posts_examined_today=scan_state.posts_examined_count if scan_state else 0,
        ai_calls_today=ai_calls_today,
        ai_cost_today_usd=round(ai_cost_today, 4),
        notifications_sent_today=notif_count,
        telegram_enabled=tg_enabled
    )
