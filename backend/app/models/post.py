from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Boolean, DateTime, Text, JSON, Index
from sqlalchemy.orm import relationship
from app.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class DiscoveredPost(Base):
    """Raw and normalized posts discovered from Reddit."""
    __tablename__ = "discovered_posts"

    id = Column(Integer, primary_key=True, index=True)
    reddit_post_id = Column(String(64), unique=True, index=True, nullable=False)
    title = Column(String(512), nullable=False)
    body = Column(Text, nullable=True)
    subreddit = Column(String(128), index=True, nullable=False)
    url = Column(String(1024), nullable=False)
    permalink = Column(String(512), nullable=False)
    author = Column(String(128), nullable=True)
    
    post_created_at = Column(DateTime(timezone=True), index=True, nullable=False)
    discovered_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    score = Column(Integer, default=1)
    num_comments = Column(Integer, default=0)
    
    is_deleted = Column(Boolean, default=False)
    last_checked_at = Column(DateTime(timezone=True), default=utcnow)
    raw_metadata = Column(JSON, default=dict)

    # Multi-source expansion (Phase 8)
    source_type = Column(String(32), default="reddit", index=True, nullable=False)  # reddit, hacker_news, job_feed
    external_id = Column(String(128), default="", index=True, nullable=False)

    # Relationships
    leads = relationship("Lead", back_populates="post", cascade="all, delete-orphan")

    __table_args__ = (
        Index("idx_discovered_posts_sub_created", "subreddit", "post_created_at"),
        Index("idx_discovered_posts_source_created", "source_type", "post_created_at"),
    )
