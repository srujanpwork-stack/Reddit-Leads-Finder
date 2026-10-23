import os
import pytest
import pytest_asyncio
from typing import AsyncGenerator
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker
from app.database import Base
from app.models.user import User
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.ai import AIProviderConfig
from app.models.notification import TelegramConfig
from app.security import get_password_hash

# Use an in-memory SQLite database for isolated test execution
TEST_DB_URL = "sqlite+aiosqlite:///:memory:"

test_engine = create_async_engine(
    TEST_DB_URL,
    echo=False,
    connect_args={"check_same_thread": False}
)

TestSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False
)


@pytest_asyncio.fixture(scope="function")
async def db_session() -> AsyncGenerator[AsyncSession, None]:
    """Provides a clean in-memory database session with fresh schema for every test."""
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with TestSessionLocal() as session:
        yield session

    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)


@pytest_asyncio.fixture
async def sample_user(db_session: AsyncSession) -> User:
    """Creates a sample test user with service profile and keyword rules."""
    user = User(
        email="test_freelancer@example.com",
        password_hash=get_password_hash("password123"),
        full_name="Morgan Tech (Automation Engineer)",
        timezone="UTC",
        is_active=True
    )
    db_session.add(user)
    await db_session.flush()

    service = UserServiceProfile(
        user_id=user.id,
        service_name="Python Scripting & Automation",
        category="Python Scripting & Task Automation",
        description="I build custom Python scrapers, API integrations, and automation scripts.",
        keywords=["python script", "automate python", "cron job", "scraper", "playwright"],
        synonyms=["cli tool", "background task", "automation bot"],
        problems_solved=["Manual data entry", "Scraper crashes"],
        deliverables=["Python script", "Docker setup", "Documentation"],
        technologies=["Python", "FastAPI", "Playwright", "Docker"],
        min_budget=200.0,
        preferred_clients=["Small businesses", "Founders"],
        excluded_work=["WordPress plugins"],
        tone="Professional and practical",
        prohibited_claims=["Never claim to have reviewed code not shared."],
        is_active=True
    )
    db_session.add(service)

    keyword_rule = UserKeywordRule(
        user_id=user.id,
        required_keywords=[],
        optional_keywords=["hiring", "looking for", "need help", "automate", "python"],
        negative_keywords=["[FOR HIRE]", "for hire", "homework", "free help"],
        target_subreddits=["forhire", "automation", "smallbusiness", "Python"],
        min_intent_score=50,
        min_relevance_threshold=50
    )
    db_session.add(keyword_rule)

    ai_cfg = AIProviderConfig(
        user_id=user.id,
        provider_type="openrouter",
        daily_token_limit=10000,
        daily_spend_limit=5.0,
        max_calls_per_scan=5,
        is_active=True
    )
    db_session.add(ai_cfg)

    tg_cfg = TelegramConfig(
        user_id=user.id,
        is_enabled=True,
        chat_id="123456789",
        min_lead_score=70,
        high_priority_only=False,
        include_ai_draft=True
    )
    db_session.add(tg_cfg)

    await db_session.commit()
    await db_session.refresh(user)
    return user
