/**
 * Unified Source Adapter contract and normalized post representation
 * for the Cloudflare Worker runtime. Ensures strict dual-runtime parity with Python.
 */

export interface NormalizedPost {
  source_type: string; // 'reddit', 'hacker_news', 'job_feed'
  external_id: string; // e.g. 't3_123', 'hn_39827110', 'job_88901'
  title: string;
  body: string;
  community: string; // Subreddit name, HN forum, or job category
  url: string;
  permalink: string;
  author: string | null;
  post_created_at: string; // ISO-8601
  discovered_at?: string;
  score: number;
  num_comments: number;
  is_deleted?: boolean;
  raw_metadata?: Record<string, any>;
}

export interface SourceHealthMeta {
  source_name: string;
  adapter_used: string;
  http_status: number;
  response_time_ms: number;
  posts_returned: number;
  new_posts_count?: number;
  rate_limit_remaining: number;
  oldest_timestamp?: string | null;
  newest_timestamp?: string | null;
  error_message?: string | null;
  is_stale: boolean;
  fallback_triggered: boolean;
  fallback_source?: string | null;
}

export interface SourceFetchResult {
  posts: NormalizedPost[];
  next_cursor: string | null;
  health_meta: SourceHealthMeta;
}

export interface FetchOptions {
  cursor?: string | null;
  limit?: number;
  subreddits?: string[];
  force_simulator?: boolean;
  env?: any;
}

export interface SourceAdapter {
  readonly source_name: string;
  readonly adapter_id: string;
  isAvailable(): boolean;
  fetchPosts(options?: FetchOptions): Promise<SourceFetchResult>;
}
