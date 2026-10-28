from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, Text, JSON, Float
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class ServiceCategory(Base):
    """Catalog of starter and custom service categories."""
    __tablename__ = "service_categories"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(128), unique=True, index=True, nullable=False)
    name = Column(String(255), nullable=False)
    description = Column(Text, nullable=True)
    icon = Column(String(64), default="Briefcase")
    is_starter = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class UserServiceProfile(Base):
    """User-configured service capabilities."""
    __tablename__ = "user_service_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    service_name = Column(String(255), nullable=False)
    category = Column(String(128), nullable=False)
    description = Column(Text, nullable=False)
    
    # Matching rules
    keywords = Column(JSON, default=list)  # List of strings
    synonyms = Column(JSON, default=list)  # Synonyms/related terminology
    problems_solved = Column(JSON, default=list)  # Problems the user solves
    deliverables = Column(JSON, default=list)  # Concrete deliverables
    technologies = Column(JSON, default=list)  # Tech stack
    
    # Financial & Target preferences
    min_budget = Column(Float, nullable=True)
    preferred_clients = Column(JSON, default=list)
    excluded_work = Column(JSON, default=list)  # Excluded work/technologies
    preferred_project_types = Column(JSON, default=list)  # e.g. ["mvp", "automation_script", "api_integration"]
    excluded_project_types = Column(JSON, default=list)   # e.g. ["wordpress", "crypto", "seo_marketing"]
    remote_preferences = Column(String(64), default="remote_only")  # "remote_only", "us_only", "worldwide", "any"
    preferred_engagement_types = Column(JSON, default=lambda: ["fixed_price", "hourly_contract"])  # "fixed_price", "hourly_contract", "retainer"
    experience_level = Column(String(64), default="Senior / Specialist")
    portfolio_urls = Column(JSON, default=list)
    
    # Outreach Generation Guidance
    tone = Column(String(64), default="Professional & Practical")
    prohibited_claims = Column(JSON, default=list)  # Claims the AI must never make
    
    is_active = Column(Boolean, default=True, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationships
    user = relationship("User", back_populates="service_profiles")
    leads = relationship("Lead", back_populates="matched_service")


class UserKeywordRule(Base):
    """Global keyword and subreddit filtering rules for a user."""
    __tablename__ = "user_keyword_rules"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)

    required_keywords = Column(JSON, default=list)
    optional_keywords = Column(JSON, default=list)
    negative_keywords = Column(JSON, default=list)
    target_subreddits = Column(JSON, default=lambda: [
        "forhire", "freelance_forhire", "freelance", "smallbusiness", 
        "startups", "automation", "webdev", "Python", "business"
    ])
    excluded_subreddits = Column(JSON, default=list)
    enabled_sources = Column(JSON, default=lambda: ["reddit", "hacker_news", "job_feed"], nullable=False)
    language = Column(String(16), default="en")
    max_post_age_hours = Column(Integer, default=48)
    min_intent_score = Column(Integer, default=50)
    min_relevance_threshold = Column(Integer, default=50)
    
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    # Relationship
    user = relationship("User", back_populates="keyword_rules")
