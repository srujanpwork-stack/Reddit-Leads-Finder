from typing import List, Optional, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, desc
from sqlalchemy.orm import selectinload

from app.database import get_db
from app.models.user import User
from app.models.community import DemandSignal, CandidateCommunity, CommunityTrialRun
from app.schemas.community import (
    DemandSignalOut,
    CandidateCommunityOut,
    CommunityTrialRunOut,
    TrialCandidateRequest,
    PromoteCandidateRequest,
    RejectCandidateRequest,
    CommunityDiscoverySummaryOut
)
from app.routers.auth import get_current_user
from app.services.demand_signal_engine import DemandSignalEngine
from app.services.community_trial_service import CommunityTrialService

router = APIRouter(prefix="/communities", tags=["Community Discovery & Candidate Trials"])


@router.get("/summary", response_model=CommunityDiscoverySummaryOut)
async def get_community_discovery_summary(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns high-level summary of candidate communities, exploration budget usage,
    and recurring demand categories.
    """
    return await CommunityTrialService.get_discovery_summary(db, current_user.id)


@router.get("/demand-signals", response_model=List[DemandSignalOut])
async def list_demand_signals(
    category: Optional[str] = Query(None, description="Filter by solution category"),
    opportunity_class: Optional[str] = Query(None, description="Filter by opportunity class (direct vs emerging)"),
    source: Optional[str] = Query(None, description="Filter by community source"),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns extracted structured demand signals tracking client pain points,
    categories, and technology stacks.
    """
    stmt = select(DemandSignal)
    conditions = []

    if category:
        conditions.append(DemandSignal.solution_category == category)
    if opportunity_class:
        conditions.append(DemandSignal.opportunity_class == opportunity_class)
    if source:
        conditions.append(DemandSignal.community_source == source.replace("r/", "").strip())

    if conditions:
        stmt = stmt.where(and_(*conditions))

    stmt = stmt.order_by(desc(DemandSignal.recurrence_count), desc(DemandSignal.created_at)).limit(limit)
    return (await db.execute(stmt)).scalars().all()


@router.get("/candidates", response_model=List[CandidateCommunityOut])
async def list_candidate_communities(
    status_filter: Optional[str] = Query(None, alias="status", description="Filter by status: suggested, trialed, promoted, rejected"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lists candidate communities ranked by yield per 100 posts and discovery status.
    """
    stmt = select(CandidateCommunity).options(selectinload(CandidateCommunity.trial_runs))

    if status_filter:
        stmt = stmt.where(CandidateCommunity.status == status_filter)

    # Order: trialed communities with highest yield first, then suggested, then others
    stmt = stmt.order_by(
        desc(CandidateCommunity.yield_per_100),
        desc(CandidateCommunity.trial_posts_examined),
        desc(CandidateCommunity.created_at)
    )

    candidates = (await db.execute(stmt)).scalars().all()
    return candidates


@router.post("/generate-candidates", response_model=List[CandidateCommunityOut])
async def trigger_generate_candidates(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Analyzes observed demand patterns and maps recurring client needs
    to candidate communities.
    """
    return await CommunityTrialService.generate_candidate_suggestions(db, current_user.id)


@router.post("/trial", response_model=CommunityTrialRunOut)
async def execute_candidate_trial(
    request: TrialCandidateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Executes an empirical trial on a candidate community (evaluating a representative sample of posts)
    and computes lead yield, Class A/B distribution, freshness, and reliability.
    """
    try:
        trial_run = await CommunityTrialService.execute_candidate_trial(
            db=db,
            subreddit=request.subreddit,
            sample_size=request.sample_size,
            user_id=current_user.id
        )
        return trial_run
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Candidate community trial failed: {str(e)}"
        )


@router.post("/promote", response_model=CandidateCommunityOut)
async def promote_candidate_community(
    request: PromoteCandidateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    1-Click promotes a candidate community into the user's active target subreddits
    so the 24/7 scheduler immediately begins scanning it.
    """
    try:
        candidate = await CommunityTrialService.promote_candidate_to_target_subreddits(
            db=db,
            user_id=current_user.id,
            subreddit=request.subreddit
        )
        return candidate
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Promotion failed: {str(e)}"
        )


@router.post("/reject", response_model=CandidateCommunityOut)
async def reject_candidate_community(
    request: RejectCandidateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Dismisses/rejects a candidate community.
    """
    candidate = await CommunityTrialService.reject_candidate(
        db=db,
        subreddit=request.subreddit
    )
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate community not found")
    return candidate


@router.get("/trial-runs", response_model=List[CommunityTrialRunOut])
async def list_trial_runs(
    subreddit: Optional[str] = Query(None, description="Filter by subreddit"),
    limit: int = Query(25, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Returns historical trial runs and audit logs.
    """
    stmt = select(CommunityTrialRun)
    if subreddit:
        stmt = stmt.where(CommunityTrialRun.subreddit == subreddit.replace("r/", "").strip())
    stmt = stmt.order_by(desc(CommunityTrialRun.created_at)).limit(limit)
    return (await db.execute(stmt)).scalars().all()
