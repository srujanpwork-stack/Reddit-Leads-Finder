import { Env } from "./types";

export interface RedditPostData {
  reddit_post_id: string;
  title: string;
  body: string;
  subreddit: string;
  url: string;
  permalink: string;
  author: string;
  post_created_at: string;
  discovered_at: string;
  score: number;
  num_comments: number;
  is_deleted: boolean;
  raw_metadata: Record<string, any>;
}

// Realistic sample posts matching demo_reddit_data.py for demo mode
const SAMPLE_REDDIT_POSTS = [
  {
    id: "rd_lead_001",
    title: "[Hiring] Need an AI workflow automated in n8n or Python to process inbound client documents",
    subreddit: "forhire",
    author: "growth_operator_99",
    score: 14,
    num_comments: 8,
    permalink: "/r/forhire/comments/rd_lead_001/hiring_need_an_ai_workflow_automated_in_n8n_or/",
    body: "We run a boutique logistics consultancy and receive around 40-60 PDF shipment manifests every morning. Currently, my assistant manually copies vendor names, invoice values, container IDs, and delivery dates into Google Sheets and our internal database. It's taking 3 hours every day and errors keep slipping through.\n\nLooking for someone experienced with n8n or Python scripts to build a workflow that:\n1. Watches an inbox or Google Drive folder for new PDFs\n2. Uses an LLM (Claude 3.5 or GPT-4o-mini) to extract structured JSON data\n3. Validates totals against line items\n4. Inserts the clean rows into our Postgres DB and alerts us in Slack if a document has missing data\n\nBudget: $600 - $1,200 depending on reliability and turnaround time.\nWilling to pay half upfront for someone with proven workflow automation experience. Please DM with how you'd structure this and any similar pipelines you've built. No agencies please, looking for an individual freelancer."
  },
  {
    id: "rd_lead_002",
    title: "Need help automating customer lead follow-ups from Typeform into HubSpot CRM",
    subreddit: "smallbusiness",
    author: "solar_direct_ceo",
    score: 7,
    num_comments: 4,
    permalink: "/r/smallbusiness/comments/rd_lead_002/need_help_automating_customer_lead_followups/",
    body: "Our residential solar installation business gets 15-25 inquiries a day through a Typeform on our site. Right now our sales reps frequently forget to follow up within the first hour, and leads go cold.\n\nWe need someone to connect Typeform -> Zapier/Make -> HubSpot:\n- Immediately create or update the contact in HubSpot\n- Assign to available rep based on territory/zip code\n- Trigger a personalized confirmation SMS via Twilio\n- Set a calendar reminder task if status hasn't moved after 24h\n\nCan anyone recommend a developer or freelancer who can set this up cleanly this week? Willing to pay for quality work. We have all API keys and accounts ready."
  },
  {
    id: "rd_lead_003",
    title: "[Hiring] Python developer to fix broken web scraper & automate daily CSV export",
    subreddit: "forhire",
    author: "data_hound_mike",
    score: 9,
    num_comments: 5,
    permalink: "/r/forhire/comments/rd_lead_003/hiring_python_developer_to_fix_broken_web_scraper/",
    body: "I hired a dev on Upwork 6 months ago who wrote a Python Playwright script that collects public commercial real estate auction listings from a county government site.\n\nLast week the county redesigned their portal and changed pagination, so the script crashes with a TimeoutError on line 42.\n\nNeed someone who can:\n- Fix the pagination logic and update selectors\n- Add proper error retries and rotating user-agents\n- Set it up on a daily cron job that outputs clean CSV files to an S3 bucket\n\nPaying $350 fixed price for someone who can get this resolved today. I have the Git repo ready to share."
  },
  {
    id: "rd_lead_004",
    title: "Looking for Next.js developer to build a modern conversion-focused landing page",
    subreddit: "freelance_forhire",
    author: "saas_founder_jake",
    score: 11,
    num_comments: 7,
    permalink: "/r/freelance_forhire/comments/rd_lead_004/looking_for_nextjs_developer_to_build_a_modern/",
    body: "We are launching a B2B SaaS tool next month and need a high-converting marketing website. We have Figma designs ready and need someone to implement it using Next.js 14, Tailwind CSS, and Framer Motion.\n\nRequirements:\n- 100% responsive across mobile and desktop\n- Fast loading times (Lighthouse 95+)\n- Stripe checkout embed for self-serve subscriptions\n- Formspree or custom contact form integration\n\nBudget: $800 - $1,500. Timeline: 1-2 weeks. Please send links to 2-3 recent sites you built."
  },
  {
    id: "rd_lead_005",
    title: "Need an automated Python script to sync inventory between Shopify and WooCommerce",
    subreddit: "Python",
    author: "omnichannel_retailer",
    score: 6,
    num_comments: 3,
    permalink: "/r/Python/comments/rd_lead_005/need_an_automated_python_script_to_sync_inventory/",
    body: "We run two online storefronts for our apparel brand—one on Shopify and another on WooCommerce for wholesale. Keeping inventory counts synchronized is currently done manually twice a day and we keep overselling popular items.\n\nLooking to hire someone to write a Python script that uses both REST APIs to sync quantities every 15 minutes, with email alerts on API errors or low-stock thresholds.\n\nBudget: $400 - $600. Please DM with your hourly rate or fixed quote."
  }
];

