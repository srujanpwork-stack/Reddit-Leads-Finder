import {
  Lead,
  ServiceCategory,
  UserServiceProfile,
  UserKeywordRule,
  MarketResearchRun,
  MarketNiche,
  DashboardStats,
  ScanHealth,
  RedditSettings,
  AIProviderSettings,
  TelegramSettings,
  TelegramStatus,
  GeneratedMessage,
  SubredditEvaluation,
  PipelineStageLog,
  PipelineSummary,
  ReviewQueueItem,
  PostEvalLabelCreate,
  PostEvalLabelOut,
  PersonalizationInsights,
  LeadFeedback,
  DemandSignal,
  CandidateCommunity,
  CommunityTrialRun,
  CommunityDiscoverySummary,
  SourceHealthSummary,
  SourceHealthLog,
  NotificationOutboxItem,
  OutboxStats,
  ScoringRulesSpec,
  OutcomeAnalyticsResponse
} from "./types";

const getBaseUrl = (): string => {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL;
  }
  // In browser, if hosted on the same origin (such as single-container Render deployment), use relative path
  if (typeof window !== "undefined") {
    return "/api/v1";
  }
  return "http://localhost:8000/api/v1";
};

async function fetchJson<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const url = `${getBaseUrl()}${endpoint}`;
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  };

  const response = await fetch(url, { ...options, headers });
  if (!response.ok) {
    let errorDetail = `API request failed with status ${response.status}`;
    try {
      const err = await response.json();
      if (err.detail) {
        errorDetail = typeof err.detail === "string" ? err.detail : JSON.stringify(err.detail);
      }
    } catch (_) {}
    throw new Error(errorDetail);
  }
  return response.json();
}

