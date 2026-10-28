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
        t0 = time.time()
        scan_meta = {
            "mode": "arctic_shift_live",
            "active_source_adapter": "arctic_shift",
            "examined_count": 0,
            "http_status": 200,
            "rate_limit_remaining": 100,
            "rate_limit_events": 0,
            "response_time_ms": 0,
            "oldest_timestamp": None,
            "newest_timestamp": None,
            "is_stale": False,
            "error": None
        }
        target_subs = subreddits[:5] if subreddits else ["forhire", "freelance_forhire", "smallbusiness", "webdev"]
        limit_per_sub = max(3, limit // len(target_subs))
        all_posts = []
        seen_ids = set()
        last_status = 200

        async with httpx.AsyncClient(timeout=10.0) as client:
            for sub in target_subs:
                try:
                    url = f"https://arctic-shift.photon-reddit.com/api/posts/search?subreddit={sub}&limit={limit_per_sub}"
                    headers = {"User-Agent": "Mozilla/5.0 (compatible; FreelanceLeadFinder/1.0)"}
                    resp = await client.get(url, headers=headers)
                    last_status = resp.status_code
                    if resp.status_code == 429:
                        scan_meta["rate_limit_events"] += 1
                        scan_meta["rate_limit_remaining"] = 0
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

        duration_ms = int((time.time() - t0) * 1000)
        scan_meta["response_time_ms"] = duration_ms
        scan_meta["http_status"] = last_status

        if all_posts:
            all_posts.sort(key=lambda x: x["post_created_at"], reverse=True)
            scan_meta["examined_count"] = len(all_posts)
            scan_meta["newest_timestamp"] = all_posts[0]["post_created_at"]
            scan_meta["oldest_timestamp"] = all_posts[-1]["post_created_at"]
            next_cursor = all_posts[-1]["reddit_post_id"]
            return all_posts[:limit], next_cursor, scan_meta
        
        return [], None, scan_meta

    async def _fetch_from_reddit_rss(
        self,
        subreddits: List[str],
        limit: int = 25
    ) -> Tuple[List[Dict[str, Any]], Optional[str], Dict[str, Any]]:
        """Direct fallback scraper querying Reddit's public Atom/RSS feed."""
        import re
        t0 = time.time()
        scan_meta = {
            "mode": "reddit_rss_fallback",
            "active_source_adapter": "reddit_rss",
            "examined_count": 0,
            "http_status": 200,
            "rate_limit_remaining": 100,
            "rate_limit_events": 0,
            "response_time_ms": 0,
            "oldest_timestamp": None,
            "newest_timestamp": None,
            "is_stale": False,
            "error": None
        }
        cluster = "+".join(subreddits[:4]) if subreddits else "forhire+freelance_forhire"
        url = f"https://www.reddit.com/r/{cluster}/new/.rss"
        all_posts = []

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.get(url, headers={
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0 Safari/537.36",
                    "Accept": "application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8"
                })
                scan_meta["http_status"] = resp.status_code
                if resp.status_code == 200:
                    xml = resp.text
                    entries = xml.split("<entry>")[1:]
                    for entry in entries:
                        id_m = re.search(r"<id>([^<]+)</id>", entry)
                        title_m = re.search(r"<title>([^<]+)</title>", entry)
                        author_m = re.search(r"<author><name>/u/([^<]+)</name>", entry)
                        sub_m = re.search(r'<category term="([^"]+)"', entry)
                        link_m = re.search(r'<link href="([^"]+)"', entry)
                        pub_m = re.search(r"<published>([^<]+)</published>", entry)
                        content_m = re.search(r'<content type="html">([\s\S]*?)</content>', entry)

                        if not id_m or not title_m:
                            continue

                        raw_id = id_m.group(1)
                        post_id = raw_id if raw_id.startswith("t3_") else f"t3_{raw_id}"
                        clean_content = content_m.group(1) if content_m else ""
                        clean_content = re.sub(r"<[^>]+>", " ", clean_content).strip()
                        
                        created_dt = datetime.now(timezone.utc)
                        if pub_m:
                            try:
                                created_dt = datetime.fromisoformat(pub_m.group(1).replace("Z", "+00:00"))
                            except Exception:
                                pass

                        all_posts.append({
                            "reddit_post_id": post_id,
                            "title": title_m.group(1),
                            "body": clean_content,
                            "subreddit": sub_m.group(1) if sub_m else "forhire",
                            "url": link_m.group(1) if link_m else "https://reddit.com",
                            "permalink": (link_m.group(1).replace("https://www.reddit.com", "") if link_m else ""),
                            "author": author_m.group(1) if author_m else "[anonymous]",
                            "post_created_at": created_dt,
                            "discovered_at": datetime.now(timezone.utc),
                            "score": 1,
                            "num_comments": 0,
                            "is_deleted": False,
                            "raw_metadata": {"source": "reddit_rss"}
                        })
        except Exception as e:
            scan_meta["error"] = str(e)

        duration_ms = int((time.time() - t0) * 1000)
        scan_meta["response_time_ms"] = duration_ms

        if all_posts:
            all_posts.sort(key=lambda x: x["post_created_at"], reverse=True)
            scan_meta["examined_count"] = len(all_posts)
            scan_meta["newest_timestamp"] = all_posts[0]["post_created_at"]
            scan_meta["oldest_timestamp"] = all_posts[-1]["post_created_at"]
            next_cursor = all_posts[-1]["reddit_post_id"]
            return all_posts[:limit], next_cursor, scan_meta

        return [], None, scan_meta

    async def fetch_recent_posts(
        self,
        subreddits: List[str],
        limit: int = 25,
        after_cursor: Optional[str] = None
    ) -> Tuple[List[Dict[str, Any]], Optional[str], Dict[str, Any]]:
        """
        Fetches newest posts from given subreddits with source-health telemetry.
        Returns: (posts_list, next_after_cursor, scan_metadata)
        """
        t0 = time.time()
        scan_meta = {
            "mode": "demo" if self.demo_mode else ("live" if self.is_live_configured else "arctic_shift_live"),
            "active_source_adapter": "demo" if self.demo_mode else ("reddit_oauth" if self.is_live_configured else "arctic_shift"),
            "examined_count": 0,
            "http_status": 200,
            "rate_limit_remaining": self.rate_limit_remaining,
            "rate_limit_events": 0,
            "response_time_ms": 0,
            "oldest_timestamp": None,
            "newest_timestamp": None,
            "fallback_triggered": False,
            "fallback_source": None,
            "fallback_latency_ms": 0,
            "cursor_in": after_cursor,
            "cursor_out": None,
            "is_stale": False,
            "error": None
        }

        # 1. Handle Explicit Demo Mode
        if self.demo_mode:
            posts = generate_demo_posts(count=min(limit, 10))
            scan_meta["examined_count"] = len(posts)
            scan_meta["mode"] = "demo"
            scan_meta["active_source_adapter"] = "demo"
            scan_meta["response_time_ms"] = int((time.time() - t0) * 1000)
            if posts:
                scan_meta["newest_timestamp"] = posts[0]["post_created_at"]
                scan_meta["oldest_timestamp"] = posts[-1]["post_created_at"]
                scan_meta["cursor_out"] = "demo_cursor_next"
            return posts, "demo_cursor_next", scan_meta

        # 2. Live Arctic Shift Mode (when official OAuth keys are absent or as default mirror)
        if not self.is_live_configured:
            fallback_t0 = time.time()
            try:
                posts, next_after, arctic_meta = await self._fetch_from_arctic_shift(subreddits, limit)
                scan_meta.update(arctic_meta)
                scan_meta["fallback_triggered"] = True
                scan_meta["fallback_source"] = "arctic_shift"
                scan_meta["fallback_latency_ms"] = int((time.time() - fallback_t0) * 1000)
                scan_meta["cursor_out"] = next_after

                # Staleness check against cursor
                if after_cursor and posts and (after_cursor == next_after or all(p["reddit_post_id"] == after_cursor for p in posts)):
                    scan_meta["is_stale"] = True

                if posts:
                    return posts, next_after, scan_meta
            except Exception as e:
                logger.warning(f"Arctic Shift fetch failed, trying RSS fallback: {e}")
                scan_meta["error"] = str(e)

            # 3. Direct Reddit RSS Fallback
            try:
                rss_t0 = time.time()
                rss_posts, rss_next, rss_meta = await self._fetch_from_reddit_rss(subreddits, limit)
                if rss_posts:
                    scan_meta.update(rss_meta)
                    scan_meta["fallback_triggered"] = True
                    scan_meta["fallback_source"] = "reddit_rss"
                    scan_meta["fallback_latency_ms"] = int((time.time() - rss_t0) * 1000)
                    scan_meta["cursor_out"] = rss_next
                    return rss_posts, rss_next, scan_meta
            except Exception as rss_err:
                logger.warning(f"Reddit RSS fallback failed: {rss_err}")
                scan_meta["error"] = str(rss_err)

            scan_meta["response_time_ms"] = int((time.time() - t0) * 1000)
            return [], None, scan_meta

        # 4. Live Official Reddit OAuth API Request
        token = await self._ensure_token()
        if not token:
            scan_meta["error"] = "Failed to obtain Reddit OAuth access token. Check credentials."
            scan_meta["http_status"] = 401
            # Fall back to Arctic Shift
            try:
                fb_t0 = time.time()
                posts, next_after, arctic_meta = await self._fetch_from_arctic_shift(subreddits, limit)
                if posts:
                    scan_meta.update(arctic_meta)
                    scan_meta["fallback_triggered"] = True
                    scan_meta["fallback_source"] = "arctic_shift"
                    scan_meta["fallback_latency_ms"] = int((time.time() - fb_t0) * 1000)
                    scan_meta["cursor_out"] = next_after
                    return posts, next_after, scan_meta
            except Exception:
                pass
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
                    scan_meta["http_status"] = resp.status_code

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
                                "reddit_post_id": post_id if str(post_id).startswith("t3_") else f"t3_{post_id}",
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
                                    "source": "reddit_oauth",
                                    "upvote_ratio": post_data.get("upvote_ratio", 1.0),
                                    "over_18": post_data.get("over_18", False),
                                    "distinguished": post_data.get("distinguished"),
                                    "link_flair_text": post_data.get("link_flair_text")
                                }
                            })

                        scan_meta["examined_count"] = len(normalized)
                        scan_meta["response_time_ms"] = int((time.time() - t0) * 1000)
                        scan_meta["cursor_out"] = next_after
                        if normalized:
                            scan_meta["newest_timestamp"] = normalized[0]["post_created_at"]
                            scan_meta["oldest_timestamp"] = normalized[-1]["post_created_at"]

                        # Check staleness: if next_after matches after_cursor or empty
                        if after_cursor and next_after == after_cursor:
                            scan_meta["is_stale"] = True

                        self.consecutive_errors = 0
                        return normalized, next_after, scan_meta

                    elif resp.status_code in (429, 500, 502, 503, 504):
                        if resp.status_code == 429:
                            scan_meta["rate_limit_events"] += 1
                        retry_after = resp.headers.get("Retry-After")
                        wait_duration = float(retry_after) if retry_after else (backoff_sec + random.uniform(0.5, 1.5))
                        logger.warning(f"Reddit API returned {resp.status_code}. Backing off for {wait_duration:.1f}s")
                        await asyncio.sleep(wait_duration)
                        backoff_sec *= 2
                    else:
                        scan_meta["error"] = f"Reddit API returned status {resp.status_code}: {resp.text[:200]}"
                        self.consecutive_errors += 1
                        break

            except Exception as e:
                logger.error(f"Error fetching from Reddit API (attempt {attempt + 1}/{max_retries}): {e}")
                self.consecutive_errors += 1
                if attempt == max_retries - 1:
                    scan_meta["error"] = str(e)
                    break
                await asyncio.sleep(backoff_sec + random.uniform(0.1, 1.0))
                backoff_sec *= 2

        # If live OAuth failed, fall back to Arctic Shift Mirror!
        try:
            fb_t0 = time.time()
            posts, next_after, arctic_meta = await self._fetch_from_arctic_shift(subreddits, limit)
            if posts:
                scan_meta.update(arctic_meta)
                scan_meta["fallback_triggered"] = True
                scan_meta["fallback_source"] = "arctic_shift"
                scan_meta["fallback_latency_ms"] = int((time.time() - fb_t0) * 1000)
                scan_meta["cursor_out"] = next_after
                return posts, next_after, scan_meta
        except Exception:
            pass

        scan_meta["response_time_ms"] = int((time.time() - t0) * 1000)
        return [], None, scan_meta


# Singleton client instance
reddit_client = RedditClient()

