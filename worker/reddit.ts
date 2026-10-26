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
  // Business, SaaS & eCommerce Client Signal
  "smallbusiness",
  "startups",
  "entrepreneur",
  "SaaS",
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
  ): Promise<{ posts: RedditPostData[]; rateLimitRemaining: number } | null> {
    // Merge configured subreddits with comprehensive candidate list
    const mergedSubs = Array.from(new Set([
      ...(subreddits && subreddits.length > 0 ? subreddits : []),
      ...COMPREHENSIVE_SUBREDDITS
    ])).slice(0, 24);

    const limitPerSub = 15;
    const allPosts: RedditPostData[] = [];
    const seenIds = new Set<string>();

    const fetchPromises = mergedSubs.map(async (sub) => {
      try {
        const url = `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit=${encodeURIComponent(sub)}&limit=${limitPerSub}`;
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 8000);

        const resp = await fetch(url, {
          signal: controller.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; FreelanceLeadFinder/1.0; +https://github.com/freelance-leads)",
            "Accept": "application/json"
          }
        });
        clearTimeout(timeoutId);

        if (!resp.ok) return;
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
      } catch (err) {
        // Individual sub fetch failure handled gracefully
      }
    });

    await Promise.allSettled(fetchPromises);

    if (allPosts.length === 0) {
      return null;
    }

    // Sort newest first
    allPosts.sort((a, b) => new Date(b.post_created_at).getTime() - new Date(a.post_created_at).getTime());

    return {
      posts: allPosts.slice(0, limit),
      rateLimitRemaining: 100
    };
  }

  /**
   * Fetches recent posts in bulk using:
   * 1. Official Reddit OAuth API (if client credentials configured and not demo)
   * 2. Arctic Shift Real-Time API (Default live mode across 22+ subreddits, zero keys required)
   * 3. Realistic Demo Data Generator (ONLY if REDDIT_DEMO_MODE="true")
   */
  static async fetchRecentPosts(
    env: Env,
    subreddits: string[] = COMPREHENSIVE_SUBREDDITS,
    limit: number = 250,
    afterCursor?: string | null
  ): Promise<{ posts: RedditPostData[]; nextCursor: string | null; rateLimitRemaining: number }> {
    const isExplicitDemo = env.REDDIT_DEMO_MODE === "true";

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

            return { posts, nextCursor, rateLimitRemaining: rateRemaining };
          }
        }
      } catch (err) {
        console.warn("Reddit API OAuth fetch failed, attempting Arctic Shift fallback:", err);
      }
    }

    // 2. Arctic Shift Real-Time Reddit Mirror (Default live mode, zero keys required)
    if (!isExplicitDemo) {
      try {
        const arcticResult = await RedditClient.fetchFromArcticShift(subreddits, limit);
        if (arcticResult && arcticResult.posts.length > 0) {
          return {
            posts: arcticResult.posts,
            nextCursor: null,
            rateLimitRemaining: arcticResult.rateLimitRemaining
          };
        }
      } catch (err) {
        console.warn("Arctic Shift live fetch failed:", err);
      }

      // In production / live mode, do NOT fall back to fake mock posts!
      // Return empty list so non-existent posts are NEVER sent or notified.
      return {
        posts: [],
        nextCursor: null,
        rateLimitRemaining: 100
      };
    }

    // 3. Fallback ONLY if REDDIT_DEMO_MODE="true" explicitly configured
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
      rateLimitRemaining: 100
    };
  }
}