export const api = {
  // Stats & Health
  getStats: () => fetchJson<DashboardStats>("/stats"),
  getScanStatus: () => fetchJson<ScanHealth>("/discovery/status"),
  triggerScanNow: () => fetchJson<{ status: string; posts_examined: number; leads_created: number }>("/discovery/scan-now", { method: "POST" }),

  // Leads
  getLeads: (params: {
    status?: string;
    priority?: string;
    service_id?: number;
    subreddit?: string;
    source_type?: string;
    opportunity_class?: string;
    pitch_type?: string;
    user_feedback?: string;
    outcome_status?: string;
    min_score?: number;
    search?: string;
    limit?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.status) query.set("status", params.status);
    if (params.priority) query.set("priority", params.priority);
    if (params.source_type) query.set("source_type", params.source_type);
    if (params.opportunity_class) query.set("opportunity_class", params.opportunity_class);
    if (params.pitch_type) query.set("pitch_type", params.pitch_type);
    if (params.user_feedback) query.set("user_feedback", params.user_feedback);
    if (params.outcome_status) query.set("outcome_status", params.outcome_status);
    if (params.service_id) query.set("service_id", params.service_id.toString());
    if (params.subreddit) query.set("subreddit", params.subreddit);
    if (params.min_score !== undefined) query.set("min_score", params.min_score.toString());
    if (params.search) query.set("search", params.search);
    if (params.limit) query.set("limit", params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchJson<Lead[]>(`/leads${qs}`);
  },

  getLead: (id: number) => fetchJson<Lead>(`/leads/${id}`),

  updateLeadStatus: (id: number, status: string, notes?: string) =>
    fetchJson<Lead>(`/leads/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status, notes })
    }),

  recordLeadFeedback: (id: number, feedback: string, reason?: string, notes?: string) =>
    fetchJson<Lead>(`/leads/${id}/feedback`, {
      method: "POST",
      body: JSON.stringify({ feedback, reason, notes })
    }),

  updateLeadOutcome: (id: number, outcome_status: string, notes?: string) =>
    fetchJson<Lead>(`/leads/${id}/outcome`, {
      method: "POST",
      body: JSON.stringify({ outcome_status, notes })
    }),

  updateLeadNotes: (id: number, notes: string) =>
    fetchJson<Lead>(`/leads/${id}/notes`, {
      method: "PUT",
      body: JSON.stringify({ notes })
    }),

  editGeneratedDM: (leadId: number, messageId: number, user_edited_dm: string) =>
    fetchJson<GeneratedMessage>(`/leads/${leadId}/messages/${messageId}`, {
      method: "PUT",
      body: JSON.stringify({ user_edited_dm })
    }),

  regenerateProposal: (leadId: number, custom_instructions?: string) =>
    fetchJson<GeneratedMessage>(`/leads/${leadId}/regenerate`, {
      method: "POST",
      body: JSON.stringify({ custom_instructions })
    }),

  // Personalization & Feedback Tuning
  getPersonalizationInsights: () => fetchJson<PersonalizationInsights>("/personalization/insights"),
  applyPersonalizationRecommendation: (data: { recommendation_type: string; value: string }) =>
    fetchJson<{ success: boolean; message: string }>("/personalization/apply-recommendation", {
      method: "POST",
      body: JSON.stringify(data)
    }),

  // Services
  getServiceCategories: () => fetchJson<ServiceCategory[]>("/services/categories"),
  getServiceProfiles: () => fetchJson<UserServiceProfile[]>("/services/profiles"),
  createServiceProfile: (data: Partial<UserServiceProfile>) =>
    fetchJson<UserServiceProfile>("/services/profiles", {
      method: "POST",
      body: JSON.stringify(data)
    }),
  updateServiceProfile: (id: number, data: Partial<UserServiceProfile>) =>
    fetchJson<UserServiceProfile>(`/services/profiles/${id}`, {
      method: "PUT",
      body: JSON.stringify(data)
    }),
  deleteServiceProfile: (id: number) =>
    fetchJson<{ status: string }>(`/services/profiles/${id}`, { method: "DELETE" }),

  getKeywordRules: () => fetchJson<UserKeywordRule>("/services/keywords"),
  updateKeywordRules: (data: Partial<UserKeywordRule>) =>
    fetchJson<UserKeywordRule>("/services/keywords", {
      method: "PUT",
      body: JSON.stringify(data)
    }),

  // Market Research
  getLatestMarketResearch: () => fetchJson<MarketResearchRun>("/market/latest"),
  getMarketRuns: () => fetchJson<MarketResearchRun[]>("/market/runs"),
  triggerMarketResearchNow: () => fetchJson<MarketResearchRun>("/market/run-now", { method: "POST" }),
  toggleSaveNiche: (id: number) => fetchJson<MarketNiche>(`/market/niches/${id}/save`, { method: "POST" }),
  toggleDismissNiche: (id: number) => fetchJson<MarketNiche>(`/market/niches/${id}/dismiss`, { method: "POST" }),
  addNicheToServices: (id: number) => fetchJson<UserServiceProfile>(`/market/niches/${id}/add-to-services`, { method: "POST" }),

  // Settings
  getRedditSettings: () => fetchJson<RedditSettings>("/settings/reddit"),
  updateRedditSettings: (data: Partial<RedditSettings>) =>
    fetchJson<RedditSettings>("/settings/reddit", {
      method: "PUT",
      body: JSON.stringify(data)
    }),

  getAISettings: () => fetchJson<AIProviderSettings>("/settings/ai"),
  updateAISettings: (data: any) =>
    fetchJson<AIProviderSettings>("/settings/ai", {
      method: "PUT",
      body: JSON.stringify(data)
    }),
  testAIConnection: () =>
    fetchJson<{ status: string; message: string }>("/settings/ai/test", { method: "POST" }),
  getAIModels: () => fetchJson<any[]>("/settings/ai/models"),
  testTypeSafeConnection: () =>
    fetchJson<{ status: string; is_live: boolean; message: string }>("/settings/ai/test-typesafe", { method: "POST" }),
  evaluateSubredditWithJev: (subreddit: string) =>
    fetchJson<SubredditEvaluation>("/settings/ai/evaluate-subreddit", {
      method: "POST",
      body: JSON.stringify({ subreddit })
    }),

  getTelegramSettings: () => fetchJson<TelegramSettings>("/settings/telegram"),
  updateTelegramSettings: (data: Partial<TelegramSettings>) =>
    fetchJson<TelegramSettings>("/settings/telegram", {
      method: "PUT",
      body: JSON.stringify(data)
    }),
  testTelegramConnection: () =>
    fetchJson<{ status: string; message: string }>("/settings/telegram/test", { method: "POST" }),
  getTelegramStatus: () =>
    fetchJson<TelegramStatus>("/telegram/status"),
  syncTelegramCommands: () =>
    fetchJson<{ success: boolean; commands_count?: number; error?: string }>("/telegram/sync-commands", { method: "POST" }),
  setupTelegramWebhook: (webhookUrl?: string) =>
    fetchJson<{ success: boolean; webhookResult?: any; commandsResult?: any; error?: string }>("/telegram/setup-webhook", {
      method: "POST",
      body: JSON.stringify(webhookUrl ? { webhook_url: webhookUrl } : {})
    }),
  getTelegramWebhookInfo: () =>
    fetchJson<{ success: boolean; webhook_info?: any; error?: string }>("/telegram/webhook-info"),
  deleteTelegramWebhook: () =>
    fetchJson<{ success: boolean; result?: any; error?: string }>("/telegram/delete-webhook", { method: "POST" }),

  // Account & Privacy
  exportUserData: () => fetchJson<any>("/auth/export-data", { method: "POST" }),
  deleteAccount: () => fetchJson<any>("/auth/delete-account", { method: "DELETE" }),

  // Pipeline Observability & Review Queue
  getPipelineLogs: (params: {
    stage?: string;
    status?: string;
    reason_code?: string;
    reddit_post_id?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.stage) query.set("stage", params.stage);
    if (params.status) query.set("status", params.status);
    if (params.reason_code) query.set("reason_code", params.reason_code);
    if (params.reddit_post_id) query.set("reddit_post_id", params.reddit_post_id);
    if (params.limit !== undefined) query.set("limit", params.limit.toString());
    if (params.offset !== undefined) query.set("offset", params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchJson<PipelineStageLog[]>(`/pipeline/logs${qs}`);
  },

  getPipelineSummary: (hours: number = 24) =>
    fetchJson<PipelineSummary>(`/pipeline/summary?hours=${hours}`),

  getReviewQueue: (params: {
    bucket?: "borderline" | "rejected_heuristic" | "qualified" | "all" | string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.bucket) query.set("bucket", params.bucket);
    if (params.limit !== undefined) query.set("limit", params.limit.toString());
    if (params.offset !== undefined) query.set("offset", params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchJson<ReviewQueueItem[]>(`/pipeline/review-queue${qs}`);
  },

  submitReviewLabel: (data: PostEvalLabelCreate) =>
    fetchJson<PostEvalLabelOut>("/pipeline/review", {
      method: "POST",
      body: JSON.stringify(data)
    }),

  // Community Discovery & Candidate Trials (Phase 4)
  getCommunitySummary: () =>
    fetchJson<CommunityDiscoverySummary>("/communities/summary"),

  getDemandSignals: (params: {
    category?: string;
    opportunity_class?: string;
    source?: string;
    limit?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.category) query.set("category", params.category);
    if (params.opportunity_class) query.set("opportunity_class", params.opportunity_class);
    if (params.source) query.set("source", params.source);
    if (params.limit !== undefined) query.set("limit", params.limit.toString());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchJson<DemandSignal[]>(`/communities/demand-signals${qs}`);
  },

  getCandidateCommunities: (status?: string) => {
    const qs = status ? `?status=${encodeURIComponent(status)}` : "";
    return fetchJson<CandidateCommunity[]>(`/communities/candidates${qs}`);
  },

  generateCandidateCommunities: () =>
    fetchJson<CandidateCommunity[]>("/communities/generate-candidates", { method: "POST" }),

  runCommunityTrial: (subreddit: string, sample_size: number = 50) =>
    fetchJson<CommunityTrialRun>("/communities/trial", {
      method: "POST",
      body: JSON.stringify({ subreddit, sample_size })
    }),

  promoteCandidateCommunity: (subreddit: string) =>
    fetchJson<CandidateCommunity>("/communities/promote", {
      method: "POST",
      body: JSON.stringify({ subreddit })
    }),

  rejectCandidateCommunity: (subreddit: string) =>
    fetchJson<CandidateCommunity>("/communities/reject", {
      method: "POST",
      body: JSON.stringify({ subreddit })
    }),

  getCommunityTrialRuns: (subreddit?: string, limit: number = 25) => {
    const query = new URLSearchParams();
    if (subreddit) query.set("subreddit", subreddit);
    query.set("limit", limit.toString());
    return fetchJson<CommunityTrialRun[]>(`/communities/trial-runs?${query.toString()}`);
  },

  // Ingestion Reliability & Source Health (Phase 5)
  getSourceHealth: (sourceName: string = "reddit_feed") =>
    fetchJson<SourceHealthSummary>(`/pipeline/source-health?source_name=${encodeURIComponent(sourceName)}`),

  resetSourceCursor: (sourceName: string = "reddit_feed") =>
    fetchJson<{ status: string; message: string }>(`/pipeline/source-health/reset-cursor?source_name=${encodeURIComponent(sourceName)}`, {
      method: "POST"
    }),

  // Observable Notification Outbox (Phase 5)
  getNotificationOutbox: (params: {
    status?: string;
    channel?: string;
    limit?: number;
    offset?: number;
  } = {}) => {
    const query = new URLSearchParams();
    if (params.status && params.status !== "all") query.set("status", params.status);
    if (params.channel && params.channel !== "all") query.set("channel", params.channel);
    if (params.limit !== undefined) query.set("limit", params.limit.toString());
    if (params.offset !== undefined) query.set("offset", params.offset.toString());
    const qs = query.toString() ? `?${query.toString()}` : "";
    return fetchJson<NotificationOutboxItem[]>(`/pipeline/outbox${qs}`);
  },

  getOutboxStats: () =>
    fetchJson<OutboxStats>("/pipeline/outbox/stats"),

  retryOutboxItem: (outboxId: number) =>
    fetchJson<NotificationOutboxItem>(`/pipeline/outbox/${outboxId}/retry`, {
      method: "POST"
    }),

  // Shared Scoring Specification (Phase 6)
  getScoringRules: () =>
    fetchJson<ScoringRulesSpec>("/pipeline/scoring-rules"),

  // Outcome & Conversion Analytics (Phase 7)
  getOutcomeAnalytics: (days?: number) => {
    const qs = days && days > 0 ? `?days=${days}` : "";
    return fetchJson<OutcomeAnalyticsResponse>(`/analytics/outcomes${qs}`);
  }
};
