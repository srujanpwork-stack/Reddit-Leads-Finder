export interface DiscoveredPost {
  id: number;
  reddit_post_id: string;
  source_type?: string;
  external_id?: string;
  title: string;
  body?: string;
  subreddit: string;
  url: string;
  permalink: string;
  author?: string;
  post_created_at: string;
  discovered_at: string;
  score: number;
  num_comments: number;
  is_deleted: boolean;
}

export interface GeneratedMessage {
  id: number;
  lead_id: number;
  version: number;
  reddit_dm_draft: string;
  detailed_proposal?: string;
  why_relevant?: string;
  suggested_deliverables: string[];
  clarification_questions: string[];
  confidence_note?: string;
  model_used?: string;
  tokens_used: number;
  cost: number;
  is_edited: boolean;
  user_edited_dm?: string;
  created_at: string;
}

export interface ClientApproach {
  pitch_type: "fixed_price_mvp" | "hourly_troubleshooting" | "exploratory_discovery_audit" | "monthly_retainer" | string;
  pitch_badge?: string;
  angle_name?: string;
  rationale?: string;
  tactical_rationale?: string;
  first_step_offer?: string;
  low_risk_first_step?: string;
  pricing_framing: string;
  pitfalls_to_watch?: string[];
  scope_creep_warnings?: string[];
  extracted_problem?: string;
  potential_solution?: string;
  technologies_involved?: string[];
}

export interface ScoreExplanation {
  total_score: number;
  priority: "high" | "medium" | "low";
  opportunity_class?: "direct" | "emerging";
  opportunity_rationale?: string;
  budget_status?: "explicit" | "unstated" | "unpaid";
  deadline_status?: "explicit" | "unstated";
  client_approach?: ClientApproach;
  extracted_problem?: string;
  potential_solution?: string;
  technologies_involved?: string[];
  approach_pitch_type?: string;
  breakdown: {
    buying_intent: { score: number; max: number };
    service_match: { score: number; max: number };
    recency: { score: number; max: number };
    problem_specificity: { score: number; max: number };
    payment_evidence: { score: number; max: number };
    feasibility: { score: number; max: number };
  };
  evidence_dimensions?: {
    positive: string[];
    negative: string[];
    unknown: string[];
  };
  evidence_quotes: string[];
  uncertainties: string[];
  matched_terms: string[];
  age_hours: number;
  jev_decision?: {
    model: string;
    is_hiring_client?: boolean;
    hiring_probability?: number;
    confidence?: number;
    urgency?: "immediate" | "standard" | "exploratory" | string;
    subreddit_suitability?: "direct_hiring_market" | "business_problem_signal" | "discussion_or_tutorial" | "spam_or_noise" | string;
    latency_ms?: number;
    is_live?: boolean;
  };
}

export interface Lead {
  id: number;
  user_id: number;
  post_id: number;
  source_type?: string;
  service_id?: number;
  opportunity_class: "direct" | "emerging";
  budget_status: "explicit" | "unstated" | "unpaid";
  deadline_status: "explicit" | "unstated";
  status: "new" | "saved" | "contacted" | "responded" | "converted" | "dismissed";
  priority: "high" | "medium" | "low";
  user_feedback?: "relevant" | "not_relevant" | "pursued" | null;
  feedback_reason?: string | null;
  feedback_notes?: string | null;
  outcome_status?: "replied" | "discussion_started" | "proposal_requested" | "won" | "lost" | "closed_no_response" | null;
  outcome_updated_at?: string | null;
  total_score: number;
  buying_intent_score: number;
  service_match_score: number;
  recency_score: number;
  specificity_score: number;
  payment_evidence_score: number;
  feasibility_score: number;
  score_explanation: ScoreExplanation;
  client_approach?: ClientApproach | null;
  extracted_problem?: string | null;
  potential_solution?: string | null;
  technologies_involved?: string[];
  approach_pitch_type?: string | null;
  notes?: string;
  contacted_at?: string;
  responded_at?: string;
  converted_at?: string;
  created_at: string;
  updated_at: string;
  post: DiscoveredPost;
  generated_messages: GeneratedMessage[];
}


export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  description?: string;
  icon: string;
  is_starter: boolean;
}

