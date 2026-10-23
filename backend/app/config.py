import os
from typing import List
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    PROJECT_NAME: str = "Reddit Freelance Lead Finder & AI Outreach Assistant"
    API_V1_PREFIX: str = "/api/v1"
    ENVIRONMENT: str = "development"
    DEBUG: bool = True

    # Database: Async SQLAlchemy URL (PostgreSQL in production, SQLite fallback for dev/testing)
    DATABASE_URL: str = Field(
        default="sqlite+aiosqlite:///./reddit_leads.db",
        description="Async database connection string. e.g. postgresql+asyncpg://user:pass@host/db or sqlite+aiosqlite:///./db.sqlite"
    )

    # Security
    SECRET_KEY: str = Field(
        default="09d25e094faa6ca2556c818166b7a9563b93f7099f6f0f4caa6cf63b88e8d3e7",
        description="Secret key for JWT generation"
    )
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # Encryption key for sensitive secrets at rest (Fernet URL-safe base64-encoded 32-byte key)
    # Generated default key for local/demo dev; should be set via env in production
    ENCRYPTION_KEY: str = Field(
        default="zE7vB5sUvX7zW2p1x9mQ0kL4nJ6rT8vY3bF1aC5dE7g=",
        description="Fernet 32-byte url-safe base64 key for encrypting API tokens at rest"
    )

    # Reddit API Credentials
    REDDIT_CLIENT_ID: str = Field(default="", description="Reddit OAuth App Client ID")
    REDDIT_CLIENT_SECRET: str = Field(default="", description="Reddit OAuth App Client Secret")
    REDDIT_USER_AGENT: str = Field(
        default="web:com.freelanceleads.finder:v1.0.0 (by /u/FreelanceFinderApp)",
        description="Reddit API User-Agent complying with Reddit API guidelines"
    )
    REDDIT_DEMO_MODE: bool = Field(
        default=True,
        description="If True or if credentials missing, operates in realistic demo-data mode"
    )

    # AI Provider Defaults
    OPENROUTER_API_KEY: str = Field(default="", description="OpenRouter API Key")
    OPENROUTER_BASE_URL: str = "https://openrouter.ai/api/v1"
    DEFAULT_MODEL_CLASSIFICATION: str = "meta-llama/llama-3.3-70b-instruct"
    DEFAULT_MODEL_PROPOSAL: str = "anthropic/claude-3.5-haiku"
    MAX_DAILY_TOKEN_LIMIT: int = 250000
    MAX_DAILY_SPEND_LIMIT_USD: float = 10.0
    MAX_CALLS_PER_SCAN: int = 15

    # TypeSafe AI (Jev Decision Model) Settings
    TYPESAFE_API_KEY: str = Field(default="", description="TypeSafe AI API Key (jv_live_...)")
    TYPESAFE_BASE_URL: str = "https://api.typesafe.ai/v1"
    JEV_MODEL: str = "jev-latest"
    USE_JEV_FILTER: bool = Field(default=True, description="Enable Jev non-autoregressive decision model for post & subreddit filtering")

    # Telegram Defaults
    TELEGRAM_BOT_TOKEN: str = Field(default="", description="Telegram Bot API Token")
    TELEGRAM_DEFAULT_CHAT_ID: str = Field(default="", description="Default Telegram Chat ID")

    # Polling & Scheduling
    SCAN_INTERVAL_MINUTES: int = 5
    MARKET_RESEARCH_INTERVAL_HOURS: int = 24
    OUTBOX_WORKER_INTERVAL_SECONDS: int = 30
    DEFAULT_MAX_POST_AGE_HOURS: int = 48

    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:3000",
        "http://localhost:8000",
        "http://127.0.0.1:3000",
        "http://127.0.0.1:8000",
        "*"
    ]

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore"
    )


settings = Settings()
