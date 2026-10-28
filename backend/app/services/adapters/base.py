from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


@dataclass
class NormalizedPost:
    """Canonical post schema produced by all ingestion adapters."""
    source_type: str  # 'reddit', 'hacker_news', 'job_feed'
    external_id: str  # Unique external identifier, e.g. 't3_10abcde', 'hn_39827110', 'feed_12345'
    title: str
    body: str
    community: str  # Subreddit name, HN forum tag, or job feed category
    url: str
    permalink: str
    author: Optional[str]
    post_created_at: datetime
    discovered_at: datetime = field(default_factory=utcnow)
    score: int = 1
    num_comments: int = 0
    is_deleted: bool = False
    raw_metadata: Dict[str, Any] = field(default_factory=dict)

    @property
    def reddit_post_id(self) -> str:
        """Backward-compatibility accessor mapping external_id to legacy reddit_post_id."""
        return self.external_id

    @property
    def subreddit(self) -> str:
        """Backward-compatibility accessor mapping community to legacy subreddit."""
        return self.community

    def to_discovered_post_dict(self) -> Dict[str, Any]:
        """Serializes normalized post into kwargs suitable for DiscoveredPost model instantiation."""
        return {
            "reddit_post_id": self.external_id,
            "source_type": self.source_type,
            "external_id": self.external_id,
            "title": self.title,
            "body": self.body,
            "subreddit": self.community,
            "url": self.url,
            "permalink": self.permalink,
            "author": self.author,
            "post_created_at": self.post_created_at,
            "discovered_at": self.discovered_at,
            "score": self.score,
            "num_comments": self.num_comments,
            "raw_metadata": self.raw_metadata,
        }


@dataclass
class SourceHealthMeta:
    """Fine-grained operational health telemetry for an individual ingestion source."""
    source_name: str
    adapter_used: str
    http_status: int = 200
    response_time_ms: int = 0
    posts_returned: int = 0
    new_posts_count: int = 0
    rate_limit_remaining: int = 100
    rate_limit_reset_timestamp: Optional[float] = None
    oldest_timestamp: Optional[datetime] = None
    newest_timestamp: Optional[datetime] = None
    error_message: Optional[str] = None
    is_stale: bool = False
    fallback_triggered: bool = False
    fallback_source: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        """Converts health metadata into a dictionary compatible with legacy scan meta format."""
        return {
            "source_name": self.source_name,
            "active_source_adapter": self.adapter_used,
            "adapter_used": self.adapter_used,
            "http_status": self.http_status,
            "response_time_ms": self.response_time_ms,
            "posts_returned": self.posts_returned,
            "new_posts_count": self.new_posts_count,
            "rate_limit_remaining": self.rate_limit_remaining,
            "rate_limit_reset_timestamp": self.rate_limit_reset_timestamp,
            "oldest_timestamp": self.oldest_timestamp,
            "newest_timestamp": self.newest_timestamp,
            "error": self.error_message,
            "error_message": self.error_message,
            "is_stale": self.is_stale,
            "fallback_triggered": self.fallback_triggered,
            "fallback_source": self.fallback_source,
        }


@dataclass
class SourceFetchResult:
    """Standardized batch result returned by any SourceAdapter."""
    posts: List[NormalizedPost]
    next_cursor: Optional[str]
    health_meta: SourceHealthMeta


class SourceAdapter(ABC):
    """
    Abstract contract for multi-source ingestion adapters.
    Each adapter isolates external network transport, rate-limiting,
    and schema transformation into normalized posts.
    """

    @property
    @abstractmethod
    def source_name(self) -> str:
        """Normalized source type identifier (e.g. 'reddit', 'hacker_news', 'job_feed')."""
        pass

    @property
    @abstractmethod
    def adapter_id(self) -> str:
        """Concrete adapter identifier (e.g. 'reddit_oauth', 'hn_algolia', 'job_feed_remoteok')."""
        pass

    @abstractmethod
    async def fetch_posts(
        self,
        cursor: Optional[str] = None,
        limit: int = 25,
        **kwargs
    ) -> SourceFetchResult:
        """Fetches and normalizes a batch of posts from the target source."""
        pass

    @abstractmethod
    def is_available(self) -> bool:
        """Returns True if the source is configured and operational."""
        pass
