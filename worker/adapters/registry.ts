import { SourceAdapter, SourceFetchResult, FetchOptions } from "./base";
import { RedditSourceAdapter } from "./reddit";
import { HackerNewsSourceAdapter } from "./hacker_news";
import { JobFeedSourceAdapter } from "./job_feed";

export class SourceAdapterRegistry {
  private adapters: Map<string, SourceAdapter> = new Map();

  constructor() {
    this.registerAdapter(new RedditSourceAdapter());
    this.registerAdapter(new HackerNewsSourceAdapter());
    this.registerAdapter(new JobFeedSourceAdapter());
  }

  registerAdapter(adapter: SourceAdapter): void {
    this.adapters.set(adapter.source_name, adapter);
  }

  getAdapter(sourceName: string): SourceAdapter | undefined {
    return this.adapters.get(sourceName);
  }

  listAdapters(): SourceAdapter[] {
    return Array.from(this.adapters.values());
  }

  async fetchAllEnabled(options: {
    enabledSources?: string[];
    cursors?: Record<string, string | null>;
    targetSubreddits?: string[];
    subreddits?: string[];
    limitPerSource?: number;
    forceSimulator?: boolean;
    env?: any;
  } = {}): Promise<Record<string, SourceFetchResult>> {
    const activeSources = options.enabledSources && options.enabledSources.length > 0
      ? options.enabledSources
      : Array.from(this.adapters.keys());

    const cursorMap = options.cursors || {};
    const subs = options.targetSubreddits || options.subreddits;
    const limit = options.limitPerSource || 25;

    const results: Record<string, SourceFetchResult> = {};
    const promises: Promise<{ source: string; result: SourceFetchResult }>[] = [];

    for (const src of activeSources) {
      const adapter = this.adapters.get(src);
      if (adapter && adapter.isAvailable()) {
        const fetchOpts: FetchOptions = {
          cursor: cursorMap[src] || null,
          limit,
          force_simulator: options.forceSimulator,
          env: options.env
        };
        if (src === "reddit" && subs) {
          fetchOpts.subreddits = subs;
        }

        promises.push(
          adapter.fetchPosts(fetchOpts).then(res => ({ source: src, result: res })).catch(err => ({
            source: src,
            result: {
              posts: [],
              next_cursor: cursorMap[src] || null,
              health_meta: {
                source_name: src,
                adapter_used: adapter.adapter_id,
                http_status: 500,
                response_time_ms: 0,
                posts_returned: 0,
                rate_limit_remaining: 100,
                error_message: err.message || String(err),
                is_stale: false,
                fallback_triggered: true,
                fallback_source: "error"
              }
            }
          }))
        );
      }
    }

    const settled = await Promise.all(promises);
    for (const item of settled) {
      results[item.source] = item.result;
    }

    return results;
  }
}

export const sourceAdapterRegistry = new SourceAdapterRegistry();
