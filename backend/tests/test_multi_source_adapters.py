import pytest
from datetime import datetime, timezone
from sqlalchemy import select
from app.models.user import User
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.audit import SourceScanState, SourceHealthLog
from app.services.adapters import (
    adapter_registry,
    RedditSourceAdapter,
    NormalizedPost,
    SourceHealthMeta
)
from app.services.scheduler import MonitoringScheduler


@pytest.mark.asyncio
async def test_reddit_source_adapter_contract():
    """Test 8.1: RedditSourceAdapter honors the unified SourceAdapter contract."""
    adapter = RedditSourceAdapter()
    assert adapter.source_name == "reddit"
    assert adapter.adapter_id in ("reddit_oauth", "arctic_shift", "demo")
    assert adapter.is_available() is True

    result = await adapter.fetch_posts(limit=5)
    assert len(result.posts) > 0
    assert result.health_meta.source_name == "reddit"
    assert result.health_meta.posts_returned == len(result.posts)

    post = result.posts[0]
    assert isinstance(post, NormalizedPost)
    assert post.source_type == "reddit"
    assert post.external_id is not None
    assert post.title is not None
    assert post.community is not None
    assert post.url is not None


@pytest.mark.asyncio
async def test_source_adapter_registry_orchestration():
    """Test 8.2: SourceAdapterRegistry manages adapters and dispatches Reddit queries."""
    adapters = adapter_registry.list_adapters()
    adapter_names = [a.source_name for a in adapters]
    assert "reddit" in adapter_names
    assert len(adapter_names) == 1

    # Test concurrent fetching across enabled sources
    results = await adapter_registry.fetch_all_enabled(
        enabled_sources=["reddit"],
        limit_per_source=5
    )

    assert "reddit" in results
    assert len(results["reddit"].posts) > 0
    assert results["reddit"].health_meta.source_name == "reddit"


@pytest.mark.asyncio
async def test_reddit_scheduler_ingestion_and_lead_tagging(sample_user: User, db_session):
    """Test 8.3: Scheduler ingests posts from Reddit and propagates source_type to leads."""
    scheduler = MonitoringScheduler()

    # Ingest from Reddit
    all_posts, new_posts, meta = await scheduler.ingest_posts(
        db_session,
        enabled_sources=["reddit"]
    )

    assert len(all_posts) > 0
    assert "sources" in meta
    assert "reddit" in meta["sources"]

    # Check distinct SourceScanState records created for Reddit
    st = (await db_session.execute(
        select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    )).scalar_one_or_none()
    assert st is not None
    assert st.total_requests_count >= 1

    # Qualify and score the Reddit posts
    created_leads = await scheduler.qualify_and_score_posts(db_session, all_posts)
    for lead in created_leads:
        assert lead.source_type == "reddit"
        assert lead.user_id == sample_user.id
