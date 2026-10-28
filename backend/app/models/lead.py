from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, JSON, Float, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class Lead(Base):
    """A qualified opportunity matched to a user's service profile."""
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    post_id = Column(Integer, ForeignKey("discovered_posts.id", ondelete="CASCADE"), nullable=False, index=True)
    service_id = Column(Integer, ForeignKey("user_service_profiles.id", ondelete="SET NULL"), nullable=True, index=True)

    status = Column(String(32), default="new", index=True)  # new, saved, contacted, responded, converted, dismissed
    priority = Column(String(16), default="medium", index=True)  # high, medium, low
    opportunity_class = Column(String(16), default="direct", index=True)  # direct (Class A), emerging (Class B)
    budget_status = Column(String(16), default="unstated", index=True)  # explicit, unstated, unpaid
    deadline_status = Column(String(16), default="unstated", index=True)  # explicit, unstated

    # User Feedback & Granular Outcome Tracking (Phase 3)
    user_feedback = Column(String(32), nullable=True, index=True)  # relevant, not_relevant, pursued
    feedback_reason = Column(String(64), nullable=True)  # wrong_tech, budget_too_low, location_mismatch, not_hiring, low_quality, great_fit
    feedback_notes = Column(Text, nullable=True)
    outcome_status = Column(String(32), nullable=True, index=True)  # replied, discussion_started, proposal_requested, won, lost, closed_no_response
    outcome_updated_at = Column(DateTime(timezone=True), nullable=True)

    # Lead Intelligence & Strategic Approach (Phase 7)
    client_approach = Column(JSON, default=dict)  # pitch_type, angle_name, rationale, first_step_offer, pricing_framing, pitfalls_to_watch
    extracted_problem = Column(Text, nullable=True)
    potential_solution = Column(Text, nullable=True)
    technologies_involved = Column(JSON, default=list)
    approach_pitch_type = Column(String(64), nullable=True, index=True)  # fixed_price_mvp, hourly_troubleshooting, exploratory_discovery_audit, monthly_retainer

    # Multi-Source Expansion (Phase 8)
    source_type = Column(String(32), default="reddit", index=True, nullable=False)  # reddit, hacker_news, job_feed

    # Explainable Scoring (0 - 100)
    total_score = Column(Integer, default=0, index=True)
    buying_intent_score = Column(Integer, default=0)    # max 30
    service_match_score = Column(Integer, default=0)    # max 25
    recency_score = Column(Integer, default=0)          # max 15
    specificity_score = Column(Integer, default=0)      # max 10
    payment_evidence_score = Column(Integer, default=0) # max 10
    feasibility_score = Column(Integer, default=0)      # max 10
    
    score_explanation = Column(JSON, default=dict)      # reasoning, evidence quotes, uncertainties
    notes = Column(Text, nullable=True)

    # Manual conversion funnel timestamps
    contacted_at = Column(DateTime(timezone=True), nullable=True)
    responded_at = Column(DateTime(timezone=True), nullable=True)
    converted_at = Column(DateTime(timezone=True), nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    user = relationship("User", back_populates="leads")
    post = relationship("DiscoveredPost", back_populates="leads")
    matched_service = relationship("UserServiceProfile", back_populates="leads")
    generated_messages = relationship("GeneratedMessage", back_populates="lead", cascade="all, delete-orphan", order_by="desc(GeneratedMessage.version)")
    status_history = relationship("LeadStatusHistory", back_populates="lead", cascade="all, delete-orphan")
    feedback_entries = relationship("LeadFeedback", back_populates="lead", cascade="all, delete-orphan", order_by="desc(LeadFeedback.created_at)")
    notifications = relationship("NotificationOutbox", back_populates="lead", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_leads_user_status_priority", "user_id", "status", "priority"),
        Index("idx_leads_user_post", "user_id", "post_id", unique=True),
        Index("idx_leads_user_feedback", "user_id", "user_feedback"),
        Index("idx_leads_outcome_status", "user_id", "outcome_status"),
        Index("idx_leads_approach_pitch_type", "user_id", "approach_pitch_type"),
        Index("idx_leads_source_type", "user_id", "source_type"),
    )


class GeneratedMessage(Base):
    """Personalized outreach proposals and Reddit DM drafts."""
    __tablename__ = "generated_messages"

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    version = Column(Integer, default=1)
    
    reddit_dm_draft = Column(Text, nullable=False)
    detailed_proposal = Column(Text, nullable=True)
    why_relevant = Column(Text, nullable=True)
    suggested_deliverables = Column(JSON, default=list)
    clarification_questions = Column(JSON, default=list)
    confidence_note = Column(Text, nullable=True)

    model_used = Column(String(128), nullable=True)
    tokens_used = Column(Integer, default=0)
    cost = Column(Float, default=0.0)
    
    is_edited = Column(Boolean, default=False)
    user_edited_dm = Column(Text, nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationship
    lead = relationship("Lead", back_populates="generated_messages")


class LeadStatusHistory(Base):
    """Audit trail of status transitions for a lead."""
    __tablename__ = "lead_status_history"

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    old_status = Column(String(32), nullable=True)
    new_status = Column(String(32), nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationship
    lead = relationship("Lead", back_populates="status_history")


class LeadFeedback(Base):
    """Audit log of user relevance judgment and granular outcome feedback."""
    __tablename__ = "lead_feedback"

    id = Column(Integer, primary_key=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    feedback = Column(String(32), nullable=False)  # relevant, not_relevant, pursued
    outcome_status = Column(String(32), nullable=True)  # replied, discussion_started, proposal_requested, won, lost, closed_no_response
    reason = Column(String(64), nullable=True)  # wrong_tech, budget_too_low, location_mismatch, not_hiring, low_quality, great_fit
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationship
    lead = relationship("Lead", back_populates="feedback_entries")
    user = relationship("User")
