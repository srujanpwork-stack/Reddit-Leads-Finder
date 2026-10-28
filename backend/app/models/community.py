from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Float, DateTime, Text, JSON, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class DemandSignal(Base):
    """
    Structured demand signals extracted from discovered posts and qualified leads.
    Tracks recurring client problems, solution categories, and technologies.
    """
    __tablename__ = "demand_signals"

    id = Column(Integer, primary_key=True, index=True)
    post_id = Column(Integer, ForeignKey("discovered_posts.id", ondelete="CASCADE"), nullable=True, index=True)
    lead_id = Column(Integer, ForeignKey("leads.id", ondelete="SET NULL"), nullable=True, index=True)

    community_source = Column(String(64), nullable=False, index=True)
    opportunity_class = Column(String(32), nullable=False, index=True)  # direct, emerging
    business_problem = Column(Text, nullable=False)
    solution_category = Column(String(64), nullable=False, index=True)
    technologies_involved = Column(JSON, default=list, nullable=False)
    customer_context = Column(Text, nullable=True)
    buying_intent_evidence = Column(Text, nullable=True)
    recurrence_count = Column(Integer, default=1, nullable=False)

    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    post = relationship("DiscoveredPost", backref="demand_signals")
    lead = relationship("Lead", backref="demand_signals")

    __table_args__ = (
        Index("idx_demand_signals_source_cat", "community_source", "solution_category"),
    )


class CandidateCommunity(Base):
    """
    Candidate subreddits proposed from recurring demand signals,
    tracked through trialing, yield ranking, and controlled promotion.
    """
    __tablename__ = "candidate_communities"

    id = Column(Integer, primary_key=True, index=True)
    subreddit = Column(String(64), unique=True, nullable=False, index=True)
    discovery_rationale = Column(Text, nullable=False)
    matched_solution_categories = Column(JSON, default=list, nullable=False)

    status = Column(String(32), default="suggested", nullable=False, index=True)  # suggested, trialing, trialed, promoted, rejected
    trial_posts_examined = Column(Integer, default=0, nullable=False)
    trial_qualified_leads = Column(Integer, default=0, nullable=False)
    direct_yield_count = Column(Integer, default=0, nullable=False)
    emerging_yield_count = Column(Integer, default=0, nullable=False)
    yield_per_100 = Column(Float, default=0.0, nullable=False, index=True)
    reliability_score = Column(Float, default=100.0, nullable=False)
    freshness_score = Column(Float, default=100.0, nullable=False)
    median_post_age_hours = Column(Float, default=0.0, nullable=False)
    exploration_cost_units = Column(Integer, default=0, nullable=False)

    last_trialed_at = Column(DateTime(timezone=True), nullable=True)
    promoted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    trial_runs = relationship("CommunityTrialRun", back_populates="candidate", cascade="all, delete-orphan", order_by="desc(CommunityTrialRun.created_at)")

    __table_args__ = (
        Index("idx_candidate_communities_status_yield", "status", "yield_per_100"),
    )


class CommunityTrialRun(Base):
    """
    Individual evaluation sample batch run on a candidate subreddit.
    Records sample size, qualification yield, direct/emerging distribution,
    and post freshness.
    """
    __tablename__ = "community_trial_runs"

    id = Column(Integer, primary_key=True, index=True)
    candidate_id = Column(Integer, ForeignKey("candidate_communities.id", ondelete="SET NULL"), nullable=True, index=True)
    subreddit = Column(String(64), nullable=False, index=True)
    sample_size = Column(Integer, default=50, nullable=False)
    posts_retrieved = Column(Integer, default=0, nullable=False)
    passed_prefilter = Column(Integer, default=0, nullable=False)
    qualified_leads = Column(Integer, default=0, nullable=False)
    class_a_direct_count = Column(Integer, default=0, nullable=False)
    class_b_emerging_count = Column(Integer, default=0, nullable=False)
    yield_per_100 = Column(Float, default=0.0, nullable=False)
    median_age_hours = Column(Float, default=0.0, nullable=False)
    status = Column(String(32), default="completed", nullable=False)  # running, completed, failed
    error_message = Column(Text, nullable=True)
    trial_summary = Column(JSON, default=dict, nullable=True)

    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationships
    candidate = relationship("CandidateCommunity", back_populates="trial_runs")

    __table_args__ = (
        Index("idx_trial_runs_sub_created", "subreddit", "created_at"),
    )
