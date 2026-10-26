import asyncio
import logging
import random
import time
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Tuple
import httpx
from app.config import settings
from app.services.demo_reddit_data import generate_demo_posts, generate_random_simulated_post

logger = logging.getLogger(__name__)


class RedditClient:
    """
    Compliant Reddit API Client.
    Supports official OAuth2 client_credentials grant, rate-limit header parsing,
    exponential backoff with jitter, incremental cursor pagination, and
    seamless fallback to realistic demo mode if credentials are unconfigured.
    """

    OAUTH_TOKEN_URL = "https://www.reddit.com/api/v1/access_token"
    OAUTH_API_BASE = "https://oauth.reddit.com"

    def __init__(self):
        self.client_id = settings.REDDIT_CLIENT_ID.strip()
        self.client_secret = settings.REDDIT_CLIENT_SECRET.strip()
        self.user_agent = settings.REDDIT_USER_AGENT.strip()
        self.demo_mode = settings.REDDIT_DEMO_MODE or not (self.client_id and self.client_secret)
        
        # In-memory OAuth token cache
        self._access_token: Optional[str] = None
        self._token_expires_at: float = 0.0
        
        # Rate limiting state
        self.rate_limit_remaining: int = 100
        self.rate_limit_reset_timestamp: float = 0.0
        self.consecutive_errors: int = 0

    @property
    def is_live_configured(self) -> bool:
        return bool(self.client_id and self.client_secret)

    async def _ensure_token(self) -> Optional[str]:
        """Fetches or refreshes OAuth2 token via client_credentials."""
        if self._access_token and time.time() < self._token_expires_at - 60:
            return self._access_token

        auth = (self.client_id, self.client_secret)
        headers = {"User-Agent": self.user_agent}
        data = {"grant_type": "client_credentials"}

        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                res = await client.post(self.OAUTH_TOKEN_URL, auth=auth, headers=headers, data=data)
                if res.status_code == 200:
                    payload = res.json()
                    self._access_token = payload.get("access_token")
                    expires_in = payload.get("expires_in", 3600)
                    self._token_expires_at = time.time() + expires_in
                    self.consecutive_errors = 0
                    logger.info("Successfully refreshed Reddit OAuth2 token")
                    return self._access_token
                else:
                    logger.warning(f"Reddit OAuth token failed ({res.status_code}): {res.text}")
                    self.consecutive_errors += 1
                    return None
        except Exception as e:
            logger.error(f"Error requesting Reddit OAuth token: {e}")
            self.consecutive_errors += 1
            return None

    def _parse_rate_limits(self, headers: httpx.Headers):
        """Extracts standard Reddit X-Ratelimit headers."""
        try:
            if "x-ratelimit-remaining" in headers:
                self.rate_limit_remaining = int(float(headers["x-ratelimit-remaining"]))
            if "x-ratelimit-reset" in headers:
                reset_seconds = float(headers["x-ratelimit-reset"])
                self.rate_limit_reset_timestamp = time.time() + reset_seconds
        except Exception as e:
            logger.debug(f"Could not parse rate limit headers: {e}")

    async def _fetch_from_arctic_shift(
        self,
        subreddits: List[str],
        limit: int = 25
    ) -> Tuple[List[Dict[str, Any]], Optional[str], Dict[str, Any]]:
        """Fetches real-time public Reddit posts via Arctic Shift API without requiring API keys."""
        scan_meta = {
            "mode": "arctic_shift_live",
            "examined_count": 0,
            "rate_limit_remaining": 100,
            "error": None
        }
        target_subs = subreddits[:5] if subreddits else ["forhire", "freelance_forhire", "smallbusiness", "webdev"]
        limit_per_sub = max(3, limit // len(target_subs))
        all_posts = []
        seen_ids = set()

        async with httpx.AsyncClient(timeout=10.0) as client:
            for sub in target_subs:
                try:
                    url = f"https://arctic-shift.photon-reddit.com/api/posts/search?subreddit={sub}&limit={limit_per_sub}"
                    headers = {"User-Agent": "Mozilla/5.0 (compatible; FreelanceLeadFinder/1.0)"}
                    resp = await client.get(url, headers=headers)
                    if resp.status_code == 200:
                        data = resp.json().get("data", [])
                        for p in data:
                            pid = p.get("id")
                            if not pid or pid in seen_ids:
                                continue
                            seen_ids.add(pid)
                            created_utc = p.get("created_utc", time.time())
                            created_dt = datetime.fromtimestamp(created_utc, tz=timezone.utc)
                            body_text = p.get("selftext", "")
                            if body_text in ("[removed]", "[deleted]"):
                                body_text = ""
                            all_posts.append({
                                "reddit_post_id": pid if pid.startswith("t3_") else f"t3_{pid}",
                                "title": p.get("title", ""),
                                "body": body_text,
                                "subreddit": p.get("subreddit", sub),
                                "url": f"https://www.reddit.com{p.get('permalink', '')}",
                                "permalink": p.get("permalink", f"/r/{sub}/comments/{pid}/"),
                                "author": p.get("author", "[deleted]"),
                                "post_created_at": created_dt,
                                "discovered_at": datetime.now(timezone.utc),
                                "score": p.get("score", 1),
                                "num_comments": p.get("num_comments", 0),
                                "is_deleted": p.get("selftext") in ("[removed]", "[deleted]"),
                                "raw_metadata": {
                                    "source": "arctic_shift",
                                    "upvote_ratio": p.get("upvote_ratio", 1.0),
                                    "link_flair_text": p.get("link_flair_text")
                                }
                            })
                except Exception as e:
                    logger.warning(f"Arctic Shift request failed for r/{sub}: {e}")

        if all_posts:
            all_posts.sort(key=lambda x: x["post_created_at"], reverse=True)
            scan_meta["examined_count"] = len(all_posts)
            return all_posts[:limit], None, scan_meta
        
        return [], None, scan_meta

    async def fetch_recent_posts(
        self,
        subreddits: List[str],
        limit: int = 25,
        after_cursor: Optional[str] = None
    ) -> Tuple[List[Dict[str, Any]], Optional[str], Dict[str, Any]]:
        """
        Fetches newest posts from given subreddits.
        Returns: (posts_list, next_after_cursor, scan_metadata)
        """
        scan_meta = {
            "mode": "demo" if self.demo_mode else ("live" if self.is_live_configured else "arctic_shift_live"),
            "examined_count": 0,
            "rate_limit_remaining": self.rate_limit_remaining,
            "error": None
        }

        # 1. Handle Explicit Demo Mode
        if self.demo_mode:
            posts = generate_demo_posts(count=min(limit, 10))
            scan_meta["examined_count"] = len(posts)
            scan_meta["mode"] = "demo"
            return posts, "demo_cursor_next", scan_meta

        # 2. Live Arctic Shift Mode (when official OAuth keys are absent)
        if not self.is_live_configured:
            try:
                posts, next_after, arctic_meta = await self._fetch_from_arctic_shift(subreddits, limit)
                if posts:
                    return posts, next_after, arctic_meta
            except Exception as e:
                logger.warning(f"Arctic Shift fetch failed, falling back to demo mode: {e}")
                scan_meta["error"] = str(e)

            # If not in demo mode, do not inject fake demo posts into live feeds
            return [], None, scan_meta

        # 3. Live Official Reddit OAuth API Request
        token = await self._ensure_token()
        if not token:
            scan_meta["error"] = "Failed to obtain Reddit OAuth access token. Check credentials."
            return [], None, scan_meta

        # Check rate limits before executing
        if self.rate_limit_remaining <= 1 and time.time() < self.rate_limit_reset_timestamp:
            wait_sec = max(1.0, self.rate_limit_reset_timestamp - time.time())
            logger.warning(f"Reddit rate limit reached; waiting {wait_sec:.1f}s")
            await asyncio.sleep(min(wait_sec, 10.0))

        sub_path = "+".join(subreddits) if subreddits else "forhire+freelance+smallbusiness"
        url = f"{self.OAUTH_API_BASE}/r/{sub_path}/new.json"
        params = {"limit": min(limit, 50)}
        if after_cursor and not after_cursor.startswith("demo_"):
            params["after"] = after_cursor

        headers = {
            "Authorization": f"Bearer {token}",
            "User-Agent": self.user_agent
        }

        # Backoff parameters
        max_retries = 3
        backoff_sec = 2.0

        for attempt in range(max_retries):
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    resp = await client.get(url, params=params, headers=headers)
                    self._parse_rate_limits(resp.headers)
                    scan_meta["rate_limit_remaining"] = self.rate_limit_remaining

                    if resp.status_code == 200:
                        data = resp.json()
                        children = data.get("data", {}).get("children", [])
                        next_after = data.get("data", {}).get("after")
                        
                        normalized = []
                        for item in children:
                            post_data = item.get("data", {})
                            post_id = post_data.get("id")
                            if not post_id:
                                continue
                            
                            created_utc = post_data.get("created_utc", time.time())
                            created_dt = datetime.fromtimestamp(created_utc, tz=timezone.utc)
                            
                            normalized.append({
                                "reddit_post_id": post_id,
                                "title": post_data.get("title", ""),
                                "body": post_data.get("selftext", ""),
                                "subreddit": post_data.get("subreddit", ""),
                                "url": f"https://www.reddit.com{post_data.get('permalink', '')}",
                                "permalink": post_data.get("permalink", ""),
                                "author": post_data.get("author", "[deleted]"),
                                "post_created_at": created_dt,
                                "discovered_at": datetime.now(timezone.utc),
                                "score": post_data.get("score", 0),
                                "num_comments": post_data.get("num_comments", 0),
                                "is_deleted": post_data.get("author") == "[deleted]" or post_data.get("selftext") == "[removed]",
                                "raw_metadata": {
                                    "upvote_ratio": post_data.get("upvote_ratio", 1.0),
                                    "over_18": post_data.get("over_18", False),
                                    "distinguished": post_data.get("distinguished"),
                                    "link_flair_text": post_data.get("link_flair_text")
                                }
                            })

                        scan_meta["examined_count"] = len(normalized)
                        self.consecutive_errors = 0
                        return normalized, next_after, scan_meta

                    elif resp.status_code in (429, 500, 502, 503, 504):
                        retry_after = resp.headers.get("Retry-After")
                        wait_duration = float(retry_after) if retry_after else (backoff_sec + random.uniform(0.5, 1.5))
                        logger.warning(f"Reddit API returned {resp.status_code}. Backing off for {wait_duration:.1f}s")
                        await asyncio.sleep(wait_duration)
                        backoff_sec *= 2
                    else:
                        scan_meta["error"] = f"Reddit API returned status {resp.status_code}: {resp.text[:200]}"
                        self.consecutive_errors += 1
                        return [], None, scan_meta

            except Exception as e:
                logger.error(f"Error fetching from Reddit API (attempt {attempt + 1}/{max_retries}): {e}")
                self.consecutive_errors += 1
                if attempt == max_retries - 1:
                    scan_meta["error"] = str(e)
                    return [], None, scan_meta
                await asyncio.sleep(backoff_sec + random.uniform(0.1, 1.0))
                backoff_sec *= 2

        return [], None, scan_meta


# Singleton client instance
reddit_client = RedditClient()