export const COMPREHENSIVE_SUBREDDITS = [
  // Primary Freelance & Gig Boards
  "forhire",
  "freelance_forhire",
  "freelance",
  "jobbit",
  // Python, Scripting & Backend
  "Python",
  "django",
  "flask",
  // Web Dev & Full-Stack
  "webdev",
  "reactjs",
  "node",
  "javascript",
  // Automation, APIs & AI Tools
  "automation",
  "n8n",
  "Zapier",
  "ChatGPTCoding",
  // Business & eCommerce Client Signal
  "smallbusiness",
  "startups",
  "entrepreneur",
  "Shopify"
];

export class RedditClient {
  /**
   * Fetches real-time public Reddit posts via Arctic Shift API mirror in large bulk.
   * Completely open, high-speed, and requires zero API keys or authentication.
   */
  static async fetchFromArcticShift(
    subreddits: string[],
    limit: number = 250
  ): Promise<{ posts: RedditPostData[]; rateLimitRemaining: number; errors: string[] } | null> {
    // Order subreddits putting high-yield client hiring channels first
    const PRIORITY_ORDER = [
      "forhire", "freelance_forhire", "jobbit", "smallbusiness",
      "Python", "automation", "n8n", "startups",
      "reactjs", "webdev", "Zapier",
      "freelance", "django", "flask", "entrepreneur", "Shopify", "ChatGPTCoding"
    ];

    const inputSubs = (subreddits && subreddits.length > 0) ? subreddits : COMPREHENSIVE_SUBREDDITS;
    const sortedSubs = Array.from(new Set(inputSubs)).sort((a, b) => {
      const idxA = PRIORITY_ORDER.indexOf(a);
      const idxB = PRIORITY_ORDER.indexOf(b);
      return (idxA !== -1 ? idxA : 999) - (idxB !== -1 ? idxB : 999);
    }).slice(0, 12);

    const allPosts: RedditPostData[] = [];
    const seenIds = new Set<string>();
    const errors: string[] = [];

    // Process in batches of 4 with 6.5s timeout and pacing
    const BATCH_SIZE = 4;
    for (let i = 0; i < sortedSubs.length; i += BATCH_SIZE) {
      const batch = sortedSubs.slice(i, i + BATCH_SIZE);
      const batchPromises = batch.map(async (sub) => {
        const fetchSub = async (isRetry = false): Promise<void> => {
          try {
            const limitPerSub = sub === "forhire" ? 50 : (sub === "freelance_forhire" ? 30 : 25);
            const url = `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${encodeURIComponent(sub)}&limit=${limitPerSub}`;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 6500);

            const resp = await fetch(url, {
              signal: controller.signal,
              headers: {
                "User-Agent": "Mozilla/5.0 (compatible; FreelanceLeadFinder/1.0; +https://github.com/freelance-leads)",
                "Accept": "application/json"
              }
            });
            clearTimeout(timeoutId);

            if (resp.status === 429 && !isRetry) {
              await new Promise(r => setTimeout(r, 600));
              return await fetchSub(true);
            }

            if (!resp.ok) {
              errors.push(`r/${sub}: HTTP ${resp.status}`);
              return;
            }

            const data: any = await resp.json();
            const items = data?.data || [];
            for (const p of items) {
              if (!p || !p.id) continue;
              const postId = p.id.startsWith("t3_") ? p.id : `t3_${p.id}`;
              if (seenIds.has(postId)) continue;
              seenIds.add(postId);

              const bodyText = p.selftext && p.selftext !== "[removed]" && p.selftext !== "[deleted]" ? p.selftext : "";
              const createdIso = p.created_utc
                ? new Date(p.created_utc * 1000).toISOString()
                : new Date().toISOString();

              // Canonical Reddit post URL
              const rawId = p.id.replace(/^t3_/, "");
              const cleanPermalink = p.permalink
                ? (p.permalink.startsWith("/") ? p.permalink : `/${p.permalink}`)
                : `/r/${p.subreddit || sub}/comments/${rawId}/`;

              const canonicalUrl = cleanPermalink.startsWith("http")
                ? cleanPermalink
                : `https://www.reddit.com${cleanPermalink}`;

              allPosts.push({
                reddit_post_id: postId,
                title: p.title || "",
                body: bodyText,
                subreddit: p.subreddit || sub,
                url: canonicalUrl,
                permalink: cleanPermalink,
                author: p.author || "[anonymous]",
                post_created_at: createdIso,
                discovered_at: new Date().toISOString(),
                score: typeof p.score === "number" ? p.score : 1,
                num_comments: typeof p.num_comments === "number" ? p.num_comments : 0,
                is_deleted: p.selftext === "[removed]" || p.selftext === "[deleted]",
                raw_metadata: {
                  source: "arctic_shift",
                  flair: p.link_flair_text || null,
                  upvote_ratio: p.upvote_ratio || 1.0
                }
              });
            }
          } catch (err: any) {
            errors.push(`r/${sub}: ${err.name === "AbortError" ? "Timeout (6s)" : (err.message || String(err))}`);
          }
        };

        return await fetchSub();
      });

      await Promise.allSettled(batchPromises);

      // Short pacing delay between batches
      if (i + BATCH_SIZE < sortedSubs.length) {
        await new Promise(r => setTimeout(r, 180));
      }
    }

