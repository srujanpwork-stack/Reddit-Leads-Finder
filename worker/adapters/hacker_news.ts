import { SourceAdapter, NormalizedPost, SourceFetchResult, FetchOptions } from "./base";

const SIMULATED_HN_ITEMS = [
  {
    objectID: "39900101",
    title: "Ask HN: Seeking freelance developer to build automated scrapers and FastAPI service",
    story_text: "We are looking for a reliable Python/FastAPI freelancer to build an automated data collection pipeline. Need support for proxy rotation, error handling, and Postgres storage. Budget is $2,000 fixed price. Remote worldwide.",
    author: "techfounder_sf",
    created_at_i: Math.floor(Date.now() / 1000) - 3600,
    points: 14,
    num_comments: 8
  },
  {
    objectID: "39900102",
    title: "Ask HN: Freelancer? Seeking Freelancer? (October 2026)",
    story_text: "Seeking Freelancer: Looking for an experienced engineer to troubleshoot our broken Stripe webhook integration in Django. Need immediate diagnosis and fix within 24 hours. Paying hourly $100/hr.",
    author: "growth_cto",
    created_at_i: Math.floor(Date.now() / 1000) - 7200,
    points: 45,
    num_comments: 23
  },
  {
    objectID: "39900103",
    title: "Ask HN: How do small teams automate cross-platform inventory sync?",
    story_text: "Our operations team is drowning in manual copy-pasting between Shopify and Airtable. We spend 15 hours a week updating SKU counts. Is there an off-the-shelf tool or should we hire someone to build an automation bot?",
    author: "ecom_director",
    created_at_i: Math.floor(Date.now() / 1000) - 10800,
    points: 28,
    num_comments: 31
  },
  {
    objectID: "39900104",
    title: "Ask HN: Ongoing maintenance for Next.js and Supabase web app",
    story_text: "We are seeking a monthly retainer developer (10-15 hrs/month) to maintain our customer portal, review PRs, and ensure zero downtime. Monthly retainer $1,200/mo.",
    author: "saas_alex",
    created_at_i: Math.floor(Date.now() / 1000) - 14400,
    points: 19,
    num_comments: 12
  }
];

export class HackerNewsSourceAdapter implements SourceAdapter {
  readonly source_name = "hacker_news";
  readonly adapter_id = "hn_algolia";
  private readonly API_BASE = "https://hn.algolia.com/api/v1";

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
      items = SIMULATED_HN_ITEMS.slice(0, limit);
    } else {
      try {
        // Query recent Ask HN discussions & freelance hiring inquiries
        const url = new URL(`${this.API_BASE}/search_by_date`);
        url.searchParams.set("tags", "ask_hn");
        url.searchParams.set("hitsPerPage", String(Math.min(limit, 50)));
        if (options.cursor) {
          url.searchParams.set("numericFilters", `created_at_i<${options.cursor}`);
        }

        const res = await fetch(url.toString(), {
          headers: { "User-Agent": "FreelanceLeadFinder/1.0" }
        });
        httpStatus = res.status;
        if (res.ok) {
          const data: any = await res.json();
          items = data.hits || [];
        } else {
          errorMessage = `HN Algolia HTTP error: ${res.status}`;
          fallbackTriggered = true;
        }

        // Also query for direct hiring/freelance comments in Who is Hiring / Seeking Freelancer threads
        try {
          const commentUrl = new URL(`${this.API_BASE}/search_by_date`);
          commentUrl.searchParams.set("tags", "comment");
          commentUrl.searchParams.set("query", '"SEEKING FREELANCER"');
          commentUrl.searchParams.set("hitsPerPage", "10");

          const commentRes = await fetch(commentUrl.toString(), {
            headers: { "User-Agent": "FreelanceLeadFinder/1.0" }
          });
          if (commentRes.ok) {
            const cData: any = await commentRes.json();
            const commentHits = cData.hits || [];
            for (const ch of commentHits) {
              items.push({
                objectID: `comment_${ch.objectID}`,
                title: `[Hiring / Contract] ${ch.story_title || "HN Client Opportunity"}`,
                story_text: ch.comment_text || "",
                author: ch.author || "hn_client",
                created_at_i: ch.created_at_i,
                points: ch.points || 1,
                num_comments: 0
              });
            }
          }
        } catch {
          // Graceful degradation for comment subquery
        }
      } catch (err: any) {
        errorMessage = `HN Algolia network exception: ${err.message || String(err)}`;
        fallbackTriggered = true;
      }

      if ((fallbackTriggered && items.length === 0) || items.length === 0) {
        fallbackTriggered = true;
        items = SIMULATED_HN_ITEMS.slice(0, limit);
      }
    }

    const posts: NormalizedPost[] = items.map(it => {
      const objId = String(it.objectID || it.id);
      const createdAtIso = it.created_at_i 
        ? new Date(it.created_at_i * 1000).toISOString() 
        : new Date().toISOString();

      let bodyText = it.story_text || it.comment_text || "";
      // Strip simple HTML tags from Algolia comments
      bodyText = bodyText.replace(/<p>/gi, "\n\n").replace(/<[^>]+>/g, " ").trim();

      return {
        source_type: "hacker_news",
        external_id: `hn_${objId}`,
        title: it.title || "Ask HN Discussion",
        body: bodyText,
        community: "ask_hn",
        url: it.url || `https://news.ycombinator.com/item?id=${objId.replace('comment_', '')}`,
        permalink: `/item?id=${objId.replace('comment_', '')}`,
        author: it.author || "[deleted]",
        post_created_at: createdAtIso,
        discovered_at: new Date().toISOString(),
        score: it.points || 1,
        num_comments: it.num_comments || 0,
        is_deleted: false,
        raw_metadata: {
          points: it.points,
          num_comments: it.num_comments,
          hn_item_id: objId
        }
      };
    });

    const nextCursor = items.length > 0 && items[items.length - 1].created_at_i
      ? String(items[items.length - 1].created_at_i)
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
        fallback_source: fallbackTriggered ? "hn_simulator" : null
      }
    };
  }
}
