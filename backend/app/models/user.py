from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    password_hash = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=True)
    timezone = Column(String(64), default="UTC")
    is_active = Column(Boolean, default=True)
    is_superuser = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    service_profiles = relationship("UserServiceProfile", back_populates="user", cascade="all, delete-orphan")
    keyword_rules = relationship("UserKeywordRule", back_populates="user", cascade="all, delete-orphan", uselist=False)
    leads = relationship("Lead", back_populates="user", cascade="all, delete-orphan")
    ai_config = relationship("AIProviderConfig", back_populates="user", cascade="all, delete-orphan", uselist=False)
    telegram_config = relationship("TelegramConfig", back_populates="user", cascade="all, delete-orphan", uselist=False)
    ai_usage = relationship("AIUsageRecord", back_populates="user", cascade="all, delete-orphan")
    audit_events = relationship("ApplicationAuditEvent", back_populates="user", cascade="all, delete-orphan")
