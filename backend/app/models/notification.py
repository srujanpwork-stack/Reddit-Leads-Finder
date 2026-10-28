from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, JSON, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class TelegramConfig(Base):
    """User Telegram bot connection and delivery rules."""
    __tablename__ = "telegram_configs"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)

    bot_token_encrypted = Column(String(512), nullable=True)
    chat_id = Column(String(128), nullable=True)
    is_enabled = Column(Boolean, default=False)
    
    min_lead_score = Column(Integer, default=70)
    high_priority_only = Column(Boolean, default=True)
    priority_filter = Column(String(32), default="medium_high")
    notify_direct_opportunities = Column(Boolean, default=True)
    notify_emerging_opportunities = Column(Boolean, default=True)
    min_direct_score = Column(Integer, default=50)
    min_emerging_score = Column(Integer, default=55)
    include_ai_draft = Column(Boolean, default=True)
    send_daily_market_report = Column(Boolean, default=False)
    
    quiet_hours_start = Column(String(8), nullable=True)  # "22:00"
    quiet_hours_end = Column(String(8), nullable=True)    # "08:00"
    cooldown_seconds = Column(Integer, default=60)
    daily_limit = Column(Integer, default=50)

    last_sent_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationship
    user = relationship("User", back_populates="telegram_config")


class NotificationOutbox(Base):
    """Reliable persistent delivery queue for outbound notifications."""
    __tablename__ = "notification_outbox"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)

    channel = Column(String(32), default="telegram")  # telegram
    message_type = Column(String(32), default="lead_alert")  # lead_alert, market_report, system_alert
    idempotency_key = Column(String(128), unique=True, index=True, nullable=True)
    payload = Column(JSON, default=dict)
    
    status = Column(String(32), default="pending", index=True)  # pending, sending, delivered, retry_scheduled, failed_permanently, discarded
    retry_count = Column(Integer, default=0)
    max_retries = Column(Integer, default=5)
    backoff_factor = Column(Integer, default=2)
    next_retry_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    last_attempt_at = Column(DateTime(timezone=True), nullable=True)
    
    sent_at = Column(DateTime(timezone=True), nullable=True)
    error_message = Column(Text, nullable=True)
    status_history = Column(JSON, default=list)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    # Relationship
    lead = relationship("Lead", back_populates="notifications")

    __table_args__ = (
        Index("idx_outbox_status_next_retry", "status", "next_retry_at"),
    )
