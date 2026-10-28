import statistics
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.user import User
from app.models.lead import Lead, GeneratedMessage
from app.models.post import DiscoveredPost
from app.models.ai import AIUsageRecord
from app.schemas.analytics import (
    OutcomeAnalyticsResponse,
    OutcomeFunnelSummary,
    TimingAndCostMetrics,
    SubredditConversionStat,
    ServiceConversionStat,
    OpportunityClassConversionStat,
    ScoreBandConversionStat,
    PitchTypeConversionStat
)
from app.routers.auth import get_current_user

router = APIRouter(prefix="/analytics", tags=["Analytics & Outcome Conversion"])


@router.get("/outcomes", response_model=OutcomeAnalyticsResponse)
async def get_outcome_analytics(
    days: Optional[int] = Query(None, description="Filter analytics by the last N days (e.g. 7, 30, or all time)"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Computes comprehensive lead conversion analytics across source communities,
    service categories, opportunity classes, score bands, and strategic pitch angles.
    Adheres strictly to Phase 7: distinguishes missing from unsuccessful outcomes
    and marks statistical sufficiency thresholds.
    """
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.matched_service),
            selectinload(Lead.generated_messages)
        )
        .where(Lead.user_id == current_user.id)
    )

    if days and days > 0:
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        stmt = stmt.where(Lead.created_at >= cutoff)

    leads = (await db.execute(stmt)).scalars().all()

    # 1. Funnel Aggregation
    total_leads = len(leads)
    reviewed_count = 0
    pursued_count = 0
    response_count = 0
    won_count = 0
    lost_count = 0
    closed_no_response_count = 0

    discovery_delays: List[float] = []

    # Category trackers
    sub_map: Dict[str, Dict[str, Any]] = {}
    svc_map: Dict[int, Dict[str, Any]] = {}
    class_map = {
        "direct": {"total": 0, "reviewed": 0, "pursued": 0, "response": 0, "won": 0},
        "emerging": {"total": 0, "reviewed": 0, "pursued": 0, "response": 0, "won": 0}
    }
    score_bands = {
        "high (75+)": {"total": 0, "reviewed": 0, "pursued": 0, "won": 0},
        "medium (50-74)": {"total": 0, "reviewed": 0, "pursued": 0, "won": 0},
        "low (<50)": {"total": 0, "reviewed": 0, "pursued": 0, "won": 0}
    }
    pitch_map = {
        "fixed_price_mvp": {"label": "Fixed-Price MVP", "total": 0, "pursued": 0, "response": 0, "won": 0},
        "hourly_troubleshooting": {"label": "Hourly Troubleshooting", "total": 0, "pursued": 0, "response": 0, "won": 0},
        "exploratory_discovery_audit": {"label": "Discovery Audit", "total": 0, "pursued": 0, "response": 0, "won": 0},
        "monthly_retainer": {"label": "Monthly Retainer", "total": 0, "pursued": 0, "response": 0, "won": 0}
    }

    useful_leads_count = 0

    for lead in leads:
        fb = lead.user_feedback
        outcome = lead.outcome_status
        lead_status = lead.status

        is_reviewed = fb is not None or outcome is not None or lead_status in ("contacted", "responded", "converted", "dismissed")
        is_pursued = fb == "pursued" or lead_status in ("contacted", "responded", "converted") or outcome is not None or lead.contacted_at is not None
        has_responded = outcome in ("replied", "discussion_started", "proposal_requested", "won") or lead_status in ("responded", "converted") or lead.responded_at is not None
        is_won = outcome == "won" or lead_status == "converted" or lead.converted_at is not None
        is_lost = outcome == "lost"
        is_closed_no_resp = outcome in ("closed_no_response", "closed") or (lead_status == "dismissed" and not is_won)

        if is_reviewed:
            reviewed_count += 1
        if is_pursued:
            pursued_count += 1
        if has_responded:
            response_count += 1
        if is_won:
            won_count += 1
        elif is_lost:
            lost_count += 1
        elif is_closed_no_resp and is_pursued:
            closed_no_response_count += 1

        if fb in ("relevant", "pursued") or is_won:
            useful_leads_count += 1

        # Discovery Delay Calculation (Time from publication to ingestion)
        if lead.post and lead.post.post_created_at and lead.post.discovered_at:
            delay = (lead.post.discovered_at - lead.post.post_created_at).total_seconds() / 60.0
            if delay >= 0:
                discovery_delays.append(delay)

        # Subreddit Breakdown
        sub = lead.post.subreddit if lead.post else "unknown"
        if sub not in sub_map:
            sub_map[sub] = {"total": 0, "reviewed": 0, "pursued": 0, "response": 0, "won": 0, "relevant": 0}
        sub_map[sub]["total"] += 1
        if is_reviewed:
            sub_map[sub]["reviewed"] += 1
        if is_pursued:
            sub_map[sub]["pursued"] += 1
        if has_responded:
            sub_map[sub]["response"] += 1
        if is_won:
            sub_map[sub]["won"] += 1
        if fb in ("relevant", "pursued"):
            sub_map[sub]["relevant"] += 1

        # Service Breakdown
        svc_id = lead.service_id or 0
        svc_name = lead.matched_service.service_name if lead.matched_service else "General / Full-Stack"
        svc_cat = lead.matched_service.category if lead.matched_service else "General"
        if svc_id not in svc_map:
            svc_map[svc_id] = {"service_id": svc_id, "service_name": svc_name, "category": svc_cat, "total": 0, "reviewed": 0, "pursued": 0, "won": 0}
        svc_map[svc_id]["total"] += 1
        if is_reviewed:
            svc_map[svc_id]["reviewed"] += 1
        if is_pursued:
            svc_map[svc_id]["pursued"] += 1
        if is_won:
            svc_map[svc_id]["won"] += 1

        # Opportunity Class Breakdown
        opp_class = lead.opportunity_class or "direct"
        if opp_class not in class_map:
            class_map[opp_class] = {"total": 0, "reviewed": 0, "pursued": 0, "response": 0, "won": 0}
        class_map[opp_class]["total"] += 1
        if is_reviewed:
            class_map[opp_class]["reviewed"] += 1
        if is_pursued:
            class_map[opp_class]["pursued"] += 1
        if has_responded:
            class_map[opp_class]["response"] += 1
        if is_won:
            class_map[opp_class]["won"] += 1

        # Score Band Breakdown
        score = lead.total_score or 0
        if score >= 75:
            s_band = "high (75+)"
        elif score >= 50:
            s_band = "medium (50-74)"
        else:
            s_band = "low (<50)"
        score_bands[s_band]["total"] += 1
        if is_reviewed:
            score_bands[s_band]["reviewed"] += 1
        if is_pursued:
            score_bands[s_band]["pursued"] += 1
        if is_won:
            score_bands[s_band]["won"] += 1

        # Pitch Type Breakdown
        p_type = lead.approach_pitch_type
        if not p_type and lead.score_explanation:
            p_type = lead.score_explanation.get("approach_pitch_type") or lead.score_explanation.get("client_approach", {}).get("pitch_type")
        if not p_type or p_type not in pitch_map:
            p_type = "exploratory_discovery_audit" if opp_class == "emerging" else "fixed_price_mvp"
        pitch_map[p_type]["total"] += 1
        if is_pursued:
            pitch_map[p_type]["pursued"] += 1
        if has_responded:
            pitch_map[p_type]["response"] += 1
        if is_won:
            pitch_map[p_type]["won"] += 1

    # 2. Timing and Cost Calculations
    med_delay = round(statistics.median(discovery_delays), 1) if discovery_delays else 0.0
    avg_delay = round(statistics.mean(discovery_delays), 1) if discovery_delays else 0.0

    # Total AI spend from AIUsageRecord
    usage_stmt = select(func.coalesce(func.sum(AIUsageRecord.estimated_cost), 0.0)).where(AIUsageRecord.user_id == current_user.id)
    total_ai_cost = float((await db.execute(usage_stmt)).scalar() or 0.0)

    # If no usage records exist, calculate from generated_messages
    if total_ai_cost == 0.0:
        lead_ids = [l.id for l in leads]
        if lead_ids:
            msg_stmt = select(func.coalesce(func.sum(GeneratedMessage.cost), 0.0)).where(GeneratedMessage.lead_id.in_(lead_ids))
            total_ai_cost = float((await db.execute(msg_stmt)).scalar() or 0.0)

    cost_per_useful = round(total_ai_cost / max(1, useful_leads_count), 3) if useful_leads_count > 0 else 0.0
    cost_per_won = round(total_ai_cost / max(1, won_count), 3) if won_count > 0 else 0.0

    # Rates
    review_rate = round(reviewed_count / max(1, total_leads), 3) if total_leads > 0 else 0.0
    pursuit_rate = round(pursued_count / max(1, reviewed_count), 3) if reviewed_count > 0 else 0.0
    response_rate = round(response_count / max(1, pursued_count), 3) if pursued_count > 0 else 0.0
    conversion_rate = round(won_count / max(1, pursued_count), 3) if pursued_count > 0 else 0.0
    pending_outcomes = max(0, pursued_count - (won_count + lost_count + closed_no_response_count))

    funnel_summary = OutcomeFunnelSummary(
        total_leads=total_leads,
        reviewed_leads=reviewed_count,
        review_rate=review_rate,
        pursued_leads=pursued_count,
        pursuit_rate=pursuit_rate,
        response_count=response_count,
        response_rate=response_rate,
        won_count=won_count,
        conversion_rate=conversion_rate,
        lost_count=lost_count,
        closed_no_response_count=closed_no_response_count,
        pending_outcomes_count=pending_outcomes
    )

    timing_cost = TimingAndCostMetrics(
        median_discovery_delay_minutes=med_delay,
        avg_discovery_delay_minutes=avg_delay,
        total_ai_cost_usd=round(total_ai_cost, 4),
        useful_leads_count=useful_leads_count,
        cost_per_useful_lead_usd=cost_per_useful,
        cost_per_won_lead_usd=cost_per_won
    )

    # 3. Multi-Dimensional Breakdowns
    by_subreddit = []
    for sub, stats in sub_map.items():
        c_rate = round(stats["won"] / max(1, stats["pursued"]), 3) if stats["pursued"] > 0 else 0.0
        r_rate = round(stats["relevant"] / max(1, stats["reviewed"]), 3) if stats["reviewed"] > 0 else 0.0
        by_subreddit.append(SubredditConversionStat(
            subreddit=sub,
            total_leads=stats["total"],
            reviewed_count=stats["reviewed"],
            pursued_count=stats["pursued"],
            response_count=stats["response"],
            won_count=stats["won"],
            conversion_rate=c_rate,
            relevance_rate=r_rate,
            has_sufficient_data=stats["reviewed"] >= 3
        ))
    by_subreddit.sort(key=lambda x: (x.won_count, x.total_leads), reverse=True)

    by_service = []
    for svc_id, stats in svc_map.items():
        c_rate = round(stats["won"] / max(1, stats["pursued"]), 3) if stats["pursued"] > 0 else 0.0
        by_service.append(ServiceConversionStat(
            service_id=stats["service_id"],
            service_name=stats["service_name"],
            category=stats["category"],
            total_leads=stats["total"],
            reviewed_count=stats["reviewed"],
            pursued_count=stats["pursued"],
            won_count=stats["won"],
            conversion_rate=c_rate,
            has_sufficient_data=stats["reviewed"] >= 3
        ))
    by_service.sort(key=lambda x: (x.won_count, x.total_leads), reverse=True)

    by_class = []
    for c_key, stats in class_map.items():
        c_rate = round(stats["won"] / max(1, stats["pursued"]), 3) if stats["pursued"] > 0 else 0.0
        label = "Class A: Direct Opportunities" if c_key == "direct" else "Class B: Emerging Problems"
        by_class.append(OpportunityClassConversionStat(
            opportunity_class=c_key,
            label=label,
            total_leads=stats["total"],
            reviewed_count=stats["reviewed"],
            pursued_count=stats["pursued"],
            response_count=stats["response"],
            won_count=stats["won"],
            conversion_rate=c_rate,
            has_sufficient_data=stats["reviewed"] >= 3
        ))

    by_score = []
    for band_key, stats in score_bands.items():
        c_rate = round(stats["won"] / max(1, stats["pursued"]), 3) if stats["pursued"] > 0 else 0.0
        by_score.append(ScoreBandConversionStat(
            band=band_key,
            total_leads=stats["total"],
            reviewed_count=stats["reviewed"],
            pursued_count=stats["pursued"],
            won_count=stats["won"],
            conversion_rate=c_rate
        ))

    by_pitch = []
    for p_key, stats in pitch_map.items():
        c_rate = round(stats["won"] / max(1, stats["pursued"]), 3) if stats["pursued"] > 0 else 0.0
        by_pitch.append(PitchTypeConversionStat(
            pitch_type=p_key,
            label=stats["label"],
            total_leads=stats["total"],
            pursued_count=stats["pursued"],
            response_count=stats["response"],
            won_count=stats["won"],
            conversion_rate=c_rate,
            has_sufficient_data=stats["pursued"] >= 2
        ))
    by_pitch.sort(key=lambda x: (x.won_count, x.total_leads), reverse=True)

    return OutcomeAnalyticsResponse(
        funnel=funnel_summary,
        timing_and_cost=timing_cost,
        by_subreddit=by_subreddit,
        by_service=by_service,
        by_opportunity_class=by_class,
        by_score_band=by_score,
        by_pitch_type=by_pitch
    )
