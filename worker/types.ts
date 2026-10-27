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
  service_id: number | null;
  status: string; // new, saved, contacted, responded, converted, dismissed
  priority: string; // high, medium, low
  total_score: number;
  buying_intent_score: number;
  service_match_score: number;
  recency_score: number;
  specificity_score: number;
  payment_evidence_score: number;
  feasibility_score: number;
  score_explanation: string | null; // JSON Object
  notes: string | null;
  contacted_at: string | null;
  responded_at: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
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
  next_scheduled_scan_at: string | null;
  last_post_cursor: string | null;
  posts_examined_count: number;
  last_error: string | null;
  consecutive_failures: number;
  rate_limit_remaining: number;
  rate_limit_reset_at: string | null;
  health_status: string;
  updated_at: string;
}

export interface NotificationOutbox {
  id: number;
  user_id: number;
  lead_id: number | null;
  channel: string;
  message_type: string;
  payload: string | null;
  status: string;
  retry_count: number;
  max_retries: number;
  next_retry_at: string | null;
  sent_at: string | null;
  error_message: string | null;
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
