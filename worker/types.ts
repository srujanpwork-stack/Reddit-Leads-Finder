export interface Env {
  // Bindings
  DB: D1Database;
  ASSETS: Fetcher;

  // Environment Variables
  ENVIRONMENT?: string;
  REDDIT_DEMO_MODE?: string;
  REDDIT_USER_AGENT?: string;
  SCAN_INTERVAL_MINUTES?: string;
  MARKET_RESEARCH_INTERVAL_HOURS?: string;
  DEFAULT_MODEL_CLASSIFICATION?: string;
  DEFAULT_MODEL_PROPOSAL?: string;
  TYPESAFE_BASE_URL?: string;
  JEV_MODEL?: string;
  USE_JEV_FILTER?: string;

  // Secrets
  SECRET_KEY?: string;
  ENCRYPTION_KEY?: string;
  OPENROUTER_API_KEY?: string;
  TYPESAFE_API_KEY?: string;
  REDDIT_CLIENT_ID?: string;
  REDDIT_CLIENT_SECRET?: string;
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_DEFAULT_CHAT_ID?: string;
}

export interface User {
  id: number;
  email: string;
  password_hash: string;
  full_name: string | null;
  timezone: string;
  is_active: number;
  is_superuser: number;
  created_at: string;
  updated_at: string;
}

export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  is_starter: number;
  created_at: string;
}

