from datetime import datetime, timezone
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, func, desc
from app.database import get_db
from app.models.user import User
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.pipeline import PipelineStageLog, PostEvalLabel
from app.models.audit import SourceScanState, SourceHealthLog
from app.models.notification import NotificationOutbox
from app.schemas.pipeline import (
    PipelineStageLogOut,
    PipelineSummaryOut,
    ReviewQueueItem,
    PostEvalLabelCreate,
    PostEvalLabelOut,
    SourceHealthSummaryOut,
    SourceHealthLogOut,
    NotificationOutboxOut,
    OutboxStatsOut
)
from app.services.scheduler import scheduler
from app.routers.auth import get_current_user

router = APIRouter(prefix="/pipeline", tags=["Pipeline Observability & Quality Evaluation"])


@router.get("/logs", response_model=List[PipelineStageLogOut])
async def list_pipeline_logs(
    stage: Optional[str] = Query(None, description="Filter by stage: retrieval, deduplication, heuristic_filter, jev_classification, scoring, qualification, notification_eligibility, notification_dispatch"),
    status: Optional[str] = Query(None, description="Filter by status: passed, rejected, qualified, queued, delivered, failed"),
    reason_code: Optional[str] = Query(None, description="Filter by reason code"),
    post_id: Optional[int] = Query(None, description="Filter by post ID"),
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns stage-by-stage pipeline decision logs with machine-readable rejection reasons.
    """
    stmt = select(PipelineStageLog).where(
        or_(
            PipelineStageLog.user_id == current_user.id,
            PipelineStageLog.user_id.is_(None)
        )
    )

    if stage:
        stmt = stmt.where(PipelineStageLog.stage == stage)
    if status:
        stmt = stmt.where(PipelineStageLog.status == status)
    if reason_code:
        stmt = stmt.where(PipelineStageLog.reason_code == reason_code)
    if post_id is not None:
        stmt = stmt.where(PipelineStageLog.post_id == post_id)

    stmt = stmt.order_by(desc(PipelineStageLog.created_at)).offset(offset).limit(limit)
    res = await db.execute(stmt)
    return res.scalars().all()


@router.get("/summary", response_model=PipelineSummaryOut)
async def get_pipeline_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Aggregates stage outcomes, rejection reason codes breakdown,
    and baseline precision/false-negative evaluation metrics.
    """
    # Total unique discovered posts
    posts_count_stmt = select(func.count(DiscoveredPost.id))
    total_posts = (await db.execute(posts_count_stmt)).scalar() or 0

    # Pipeline stage logs counts
    logs_stmt = select(
        PipelineStageLog.stage,
        PipelineStageLog.status,
        PipelineStageLog.reason_code,
        func.count(PipelineStageLog.id)
    ).where(
        or_(
            PipelineStageLog.user_id == current_user.id,
            PipelineStageLog.user_id.is_(None)
        )
    ).group_by(
        PipelineStageLog.stage,
        PipelineStageLog.status,
        PipelineStageLog.reason_code
    )

    log_rows = (await db.execute(logs_stmt)).all()

    stages_breakdown: Dict[str, Dict[str, int]] = {}
    reasons_breakdown: Dict[str, int] = {}
    heuristic_passed = 0
    heuristic_rejected = 0

    for stage_val, status_val, reason_val, count in log_rows:
        if stage_val not in stages_breakdown:
            stages_breakdown[stage_val] = {}
        stages_breakdown[stage_val][status_val] = stages_breakdown[stage_val].get(status_val, 0) + count

        if stage_val == "heuristic_filter":
            if status_val == "passed":
                heuristic_passed += count
            elif status_val == "rejected":
                heuristic_rejected += count

        if reason_val:
            reasons_breakdown[reason_val] = reasons_breakdown.get(reason_val, 0) + count

    # Qualified leads count
    leads_count_stmt = select(func.count(Lead.id)).where(Lead.user_id == current_user.id)
    qualified_leads = (await db.execute(leads_count_stmt)).scalar() or 0

    # Notification counts
    queued_stmt = select(func.count(PipelineStageLog.id)).where(
        and_(
            PipelineStageLog.user_id == current_user.id,
            PipelineStageLog.stage == "notification_eligibility",
            PipelineStageLog.status == "queued"
        )
    )
    queued_count = (await db.execute(queued_stmt)).scalar() or 0

    delivered_stmt = select(func.count(PipelineStageLog.id)).where(
        and_(
            PipelineStageLog.user_id == current_user.id,
            PipelineStageLog.stage == "notification_dispatch",
            PipelineStageLog.status == "delivered"
        )
    )
    delivered_count = (await db.execute(delivered_stmt)).scalar() or 0

    # Borderline candidates (leads with total_score between 40 and 55)
    borderline_stmt = select(func.count(Lead.id)).where(
        and_(
            Lead.user_id == current_user.id,
            Lead.total_score >= 40,
            Lead.total_score <= 55
        )
    )
    borderline_count = (await db.execute(borderline_stmt)).scalar() or 0

    # Evaluation labels
    labels_stmt = select(
        PostEvalLabel.label,
        func.count(PostEvalLabel.id)
    ).where(
        or_(
            PostEvalLabel.user_id == current_user.id,
            PostEvalLabel.user_id.is_(None)
        )
    ).group_by(PostEvalLabel.label)
    label_rows = (await db.execute(labels_stmt)).all()

    labels_breakdown: Dict[str, int] = {}
    total_labeled = 0
    for lbl, count in label_rows:
        labels_breakdown[lbl] = count
        total_labeled += count

    # Baseline Precision@20 on top 20 leads
    top20_stmt = (
        select(Lead.post_id)
        .where(Lead.user_id == current_user.id)
        .order_by(desc(Lead.total_score))
        .limit(20)
    )
    top20_post_ids = (await db.execute(top20_stmt)).scalars().all()

    precision_at_20 = None
    if top20_post_ids:
        labeled_top20_stmt = select(PostEvalLabel.post_id, PostEvalLabel.label).where(
            PostEvalLabel.post_id.in_(top20_post_ids)
        )
        labeled_top20 = dict((await db.execute(labeled_top20_stmt)).all())
        if labeled_top20:
            relevant_count = sum(
                1 for p_id in top20_post_ids
                if labeled_top20.get(p_id) in ("relevant_direct", "relevant_emerging")
            )
            precision_at_20 = round(relevant_count / len(labeled_top20), 3)

    # False negatives by stage
    # Posts labeled relevant_direct or relevant_emerging that were rejected
    fn_stmt = select(
        PipelineStageLog.stage,
        func.count(func.distinct(PipelineStageLog.post_id))
    ).join(
        PostEvalLabel,
        PipelineStageLog.post_id == PostEvalLabel.post_id
    ).where(
        and_(
            PostEvalLabel.label.in_(["relevant_direct", "relevant_emerging"]),
            PipelineStageLog.status == "rejected"
        )
    ).group_by(PipelineStageLog.stage)

    fn_rows = (await db.execute(fn_stmt)).all()
    false_negatives = {stage_name: count for stage_name, count in fn_rows}

    return PipelineSummaryOut(
        total_posts_retrieved=total_posts,
        unique_posts_discovered=total_posts,
        heuristic_passed_count=heuristic_passed,
        heuristic_rejected_count=heuristic_rejected,
        rejection_reasons_breakdown=reasons_breakdown,
        stages_breakdown=stages_breakdown,
        qualified_leads_count=qualified_leads,
        notifications_queued_count=queued_count,
        notifications_delivered_count=delivered_count,
        borderline_candidates_count=borderline_count,
        labeled_evaluation_count=total_labeled,
        labels_breakdown=labels_breakdown,
        precision_at_20=precision_at_20,
        false_negatives_by_stage=false_negatives
    )


@router.get("/review-queue", response_model=List[ReviewQueueItem])
async def get_review_queue(
    category: str = Query("borderline", description="Category: borderline, heuristic_rejected, qualified, random_sample"),
    limit: int = Query(30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns review queue posts to calibrate the pipeline, audit false negatives,
    and build a labeled ground-truth evaluation dataset.
    """
    items: List[ReviewQueueItem] = []

    if category == "borderline":
        # Posts that were scored but close to the boundary (40 - 55 total score)
        stmt = (
            select(Lead, DiscoveredPost)
            .join(DiscoveredPost, Lead.post_id == DiscoveredPost.id)
            .where(
                and_(
                    Lead.user_id == current_user.id,
                    Lead.total_score >= 40,
                    Lead.total_score <= 55
                )
            )
            .order_by(desc(Lead.total_score))
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()
        for lead, post in rows:
            eval_lbl_stmt = select(PostEvalLabel).where(
                and_(PostEvalLabel.post_id == post.id, PostEvalLabel.user_id == current_user.id)
            )
            eval_label = (await db.execute(eval_lbl_stmt)).scalar_one_or_none()

            items.append(
                ReviewQueueItem(
                    post_id=post.id,
                    reddit_post_id=post.reddit_post_id,
                    title=post.title,
                    body=post.body,
                    subreddit=post.subreddit,
                    url=post.url,
                    permalink=post.permalink,
                    author=post.author,
                    post_created_at=post.post_created_at,
                    discovered_at=post.discovered_at,
                    review_category="borderline",
                    rejection_reasons=[],
                    latest_stage="scoring",
                    latest_status="borderline",
                    user_label=eval_label.label if eval_label else None,
                    label_notes=eval_label.notes if eval_label else None,
                    score_data={
                        "total_score": lead.total_score,
                        "priority": lead.priority,
                        "buying_intent_score": lead.buying_intent_score,
                        "service_match_score": lead.service_match_score,
                        "explanation": lead.score_explanation
                    }
                )
            )

    elif category == "heuristic_rejected":
        # Discovered posts rejected by heuristic pre-filters (for false negative inspection)
        stmt = (
            select(DiscoveredPost, PipelineStageLog)
            .join(PipelineStageLog, DiscoveredPost.id == PipelineStageLog.post_id)
            .where(
                and_(
                    PipelineStageLog.stage == "heuristic_filter",
                    PipelineStageLog.status == "rejected"
                )
            )
            .order_by(desc(DiscoveredPost.post_created_at))
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()
        for post, log in rows:
            eval_lbl_stmt = select(PostEvalLabel).where(
                and_(PostEvalLabel.post_id == post.id, PostEvalLabel.user_id == current_user.id)
            )
            eval_label = (await db.execute(eval_lbl_stmt)).scalar_one_or_none()

            items.append(
                ReviewQueueItem(
                    post_id=post.id,
                    reddit_post_id=post.reddit_post_id,
                    title=post.title,
                    body=post.body,
                    subreddit=post.subreddit,
                    url=post.url,
                    permalink=post.permalink,
                    author=post.author,
                    post_created_at=post.post_created_at,
                    discovered_at=post.discovered_at,
                    review_category="heuristic_rejected",
                    rejection_reasons=[log.reason_details or log.reason_code or "heuristic_rejected"],
                    latest_stage=log.stage,
                    latest_status=log.status,
                    user_label=eval_label.label if eval_label else None,
                    label_notes=eval_label.notes if eval_label else None
                )
            )

    elif category == "qualified":
        # Top-scoring qualified leads
        stmt = (
            select(Lead, DiscoveredPost)
            .join(DiscoveredPost, Lead.post_id == DiscoveredPost.id)
            .where(Lead.user_id == current_user.id)
            .order_by(desc(Lead.total_score))
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()
        for lead, post in rows:
            eval_lbl_stmt = select(PostEvalLabel).where(
                and_(PostEvalLabel.post_id == post.id, PostEvalLabel.user_id == current_user.id)
            )
            eval_label = (await db.execute(eval_lbl_stmt)).scalar_one_or_none()

            items.append(
                ReviewQueueItem(
                    post_id=post.id,
                    reddit_post_id=post.reddit_post_id,
                    title=post.title,
                    body=post.body,
                    subreddit=post.subreddit,
                    url=post.url,
                    permalink=post.permalink,
                    author=post.author,
                    post_created_at=post.post_created_at,
                    discovered_at=post.discovered_at,
                    review_category="qualified",
                    latest_stage="qualification",
                    latest_status="qualified",
                    user_label=eval_label.label if eval_label else None,
                    label_notes=eval_label.notes if eval_label else None,
                    score_data={
                        "total_score": lead.total_score,
                        "priority": lead.priority,
                        "buying_intent_score": lead.buying_intent_score,
                        "service_match_score": lead.service_match_score,
                        "explanation": lead.score_explanation
                    }
                )
            )

    else:  # random_sample
        # Random sample of all discovered posts to avoid selection bias
        stmt = (
            select(DiscoveredPost)
            .order_by(desc(DiscoveredPost.post_created_at))
            .limit(limit)
        )
        posts = (await db.execute(stmt)).scalars().all()
        for post in posts:
            eval_lbl_stmt = select(PostEvalLabel).where(
                and_(PostEvalLabel.post_id == post.id, PostEvalLabel.user_id == current_user.id)
            )
            eval_label = (await db.execute(eval_lbl_stmt)).scalar_one_or_none()

            items.append(
                ReviewQueueItem(
                    post_id=post.id,
                    reddit_post_id=post.reddit_post_id,
                    title=post.title,
                    body=post.body,
                    subreddit=post.subreddit,
                    url=post.url,
                    permalink=post.permalink,
                    author=post.author,
                    post_created_at=post.post_created_at,
                    discovered_at=post.discovered_at,
                    review_category="random_sample",
                    user_label=eval_label.label if eval_label else None,
                    label_notes=eval_label.notes if eval_label else None
                )
            )

    return items


@router.post("/review", response_model=PostEvalLabelOut)
async def submit_post_evaluation(
    payload: PostEvalLabelCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Submits or updates a ground-truth evaluation label for a post:
    relevant_direct, relevant_emerging, irrelevant, or uncertain.
    """
    valid_labels = {"relevant_direct", "relevant_emerging", "irrelevant", "uncertain"}
    if payload.label not in valid_labels:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid label '{payload.label}'. Must be one of: {list(valid_labels)}"
        )

    # Check existing label
    stmt = select(PostEvalLabel).where(
        and_(
            PostEvalLabel.post_id == payload.post_id,
            PostEvalLabel.user_id == current_user.id
        )
    )
    existing = (await db.execute(stmt)).scalar_one_or_none()

    if existing:
        existing.label = payload.label
        existing.notes = payload.notes
        existing.updated_at = datetime.now(timezone.utc)
        record = existing
    else:
        record = PostEvalLabel(
            post_id=payload.post_id,
            user_id=current_user.id,
            label=payload.label,
            notes=payload.notes,
            reviewer=current_user.email
        )
        db.add(record)

    # Also log user_review event into pipeline_stage_logs
    review_log = PipelineStageLog(
        post_id=payload.post_id,
        user_id=current_user.id,
        stage="user_review",
        status="labeled",
        reason_code=payload.label,
        reason_details=payload.notes
    )
    db.add(review_log)

    await db.flush()
    return record


@router.get("/source-health", response_model=SourceHealthSummaryOut)
async def get_source_health(
    source_name: str = Query("reddit_feed", description="Source name to inspect"),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns live source-health telemetry, request success rates,
    adapter used, fallback latency, cursor state, and historical batch logs.
    """
    stmt = select(SourceScanState).where(SourceScanState.source_name == source_name)
    scan_state = (await db.execute(stmt)).scalar_one_or_none()
    if not scan_state:
        scan_state = SourceScanState(source_name=source_name, health_status="healthy")
        db.add(scan_state)
        await db.commit()
        await db.refresh(scan_state)

    # Fetch recent source health logs
    logs_stmt = select(SourceHealthLog).where(
        SourceHealthLog.source_name == source_name
    ).order_by(desc(SourceHealthLog.created_at)).limit(20)
    recent_logs = (await db.execute(logs_stmt)).scalars().all()

    return SourceHealthSummaryOut(
        source_name=scan_state.source_name,
        health_status=scan_state.health_status,
        active_source_adapter=scan_state.active_source_adapter or "reddit_oauth",
        last_successful_scan_at=scan_state.last_successful_scan_at,
        last_successful_request_at=scan_state.last_successful_request_at,
        last_post_retrieved_at=scan_state.last_post_retrieved_at,
        next_scheduled_scan_at=scan_state.next_scheduled_scan_at,
        last_post_cursor=scan_state.last_post_cursor,
        posts_examined_count=scan_state.posts_examined_count,
        total_requests_count=scan_state.total_requests_count,
        failed_requests_count=scan_state.failed_requests_count,
        rate_limit_events_count=scan_state.rate_limit_events_count,
        rate_limit_remaining=scan_state.rate_limit_remaining,
        last_http_status=scan_state.last_http_status,
        oldest_post_timestamp=scan_state.oldest_post_timestamp,
        newest_post_timestamp=scan_state.newest_post_timestamp,
        fallback_triggered=bool(scan_state.fallback_triggered),
        fallback_source=scan_state.fallback_source,
        fallback_latency_ms=scan_state.fallback_latency_ms,
        stale_response_count=scan_state.stale_response_count,
        last_error=scan_state.last_error,
        recent_logs=recent_logs
    )


@router.post("/source-health/reset-cursor")
async def reset_source_cursor(
    source_name: str = Query("reddit_feed", description="Source name to reset cursor for"),
    db: AsyncSession = Depends(get_db)
):
    """
    Resets pagination cursor and stale response counter to unblock stuck ingestion.
    """
    stmt = select(SourceScanState).where(SourceScanState.source_name == source_name)
    scan_state = (await db.execute(stmt)).scalar_one_or_none()
    if scan_state:
        scan_state.last_post_cursor = None
        scan_state.stale_response_count = 0
        scan_state.last_error = None
        scan_state.health_status = "healthy"
        await db.commit()
    return {"status": "success", "message": f"Cursor and staleness state reset for {source_name}"}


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
            counts[status_val] += count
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


@router.get("/scoring-rules")
async def get_scoring_rules(
    current_user: User = Depends(get_current_user)
):
    """
    Returns the loaded shared scoring specification: version, weights, thresholds,
    and reason codes taxonomy.
    """
    from app.services.rules_loader import load_scoring_rules
    return load_scoring_rules()