export interface UserServiceProfile {
  id: number;
  user_id: number;
  service_name: string;
  category: string;
  description: string;
  keywords: string[];
  synonyms: string[];
  problems_solved: string[];
  deliverables: string[];
  technologies: string[];
  min_budget?: number;
  preferred_clients: string[];
  excluded_work: string[];
  preferred_project_types: string[];
  excluded_project_types: string[];
  remote_preferences: string;
  preferred_engagement_types: string[];
  experience_level: string;
  portfolio_urls: string[];
  tone: string;
  prohibited_claims: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserKeywordRule {
  id: number;
  user_id: number;
  required_keywords: string[];
  optional_keywords: string[];
  negative_keywords: string[];
  target_subreddits: string[];
  excluded_subreddits: string[];
  language: string;
  max_post_age_hours: number;
  min_intent_score: number;
  min_relevance_threshold: number;
}

export interface MarketEvidence {
  id: number;
  niche_id: number;
  source_url: string;
  title: string;
  excerpt?: string;
  post_date?: string;
  signal_type: string;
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
  demand_evidence: Record<string, any>;
  supply_evidence: Record<string, any>;
  suggested_package: string;
  learning_difficulty: string;
  starter_price_estimate: string;
  validation_steps: string[];
  is_saved: boolean;
  is_dismissed: boolean;
  created_at: string;
  evidence_items: MarketEvidence[];
}

export interface MarketResearchRun {
  id: number;
  run_date: string;
  status: string;
  posts_analyzed: number;
  niches_discovered: number;
  error_message?: string;
  created_at: string;
  niches: MarketNiche[];
}

export interface DashboardStats {
  total_leads: number;
  high_priority_leads: number;
  new_leads: number;
  saved_leads: number;
  contacted_leads: number;
  responded_leads: number;
  converted_leads: number;
  dismissed_leads: number;
  last_successful_scan_at?: string;
  next_scheduled_scan_at?: string;
  scan_health_status: string;
  demo_mode: boolean;
  posts_examined_today: number;
  ai_calls_today: number;
  ai_cost_today_usd: number;
  notifications_sent_today: number;
  telegram_enabled: boolean;
}

export interface ScanHealth {
  source_name: string;
  health_status: string;
  last_successful_scan_at?: string;
  next_scheduled_scan_at?: string;
  posts_examined_count: number;
  rate_limit_remaining: number;
  last_error?: string;
  demo_mode: boolean;
}

export interface RedditSettings {
  client_id_configured: boolean;
  user_agent: string;
  demo_mode: boolean;
  scan_interval_minutes: number;
  health_status: string;
  last_successful_scan_at?: string;
  next_scheduled_scan_at?: string;
  posts_examined_count: number;
  rate_limit_remaining: number;
  last_error?: string;
}

export interface AIProviderSettings {
  provider_type: string;
  api_key_masked: string;
  selected_model_classification: string;
  selected_model_proposal: string;
  daily_token_limit: number;
  daily_spend_limit: number;
  is_active: boolean;
  status: string;
  antigravity_status: {
    status: string;
    is_supported: boolean;
    provider: string;
    message: string;
  };
  typesafe_api_key_masked: string;
  use_jev_filtering: boolean;
  jev_model: string;
  typesafe_status: string;
  typesafe_live: boolean;
}

export interface SubredditEvaluation {
  subreddit: string;
  tier: "high_yield" | "medium_yield" | "exploratory" | string;
  recommended: boolean;
  confidence: number;
  rationale: string;
}

export interface TelegramSettings {
  is_enabled: boolean;
  bot_token_masked: string;
  chat_id?: string;
  min_lead_score: number;
  high_priority_only: boolean;
  priority_filter?: "high" | "medium_high" | "all";
  notify_direct_opportunities?: boolean;
  notify_emerging_opportunities?: boolean;
  min_direct_score?: number;
  min_emerging_score?: number;
  include_ai_draft: boolean;
  send_daily_market_report: boolean;
  quiet_hours_start?: string;
  quiet_hours_end?: string;
  cooldown_seconds: number;
  daily_limit: number;
  last_sent_at?: string;
}

export interface TelegramBotCommand {
  command: string;
  description: string;
}

export interface TelegramStatus {
  is_configured: boolean;
  is_enabled: boolean;
  has_bot_token: boolean;
  has_chat_id: boolean;
  chat_id: string;
  commands_count: number;
  commands: TelegramBotCommand[];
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

export type PipelineStatus = "passed" | "rejected" | "skipped" | "modified";

export interface PipelineStageLog {
  id: number;
  stage: PipelineStage;
  post_id?: number | null;
  reddit_post_id?: string | null;
  lead_id?: number | null;
  status: PipelineStatus;
  reason_code?: string | null;
  reason_detail?: string | null;
  metadata?: Record<string, any>;
  duration_ms?: number | null;
  created_at: string;
}

export interface PipelineSummary {
  timeframe_hours: number;
  total_logs: number;
  stage_counts: Record<string, Record<string, number>>;
  rejection_reasons: Record<string, number>;
  ground_truth_counts: Record<string, number>;
}

export interface ReviewQueueItem {
  id: number;
  reddit_post_id: string;
  title: string;
  body?: string;
  subreddit: string;
  url: string;
  permalink: string;
  author?: string;
  score: number;
  post_created_at: string;
  discovered_at: string;
  lead_id?: number | null;
  total_score?: number | null;
  lead_status?: string | null;
  last_stage?: string | null;
  last_status?: string | null;
  reason_code?: string | null;
  reason_detail?: string | null;
  ground_truth_label?: string | null;
  labeled_at?: string | null;
}

export interface PostEvalLabelCreate {
  post_id: number;
  ground_truth_label: "direct_hiring" | "emerging_problem" | "irrelevant" | "uncertain";
  reviewer?: string;
  review_notes?: string;
}

export interface PostEvalLabelOut {
  id: number;
  post_id: number;
  ground_truth_label: string;
  reviewer?: string | null;
  review_notes?: string | null;
  labeled_at: string;
  created_at: string;
}

export interface PersonalizationRecommendation {
  id: string;
  recommendation_type: string;
  value: string;
  title: string;
  description: string;
  impact: string;
}

export interface PersonalizationInsights {
  total_feedback_count: number;
  relevant_count: number;
  not_relevant_count: number;
  pursued_count: number;
  relevance_rate: number;
  by_service: Array<{
    service_id: number;
    service_name: string;
    total: number;
    relevant: number;
    not_relevant: number;
    relevance_rate: number;
  }>;
  by_subreddit: Array<{
    subreddit: string;
    total: number;
    relevant: number;
    not_relevant: number;
    relevance_rate: number;
  }>;
  by_score_band: Record<string, {
    total: number;
    relevant: number;
    not_relevant: number;
  }>;
  top_reasons: Record<string, number>;
  recommendations: PersonalizationRecommendation[];
}

export interface LeadFeedback {
  id: number;
  lead_id: number;
  user_id: number;
  feedback: string;
  outcome_status?: string | null;
  reason?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface DemandSignal {
  id: number;
  post_id?: number | null;
  lead_id?: number | null;
  community_source: string;
  opportunity_class: "direct" | "emerging" | string;
  business_problem: string;
  solution_category: string;
  technologies_involved: string[];
  customer_context?: string | null;
  buying_intent_evidence?: string | null;
  recurrence_count: number;
  created_at: string;
  updated_at: string;
}

export interface CandidateCommunity {
  id: number;
  subreddit: string;
  discovery_rationale: string;
  matched_solution_categories: string[];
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
  last_trialed_at?: string | null;
  promoted_at?: string | null;
  created_at: string;
  updated_at: string;
  trial_runs?: CommunityTrialRun[];
}

export interface CommunityTrialRun {
  id: number;
  candidate_id?: number | null;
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
  error_message?: string | null;
  trial_summary?: {
    total_posts: number;
    passed_prefilter: number;
    qualified_leads: number;
    class_a_direct: number;
    class_b_emerging: number;
    yield_per_100: number;
    median_age_hours: number;
    sample_leads?: Array<{
      title: string;
      class: string;
      score: number;
      intent: number;
    }>;
  };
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

// -------------------------------------------------------------
// Phase 5: Ingestion Reliability, Source Health & Observable Outbox
// -------------------------------------------------------------
export interface SourceHealthLog {
  id: number;
  source_name: string;
  adapter_used: string;
  http_status: number;
  response_time_ms: number;
  posts_returned: number;
  new_posts_discovered: number;
  oldest_timestamp?: string | null;
  newest_timestamp?: string | null;
  cursor_in?: string | null;
  cursor_out?: string | null;
  is_stale: boolean;
  error_message?: string | null;
  created_at: string;
}

export interface SourceHealthSummary {
  source_name: string;
  health_status: "healthy" | "degraded" | "error" | "paused" | string;
  last_successful_scan_at?: string | null;
  last_successful_request_at?: string | null;
  last_post_retrieved_at?: string | null;
  last_post_cursor?: string | null;
  posts_examined_count: number;
  total_requests_count: number;
  failed_requests_count: number;
  rate_limit_events_count: number;
  consecutive_failures: number;
  active_source_adapter: string;
  rate_limit_remaining: number;
  last_http_status: number;
  oldest_post_timestamp?: string | null;
  newest_post_timestamp?: string | null;
  fallback_triggered: boolean;
  fallback_source?: string | null;
  fallback_latency_ms: number;
  stale_response_count: number;
  last_error?: string | null;
  recent_logs: SourceHealthLog[];
}

export interface NotificationOutboxItem {
  id: number;
  user_id: number;
  lead_id?: number | null;
  lead_title?: string | null;
  channel: string;
  message_type: string;
  idempotency_key?: string | null;
  payload?: any;
  status: "pending" | "sending" | "delivered" | "sent" | "retry_scheduled" | "failed_permanently" | "failed" | "discarded" | string;
  retry_count: number;
  max_retries: number;
  backoff_factor?: number;
  next_retry_at?: string | null;
  last_attempt_at?: string | null;
  sent_at?: string | null;
  error_message?: string | null;
  status_history?: Array<{
    status: string;
    timestamp: string;
    action?: string;
    retry_count?: number;
    reason?: string;
    error?: string;
  }>;
  created_at: string;
}

export interface OutboxStats {
  total_count: number;
  pending_count: number;
  sending_count: number;
  delivered_count: number;
  retry_scheduled_count: number;
  failed_permanently_count: number;
  discarded_count: number;
  delivery_success_rate: number;
  average_retries: number;
}

export interface ScoringRulesSpec {
  rule_version: string;
  updated_at: string;
  description: string;
  scoring_weights: {
    buying_intent: number;
    service_match: number;
    recency: number;
    specificity: number;
    payment_evidence: number;
    feasibility: number;
  };
  thresholds: {
    default_min_intent_score: number;
    direct_buying_intent_hard_gate: number;
    emerging_buying_intent_hard_gate: number;
    service_match_hard_gate: number;
    priority_high_min_score: number;
    priority_medium_min_score: number;
  };
  reason_codes: Record<string, { label: string; desc: string; category: string }>;
}

// -------------------------------------------------------------
// Phase 7: Lead Intelligence Experience & Outcome Conversion Analytics
// -------------------------------------------------------------
export interface OutcomeFunnelSummary {
  total_leads: number;
  reviewed_leads: number;
  review_rate: number;
  pursued_leads: number;
  pursuit_rate: number;
  response_count: number;
  response_rate: number;
  won_count: number;
  conversion_rate: number;
  lost_count: number;
  closed_no_response_count: number;
  pending_outcomes_count: number;
}

export interface TimingAndCostMetrics {
  median_discovery_delay_minutes: number;
  avg_discovery_delay_minutes: number;
  total_ai_cost_usd: number;
  useful_leads_count: number;
  cost_per_useful_lead_usd: number;
  cost_per_won_lead_usd: number;
}

export interface SubredditConversionStat {
  subreddit: string;
  total_leads: number;
  reviewed_count: number;
  pursued_count: number;
  response_count: number;
  won_count: number;
  conversion_rate: number;
  relevance_rate: number;
  has_sufficient_data: boolean;
}

export interface ServiceConversionStat {
  service_id: number;
  service_name: string;
  category: string;
  total_leads: number;
  reviewed_count: number;
  pursued_count: number;
  won_count: number;
  conversion_rate: number;
  has_sufficient_data: boolean;
}

export interface OpportunityClassConversionStat {
  opportunity_class: string;
  label: string;
  total_leads: number;
  reviewed_count: number;
  pursued_count: number;
  response_count: number;
  won_count: number;
  conversion_rate: number;
  has_sufficient_data: boolean;
}

export interface ScoreBandConversionStat {
  band: string;
  total_leads: number;
  reviewed_count: number;
  pursued_count: number;
  won_count: number;
  conversion_rate: number;
}

export interface PitchTypeConversionStat {
  pitch_type: string;
  label: string;
  total_leads: number;
  pursued_count: number;
  response_count: number;
  won_count: number;
  conversion_rate: number;
  has_sufficient_data: boolean;
}

export interface OutcomeAnalyticsResponse {
  funnel: OutcomeFunnelSummary;
  timing_and_cost: TimingAndCostMetrics;
  by_subreddit: SubredditConversionStat[];
  by_service: ServiceConversionStat[];
  by_opportunity_class: OpportunityClassConversionStat[];
  by_score_band: ScoreBandConversionStat[];
  by_pitch_type: PitchTypeConversionStat[];
}