export interface UserServiceProfile {
  id: number;
  user_id: number;
  service_name: string;
  category: string;
  description: string;
  keywords: string; // JSON Array
  synonyms: string | null; // JSON Array
  problems_solved: string | null; // JSON Array
  deliverables: string | null; // JSON Array
  technologies: string | null; // JSON Array
  min_budget: number | null;
  preferred_clients: string | null; // JSON Array
  excluded_work: string | null; // JSON Array
  preferred_project_types: string | null; // JSON Array
  excluded_project_types: string | null; // JSON Array
  remote_preferences: string | null; // "remote_only", "us_only", "worldwide", "any"
  preferred_engagement_types: string | null; // JSON Array
  experience_level: string | null;
  portfolio_urls: string | null; // JSON Array
  tone: string | null;
  prohibited_claims: string | null; // JSON Array
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface UserKeywordRule {
  id: number;
  user_id: number;
  required_keywords: string | null; // JSON Array
  optional_keywords: string | null; // JSON Array
  negative_keywords: string | null; // JSON Array
  target_subreddits: string | null; // JSON Array
  excluded_subreddits: string | null; // JSON Array
  enabled_sources?: string | null; // JSON Array: ["reddit", "hacker_news", "job_feed"]
  language: string;
  max_post_age_hours: number;
  min_intent_score: number;
  min_relevance_threshold: number;
  created_at: string;
  updated_at: string;
}

export interface DiscoveredPost {
  id: number;
  reddit_post_id: string;
  source_type?: string;
  external_id?: string;
  title: string;
  body: string | null;
  subreddit: string;
  url: string;
  permalink: string;
  author: string | null;
  post_created_at: string;
  discovered_at: string;
  score: number;
  num_comments: number;
  is_deleted: number;
  last_checked_at: string | null;
  raw_metadata: string | null;
}

export interface Lead {
  id: number;
  user_id: number;
  post_id: number;
  source_type?: string;
  service_id: number | null;
  status: string; // new, saved, contacted, responded, converted, dismissed
  priority: string; // high, medium, low
  opportunity_class: "direct" | "emerging";
  budget_status: "explicit" | "unstated" | "unpaid";
  deadline_status: "explicit" | "unstated";
  user_feedback: "relevant" | "not_relevant" | "pursued" | null;
  feedback_reason: string | null;
  feedback_notes: string | null;
  outcome_status: "replied" | "discussion_started" | "proposal_requested" | "won" | "lost" | "closed_no_response" | null;
  outcome_updated_at: string | null;
  total_score: number;
  buying_intent_score: number;
  service_match_score: number;
  recency_score: number;
  specificity_score: number;
  payment_evidence_score: number;
  feasibility_score: number;
  score_explanation: string | null; // JSON Object
  client_approach?: string | null; // JSON Object
  extracted_problem?: string | null;
  potential_solution?: string | null;
  technologies_involved?: string | null; // JSON Array
  approach_pitch_type?: string | null;
  notes: string | null;
  contacted_at: string | null;
  responded_at: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadFeedback {
  id: number;
  lead_id: number;
  user_id: number;
  feedback: "relevant" | "not_relevant" | "pursued";
  outcome_status: string | null;
  reason: string | null;
  notes: string | null;
  created_at: string;
}

export interface PersonalizationInsights {
  total_feedback_count: number;
  relevant_count: number;
  not_relevant_count: number;
  pursued_count: number;
  won_count: number;
  relevance_rate: number;
  service_relevance: Array<{ service_name: string; total: number; relevant: number; rate: number }>;
  subreddit_relevance: Array<{ subreddit: string; total: number; relevant: number; rate: number }>;
  top_disqualification_reasons: Array<{ reason: string; count: number }>;
  recommendations: Array<{
    id: string;
    type: "negative_keyword" | "exclude_subreddit" | "service_priority";
    title: string;
    description: string;
    action_data: any;
  }>;
}

export interface GeneratedMessage {
  id: number;
  lead_id: number;
  version: number;
  reddit_dm_draft: string;
  detailed_proposal: string | null;
  why_relevant: string | null;
  suggested_deliverables: string | null; // JSON Array
  clarification_questions: string | null; // JSON Array
  confidence_note: string | null;
  model_used: string | null;
  tokens_used: number;
  cost: number;
  is_edited: number;
  user_edited_dm: string | null;
  created_at: string;
}

export interface MarketResearchRun {
  id: number;
  run_date: string;
  status: string;
  posts_analyzed: number;
  niches_discovered: number;
  error_message: string | null;
  created_at: string;
}

export interface MarketNiche {
  id: number;
  run_id: number;
  niche_name: string;
  target_customer: string;
  customer_problem: string;
  opportunity_rationale: string;
  demand_score: number;
  supply_score: number;
  willingness_to_pay_score: number;
  feasibility_score: number;
  repeatability_score: number;
  overall_score: number;
  confidence_level: string;
  demand_evidence: string | null;
  supply_evidence: string | null;
  suggested_package: string;
  learning_difficulty: string | null;
  starter_price_estimate: string | null;
  validation_steps: string | null;
  is_saved: number;
  is_dismissed: number;
  created_at: string;
}

export interface MarketEvidence {
  id: number;
  niche_id: number;
  post_id: number | null;
  source_url: string;
  title: string;
  excerpt: string | null;
  post_date: string | null;
  signal_type: string | null;
  created_at: string;
}

export interface AIProviderConfig {
  id: number;
  user_id: number;
  provider_type: string;
  api_key_encrypted: string | null;
  selected_model_classification: string;
  selected_model_proposal: string;
  daily_token_limit: number;
  daily_spend_limit: number;
  max_calls_per_scan: number;
  is_active: number;
  typesafe_api_key_encrypted: string | null;
  use_jev_filtering: number;
  jev_model: string;
  updated_at: string;
}

export interface TelegramConfig {
  id: number;
  user_id: number;
  bot_token_encrypted: string | null;
  chat_id: string | null;
  is_enabled: number;
  min_lead_score: number;
  high_priority_only: number;
  priority_filter?: string;
  notify_direct_opportunities?: number;
  notify_emerging_opportunities?: number;
  min_direct_score?: number;
  min_emerging_score?: number;
  include_ai_draft: number;
  send_daily_market_report: number;
  quiet_hours_start: string | null;
  quiet_hours_end: string | null;
  cooldown_seconds: number;
  daily_limit: number;
  last_sent_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SourceScanState {
  id: number;
  source_name: string;
  last_successful_scan_at: string | null;
  last_successful_request_at?: string | null;
  last_post_retrieved_at?: string | null;
  next_scheduled_scan_at: string | null;
  last_post_cursor: string | null;
  posts_examined_count: number;
  total_requests_count?: number;
  failed_requests_count?: number;
  rate_limit_events_count?: number;
  last_http_status?: number;
  oldest_post_timestamp?: string | null;
  newest_post_timestamp?: string | null;
  active_source_adapter?: string;
  fallback_triggered?: number;
  fallback_source?: string | null;
  fallback_latency_ms?: number;
  stale_response_count?: number;
  metrics?: string | null;
  last_error: string | null;
  consecutive_failures: number;
  rate_limit_remaining: number;
  rate_limit_reset_at: string | null;
  health_status: string;
  updated_at: string;
}

export interface SourceHealthLog {
  id: number;
  source_name: string;
  adapter_used: string;
  http_status: number;
  response_time_ms: number;
  posts_returned: number;
  new_posts_discovered: number;
  oldest_timestamp: string | null;
  newest_timestamp: string | null;
  cursor_in: string | null;
  cursor_out: string | null;
  is_stale: number;
  error_message: string | null;
  created_at: string;
}

export interface NotificationOutbox {
  id: number;
  user_id: number;
  lead_id: number | null;
  channel: string;
  message_type: string;
  idempotency_key?: string | null;
  payload: string | null;
  status: string;
  retry_count: number;
  max_retries: number;
  backoff_factor?: number;
  next_retry_at: string | null;
  last_attempt_at?: string | null;
  sent_at: string | null;
  error_message: string | null;
  status_history?: string | null;
  created_at: string;
}

export interface ScheduledJobRun {
  id: number;
  job_name: string;
  status: string;
  started_at: string;
  completed_at: string | null;
  duration_ms: number | null;
  items_processed: number;
  error_details: string | null;
}

export type PipelineStage =
  | "retrieval"
  | "normalization"
  | "deduplication"
  | "heuristic_filter"
  | "jev_classification"
  | "scoring"
  | "qualification"
  | "notification_eligibility"
  | "notification_dispatch"
  | "user_review";

export type PipelineStatus =
  | "passed"
  | "rejected"
  | "qualified"
  | "queued"
  | "delivered"
  | "retried"
  | "failed"
  | "error";

export type PipelineReasonCode =
  | "duplicate"
  | "self_promotion"
  | "job_seeker"
  | "full_time_employment"
  | "unpaid_or_free_work"
  | "homework_or_academic"
  | "non_technical"
  | "discussion_without_clear_opportunity"
  | "negative_keyword_matched"
  | "missing_required_keyword"
  | "low_buying_intent"
  | "no_service_match"
  | "below_scoring_threshold"
  | "below_notification_threshold"
  | "flair_disqualified"
  | "classification_error"
  | "classified_ineligible"
  | "rate_limited"
  | "quiet_hours_deferred"
  | "notification_failed"
  | "source_parse_error"
  | "user_exclusion_matched";

export interface PipelineStageLog {
  id: number;
  post_id: number | null;
  user_id: number | null;
  lead_id: number | null;
  stage: PipelineStage | string;
  status: PipelineStatus | string;
  reason_code: PipelineReasonCode | string | null;
  reason_details: string | null;
  metrics: string | null; // JSON Object
  created_at: string;
}

export interface PostEvalLabel {
  id: number;
  post_id: number;
  user_id: number | null;
  label: "relevant_direct" | "relevant_emerging" | "irrelevant" | "uncertain";
  notes: string | null;
  reviewer: string;
  created_at: string;
  updated_at: string;
}

export interface DemandSignal {
  id: number;
  post_id: number | null;
  lead_id: number | null;
  community_source: string;
  opportunity_class: string;
  business_problem: string;
  solution_category: string;
  technologies_involved: string; // JSON Array
  customer_context: string | null;
  buying_intent_evidence: string | null;
  recurrence_count: number;
  created_at: string;
  updated_at: string;
}

export interface CandidateCommunity {
  id: number;
  subreddit: string;
  discovery_rationale: string;
  matched_solution_categories: string; // JSON Array
  status: "suggested" | "trialing" | "trialed" | "promoted" | "rejected" | string;
  trial_posts_examined: number;
  trial_qualified_leads: number;
  direct_yield_count: number;
  emerging_yield_count: number;
  yield_per_100: number;
  reliability_score: number;
  freshness_score: number;
  median_post_age_hours: number;
  exploration_cost_units: number;
  last_trialed_at: string | null;
  promoted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CommunityTrialRun {
  id: number;
  candidate_id: number | null;
  subreddit: string;
  sample_size: number;
  posts_retrieved: number;
  passed_prefilter: number;
  qualified_leads: number;
  class_a_direct_count: number;
  class_b_emerging_count: number;
  yield_per_100: number;
  median_age_hours: number;
  status: string;
  error_message: string | null;
  trial_summary: string | null; // JSON Object
  created_at: string;
}

export interface CommunityDiscoverySummary {
  total_candidates: number;
  suggested_count: number;
  trialed_count: number;
  promoted_count: number;
  rejected_count: number;
  avg_yield_per_100: number;
  exploration_budget_used: number;
  exploration_budget_limit: number;
  top_demanded_categories: Array<{ category: string; signal_count: number; recurrences: number }>;
  top_recurring_technologies: Array<{ technology: string; count: number }>;
}


