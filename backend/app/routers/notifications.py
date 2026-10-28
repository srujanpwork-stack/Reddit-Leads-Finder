from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func, desc
from app.database import get_db
from app.models.user import User
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.notification import NotificationOutbox
from app.schemas.pipeline import NotificationOutboxOut, OutboxStatsOut
from app.services.scheduler import scheduler
from app.routers.auth import get_current_user

router = APIRouter(prefix="/notifications", tags=["Notification Outbox & Delivery Observability"])


@router.get("/outbox", response_model=List[NotificationOutboxOut])
async def list_outbox_queue(
    status_filter: Optional[str] = Query(None, alias="status"),
    channel: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns observable notification outbox delivery queue items with lifecycle status.
    """
    stmt = select(NotificationOutbox).where(NotificationOutbox.user_id == current_user.id)
    if status_filter and status_filter != "all":
        stmt = stmt.where(NotificationOutbox.status == status_filter)
    if channel and channel != "all":
        stmt = stmt.where(NotificationOutbox.channel == channel)

    stmt = stmt.order_by(desc(NotificationOutbox.created_at)).offset(offset).limit(limit)
    items = (await db.execute(stmt)).scalars().all()

    out = []
    for item in items:
        lead_title = None
        if item.lead_id:
            lead_stmt = select(Lead).where(Lead.id == item.lead_id)
            lead = (await db.execute(lead_stmt)).scalar_one_or_none()
            if lead and lead.post_id:
                post_stmt = select(DiscoveredPost).where(DiscoveredPost.id == lead.post_id)
                post = (await db.execute(post_stmt)).scalar_one_or_none()
                if post:
                    lead_title = post.title

        item_dict = {c.name: getattr(item, c.name) for c in item.__table__.columns}
        item_dict["lead_title"] = lead_title
        out.append(NotificationOutboxOut(**item_dict))

    return out


@router.get("/outbox/stats", response_model=OutboxStatsOut)
async def get_outbox_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Computes outbox delivery statistics: success rate, pending, retrying, and failure rates.
    """
    stmt = select(
        NotificationOutbox.status,
        func.count(NotificationOutbox.id),
        func.avg(NotificationOutbox.retry_count)
    ).where(NotificationOutbox.user_id == current_user.id).group_by(NotificationOutbox.status)
    rows = (await db.execute(stmt)).all()

    counts = {
        "pending": 0,
        "sending": 0,
        "delivered": 0,
        "retry_scheduled": 0,
        "failed_permanently": 0,
        "discarded": 0
    }
    total_count = 0
    total_retries = 0.0

    for status_val, count, avg_retries in rows:
        total_count += count
        if status_val in ("sent", "delivered"):
            counts["delivered"] += count
        elif status_val in ("failed", "failed_permanently"):
            counts["failed_permanently"] += count
        elif status_val in ("pending", "sending", "retry_scheduled", "discarded"):
            counts[status_val] = count
        if avg_retries:
            total_retries += (float(avg_retries) * count)

    delivered_count = counts["delivered"]
    success_rate = round((delivered_count / total_count * 100), 1) if total_count > 0 else 100.0
    avg_retry = round(total_retries / total_count, 2) if total_count > 0 else 0.0

    return OutboxStatsOut(
        total_count=total_count,
        pending_count=counts["pending"],
        sending_count=counts["sending"],
        delivered_count=delivered_count,
        retry_scheduled_count=counts["retry_scheduled"],
        failed_permanently_count=counts["failed_permanently"],
        discarded_count=counts["discarded"],
        delivery_success_rate=success_rate,
        average_retries=avg_retry
    )


@router.post("/outbox/{outbox_id}/retry", response_model=NotificationOutboxOut)
async def retry_outbox_item(
    outbox_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    1-Click manual retry for a scheduled or failed outbox notification.
    """
    stmt = select(NotificationOutbox).where(
        and_(NotificationOutbox.id == outbox_id, NotificationOutbox.user_id == current_user.id)
    )
    item = (await db.execute(stmt)).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Outbox item not found")

    now = datetime.now(timezone.utc)
    item.status = "pending"
    item.next_retry_at = now
    item.error_message = None
    if not isinstance(item.status_history, list):
        item.status_history = []
    item.status_history.append({
        "status": "pending",
        "action": "manual_retry",
        "timestamp": now.isoformat()
    })
    await db.commit()
    await db.refresh(item)

    # Immediately try dispatching
    await scheduler.process_notification_outbox(db)
    await db.refresh(item)

    item_dict = {c.name: getattr(item, c.name) for c in item.__table__.columns}
    item_dict["lead_title"] = None
    if item.lead_id:
        lead_stmt = select(Lead).where(Lead.id == item.lead_id)
        lead = (await db.execute(lead_stmt)).scalar_one_or_none()
        if lead and lead.post_id:
            post_stmt = select(DiscoveredPost).where(DiscoveredPost.id == lead.post_id)
            post = (await db.execute(post_stmt)).scalar_one_or_none()
            if post:
                item_dict["lead_title"] = post.title

    return NotificationOutboxOut(**item_dict)
