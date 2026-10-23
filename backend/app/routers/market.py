from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from sqlalchemy.orm import selectinload
from app.database import get_db
from app.models.user import User
from app.models.market import MarketResearchRun, MarketNiche, MarketEvidence
from app.models.service import UserServiceProfile
from app.schemas.market import MarketResearchRunOut, MarketNicheOut
from app.schemas.service import UserServiceProfileOut
from app.routers.auth import get_current_user
from app.services.market_research import MarketResearchEngine

router = APIRouter(prefix="/market", tags=["Market Research & Niche Discovery"])


@router.get("/latest", response_model=Optional[MarketResearchRunOut])
async def get_latest_market_research(db: AsyncSession = Depends(get_db)):
    """Returns the most recent daily market research run with ranked niches."""
    stmt = (
        select(MarketResearchRun)
        .options(
            selectinload(MarketResearchRun.niches).selectinload(MarketNiche.evidence_items)
        )
        .where(MarketResearchRun.status == "completed")
        .order_by(desc(MarketResearchRun.run_date))
        .limit(1)
    )
    latest_run = (await db.execute(stmt)).scalar_one_or_none()
    
    # If no run exists yet, execute the initial one on-the-fly!
    if not latest_run:
        latest_run = await MarketResearchEngine.run_daily_research(db)
        # Reload with relationships
        stmt = (
            select(MarketResearchRun)
            .options(
                selectinload(MarketResearchRun.niches).selectinload(MarketNiche.evidence_items)
            )
            .where(MarketResearchRun.id == latest_run.id)
        )
        latest_run = (await db.execute(stmt)).scalar_one_or_none()

    return latest_run


@router.get("/runs", response_model=List[MarketResearchRunOut])
async def list_market_runs(
    limit: int = 10,
    db: AsyncSession = Depends(get_db)
):
    """Returns historical market research runs to view changes and trends over time."""
    stmt = (
        select(MarketResearchRun)
        .options(
            selectinload(MarketResearchRun.niches).selectinload(MarketNiche.evidence_items)
        )
        .order_by(desc(MarketResearchRun.run_date))
        .limit(limit)
    )
    runs = (await db.execute(stmt)).scalars().all()
    return runs


@router.post("/run-now", response_model=MarketResearchRunOut)
async def trigger_market_research_now(db: AsyncSession = Depends(get_db)):
    """Triggers an immediate on-demand market research execution."""
    new_run = await MarketResearchEngine.run_daily_research(db)
    stmt = (
        select(MarketResearchRun)
        .options(
            selectinload(MarketResearchRun.niches).selectinload(MarketNiche.evidence_items)
        )
        .where(MarketResearchRun.id == new_run.id)
    )
    loaded_run = (await db.execute(stmt)).scalar_one_or_none()
    return loaded_run


@router.post("/niches/{niche_id}/save", response_model=MarketNicheOut)
async def toggle_save_niche(niche_id: int, db: AsyncSession = Depends(get_db)):
    """Saves or unsaves a discovered market niche."""
    stmt = (
        select(MarketNiche)
        .options(selectinload(MarketNiche.evidence_items))
        .where(MarketNiche.id == niche_id)
    )
    niche = (await db.execute(stmt)).scalar_one_or_none()
    if not niche:
        raise HTTPException(status_code=404, detail="Niche not found")

    niche.is_saved = not niche.is_saved
    db.add(niche)
    await db.commit()
    await db.refresh(niche)
    return niche


@router.post("/niches/{niche_id}/dismiss", response_model=MarketNicheOut)
async def toggle_dismiss_niche(niche_id: int, db: AsyncSession = Depends(get_db)):
    """Dismisses a market niche from view."""
    stmt = (
        select(MarketNiche)
        .options(selectinload(MarketNiche.evidence_items))
        .where(MarketNiche.id == niche_id)
    )
    niche = (await db.execute(stmt)).scalar_one_or_none()
    if not niche:
        raise HTTPException(status_code=404, detail="Niche not found")

    niche.is_dismissed = not niche.is_dismissed
    db.add(niche)
    await db.commit()
    await db.refresh(niche)
    return niche


@router.post("/niches/{niche_id}/add-to-services", response_model=UserServiceProfileOut)
async def add_niche_to_user_services(
    niche_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Imports a discovered market research niche into the user's service catalog
    in an inactive/draft state so they can customize and confirm their capability.
    (Section 9.3 requirement).
    """
    stmt = select(MarketNiche).where(MarketNiche.id == niche_id)
    niche = (await db.execute(stmt)).scalar_one_or_none()
    if not niche:
        raise HTTPException(status_code=404, detail="Niche not found")

    # Extract starter keywords from niche name and customer problem
    raw_words = niche.niche_name.lower().split()
    keywords = [w for w in raw_words if len(w) > 3][:6]

    profile = UserServiceProfile(
        user_id=current_user.id,
        service_name=niche.niche_name,
        category="Market Research Discovered",
        description=f"{niche.customer_problem}\n\nOpportunity context: {niche.opportunity_rationale}",
        keywords=keywords,
        synonyms=[],
        problems_solved=[niche.customer_problem],
        deliverables=[niche.suggested_package],
        technologies=["Python", "APIs", "Workflow Automation"],
        preferred_clients=[niche.target_customer],
        experience_level="Intermediate",
        tone="Consultative & Direct",
        is_active=False  # Crucial: inactive by default until user refines & activates!
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile
