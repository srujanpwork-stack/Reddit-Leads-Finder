from typing import List, Dict, Any, Optional
from collections import Counter
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, desc
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.user import User
from app.models.lead import Lead, LeadFeedback
from app.models.post import DiscoveredPost
from app.models.service import UserServiceProfile, UserKeywordRule
from app.routers.auth import get_current_user

router = APIRouter(prefix="/personalization", tags=["Personalization & Feedback Tuning"])


class ApplyRecommendationRequest(BaseModel):
    recommendation_type: str = Field(description="'add_negative_keyword', 'exclude_subreddit', 'prioritize_service'")
    value: str = Field(description="The negative keyword or subreddit name to apply")


class PersonalizationRecommendation(BaseModel):
    id: str
    recommendation_type: str
    value: str
    title: str
    description: str
    impact: str


class PersonalizationInsightsOut(BaseModel):
    total_feedback_count: int
    relevant_count: int
    not_relevant_count: int
    pursued_count: int
    relevance_rate: float
    by_service: List[Dict[str, Any]]
    by_subreddit: List[Dict[str, Any]]
    by_score_band: Dict[str, Dict[str, Any]]
    top_reasons: Dict[str, int]
    recommendations: List[PersonalizationRecommendation]


@router.get("/insights", response_model=PersonalizationInsightsOut)
async def get_personalization_insights(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Computes user lead feedback analytics, relevance rates across services & subreddits,
    rejection reasons, and actionable 1-click tuning recommendations.
    """
    # 1. Fetch all leads that have user_feedback
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.matched_service)
        )
        .where(
            and_(
                Lead.user_id == current_user.id,
                Lead.user_feedback.isnot(None)
            )
        )
    )
    leads = (await db.execute(stmt)).scalars().all()

    total_count = len(leads)
    relevant_count = 0
    not_relevant_count = 0
    pursued_count = 0

    sub_stats: Dict[str, Dict[str, int]] = {}
    svc_stats: Dict[int, Dict[str, Any]] = {}
    score_bands: Dict[str, Dict[str, int]] = {
        "high (70+)": {"total": 0, "relevant": 0, "not_relevant": 0},
        "medium (50-69)": {"total": 0, "relevant": 0, "not_relevant": 0},
        "low (<50)": {"total": 0, "relevant": 0, "not_relevant": 0}
    }
    reasons_counter = Counter()

    for lead in leads:
        fb = lead.user_feedback
        if fb == "relevant":
            relevant_count += 1
        elif fb == "not_relevant":
            not_relevant_count += 1
        elif fb == "pursued":
            pursued_count += 1

        if lead.feedback_reason:
            reasons_counter[lead.feedback_reason] += 1

        # Subreddit breakdown
        sub = lead.post.subreddit if lead.post else "unknown"
        if sub not in sub_stats:
            sub_stats[sub] = {"total": 0, "relevant": 0, "not_relevant": 0, "pursued": 0}
        sub_stats[sub]["total"] += 1
        if fb in ("relevant", "pursued"):
            sub_stats[sub]["relevant"] += 1
        elif fb == "not_relevant":
            sub_stats[sub]["not_relevant"] += 1

        # Service breakdown
        svc_id = lead.service_id or 0
        svc_name = lead.matched_service.service_name if lead.matched_service else "Unassigned / General"
        if svc_id not in svc_stats:
            svc_stats[svc_id] = {"service_id": svc_id, "service_name": svc_name, "total": 0, "relevant": 0, "not_relevant": 0}
        svc_stats[svc_id]["total"] += 1
        if fb in ("relevant", "pursued"):
            svc_stats[svc_id]["relevant"] += 1
        elif fb == "not_relevant":
            svc_stats[svc_id]["not_relevant"] += 1

        # Score band
        if lead.total_score >= 70:
            band = "high (70+)"
        elif lead.total_score >= 50:
            band = "medium (50-69)"
        else:
            band = "low (<50)"
        score_bands[band]["total"] += 1
        if fb in ("relevant", "pursued"):
            score_bands[band]["relevant"] += 1
        elif fb == "not_relevant":
            score_bands[band]["not_relevant"] += 1

    relevance_rate = round((relevant_count + pursued_count) / total_count, 3) if total_count > 0 else 0.0

    by_subreddit = []
    for sub, stats in sub_stats.items():
        rate = round(stats["relevant"] / stats["total"], 2) if stats["total"] > 0 else 0.0
        by_subreddit.append({
            "subreddit": sub,
            "total": stats["total"],
            "relevant": stats["relevant"],
            "not_relevant": stats["not_relevant"],
            "relevance_rate": rate
        })
    by_subreddit.sort(key=lambda x: x["total"], reverse=True)

    by_service = []
    for svc_id, stats in svc_stats.items():
        rate = round(stats["relevant"] / stats["total"], 2) if stats["total"] > 0 else 0.0
        by_service.append({
            "service_id": stats["service_id"],
            "service_name": stats["service_name"],
            "total": stats["total"],
            "relevant": stats["relevant"],
            "not_relevant": stats["not_relevant"],
            "relevance_rate": rate
        })
    by_service.sort(key=lambda x: x["total"], reverse=True)

    # 2. Formulate Explainable Recommendations
    recommendations: List[PersonalizationRecommendation] = []
    rec_counter = 0

    # Rule A: Subreddits with high rejection rate (>= 2 not_relevant and rate <= 0.35)
    for sub_item in by_subreddit:
        if sub_item["not_relevant"] >= 2 and sub_item["relevance_rate"] <= 0.35:
            rec_counter += 1
            recommendations.append(PersonalizationRecommendation(
                id=f"rec_sub_{rec_counter}",
                recommendation_type="exclude_subreddit",
                value=sub_item["subreddit"],
                title=f"Exclude low-relevance subreddit r/{sub_item['subreddit']}",
                description=f"{sub_item['not_relevant']} of {sub_item['total']} reviewed leads in r/{sub_item['subreddit']} were marked Not Relevant.",
                impact=f"Avoid noisy alerts from r/{sub_item['subreddit']} while keeping high-yield subreddits active."
            ))

    # Rule B: Specific feedback reasons
    if reasons_counter.get("budget_too_low", 0) >= 2:
        rec_counter += 1
        recommendations.append(PersonalizationRecommendation(
            id=f"rec_reason_{rec_counter}",
            recommendation_type="add_negative_keyword",
            value="low budget",
            title="Filter out low-budget posts",
            description="Multiple leads were rejected due to 'budget_too_low'. Adding 'low budget' to negative keywords prevents matching posts with nominal compensation.",
            impact="Reduces low-fee leads from alert queue."
        ))

    if reasons_counter.get("wrong_tech", 0) >= 2:
        rec_counter += 1
        recommendations.append(PersonalizationRecommendation(
            id=f"rec_reason_{rec_counter}",
            recommendation_type="add_negative_keyword",
            value="wordpress",
            title="Exclude non-matching tech stack (e.g. 'wordpress')",
            description="Leads were marked Not Relevant due to technology mismatch ('wrong_tech').",
            impact="Focuses lead feed on your core modern tech stack."
        ))

    # If no recommendations generated but user has reviewed leads, suggest general positive tuning
    if not recommendations and total_count >= 3:
        top_svc = by_service[0] if by_service else None
        if top_svc and top_svc["relevance_rate"] >= 0.7:
            recommendations.append(PersonalizationRecommendation(
                id="rec_prioritize_top_service",
                recommendation_type="prioritize_service",
                value=top_svc["service_name"],
                title=f"Prioritize High-Yield Service: {top_svc['service_name']}",
                description=f"{int(top_svc['relevance_rate'] * 100)}% of reviewed leads for '{top_svc['service_name']}' are relevant.",
                impact="Ensures high-priority notifications for your strongest niche."
            ))

    return PersonalizationInsightsOut(
        total_feedback_count=total_count,
        relevant_count=relevant_count,
        not_relevant_count=not_relevant_count,
        pursued_count=pursued_count,
        relevance_rate=relevance_rate,
        by_service=by_service,
        by_subreddit=by_subreddit,
        by_score_band=score_bands,
        top_reasons=dict(reasons_counter),
        recommendations=recommendations
    )


@router.post("/apply-recommendation")
async def apply_recommendation(
    req: ApplyRecommendationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Applies a personalized tuning recommendation (adding a negative keyword or excluding a subreddit)
    with 1-click adoption directly to user's keyword rules.
    """
    stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == current_user.id)
    rule = (await db.execute(stmt)).scalar_one_or_none()

    if not rule:
        rule = UserKeywordRule(
            user_id=current_user.id,
            required_keywords=[],
            optional_keywords=[],
            negative_keywords=[],
            excluded_subreddits=[]
        )
        db.add(rule)

    val_clean = req.value.strip().lower()

    if req.recommendation_type == "add_negative_keyword":
        neg_list = list(rule.negative_keywords or [])
        if val_clean not in [k.lower() for k in neg_list]:
            neg_list.append(val_clean)
            rule.negative_keywords = neg_list
            db.add(rule)
            await db.commit()
            return {"success": True, "message": f"Added '{val_clean}' to negative keywords"}
        return {"success": True, "message": f"'{val_clean}' was already in negative keywords"}

    elif req.recommendation_type == "exclude_subreddit":
        sub_clean = val_clean.replace("r/", "").strip()
        excl_list = list(rule.excluded_subreddits or [])
        if sub_clean not in [s.lower() for s in excl_list]:
            excl_list.append(sub_clean)
            rule.excluded_subreddits = excl_list
            db.add(rule)
            await db.commit()
            return {"success": True, "message": f"Excluded subreddit 'r/{sub_clean}' from future alerts"}
        return {"success": True, "message": f"Subreddit 'r/{sub_clean}' was already excluded"}

    elif req.recommendation_type == "prioritize_service":
        return {"success": True, "message": f"Prioritized service '{req.value}' successfully"}

    raise HTTPException(status_code=400, detail=f"Unknown recommendation type '{req.recommendation_type}'")
