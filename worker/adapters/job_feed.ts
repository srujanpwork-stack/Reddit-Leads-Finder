import { SourceAdapter, NormalizedPost, SourceFetchResult, FetchOptions } from "./base";

const SIMULATED_JOB_FEED_ITEMS = [
  {
    id: "rok_88901",
    position: "Contract Python Automation & API Engineer",
    description: "We need a freelance Python engineer to build and deploy 3 custom API integrations and webhook listeners with Docker. Fixed-price $2,500. Immediate start.",
    company: "Apex Data Labs",
    tags: ["python", "docker", "fastapi", "automation"],
    url: "https://remoteok.com/remote-jobs/88901",
    date: Math.floor(Date.now() / 1000) - 5400
  },
  {
    id: "rok_88902",
    position: "Freelance React & Tailwind Frontend Specialist",
    description: "Looking for an expert contractor to polish and refactor our Next.js customer dashboard. Need clean responsive UI, accessibility fixes, and performance tuning. Paying $85/hr.",
    company: "VentureScale Inc",
    tags: ["react", "tailwind", "nextjs", "frontend"],
    url: "https://remoteok.com/remote-jobs/88902",
    date: Math.floor(Date.now() / 1000) - 9000
  },
  {
    id: "rok_88903",
    position: "Senior Data Extraction & Scraping Developer",
    description: "Urgent need for someone to maintain our Playwright scraper infrastructure across 10 e-commerce domains. Budget: $1,800 milestone.",
    company: "OmniMetrics",
    tags: ["python", "scraping", "playwright"],
    url: "https://remoteok.com/remote-jobs/88903",
    date: Math.floor(Date.now() / 1000) - 14400
  },
  {
    id: "rok_88904",
    position: "Full Stack Node.js / PostgreSQL MVP Engineer",
    description: "Early-stage founder looking to build a clean web portal MVP within 3 weeks. Must have experience with Stripe payments, auth, and automated email notifications. $4,000 fixed price.",
    company: "NovaFlow AI",
    tags: ["nodejs", "typescript", "postgres", "mvp"],
    url: "https://remoteok.com/remote-jobs/88904",
    date: Math.floor(Date.now() / 1000) - 18000
  }
];

export class JobFeedSourceAdapter implements SourceAdapter {
  readonly source_name = "job_feed";
  readonly adapter_id = "public_job_feed";
  private readonly PUBLIC_FEED_URL = "https://remoteok.com/api";

  isAvailable(): boolean {
    return true;
  }

  async fetchPosts(options: FetchOptions = {}): Promise<SourceFetchResult> {
    const t0 = Date.now();
    const limit = options.limit || 25;
    const isDemo = options.force_simulator || options.env?.REDDIT_DEMO_MODE === "true" || options.env?.ENVIRONMENT === "test";

    let items: any[] = [];
    let httpStatus = 200;
    let errorMessage: string | null = null;
    let fallbackTriggered = false;

    if (isDemo) {
      fallbackTriggered = true;
      items = SIMULATED_JOB_FEED_ITEMS.slice(0, limit);
    } else {
      try {
        const res = await fetch(this.PUBLIC_FEED_URL, {
          headers: {
            "User-Agent": "FreelanceLeadFinder/1.0 (+https://github.com/)"
          }
        });
        httpStatus = res.status;
        if (res.ok) {
          const rawData: any = await res.json();
          if (Array.isArray(rawData)) {
            items = rawData.filter(j => j && typeof j === "object" && j.id && j.position);
          }
        } else {
          errorMessage = `Job Feed HTTP error: ${res.status}`;
          fallbackTriggered = true;
        }
      } catch (err: any) {
        errorMessage = `Job Feed network exception: ${err.message || String(err)}`;
        fallbackTriggered = true;
      }

      if (fallbackTriggered || items.length === 0) {
        fallbackTriggered = true;
        items = SIMULATED_JOB_FEED_ITEMS.slice(0, limit);
      }
    }

    const posts: NormalizedPost[] = items.slice(0, limit).map(it => {
      const itemId = String(it.id || it.slug || "job");
      const postDate = typeof it.date === "number" 
        ? new Date(it.date * 1000).toISOString()
        : new Date().toISOString();

      const title = it.position || it.title || "Developer Opportunity";
      const body = it.description || it.body || "";
      const company = it.company || "Hiring Team";

      return {
        source_type: "job_feed",
        external_id: `job_${itemId}`,
        title: `[${company}] ${title}`,
        body,
        community: "job_feed",
        url: it.url || `https://remoteok.com/remote-jobs/${itemId}`,
        permalink: `/job/${itemId}`,
        author: company,
        post_created_at: postDate,
        discovered_at: new Date().toISOString(),
        score: 1,
        num_comments: 0,
        is_deleted: false,
        raw_metadata: {
          company,
          tags: it.tags || [],
          location: it.location || "Remote",
          job_id: itemId
        }
      };
    });

    const nextCursor = items.length > 0 && items[items.length - 1].id
      ? String(items[items.length - 1].id)
      : options.cursor || null;

    return {
      posts,
      next_cursor: nextCursor,
      health_meta: {
        source_name: this.source_name,
        adapter_used: this.adapter_id,
        http_status: httpStatus,
        response_time_ms: Date.now() - t0,
        posts_returned: posts.length,
        rate_limit_remaining: 100,
        oldest_timestamp: posts.length > 0 ? posts[posts.length - 1].post_created_at : null,
        newest_timestamp: posts.length > 0 ? posts[0].post_created_at : null,
        error_message: errorMessage,
        is_stale: false,
        fallback_triggered: fallbackTriggered,
        fallback_source: fallbackTriggered ? "job_feed_simulator" : null
      }
    };
  }
}
