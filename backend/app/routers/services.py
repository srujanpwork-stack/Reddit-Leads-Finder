from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_
from app.database import get_db
from app.models.user import User
from app.models.service import ServiceCategory, UserServiceProfile, UserKeywordRule
from app.schemas.service import (
    ServiceCategoryOut,
    UserServiceProfileCreate,
    UserServiceProfileUpdate,
    UserServiceProfileOut,
    UserKeywordRuleUpdate,
    UserKeywordRuleOut
)
from app.routers.auth import get_current_user

router = APIRouter(prefix="/services", tags=["Services & Keyword Configurations"])


@router.get("/categories", response_model=List[ServiceCategoryOut])
async def list_service_categories(db: AsyncSession = Depends(get_db)):
    """Returns catalog of starter and custom service categories."""
    stmt = select(ServiceCategory).order_by(ServiceCategory.id.asc())
    categories = (await db.execute(stmt)).scalars().all()
    return categories


@router.get("/profiles", response_model=List[UserServiceProfileOut])
async def list_user_service_profiles(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns all configured service profiles for the authenticated user."""
    stmt = select(UserServiceProfile).where(
        UserServiceProfile.user_id == current_user.id
    ).order_by(UserServiceProfile.id.asc())
    profiles = (await db.execute(stmt)).scalars().all()
    return profiles


@router.post("/profiles", response_model=UserServiceProfileOut, status_code=status.HTTP_201_CREATED)
async def create_user_service_profile(
    req: UserServiceProfileCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Creates a new service profile for the user."""
    profile = UserServiceProfile(
        user_id=current_user.id,
        service_name=req.service_name,
        category=req.category,
        description=req.description,
        keywords=req.keywords,
        synonyms=req.synonyms,
        problems_solved=req.problems_solved,
        deliverables=req.deliverables,
        technologies=req.technologies,
        min_budget=req.min_budget,
        preferred_clients=req.preferred_clients,
        excluded_work=req.excluded_work,
        experience_level=req.experience_level or "Senior / Specialist",
        portfolio_urls=req.portfolio_urls,
        tone=req.tone or "Professional & Practical",
        prohibited_claims=req.prohibited_claims,
        is_active=req.is_active
    )
    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.put("/profiles/{profile_id}", response_model=UserServiceProfileOut)
async def update_user_service_profile(
    profile_id: int,
    req: UserServiceProfileUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates an existing service profile."""
    stmt = select(UserServiceProfile).where(
        and_(UserServiceProfile.id == profile_id, UserServiceProfile.user_id == current_user.id)
    )
    profile = (await db.execute(stmt)).scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Service profile not found")

    update_data = req.model_dump(exclude_unset=True)
    for field, val in update_data.items():
        setattr(profile, field, val)

    db.add(profile)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.delete("/profiles/{profile_id}")
async def delete_user_service_profile(
    profile_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Deletes a service profile."""
    stmt = select(UserServiceProfile).where(
        and_(UserServiceProfile.id == profile_id, UserServiceProfile.user_id == current_user.id)
    )
    profile = (await db.execute(stmt)).scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Service profile not found")

    await db.delete(profile)
    await db.commit()
    return {"status": "success", "message": "Service profile deleted"}


@router.get("/keywords", response_model=UserKeywordRuleOut)
async def get_user_keyword_rules(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns global keyword rules, target subreddits, and thresholds for the user."""
    stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == current_user.id)
    rule = (await db.execute(stmt)).scalar_one_or_none()
    if not rule:
        # Create default rule
        rule = UserKeywordRule(
            user_id=current_user.id,
            target_subreddits=["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"],
            min_intent_score=50,
            min_relevance_threshold=50
        )
        db.add(rule)
        await db.commit()
        await db.refresh(rule)
    return rule


@router.put("/keywords", response_model=UserKeywordRuleOut)
async def update_user_keyword_rules(
    req: UserKeywordRuleUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates user keyword and subreddit filtering rules."""
    stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == current_user.id)
    rule = (await db.execute(stmt)).scalar_one_or_none()
    if not rule:
        rule = UserKeywordRule(user_id=current_user.id)
        db.add(rule)

    update_data = req.model_dump(exclude_unset=True)
    for field, val in update_data.items():
        setattr(rule, field, val)

    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return rule
