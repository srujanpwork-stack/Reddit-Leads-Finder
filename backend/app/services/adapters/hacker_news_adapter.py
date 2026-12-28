import time
import logging
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict, Any
import httpx
from app.config import settings
from app.services.adapters.base import SourceAdapter, NormalizedPost, SourceHealthMeta, SourceFetchResult

logger = logging.getLogger(__name__)

# Simulated offline dataset for test environments and network fallback
SIMULATED_HN_ITEMS = [
    {
        "objectID": "39900101",
        "title": "Ask HN: Seeking freelance developer to build automated scrapers and FastAPI service",
        "story_text": "We are looking for a reliable Python/FastAPI freelancer to build an automated data collection pipeline. Need support for proxy rotation, error handling, and Postgres storage. Budget is $2,000 fixed price. Remote worldwide.",
        "author": "techfounder_sf",
        "created_at_i": int(time.time()) - 3600,
        "points": 14,
        "num_comments": 8
    },
    {
        "objectID": "39900102",
        "title": "Ask HN: Freelancer? Seeking Freelancer? (October 2026)",
        "story_text": "Seeking Freelancer: Looking for an experienced engineer to troubleshoot our broken Stripe webhook integration in Django. Need immediate diagnosis and fix within 24 hours. Paying hourly $100/hr.",
        "author": "growth_cto",
        "created_at_i": int(time.time()) - 7200,
        "points": 45,
        "num_comments": 23
    },
    {
        "objectID": "39900103",
        "title": "Ask HN: How do small teams automate cross-platform inventory sync?",
        "story_text": "Our operations team is drowning in manual copy-pasting between Shopify and Airtable. We spend 15 hours a week updating SKU counts. Is there an off-the-shelf tool or should we hire someone to build an automation bot?",
        "author": "ecom_director",
        "created_at_i": int(time.time()) - 10800,
        "points": 28,
        "num_comments": 31
    },
    {
        "objectID": "39900104",
        "title": "Ask HN: Ongoing maintenance for Next.js and Supabase web app",
        "story_text": "We are seeking a monthly retainer developer (10-15 hrs/month) to maintain our customer portal, review PRs, and ensure zero downtime. Monthly retainer $1,200/mo.",
        "author": "saas_alex",
        "created_at_i": int(time.time()) - 14400,
        "points": 19,
        "num_comments": 12
    }
]


class HackerNewsSourceAdapter(SourceAdapter):
    """
    Ingestion adapter for Hacker News (Ask HN, Who is Hiring?, Seeking Freelancer).
    Fetches real-time discussions via the public Algolia HN Search API,
    with automatic fallback to realistic simulated feed if offline.
    """

    API_BASE = "https://hn.algolia.com/api/v1"

    @property
    def source_name(self) -> str:
        return "hacker_news"

    @property
    def adapter_id(self) -> str:
        return "hn_algolia"

    def is_available(self) -> bool:
        return True

    async def fetch_posts(
        self,
        cursor: Optional[str] = None,
        limit: int = 25,
        **kwargs
    ) -> SourceFetchResult:
        t0 = time.time()
        url = f"{self.API_BASE}/search_by_date"
        params = {
            "tags": "ask_hn",
            "hitsPerPage": min(limit, 50),
        }
        if cursor:
            params["numericFilters"] = f"created_at_i<{cursor}"

        fallback_triggered = False
        items: List[Dict[str, Any]] = []
        http_status = 200
        error_msg: Optional[str] = None

        use_demo = (
            getattr(settings, "REDDIT_DEMO_MODE", True)
            or getattr(settings, "ENVIRONMENT", "") in ("test", "testing")
            or kwargs.get("force_simulator", False)
        )
        if use_demo:
            fallback_triggered = True
            items = SIMULATED_HN_ITEMS[:limit]
        else:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.get(url, params=params)
                    http_status = res.status_code
                    if res.status_code == 200:
                        data = res.json()
                        items = data.get("hits", [])
                    else:
                        error_msg = f"HN Algolia HTTP error: {res.status_code}"
                        fallback_triggered = True

                    # Query direct freelance hiring comments
                    try:
                        c_params = {
                            "tags": "comment",
                            "query": '"SEEKING FREELANCER"',
                            "hitsPerPage": 10
                        }
                        c_res = await client.get(url, params=c_params)
                        if c_res.status_code == 200:
                            c_data = c_res.json()
                            for ch in c_data.get("hits", []):
                                items.append({
                                    "objectID": f"comment_{ch.get('objectID')}",
                                    "title": f"[Hiring / Contract] {ch.get('story_title') or 'HN Client Opportunity'}",
                                    "story_text": ch.get("comment_text") or "",
                                    "author": ch.get("author") or "hn_client",
                                    "created_at_i": ch.get("created_at_i"),
                                    "points": ch.get("points") or 1,
                                    "num_comments": 0
                                })
                    except Exception:
                        pass
            except Exception as e:
                error_msg = f"HN Algolia network exception: {str(e)}"
                fallback_triggered = True

            # Use simulated items if live request failed or returned empty
            if (fallback_triggered and not items) or not items:
                fallback_triggered = True
                items = SIMULATED_HN_ITEMS[:limit]

        response_time_ms = int((time.time() - t0) * 1000)

        normalized_posts: List[NormalizedPost] = []
        for it in items:
            obj_id = str(it.get("objectID") or it.get("id"))
            created_ts = it.get("created_at_i") or int(time.time())
            post_dt = datetime.fromtimestamp(created_ts, timezone.utc)

            body_text = it.get("story_text") or it.get("comment_text") or it.get("body") or ""
            # Strip simple HTML from comments
            body_text = body_text.replace("<p>", "\n\n").replace("</p>", "").replace("<br>", "\n").replace("&#x2F;", "/").replace("&#x27;", "'")
            title_text = it.get("title") or "Ask HN Discussion"

            clean_id = obj_id.replace("comment_", "")
            normalized = NormalizedPost(
                source_type="hacker_news",
                external_id=f"hn_{obj_id}",
                title=title_text,
                body=body_text,
                community="ask_hn",
                url=it.get("url") or f"https://news.ycombinator.com/item?id={clean_id}",
                permalink=f"/item?id={clean_id}",
                author=it.get("author") or "hn_user",
                post_created_at=post_dt,
                score=it.get("points") or 1,
                num_comments=it.get("num_comments") or 0,
                raw_metadata={
                    "points": it.get("points"),
                    "num_comments": it.get("num_comments"),
                    "hn_id": obj_id
                }
            )
            normalized_posts.append(normalized)

        # Compute next cursor from oldest item
        next_cursor = str(items[-1].get("created_at_i")) if items and "created_at_i" in items[-1] else None

        health_meta = SourceHealthMeta(
            source_name=self.source_name,
            adapter_used=self.adapter_id if not fallback_triggered else "hn_simulator",
            http_status=http_status,
            response_time_ms=response_time_ms,
            posts_returned=len(normalized_posts),
            rate_limit_remaining=100,
            oldest_timestamp=normalized_posts[-1].post_created_at if normalized_posts else None,
            newest_timestamp=normalized_posts[0].post_created_at if normalized_posts else None,
            error_message=error_msg,
            fallback_triggered=fallback_triggered,
            fallback_source="hn_simulator" if fallback_triggered else None
        )

        return SourceFetchResult(
            posts=normalized_posts,
            next_cursor=next_cursor,
            health_meta=health_meta
        )
