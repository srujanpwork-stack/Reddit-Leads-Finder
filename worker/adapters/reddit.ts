import { SourceAdapter, NormalizedPost, SourceFetchResult, FetchOptions } from "./base";
import { RedditClient } from "../reddit";

export class RedditSourceAdapter implements SourceAdapter {
  readonly source_name = "reddit";
  readonly adapter_id = "arctic_shift";

  isAvailable(): boolean {
    return true;
  }

  async fetchPosts(options: FetchOptions = {}): Promise<SourceFetchResult> {
    const envObj = options.env || (options.force_simulator ? { REDDIT_DEMO_MODE: "true" } : {});
    const targetSubs = options.subreddits && options.subreddits.length > 0 
      ? options.subreddits 
      : ["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"];

    const result = await RedditClient.fetchRecentPosts(
      envObj,
      targetSubs,
      options.limit || 25,
      options.cursor || null
    );

    const posts: NormalizedPost[] = result.posts.map(p => ({
      source_type: "reddit",
      external_id: p.reddit_post_id,
      title: p.title,
      body: p.body,
      community: p.subreddit,
      url: p.url,
      permalink: p.permalink,
      author: p.author,
      post_created_at: p.post_created_at,
      discovered_at: p.discovered_at,
      score: p.score,
      num_comments: p.num_comments,
      is_deleted: p.is_deleted,
      raw_metadata: p.raw_metadata
    }));

    return {
      posts,
      next_cursor: result.nextCursor,
      health_meta: {
        source_name: this.source_name,
        adapter_used: result.activeAdapter || this.adapter_id,
        http_status: result.httpStatus || 200,
        response_time_ms: result.responseTimeMs || 0,
        posts_returned: posts.length,
        rate_limit_remaining: result.rateLimitRemaining || 100,
        oldest_timestamp: result.oldestTimestamp || null,
        newest_timestamp: result.newestTimestamp || null,
        error_message: result.errors && result.errors.length > 0 ? result.errors.join("; ") : null,
        is_stale: Boolean(result.isStale),
        fallback_triggered: Boolean(result.fallbackTriggered),
        fallback_source: result.fallbackSource || null
      }
    };
  }
}
