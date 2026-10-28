import logging
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
from app.services.reddit_client import reddit_client
from app.services.adapters.base import SourceAdapter, NormalizedPost, SourceHealthMeta, SourceFetchResult

logger = logging.getLogger(__name__)


class RedditSourceAdapter(SourceAdapter):
    """
    Ingestion adapter for Reddit communities.
    Wraps RedditClient with support for OAuth2, Arctic Shift mirror,
    and automatic fallback to realistic simulator.
    """

    @property
    def source_name(self) -> str:
        return "reddit"

    @property
    def adapter_id(self) -> str:
        if reddit_client.is_live_configured:
            return "reddit_oauth"
        return "arctic_shift"

    def is_available(self) -> bool:
        return True

    async def fetch_posts(
        self,
        cursor: Optional[str] = None,
        limit: int = 25,
        subreddits: Optional[List[str]] = None,
        **kwargs
    ) -> SourceFetchResult:
        target_subs = subreddits or ["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"]
        
        posts_data, next_cursor, scan_meta = await reddit_client.fetch_recent_posts(
            subreddits=target_subs,
            limit=limit,
            after_cursor=cursor
        )

        normalized_posts: List[NormalizedPost] = []
        for p in posts_data:
            created_at = p.get("post_created_at")
            if isinstance(created_at, str):
                try:
                    dt = datetime.fromisoformat(created_at.replace("Z", "+00:00"))
                except Exception:
                    dt = datetime.now(timezone.utc)
            elif isinstance(created_at, datetime):
                dt = created_at
            else:
                dt = datetime.now(timezone.utc)

            normalized = NormalizedPost(
                source_type="reddit",
                external_id=p["reddit_post_id"],
                title=p["title"],
                body=p.get("body") or "",
                community=p.get("subreddit") or "forhire",
                url=p.get("url") or f"https://reddit.com{p.get('permalink', '')}",
                permalink=p.get("permalink") or f"/r/{p.get('subreddit')}/comments/{p['reddit_post_id']}",
                author=p.get("author"),
                post_created_at=dt,
                score=p.get("score", 1),
                num_comments=p.get("num_comments", 0),
                raw_metadata=p.get("raw_metadata") or {"flair": p.get("link_flair_text")}
            )
            normalized_posts.append(normalized)

        health_meta = SourceHealthMeta(
            source_name=self.source_name,
            adapter_used=scan_meta.get("active_source_adapter", self.adapter_id),
            http_status=scan_meta.get("http_status", 200),
            response_time_ms=scan_meta.get("response_time_ms", 0),
            posts_returned=len(normalized_posts),
            rate_limit_remaining=scan_meta.get("rate_limit_remaining", 100),
            oldest_timestamp=scan_meta.get("oldest_timestamp"),
            newest_timestamp=scan_meta.get("newest_timestamp"),
            error_message=scan_meta.get("error") or scan_meta.get("last_error"),
            is_stale=scan_meta.get("is_stale", False),
            fallback_triggered=scan_meta.get("fallback_triggered", False),
            fallback_source=scan_meta.get("fallback_source")
        )

        return SourceFetchResult(
            posts=normalized_posts,
            next_cursor=next_cursor,
            health_meta=health_meta
        )