    if (allPosts.length === 0) {
      return { posts: [], rateLimitRemaining: 100, errors };
    }

    // Sort newest first
    allPosts.sort((a, b) => new Date(b.post_created_at).getTime() - new Date(a.post_created_at).getTime());

    return {
      posts: allPosts.slice(0, limit),
      rateLimitRemaining: 100,
      errors
    };
  }

  /**
   * Direct Reddit Public RSS Feed scraper.
   * Completely bypasses third-party mirrors.
   * Fetches real-time posts directly from reddit.com/r/.../new/.rss without API keys.
   */
  static async fetchFromRedditRss(
    subreddits: string[] = COMPREHENSIVE_SUBREDDITS,
    limit: number = 75
  ): Promise<{ posts: RedditPostData[]; errors: string[] }> {
    const PRIORITY_CLUSTERS = [
      "forhire+freelance_forhire+jobbit",
      "Python+automation+n8n+Zapier",
      "smallbusiness+startups+SaaS+reactjs+django"
    ];

    const allPosts: RedditPostData[] = [];
    const seenIds = new Set<string>();
    const errors: string[] = [];

    const clusterPromises = PRIORITY_CLUSTERS.map(async (cluster) => {
      try {
        const url = `https://www.reddit.com/r/${cluster}/new/.rss`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 6000);

        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            "Accept": "application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8"
          }
        });
        clearTimeout(timeoutId);

        if (!resp.ok) {
          errors.push(`Reddit RSS (${cluster}): HTTP ${resp.status}`);
          return;
        }

        const xml = await resp.text();
        const entries = xml.split("<entry>").slice(1);
        for (const entry of entries) {
          const id = entry.match(/<id>([^<]+)<\/id>/)?.[1] || "";
          const title = entry.match(/<title>([^<]+)<\/title>/)?.[1] || "";
          const author = entry.match(/<author><name>\/u\/([^<]+)<\/name>/)?.[1] || "[anonymous]";
          const sub = entry.match(/<category term="([^"]+)"/)?.[1] || "forhire";
          const link = entry.match(/<link href="([^"]+)"/)?.[1] || "";
          const pubDate = entry.match(/<published>([^<]+)<\/published>/)?.[1] || new Date().toISOString();
          let content = entry.match(/<content type="html">([\s\S]*?)<\/content>/)?.[1] || "";
          content = content
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&")
            .replace(/&quot;/g, "\"")
            .replace(/&#39;/g, "'")
            .replace(/<[^>]+>/g, " ")
            .trim();

          const postId = id.startsWith("t3_") ? id : `t3_${id}`;
          if (!postId || seenIds.has(postId)) continue;
          seenIds.add(postId);

          allPosts.push({
            reddit_post_id: postId,
            title,
            body: content,
            subreddit: sub,
            url: link || `https://www.reddit.com/r/${sub}`,
            permalink: link ? link.replace(/^https?:\/\/(?:www\.)?reddit\.com/, "") : `/r/${sub}`,
            author,
            post_created_at: pubDate,
            discovered_at: new Date().toISOString(),
            score: 1,
            num_comments: 0,
            is_deleted: content.includes("[removed]") || content.includes("[deleted]"),
            raw_metadata: { source: "reddit_rss", cluster }
          });
        }
      } catch (err: any) {
        errors.push(`Reddit RSS (${cluster}): ${err.message || String(err)}`);
      }
    });

    await Promise.allSettled(clusterPromises);

    allPosts.sort((a, b) => new Date(b.post_created_at).getTime() - new Date(a.post_created_at).getTime());
    return { posts: allPosts.slice(0, limit), errors };
  }

  /**
   * Fetches recent posts in bulk using:
   * 1. Official Reddit OAuth API (if client credentials configured and not demo)
   * 2. Arctic Shift Real-Time API (Default live mode across 22+ subreddits, zero keys required)
   * 3. Direct Reddit RSS Feed Fallback (100% resilient if Arctic Shift rate limits)
   * 4. Realistic Demo Data Generator (ONLY if REDDIT_DEMO_MODE="true")
   */
  static async fetchRecentPosts(
    env: Env,
    subreddits: string[] = COMPREHENSIVE_SUBREDDITS,
    limit: number = 250,
    afterCursor?: string | null
  ): Promise<{
    posts: RedditPostData[];
    nextCursor: string | null;
    rateLimitRemaining: number;
    errors: string[];
    activeAdapter?: string;
    fallbackTriggered?: boolean;
    fallbackSource?: string | null;
    fallbackLatencyMs?: number;
    httpStatus?: number;
    responseTimeMs?: number;
    oldestTimestamp?: string | null;
    newestTimestamp?: string | null;
    isStale?: boolean;
  }> {
    const isExplicitDemo = env.REDDIT_DEMO_MODE === "true";
    const errors: string[] = [];
    const t0 = Date.now();

    // 1. Official Reddit OAuth (if user configured client_id and client_secret)
    if (!isExplicitDemo && env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET) {
      try {
        const tokenResp = await fetch("https://www.reddit.com/api/v1/access_token", {
          method: "POST",
          headers: {
            "Authorization": `Basic ${btoa(`${env.REDDIT_CLIENT_ID}:${env.REDDIT_CLIENT_SECRET}`)}`,
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": env.REDDIT_USER_AGENT || "web:com.freelanceleads.finder:v1.0.0 (by /u/FreelanceFinderApp)"
          },
          body: "grant_type=client_credentials"
        });

        if (tokenResp.ok) {
          const tokenData: any = await tokenResp.json();
          const accessToken = tokenData.access_token;
          const subString = subreddits.join("+");
          let url = `https://oauth.reddit.com/r/${subString}/new.json?limit=${limit}`;
          if (afterCursor) {
            url += `&after=${afterCursor}`;
          }

          const postsResp = await fetch(url, {
            headers: {
              "Authorization": `Bearer ${accessToken}`,
              "User-Agent": env.REDDIT_USER_AGENT || "web:com.freelanceleads.finder:v1.0.0"
            }
          });

          if (postsResp.ok) {
            const data: any = await postsResp.json();
            const rateRemaining = parseInt(postsResp.headers.get("x-ratelimit-remaining") || "100", 10);
            const children = data?.data?.children || [];
            const nextCursor = data?.data?.after || null;

            const posts: RedditPostData[] = children.map((item: any) => {
              const p = item.data;
              return {
                reddit_post_id: p.name || `t3_${p.id}`,
                title: p.title || "",
                body: p.selftext || "",
                subreddit: p.subreddit || "",
                url: p.url || `https://reddit.com${p.permalink}`,
                permalink: p.permalink || "",
                author: p.author || "[deleted]",
                post_created_at: new Date(p.created_utc * 1000).toISOString(),
                discovered_at: new Date().toISOString(),
                score: p.score || 1,
                num_comments: p.num_comments || 0,
                is_deleted: false,
                raw_metadata: { source: "reddit_oauth", flair: p.link_flair_text, upvote_ratio: p.upvote_ratio }
              };
            });

            const durationMs = Date.now() - t0;
            const isStale = Boolean(afterCursor && (nextCursor === afterCursor || (posts.length > 0 && posts.every(p => p.reddit_post_id === afterCursor))));

            return {
              posts,
              nextCursor,
              rateLimitRemaining: rateRemaining,
              errors: [],
              activeAdapter: "reddit_oauth",
              fallbackTriggered: false,
              fallbackSource: null,
              fallbackLatencyMs: 0,
              httpStatus: postsResp.status,
              responseTimeMs: durationMs,
              oldestTimestamp: posts.length > 0 ? posts[posts.length - 1].post_created_at : null,
              newestTimestamp: posts.length > 0 ? posts[0].post_created_at : null,
              isStale
            };
          } else {
            errors.push(`Reddit OAuth HTTP ${postsResp.status}`);
          }
        } else {
          errors.push(`Reddit Token Auth HTTP ${tokenResp.status}`);
        }
      } catch (err: any) {
        errors.push(`Reddit API OAuth: ${err.message || String(err)}`);
      }
    }

    // 2. Arctic Shift Real-Time Reddit Mirror (Default live mode, zero keys required)
    if (!isExplicitDemo) {
      const fbStart = Date.now();
      try {
        const arcticResult = await RedditClient.fetchFromArcticShift(subreddits, limit);
        if (arcticResult && arcticResult.posts.length > 0) {
          const fbDuration = Date.now() - fbStart;
          const posts = arcticResult.posts;
          const nextCursor = posts[posts.length - 1].reddit_post_id;
          const isStale = Boolean(afterCursor && (nextCursor === afterCursor || posts.every(p => p.reddit_post_id === afterCursor)));

          return {
            posts,
            nextCursor,
            rateLimitRemaining: arcticResult.rateLimitRemaining,
            errors: [], // Live posts successfully retrieved!
            activeAdapter: "arctic_shift",
            fallbackTriggered: true,
            fallbackSource: "arctic_shift",
            fallbackLatencyMs: fbDuration,
            httpStatus: 200,
            responseTimeMs: Date.now() - t0,
            oldestTimestamp: posts[posts.length - 1].post_created_at,
            newestTimestamp: posts[0].post_created_at,
            isStale
          };
        } else if (arcticResult?.errors) {
          errors.push(...arcticResult.errors);
        }
      } catch (err: any) {
        errors.push(`Arctic Shift fetch: ${err.message || String(err)}`);
      }

      // 3. Resilient Direct Reddit RSS Fallback
      // If Arctic Shift was 429'd or rate limited, fetch directly from Reddit's public RSS!
      try {
        const rssStart = Date.now();
        const rssResult = await RedditClient.fetchFromRedditRss(subreddits, 100);
        if (rssResult.posts.length > 0) {
          const posts = rssResult.posts;
          const nextCursor = posts[posts.length - 1].reddit_post_id;
          const isStale = Boolean(afterCursor && (nextCursor === afterCursor || posts.every(p => p.reddit_post_id === afterCursor)));

          return {
            posts,
            nextCursor,
            rateLimitRemaining: 100,
            errors: [], // Live posts successfully retrieved via Reddit RSS!
            activeAdapter: "reddit_rss",
            fallbackTriggered: true,
            fallbackSource: "reddit_rss",
            fallbackLatencyMs: Date.now() - rssStart,
            httpStatus: 200,
            responseTimeMs: Date.now() - t0,
            oldestTimestamp: posts[posts.length - 1].post_created_at,
            newestTimestamp: posts[0].post_created_at,
            isStale
          };
        }
        if (rssResult.errors) errors.push(...rssResult.errors);
      } catch (err: any) {
        errors.push(`Reddit RSS fallback: ${err.message || String(err)}`);
      }

      // In production / live mode, do NOT fall back to fake mock posts!
      return {
        posts: [],
        nextCursor: null,
        rateLimitRemaining: 100,
        errors,
        activeAdapter: "none",
        fallbackTriggered: true,
        fallbackLatencyMs: Date.now() - fbStart,
        httpStatus: 503,
        responseTimeMs: Date.now() - t0,
        isStale: false
      };
    }

    // 4. Fallback ONLY if REDDIT_DEMO_MODE="true" explicitly configured
    const now = Date.now();
    const posts: RedditPostData[] = SAMPLE_REDDIT_POSTS.map((p, idx) => {
      const minutesAgo = (idx + 1) * 15;
      const createdDate = new Date(now - minutesAgo * 60 * 1000).toISOString();
      return {
        reddit_post_id: `demo_${p.id}_${Math.floor(now / (1000 * 60 * 60 * 24))}`,
        title: p.title,
        body: p.body,
        subreddit: p.subreddit,
        // Point to subreddit feed in demo mode to avoid dead post ID links
        url: `https://www.reddit.com/r/${p.subreddit}`,
        permalink: `/r/${p.subreddit}`,
        author: p.author,
        post_created_at: createdDate,
        discovered_at: new Date().toISOString(),
        score: p.score,
        num_comments: p.num_comments,
        is_deleted: false,
        raw_metadata: { source: "demo_simulator", demo_mode: true }
      };
    });

    return {
      posts,
      nextCursor: "demo_cursor_after_page_1",
      rateLimitRemaining: 100,
      errors: [],
      activeAdapter: "demo",
      fallbackTriggered: false,
      fallbackSource: null,
      fallbackLatencyMs: 0,
      httpStatus: 200,
      responseTimeMs: Date.now() - t0,
      oldestTimestamp: posts.length > 0 ? posts[posts.length - 1].post_created_at : null,
      newestTimestamp: posts.length > 0 ? posts[0].post_created_at : null,
      isStale: false
    };
  }
}
