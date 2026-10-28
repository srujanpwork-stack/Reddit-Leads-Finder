from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, DateTime, Text, JSON, ForeignKey, Index, UniqueConstraint
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class PipelineStageLog(Base):
    """
    Stage-by-stage audit trail recording every pipeline decision,
    transition, score snapshot, and rejection reason code.
    """
    __tablename__ = "pipeline_stage_logs"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("discovered_posts.id", ondelete="CASCADE"), nullable=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)

    stage = Column(String(64), nullable=False, index=True)      # retrieval, normalization, deduplication, heuristic_filter, jev_classification, scoring, qualification, notification_eligibility, notification_dispatch
    status = Column(String(32), nullable=False, index=True)     # passed, rejected, qualified, queued, delivered, retried, failed, error
    reason_code = Column(String(64), nullable=True, index=True) # duplicate, self_promotion, low_buying_intent, no_service_match, etc.
    reason_details = Column(Text, nullable=True)
    metrics = Column(JSON, default=dict)

    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    # Relationships
    post = relationship("DiscoveredPost", backref="stage_logs")
    user = relationship("User", backref="stage_logs")
    lead = relationship("Lead", backref="stage_logs")

    __table_args__ = (
        Index("idx_pipeline_stage_logs_user_stage", "user_id", "stage", "status"),
        Index("idx_pipeline_stage_logs_reason", "reason_code"),
    )


class PostEvalLabel(Base):
    """
    Ground-truth human labels for measuring precision, recall,
    and stage-by-stage false negative rates.
    """
    __tablename__ = "post_eval_labels"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("discovered_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    label = Column(String(32), nullable=False, index=True)      # relevant_direct, relevant_emerging, irrelevant, uncertain
    notes = Column(Text, nullable=True)
    reviewer = Column(String(64), default="user")

    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    post = relationship("DiscoveredPost", backref="eval_labels")
    user = relationship("User", backref="eval_labels")

    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_post_eval_labels_post_user"),
        Index("idx_post_eval_labels_label", "label"),
    )
