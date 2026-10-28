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
    HackerNewsSourceAdapter,
    JobFeedSourceAdapter,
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
async def test_hacker_news_source_adapter_contract():
    """Test 8.2: HackerNewsSourceAdapter produces valid NormalizedPosts and telemetry."""
    adapter = HackerNewsSourceAdapter()
    assert adapter.source_name == "hacker_news"
    assert adapter.adapter_id == "hn_algolia"
    assert adapter.is_available() is True

    result = await adapter.fetch_posts(limit=3, force_simulator=True)
    assert len(result.posts) > 0
    assert result.health_meta.source_name == "hacker_news"

    post = result.posts[0]
    assert isinstance(post, NormalizedPost)
    assert post.source_type == "hacker_news"
    assert post.external_id.startswith("hn_")
    assert post.community == "ask_hn"
    assert "news.ycombinator.com" in post.url or "hn" in post.url


@pytest.mark.asyncio
async def test_job_feed_source_adapter_contract():
    """Test 8.3: JobFeedSourceAdapter produces valid NormalizedPosts and telemetry."""
    adapter = JobFeedSourceAdapter()
    assert adapter.source_name == "job_feed"
    assert adapter.adapter_id == "public_job_feed"
    assert adapter.is_available() is True

    result = await adapter.fetch_posts(limit=3, force_simulator=True)
    assert len(result.posts) > 0
    assert result.health_meta.source_name == "job_feed"

    post = result.posts[0]
    assert isinstance(post, NormalizedPost)
    assert post.source_type == "job_feed"
    assert post.external_id.startswith("job_")
    assert post.community in ("job_feed", "remote_job_feed")


@pytest.mark.asyncio
async def test_source_adapter_registry_orchestration():
    """Test 8.4: SourceAdapterRegistry manages adapters and dispatches parallel queries."""
    adapters = adapter_registry.list_adapters()
    adapter_names = [a.source_name for a in adapters]
    assert "reddit" in adapter_names
    assert "hacker_news" in adapter_names
    assert "job_feed" in adapter_names

    # Test concurrent fetching across all enabled sources
    results = await adapter_registry.fetch_all_enabled(
        enabled_sources=["reddit", "hacker_news", "job_feed"],
        limit_per_source=5
    )

    assert "reddit" in results
    assert "hacker_news" in results
    assert "job_feed" in results

    for s_name, res in results.items():
        assert len(res.posts) > 0
        assert res.health_meta.source_name == s_name


@pytest.mark.asyncio
async def test_multi_source_scheduler_ingestion_and_lead_tagging(sample_user: User, db_session):
    """Test 8.5: Scheduler ingests posts from multiple sources and propagates source_type to leads."""
    scheduler = MonitoringScheduler()

    # Ingest from all three enabled sources
    all_posts, new_posts, meta = await scheduler.ingest_posts(
        db_session,
        enabled_sources=["reddit", "hacker_news", "job_feed"]
    )

    assert len(all_posts) > 0
    assert "sources" in meta
    assert "reddit" in meta["sources"]
    assert "hacker_news" in meta["sources"]
    assert "job_feed" in meta["sources"]

    # Check distinct SourceScanState records created
    for s_name in ("reddit_feed", "hacker_news", "job_feed"):
        st = (await db_session.execute(
            select(SourceScanState).where(SourceScanState.source_name == s_name)
        )).scalar_one_or_none()
        assert st is not None, f"SourceScanState missing for {s_name}"
        assert st.total_requests_count >= 1

    # Check distinct SourceHealthLog entries
    for s_name in ("reddit_feed", "hacker_news", "job_feed"):
        logs = (await db_session.execute(
            select(SourceHealthLog).where(SourceHealthLog.source_name == s_name)
        )).scalars().all()
        assert len(logs) >= 1, f"SourceHealthLog missing for {s_name}"

    # Qualify and score the multi-source posts
    created_leads = await scheduler.qualify_and_score_posts(db_session, all_posts)
    assert len(created_leads) > 0

    # Ensure source_type is populated on every lead
    for lead in created_leads:
        assert lead.source_type in ("reddit", "hacker_news", "job_feed")
        assert lead.user_id == sample_user.id
