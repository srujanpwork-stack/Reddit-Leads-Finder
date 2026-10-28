from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, JSON, ForeignKey, Index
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
    
    # Phase 5 Source-Health Monitoring fields
    last_successful_request_at = Column(DateTime(timezone=True), nullable=True)
    last_post_retrieved_at = Column(DateTime(timezone=True), nullable=True)
    total_requests_count = Column(Integer, default=0)
    failed_requests_count = Column(Integer, default=0)
    rate_limit_events_count = Column(Integer, default=0)
    last_http_status = Column(Integer, default=200)
    oldest_post_timestamp = Column(DateTime(timezone=True), nullable=True)
    newest_post_timestamp = Column(DateTime(timezone=True), nullable=True)
    active_source_adapter = Column(String(64), default="reddit_oauth")
    fallback_triggered = Column(Boolean, default=False)
    fallback_source = Column(String(64), nullable=True)
    fallback_latency_ms = Column(Integer, default=0)
    stale_response_count = Column(Integer, default=0)
    metrics = Column(JSON, default=dict)
    
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class SourceHealthLog(Base):
    """Fine-grained audit trail of each source fetch batch."""
    __tablename__ = "source_health_logs"

    id = Column(Integer, primary_key=True, index=True)
    source_name = Column(String(64), index=True, nullable=False)
    adapter_used = Column(String(64), nullable=False)
    http_status = Column(Integer, default=200)
    response_time_ms = Column(Integer, default=0)
    posts_returned = Column(Integer, default=0)
    new_posts_discovered = Column(Integer, default=0)
    oldest_timestamp = Column(DateTime(timezone=True), nullable=True)
    newest_timestamp = Column(DateTime(timezone=True), nullable=True)
    cursor_in = Column(String(255), nullable=True)
    cursor_out = Column(String(255), nullable=True)
    is_stale = Column(Boolean, default=False)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    __table_args__ = (
        Index("idx_source_health_logs_source_time", "source_name", "created_at"),
    )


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
