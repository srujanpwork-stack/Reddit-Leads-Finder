from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Float, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class AIProviderConfig(Base):
    """User-specific AI provider settings and usage caps."""
    __tablename__ = "ai_provider_configs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)

    provider_type = Column(String(32), default="openrouter")  # openrouter, antigravity
    api_key_encrypted = Column(String(512), nullable=True)
    
    selected_model_classification = Column(String(128), default="meta-llama/llama-3.3-70b-instruct")
    selected_model_proposal = Column(String(128), default="anthropic/claude-3.5-haiku")
    
    # TypeSafe AI Jev Decision Model Configuration
    typesafe_api_key_encrypted = Column(String(512), nullable=True)
    use_jev_filtering = Column(Boolean, default=True)
    jev_model = Column(String(64), default="jev-latest")

    daily_token_limit = Column(Integer, default=250000)
    daily_spend_limit = Column(Float, default=10.0)
    max_calls_per_scan = Column(Integer, default=15)
    
    is_active = Column(Boolean, default=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationship
    user = relationship("User", back_populates="ai_config")


class AIUsageRecord(Base):
    """Granular log of model token and cost consumption."""
    __tablename__ = "ai_usage_records"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="SET NULL"), nullable=True)

    provider_type = Column(String(32), default="openrouter")
    model = Column(String(128), nullable=False)
    call_type = Column(String(32), default="proposal")  # classification, proposal, market_research
    
    prompt_tokens = Column(Integer, default=0)
    completion_tokens = Column(Integer, default=0)
    total_tokens = Column(Integer, default=0)
    estimated_cost = Column(Float, default=0.0)

    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    # Relationship
    user = relationship("User", back_populates="ai_usage")

    __table_args__ = (
        Index("idx_ai_usage_user_date", "user_id", "created_at"),
    )
