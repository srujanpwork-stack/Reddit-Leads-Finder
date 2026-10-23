from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.lead import Lead
from app.models.ai import AIProviderConfig, AIUsageRecord
from app.models.notification import TelegramConfig, NotificationOutbox
from app.models.audit import ApplicationAuditEvent
from app.schemas.auth import UserRegister, UserLogin, TokenResponse, UserOut, UserUpdate
from app.security import verify_password, get_password_hash, create_access_token, decode_access_token

router = APIRouter(prefix="/auth", tags=["Authentication & User Management"])
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login", auto_error=False)


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> User:
    """Dependency that extracts and validates user from JWT Bearer token."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if not token:
        # Fallback to default demo user for frictionless local / demo exploration
        stmt = select(User).where(User.email == "demo@freelancefinder.io")
        demo_user = (await db.execute(stmt)).scalar_one_or_none()
        if demo_user:
            return demo_user
        raise credentials_exception

    payload = decode_access_token(token)
    if not payload:
        raise credentials_exception
    user_id = payload.get("sub")
    if not user_id:
        raise credentials_exception

    stmt = select(User).where(User.id == int(user_id))
    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user or not user.is_active:
        raise credentials_exception
    return user


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
async def register(req: UserRegister, db: AsyncSession = Depends(get_db)):
    # Check existing user
    stmt = select(User).where(User.email == req.email.lower().strip())
    existing = (await db.execute(stmt)).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=400, detail="Email is already registered")

    user = User(
        email=req.email.lower().strip(),
        password_hash=get_password_hash(req.password),
        full_name=req.full_name,
        timezone=req.timezone or "UTC",
        is_active=True
    )
    db.add(user)
    await db.flush()

    # Initialize default keyword rules for the user
    rule = UserKeywordRule(
        user_id=user.id,
        target_subreddits=["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"],
        min_intent_score=50,
        min_relevance_threshold=50
    )
    db.add(rule)

    # Initialize AI Provider config
    ai_cfg = AIProviderConfig(user_id=user.id, provider_type="openrouter")
    db.add(ai_cfg)

    # Initialize Telegram config
    tg_cfg = TelegramConfig(user_id=user.id, is_enabled=False)
    db.add(tg_cfg)

    # Audit log
    audit = ApplicationAuditEvent(
        user_id=user.id,
        event_type="auth_register",
        details={"email": user.email}
    )
    db.add(audit)
    await db.commit()

    token = create_access_token({"sub": str(user.id), "email": user.email})
    return TokenResponse(
        access_token=token,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name
    )


@router.post("/login", response_model=TokenResponse)
async def login(req: UserLogin, db: AsyncSession = Depends(get_db)):
    stmt = select(User).where(User.email == req.email.lower().strip())
    user = (await db.execute(stmt)).scalar_one_or_none()
    if not user or not verify_password(req.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password"
        )
    if not user.is_active:
        raise HTTPException(status_code=400, detail="Inactive account")

    token = create_access_token({"sub": str(user.id), "email": user.email})
    
    audit = ApplicationAuditEvent(
        user_id=user.id,
        event_type="auth_login",
        details={"email": user.email}
    )
    db.add(audit)
    await db.commit()

    return TokenResponse(
        access_token=token,
        user_id=user.id,
        email=user.email,
        full_name=user.full_name
    )


@router.get("/me", response_model=UserOut)
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.put("/me", response_model=UserOut)
async def update_me(
    req: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    if req.full_name is not None:
        current_user.full_name = req.full_name
    if req.timezone is not None:
        current_user.timezone = req.timezone
    if req.password:
        current_user.password_hash = get_password_hash(req.password)

    db.add(current_user)
    await db.commit()
    await db.refresh(current_user)
    return current_user


@router.post("/export-data")
async def export_user_data(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Compliance & privacy: Exports all stored user data in portable JSON."""
    # Service profiles
    srv_stmt = select(UserServiceProfile).where(UserServiceProfile.user_id == current_user.id)
    services = (await db.execute(srv_stmt)).scalars().all()
    
    # Keyword rules
    kw_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == current_user.id)
    keyword_rule = (await db.execute(kw_stmt)).scalar_one_or_none()
    
    # Leads
    lead_stmt = select(Lead).where(Lead.user_id == current_user.id)
    leads = (await db.execute(lead_stmt)).scalars().all()

    # AI Usage
    usage_stmt = select(AIUsageRecord).where(AIUsageRecord.user_id == current_user.id)
    usage = (await db.execute(usage_stmt)).scalars().all()

    audit = ApplicationAuditEvent(
        user_id=current_user.id,
        event_type="privacy_data_export",
        details={"record_count": len(leads)}
    )
    db.add(audit)
    await db.commit()

    return {
        "user": {
            "id": current_user.id,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "timezone": current_user.timezone,
            "created_at": current_user.created_at.isoformat() if current_user.created_at else None
        },
        "service_profiles": [
            {
                "id": s.id,
                "service_name": s.service_name,
                "category": s.category,
                "description": s.description,
                "keywords": s.keywords,
                "technologies": s.technologies,
                "min_budget": s.min_budget
            }
            for s in services
        ],
        "keyword_rules": {
            "target_subreddits": keyword_rule.target_subreddits if keyword_rule else [],
            "required_keywords": keyword_rule.required_keywords if keyword_rule else [],
            "negative_keywords": keyword_rule.negative_keywords if keyword_rule else []
        },
        "leads": [
            {
                "id": l.id,
                "status": l.status,
                "priority": l.priority,
                "total_score": l.total_score,
                "notes": l.notes,
                "created_at": l.created_at.isoformat() if l.created_at else None
            }
            for l in leads
        ],
        "ai_usage_records_count": len(usage)
    }


@router.delete("/delete-account")
async def delete_user_account(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Compliance: Permanently deletes user account, leads, and associated data."""
    await db.delete(current_user)
    await db.commit()
    return {"status": "success", "message": "Account and all associated personal data have been permanently wiped."}
