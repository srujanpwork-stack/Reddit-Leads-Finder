import time
import logging
from datetime import datetime, timezone
from typing import Optional, List, Dict, Any
import httpx
from app.config import settings
from app.services.adapters.base import SourceAdapter, NormalizedPost, SourceHealthMeta, SourceFetchResult

logger = logging.getLogger(__name__)

# Simulated offline public job feed items
SIMULATED_JOB_FEED_ITEMS = [
    {
        "id": "rok_88901",
        "position": "Contract Python Automation & API Engineer",
        "description": "We need a freelance Python engineer to build and deploy 3 custom API integrations and webhook listeners with Docker. Fixed-price $2,500. Immediate start.",
        "company": "Apex Data Labs",
        "tags": ["python", "docker", "fastapi", "automation"],
        "url": "https://remoteok.com/remote-jobs/88901",
        "date": int(time.time()) - 5400
    },
    {
        "id": "rok_88902",
        "position": "Freelance Web Scraping Specialist",
        "description": "Seeking expert web scraper for daily extraction of real estate listing updates. Need anti-blocking, proxy rotation, and daily CSV export to S3 bucket.",
        "company": "RealtyMetrics",
        "tags": ["python", "scraping", "playwright", "aws"],
        "url": "https://remoteok.com/remote-jobs/88902",
        "date": int(time.time()) - 9000
    },
    {
        "id": "rok_88903",
        "position": "Troubleshooting Sprint: Fix Broken Next.js Checkout",
        "description": "Urgent bug fix needed for our Next.js and Stripe payment flow. Experiencing checkout drops on mobile. Hourly rate $90-$120/hr.",
        "company": "FlowCommerce",
        "tags": ["nextjs", "react", "stripe", "typescript"],
        "url": "https://remoteok.com/remote-jobs/88903",
        "date": int(time.time()) - 16200
    }
]


class JobFeedSourceAdapter(SourceAdapter):
    """
    Ingestion adapter for public developer job boards and RSS/JSON feeds.
    Pulls public contract and freelance opportunities with normalized schemas.
    """

    PUBLIC_FEED_URL = "https://remoteok.com/api?tag=dev"

    @property
    def source_name(self) -> str:
        return "job_feed"

    @property
    def adapter_id(self) -> str:
        return "public_job_feed"

    def is_available(self) -> bool:
        return True

    async def fetch_posts(
        self,
        cursor: Optional[str] = None,
        limit: int = 25,
        **kwargs
    ) -> SourceFetchResult:
        t0 = time.time()
        headers = {"User-Agent": "Mozilla/5.0 (compatible; FreelanceLeadFinder/1.0; +https://github.com/)"}
        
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
            items = SIMULATED_JOB_FEED_ITEMS[:limit]
        else:
            try:
                async with httpx.AsyncClient(timeout=10.0) as client:
                    res = await client.get(self.PUBLIC_FEED_URL, headers=headers)
                    http_status = res.status_code
                    if res.status_code == 200:
                        raw_data = res.json()
                        # First item of RemoteOK is often a disclaimer dictionary, filter valid jobs
                        if isinstance(raw_data, list):
                            items = [j for j in raw_data if isinstance(j, dict) and j.get("id") and j.get("position")]
                    else:
                        error_msg = f"Job Feed HTTP error: {res.status_code}"
                        fallback_triggered = True
            except Exception as e:
                error_msg = f"Job Feed network exception: {str(e)}"
                fallback_triggered = True

            # Use simulated items if live request failed or returned empty in test environment
            if fallback_triggered or not items:
                fallback_triggered = True
                items = SIMULATED_JOB_FEED_ITEMS[:limit]

        response_time_ms = int((time.time() - t0) * 1000)

        normalized_posts: List[NormalizedPost] = []
        for it in items[:limit]:
            item_id = str(it.get("id") or it.get("slug"))
            
            created_val = it.get("date") or it.get("epoch")
            if isinstance(created_val, (int, float)):
                post_dt = datetime.fromtimestamp(created_val, timezone.utc)
            else:
                post_dt = datetime.now(timezone.utc)

            title_text = it.get("position") or it.get("title") or "Developer Opportunity"
            body_text = it.get("description") or it.get("body") or ""
            company_name = it.get("company") or "Hiring Team"
            item_url = it.get("url") or f"https://remoteok.com/remote-jobs/{item_id}"

            normalized = NormalizedPost(
                source_type="job_feed",
                external_id=f"job_{item_id}",
                title=f"[{company_name}] {title_text}",
                body=body_text,
                community="job_feed",
                url=item_url,
                permalink=f"/jobs/{item_id}",
                author=company_name,
                post_created_at=post_dt,
                score=1,
                num_comments=0,
                raw_metadata={
                    "company": company_name,
                    "tags": it.get("tags") or [],
                    "location": it.get("location") or "Remote",
                    "salary_min": it.get("salary_min"),
                    "salary_max": it.get("salary_max")
                }
            )
            normalized_posts.append(normalized)

        next_cursor = str(items[-1].get("date")) if items and "date" in items[-1] else None

        health_meta = SourceHealthMeta(
            source_name=self.source_name,
            adapter_used=self.adapter_id if not fallback_triggered else "job_feed_simulator",
            http_status=http_status,
            response_time_ms=response_time_ms,
            posts_returned=len(normalized_posts),
            rate_limit_remaining=100,
            oldest_timestamp=normalized_posts[-1].post_created_at if normalized_posts else None,
            newest_timestamp=normalized_posts[0].post_created_at if normalized_posts else None,
            error_message=error_msg,
            fallback_triggered=fallback_triggered,
            fallback_source="job_feed_simulator" if fallback_triggered else None
        )

        return SourceFetchResult(
            posts=normalized_posts,
            next_cursor=next_cursor,
            health_meta=health_meta
        )
