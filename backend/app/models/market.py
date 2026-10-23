from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, JSON, Float, ForeignKey, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class MarketResearchRun(Base):
    """Daily market research execution record."""
    __tablename__ = "market_research_runs"

    id = Column(Integer, primary_key=True, index=True)
    run_date = Column(DateTime(timezone=True), default=utcnow, index=True)
    status = Column(String(32), default="completed")  # running, completed, failed
    posts_analyzed = Column(Integer, default=0)
    niches_discovered = Column(Integer, default=0)
    error_message = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationships
    niches = relationship("MarketNiche", back_populates="run", cascade="all, delete-orphan", order_by="desc(MarketNiche.overall_score)")


class MarketNiche(Base):
    """Ranked freelance niche opportunity discovered independently of user keywords."""
    __tablename__ = "market_niches"

    id = Column(Integer, primary_key=True, index=True)
    run_id = Column(Integer, ForeignKey("market_research_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    
    niche_name = Column(String(255), nullable=False)
    target_customer = Column(String(255), nullable=False)
    customer_problem = Column(Text, nullable=False)
    opportunity_rationale = Column(Text, nullable=False)

    # Niche Factor Scoring
    demand_score = Column(Float, default=0.0)             # weight 30%
    supply_score = Column(Float, default=0.0)             # weight 25% (supply gap evidence)
    willingness_to_pay_score = Column(Float, default=0.0) # weight 20%
    feasibility_score = Column(Float, default=0.0)        # weight 15% (beginner deliverable in 1 week)
    repeatability_score = Column(Float, default=0.0)      # weight 10%
    overall_score = Column(Float, default=0.0, index=True)# 0 - 100
    
    confidence_level = Column(String(16), default="Medium")  # High, Medium, Low
    
    # Detailed Evidence
    demand_evidence = Column(JSON, default=dict)
    supply_evidence = Column(JSON, default=dict)
    
    # Delivery Package
    suggested_package = Column(Text, nullable=False)
    learning_difficulty = Column(String(32), default="Beginner (< 1 week)")
    starter_price_estimate = Column(String(128), default="$250 - $750 (starter)")
    validation_steps = Column(JSON, default=list)

    is_saved = Column(Boolean, default=False, index=True)
    is_dismissed = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationships
    run = relationship("MarketResearchRun", back_populates="niches")
    evidence_items = relationship("MarketEvidence", back_populates="niche", cascade="all, delete-orphan")


class MarketEvidence(Base):
    """Specific Reddit posts or signals supporting niche analysis."""
    __tablename__ = "market_evidence"

    id = Column(Integer, primary_key=True, index=True)
    niche_id = Column(Integer, ForeignKey("market_niches.id", ondelete="CASCADE"), nullable=False, index=True)
    post_id = Column(Integer, ForeignKey("discovered_posts.id", ondelete="SET NULL"), nullable=True)
    
    source_url = Column(String(1024), nullable=False)
    title = Column(String(512), nullable=False)
    excerpt = Column(Text, nullable=True)
    post_date = Column(DateTime(timezone=True), nullable=True)
    signal_type = Column(String(32), default="demand")  # demand, supply, willingness_to_pay
    
    created_at = Column(DateTime(timezone=True), default=utcnow)

    # Relationship
    niche = relationship("MarketNiche", back_populates="evidence_items")
