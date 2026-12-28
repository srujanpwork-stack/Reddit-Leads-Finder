from app.services.adapters.base import SourceAdapter, NormalizedPost, SourceHealthMeta, SourceFetchResult
from app.services.adapters.reddit_adapter import RedditSourceAdapter
from app.services.adapters.hacker_news_adapter import HackerNewsSourceAdapter
from app.services.adapters.registry import SourceAdapterRegistry, adapter_registry

__all__ = [
    "SourceAdapter",
    "NormalizedPost",
    "SourceHealthMeta",
    "SourceFetchResult",
    "RedditSourceAdapter",
    "HackerNewsSourceAdapter",
    "SourceAdapterRegistry",
    "adapter_registry",
]
