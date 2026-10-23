from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, Text, JSON, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class SourceScanState(Base):
    """Tracks persistent scanner cursor, timestamps, and rate limit health."""
    __tablename__ = "source_scan_states"

    id = Column(Integer, primary_key=True, index=True)
    source_name = Column(String(64), unique=True, index=True, nullable=False)  # e.g., 'reddit_feed'
    
    last_successful_scan_at = Column(DateTime(timezone=True), nullable=True)
    next_scheduled_scan_at = Column(DateTime(timezone=True), nullable=True)
    last_post_cursor = Column(String(255), nullable=True)  # Reddit 'after' or last post ID
    posts_examined_count = Column(Integer, default=0)
    
    last_error = Column(Text, nullable=True)
    consecutive_failures = Column(Integer, default=0)
    rate_limit_remaining = Column(Integer, default=100)
    rate_limit_reset_at = Column(DateTime(timezone=True), nullable=True)
    
    health_status = Column(String(32), default="healthy")  # healthy, degraded, paused
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class ScheduledJobRun(Base):
    """Audit log of background jobs and scheduler runs."""
    __tablename__ = "scheduled_job_runs"

    id = Column(Integer, primary_key=True, index=True)
    job_name = Column(String(128), index=True, nullable=False)
    status = Column(String(32), default="running", index=True)  # running, success, failed
    
    started_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    duration_ms = Column(Integer, default=0)
    items_processed = Column(Integer, default=0)
    error_details = Column(Text, nullable=True)


class ApplicationAuditEvent(Base):
    """User and system audit trail for security and transparency."""
    __tablename__ = "application_audit_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    event_type = Column(String(64), index=True, nullable=False)  # auth, lead_status, config_change, export, wipe
    details = Column(JSON, default=dict)
    ip_address = Column(String(64), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    # Relationship
    user = relationship("User", back_populates="audit_events")
