from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.audit import SourceScanState
from app.schemas.stats import ScanHealthOut
from app.services.scheduler import scheduler
from app.config import settings

router = APIRouter(prefix="/discovery", tags=["Lead Discovery & Scanner Engine"])


@router.get("/status", response_model=ScanHealthOut)
async def get_discovery_status(db: AsyncSession = Depends(get_db)):
    """Returns current scanner health, rate limit metrics, and last/next scan times."""
    stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db.execute(stmt)).scalar_one_or_none()

    return ScanHealthOut(
        source_name="reddit_feed",
        health_status=scan_state.health_status if scan_state else "healthy",
        last_successful_scan_at=scan_state.last_successful_scan_at if scan_state else None,
        next_scheduled_scan_at=scan_state.next_scheduled_scan_at if scan_state else None,
        posts_examined_count=scan_state.posts_examined_count if scan_state else 0,
        rate_limit_remaining=scan_state.rate_limit_remaining if scan_state else 100,
        last_error=scan_state.last_error if scan_state else None,
        demo_mode=settings.REDDIT_DEMO_MODE or not bool(settings.REDDIT_CLIENT_ID)
    )


@router.post("/scan-now")
async def trigger_scan_now(db: AsyncSession = Depends(get_db)):
    """Manually triggers an immediate incremental lead discovery cycle."""
    result = await scheduler.scan_and_qualify_leads(db)
    # Also trigger any queued notifications
    delivered = await scheduler.process_notification_outbox(db)
    result["notifications_delivered"] = delivered
    return result
