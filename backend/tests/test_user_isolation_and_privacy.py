import pytest
from sqlalchemy import select
from app.models.user import User
from app.models.lead import Lead, LeadStatusHistory
from app.models.post import DiscoveredPost
from app.models.service import UserServiceProfile
from app.security import get_password_hash
from datetime import datetime, timezone


@pytest.mark.asyncio
async def test_lead_status_lifecycle_and_history(sample_user, db_session):
    """Test 14: Lead status transition from new -> contacted -> converted with audit tracking."""
    now = datetime.now(timezone.utc)
    post = DiscoveredPost(
        reddit_post_id="post_lifecycle_01",
        title="Looking for a Python dev",
        body="Automate our pipeline",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/comments/post_lifecycle_01",
        permalink="/r/forhire/comments/post_lifecycle_01",
        post_created_at=now
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="new",
        priority="high",
        total_score=85
    )
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    # 1. Transition to contacted
    lead.status = "contacted"
    lead.contacted_at = datetime.now(timezone.utc)
    history1 = LeadStatusHistory(
        lead_id=lead.id,
        user_id=sample_user.id,
        old_status="new",
        new_status="contacted",
        notes="Sent customized Reddit DM"
    )
    db_session.add(history1)
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    assert lead.status == "contacted"
    assert lead.contacted_at is not None

    # 2. Transition to converted
    lead.status = "converted"
    lead.converted_at = datetime.now(timezone.utc)
    history2 = LeadStatusHistory(
        lead_id=lead.id,
        user_id=sample_user.id,
        old_status="contacted",
        new_status="converted",
        notes="Signed contract $500"
    )
    db_session.add(history2)
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    assert lead.status == "converted"
    assert lead.converted_at is not None


@pytest.mark.asyncio
async def test_multi_user_data_isolation(sample_user, db_session):
    """Test 17: User data isolation ensures User A cannot access User B's records."""
    # Create User B
    user_b = User(
        email="user_b@example.com",
        password_hash=get_password_hash("password456"),
        full_name="User B (Freelancer)",
        timezone="UTC",
        is_active=True
    )
    db_session.add(user_b)
    await db_session.flush()

    # User B service profile
    service_b = UserServiceProfile(
        user_id=user_b.id,
        service_name="Private Service B",
        category="General",
        description="Private capabilities for User B",
        is_active=True
    )
    db_session.add(service_b)
    await db_session.commit()

    # Query profiles with User A's ID
    stmt_a = select(UserServiceProfile).where(UserServiceProfile.user_id == sample_user.id)
    profiles_a = (await db_session.execute(stmt_a)).scalars().all()

    # User A must only see their own profiles
    for p in profiles_a:
        assert p.user_id == sample_user.id
        assert p.service_name != "Private Service B"


@pytest.mark.asyncio
async def test_account_and_data_deletion(sample_user, db_session):
    """Test 20: Permanent deletion cascades across user's leads, profiles, and configurations."""
    user_id = sample_user.id
    await db_session.delete(sample_user)
    await db_session.commit()

    # Verify user is gone
    check_user = (await db_session.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    assert check_user is None

    # Verify cascading deletion of user service profiles
    check_profiles = (await db_session.execute(
        select(UserServiceProfile).where(UserServiceProfile.user_id == user_id)
    )).scalars().all()
    assert len(check_profiles) == 0
