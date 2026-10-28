import asyncio
import logging
from typing import Dict, List, Optional
from app.services.adapters.base import SourceAdapter, SourceFetchResult
from app.services.adapters.reddit_adapter import RedditSourceAdapter
from app.services.adapters.hacker_news_adapter import HackerNewsSourceAdapter
from app.services.adapters.job_feed_adapter import JobFeedSourceAdapter

logger = logging.getLogger(__name__)


class SourceAdapterRegistry:
    """
    Registry and concurrent orchestrator for all ingestion source adapters.
    Dispatches fetch tasks across enabled sources while honoring source isolation.
    """

    def __init__(self):
        self._adapters: Dict[str, SourceAdapter] = {}
        # Register default adapters
        self.register_adapter(RedditSourceAdapter())
        self.register_adapter(HackerNewsSourceAdapter())
        self.register_adapter(JobFeedSourceAdapter())

    def register_adapter(self, adapter: SourceAdapter):
        """Registers a source adapter under its source_name."""
        self._adapters[adapter.source_name] = adapter
        logger.debug(f"Registered source adapter: {adapter.source_name} ({adapter.adapter_id})")

    def get_adapter(self, source_name: str) -> Optional[SourceAdapter]:
        """Retrieves adapter instance by source name."""
        return self._adapters.get(source_name)

    def list_adapters(self) -> List[SourceAdapter]:
        """Returns list of all registered source adapters."""
        return list(self._adapters.values())

    async def fetch_all_enabled(
        self,
        enabled_sources: Optional[List[str]] = None,
        target_subreddits: Optional[List[str]] = None,
        subreddits: Optional[List[str]] = None,
        limit_per_source: int = 25,
        cursors: Optional[Dict[str, str]] = None
    ) -> Dict[str, SourceFetchResult]:
        """
        Concurrently fetches posts across all enabled sources.
        Returns a dictionary mapping source_name to its SourceFetchResult.
        """
        active_subs = target_subreddits or subreddits
        active_sources = enabled_sources if enabled_sources is not None else list(self._adapters.keys())
        tasks = []
        source_keys = []
        cursor_map = cursors or {}

        for src_name in active_sources:
            adapter = self._adapters.get(src_name)
            if adapter and adapter.is_available():
                kwargs = {}
                if src_name == "reddit" and active_subs:
                    kwargs["subreddits"] = active_subs
                
                cursor = cursor_map.get(src_name)
                tasks.append(adapter.fetch_posts(cursor=cursor, limit=limit_per_source, **kwargs))
                source_keys.append(src_name)

        if not tasks:
            return {}

        results = await asyncio.gather(*tasks, return_exceptions=True)
        fetch_results: Dict[str, SourceFetchResult] = {}

        for src_name, res in zip(source_keys, results):
            if isinstance(res, Exception):
                logger.error(f"Error fetching from source adapter '{src_name}': {res}")
            else:
                fetch_results[src_name] = res

        return fetch_results


# Global singleton instance
adapter_registry = SourceAdapterRegistry()
