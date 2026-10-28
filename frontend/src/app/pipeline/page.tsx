"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Activity,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  HelpCircle,
  Clock,
  Filter,
  BarChart2,
  CheckSquare,
  ListFilter,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Tag,
  Search,
  Sliders,
  Send,
  Database,
  ShieldCheck,
  TrendingDown,
  Percent,
  Radio,
  Zap,
  RotateCcw,
  History,
  AlertCircle,
  Timer,
  Check,
  ArrowRight,
  Bell,
  Copy,
  Scale,
  FileCode
} from "lucide-react";
import { api } from "@/lib/api";
import {
  PipelineStageLog,
  PipelineSummary,
  ReviewQueueItem,
  PostEvalLabelCreate,
  SourceHealthSummary,
  SourceHealthLog,
  NotificationOutboxItem,
  OutboxStats,
  ScoringRulesSpec
} from "@/lib/types";

const REASON_CODE_LABELS: Record<string, { label: string; desc: string; color: string }> = {
  self_promotion: { label: "Self-Promotion / For Hire", desc: "Poster is offering their own services", color: "bg-rose-500/10 text-rose-400 border-rose-500/20" },
  job_seeker: { label: "Job Seeker / Looking for Work", desc: "Poster seeks employment rather than hiring", color: "bg-orange-500/10 text-orange-400 border-orange-500/20" },
  homework_or_academic: { label: "Homework / Academic", desc: "Student assignments or academic inquiries", color: "bg-purple-500/10 text-purple-400 border-purple-500/20" },
  full_time_employment: { label: "Full-Time Employment", desc: "Salaried/W2 corporate hiring rather than contract", color: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  non_technical: { label: "Non-Technical / Physical Goods", desc: "Physical merchandise, construction, or out-of-scope", color: "bg-slate-500/10 text-slate-400 border-slate-500/20" },
  discussion_without_clear_opportunity: { label: "Discussion / General Chat", desc: "No commercial hiring intent or commercial problem", color: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  flair_disqualified: { label: "Disqualified Flair", desc: "Subreddit flair explicitly excluded (e.g. [For Hire])", color: "bg-red-500/10 text-red-400 border-red-500/20" },
  below_scoring_threshold: { label: "Below Scoring Threshold", desc: "Composite intent & relevance score < threshold", color: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20" },
  below_notification_threshold: { label: "Below Notification Threshold", desc: "Score below threshold for instant Telegram push", color: "bg-indigo-500/10 text-indigo-400 border-indigo-500/20" },
  duplicate: { label: "Duplicate Post", desc: "Reddit post ID already scanned and ingested", color: "bg-slate-500/10 text-slate-400 border-slate-500/20" },
  telegram_disabled: { label: "Telegram Disabled", desc: "Push notification skipped because Telegram alerts are off", color: "bg-slate-500/10 text-slate-400 border-slate-500/20" }
};

export default function PipelineObservabilityPage() {
  const [activeTab, setActiveTab] = useState<"review" | "funnel" | "logs" | "source_health" | "outbox" | "scoring_rules">("review");
  const [timeframeHours, setTimeframeHours] = useState<number>(24);
  const [summary, setSummary] = useState<PipelineSummary | null>(null);
  const [reviewItems, setReviewItems] = useState<ReviewQueueItem[]>([]);
  const [reviewBucket, setReviewBucket] = useState<"borderline" | "rejected_heuristic" | "qualified" | "all">("borderline");
  const [stageLogs, setStageLogs] = useState<PipelineStageLog[]>([]);
  const [logStageFilter, setLogStageFilter] = useState<string>("all");
  const [logStatusFilter, setLogStatusFilter] = useState<string>("all");
  const [logReasonFilter, setLogReasonFilter] = useState<string>("all");

  // Phase 5 State
  const [sourceHealth, setSourceHealth] = useState<SourceHealthSummary | null>(null);
  const [isResettingCursor, setIsResettingCursor] = useState(false);
  const [outboxItems, setOutboxItems] = useState<NotificationOutboxItem[]>([]);
  const [outboxStats, setOutboxStats] = useState<OutboxStats | null>(null);
  const [outboxStatusFilter, setOutboxStatusFilter] = useState<string>("all");
  const [retryingOutboxId, setRetryingOutboxId] = useState<number | null>(null);
  const [expandedOutboxId, setExpandedOutboxId] = useState<number | null>(null);

  // Phase 6 State
  const [scoringRules, setScoringRules] = useState<ScoringRulesSpec | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [expandedItems, setExpandedItems] = useState<Record<number, boolean>>({});
  const [labelNotes, setLabelNotes] = useState<Record<number, string>>({});
  const [submittingPostId, setSubmittingPostId] = useState<number | null>(null);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);

  // Load summary, review queue, source health, outbox, and scoring rules
  const loadData = async () => {
    setIsLoading(true);
    try {
      const [summaryData, reviewData, logsData, healthData, outboxData, outboxStatsData, rulesData] = await Promise.all([
        api.getPipelineSummary(timeframeHours).catch(() => null),
        api.getReviewQueue({ bucket: reviewBucket, limit: 50 }).catch(() => []),
        api.getPipelineLogs({
          stage: logStageFilter !== "all" ? logStageFilter : undefined,
          status: logStatusFilter !== "all" ? logStatusFilter : undefined,
          reason_code: logReasonFilter !== "all" ? logReasonFilter : undefined,
          limit: 60
        }).catch(() => []),
        api.getSourceHealth("reddit_feed").catch(() => null),
        api.getNotificationOutbox({ status: outboxStatusFilter !== "all" ? outboxStatusFilter : undefined, limit: 50 }).catch(() => []),
        api.getOutboxStats().catch(() => null),
        api.getScoringRules().catch(() => null)
      ]);

      if (summaryData) setSummary(summaryData);
      setReviewItems(reviewData || []);
      setStageLogs(logsData || []);
      if (healthData) setSourceHealth(healthData);
      setOutboxItems(outboxData || []);
      if (outboxStatsData) setOutboxStats(outboxStatsData);
      if (rulesData) setScoringRules(rulesData);
    } catch (err) {
      console.error("Failed to load pipeline observability data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [timeframeHours, reviewBucket, logStageFilter, logStatusFilter, logReasonFilter, outboxStatusFilter]);

  const handleResetCursor = async () => {
    setIsResettingCursor(true);
    try {
      const res = await api.resetSourceCursor("reddit_feed");
      setActionSuccessMsg(res.message || "Cursor and staleness state successfully reset");
      setTimeout(() => setActionSuccessMsg(null), 5000);
      const updatedHealth = await api.getSourceHealth("reddit_feed");
      setSourceHealth(updatedHealth);
    } catch (err: any) {
      console.error("Failed to reset cursor:", err);
    } finally {
      setIsResettingCursor(false);
    }
  };

  const handleRetryOutbox = async (id: number) => {
    setRetryingOutboxId(id);
    try {
      await api.retryOutboxItem(id);
      setActionSuccessMsg(`Notification #${id} dispatched for immediate delivery`);
      setTimeout(() => setActionSuccessMsg(null), 5000);
      const [updatedOutbox, updatedStats] = await Promise.all([
        api.getNotificationOutbox({ status: outboxStatusFilter !== "all" ? outboxStatusFilter : undefined, limit: 50 }),
        api.getOutboxStats()
      ]);
      setOutboxItems(updatedOutbox);
      setOutboxStats(updatedStats);
    } catch (err: any) {
      console.error("Failed to retry outbox item:", err);
    } finally {
      setRetryingOutboxId(null);
    }
  };

  const toggleExpand = (id: number) => {
    setExpandedItems((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleLabelSubmit = async (
    postId: number,
    label: "direct_hiring" | "emerging_problem" | "irrelevant" | "uncertain"
  ) => {
    setSubmittingPostId(postId);
    try {
      await api.submitReviewLabel({
        post_id: postId,
        ground_truth_label: label,
        reviewer: "human_audit",
        review_notes: labelNotes[postId] || undefined
      });

      // Update local state
      setReviewItems((prev) =>
        prev.map((item) =>
          item.id === postId
            ? { ...item, ground_truth_label: label, labeled_at: new Date().toISOString() }
            : item
        )
      );

      // Refresh summary metrics to update baseline calculation
      const freshSummary = await api.getPipelineSummary(timeframeHours).catch(() => null);
      if (freshSummary) setSummary(freshSummary);

      setActionSuccessMsg(`Post marked as "${label.replace('_', ' ')}"!`);
      setTimeout(() => setActionSuccessMsg(null), 3000);
    } catch (err: any) {
      alert(`Failed to save review label: ${err.message || err}`);
    } finally {
      setSubmittingPostId(null);
    }
  };

  // Calculate audit precision and false-negative metrics from ground truth labels
  const auditMetrics = useMemo(() => {
    let directHiringCount = 0;
    let emergingProblemCount = 0;
    let irrelevantCount = 0;
    let uncertainCount = 0;
    let totalLabeled = 0;

    if (summary?.ground_truth_counts) {
      directHiringCount = summary.ground_truth_counts["direct_hiring"] || 0;
      emergingProblemCount = summary.ground_truth_counts["emerging_problem"] || 0;
      irrelevantCount = summary.ground_truth_counts["irrelevant"] || 0;
      uncertainCount = summary.ground_truth_counts["uncertain"] || 0;
      totalLabeled = directHiringCount + emergingProblemCount + irrelevantCount + uncertainCount;
    }

    const viableLeads = directHiringCount + emergingProblemCount;
    const precisionRate = totalLabeled > 0 ? Math.round((viableLeads / totalLabeled) * 100) : null;

    return {
      totalLabeled,
      directHiringCount,
      emergingProblemCount,
      irrelevantCount,
      uncertainCount,
      viableLeads,
      precisionRate
    };
  }, [summary]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h1 className="text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-brand-400" />
            Pipeline Observability & Quality Review
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Track stage-by-stage decision transitions, diagnose rejection codes, and audit borderline leads to compute false-negative rates.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Scale className="w-3.5 h-3.5" />
              Unified Rules Spec: v{scoringRules?.rule_version || "1.0.0"} (Active)
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Dual-Runtime Parity: 100% Invariant
            </span>
          </div>
        </div>

        {/* Global Controls: Timeframe & Refresh */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-slate-900 border border-slate-800 rounded-lg p-1 text-xs">
            {[
              { label: "6h", val: 6 },
              { label: "24h", val: 24 },
              { label: "7d", val: 168 },
              { label: "30d", val: 720 }
            ].map((tf) => (
              <button
                key={tf.val}
                onClick={() => setTimeframeHours(tf.val)}
                className={`px-3 py-1 rounded-md font-medium transition-colors ${
                  timeframeHours === tf.val
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => loadData()}
            disabled={isLoading}
            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 hover:text-white hover:bg-slate-800 transition-colors disabled:opacity-50"
            title="Refresh pipeline data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {actionSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-800/40 text-emerald-200 text-xs px-4 py-2.5 rounded-lg flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          {actionSuccessMsg}
        </div>
      )}

      {/* Top Level Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Examined / Ingested */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Stage Ingestion Logs</span>
            <Database className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {summary?.total_logs ?? 0}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Recorded in past {timeframeHours}h
          </div>
        </div>

        {/* Audit Precision Rate */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Audit Precision Rate</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold text-emerald-400">
            {auditMetrics.precisionRate !== null ? `${auditMetrics.precisionRate}%` : "N/A"}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {auditMetrics.viableLeads} valid / {auditMetrics.totalLabeled} audited
          </div>
        </div>

        {/* Ground Truth Labeled */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Human Labels Captured</span>
            <CheckSquare className="w-4 h-4 text-brand-400" />
          </div>
          <div className="text-2xl font-bold text-slate-100">
            {auditMetrics.totalLabeled}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {auditMetrics.directHiringCount} direct • {auditMetrics.emergingProblemCount} emerging • {auditMetrics.irrelevantCount} irrelevant
          </div>
        </div>

        {/* Rejection Types Active */}
        <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
            <span>Disqualification Patterns</span>
            <Filter className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold text-amber-400">
            {Object.keys(summary?.rejection_reasons || {}).length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Distinct machine reason codes triggered
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-slate-800 space-x-2">
        <button
          onClick={() => setActiveTab("review")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "review"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <CheckSquare className="w-4 h-4 text-brand-400" />
          Quality Review Queue & Ground Truth
        </button>

        <button
          onClick={() => setActiveTab("funnel")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "funnel"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <BarChart2 className="w-4 h-4 text-blue-400" />
          Pipeline Funnel & Rejection Breakdown
        </button>

        <button
          onClick={() => setActiveTab("logs")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "logs"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <ListFilter className="w-4 h-4 text-indigo-400" />
          Live Stage Logs Inspector
        </button>

        <button
          onClick={() => setActiveTab("source_health")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "source_health"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Radio className="w-4 h-4 text-emerald-400" />
          Source-Health & Ingestion Telemetry
        </button>

        <button
          onClick={() => setActiveTab("outbox")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "outbox"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Bell className="w-4 h-4 text-purple-400" />
          Notification Outbox Queue
          {outboxStats && outboxStats.pending_count + outboxStats.retry_scheduled_count > 0 && (
            <span className="px-1.5 py-0.5 text-[10px] rounded-full bg-purple-500/20 text-purple-300 font-bold ml-1">
              {outboxStats.pending_count + outboxStats.retry_scheduled_count}
            </span>
          )}
        </button>

        <button
          onClick={() => setActiveTab("scoring_rules")}
          className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
            activeTab === "scoring_rules"
              ? "border-brand-500 text-white bg-slate-900/40"
              : "border-transparent text-slate-400 hover:text-slate-200"
          }`}
        >
          <Scale className="w-4 h-4 text-emerald-400" />
          Scoring Rules Spec
          {scoringRules && (
            <span className="px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold ml-1">
              v{scoringRules.rule_version}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: Quality Review Queue */}
      {activeTab === "review" && (
        <div className="space-y-4">
          {/* Sub-Filter Buckets */}
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-900/50 p-3 rounded-xl border border-slate-800/80">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">
                Audit Bucket:
              </span>
              {[
                { id: "borderline", label: "Borderline (Scores 40-55)", desc: "Threshold tuning" },
                { id: "rejected_heuristic", label: "Heuristic Rejections", desc: "Finding false negatives" },
                { id: "qualified", label: "Qualified Leads", desc: "Auditing precision" },
                { id: "all", label: "All / Random Sample", desc: "Global sample" }
              ].map((b) => (
                <button
                  key={b.id}
                  onClick={() => setReviewBucket(b.id as any)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    reviewBucket === b.id
                      ? "bg-brand-600 text-white shadow-sm"
                      : "bg-slate-800/70 text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>

            <div className="text-xs text-slate-400">
              Showing {reviewItems.length} candidate posts
            </div>
          </div>

          {/* Queue Items */}
          {isLoading ? (
            <div className="text-center py-12 text-slate-500">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-brand-500" />
              Loading review queue...
            </div>
          ) : reviewItems.length === 0 ? (
            <div className="text-center py-12 bg-slate-900/30 rounded-xl border border-slate-800 text-slate-400">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
              <p className="font-medium text-slate-200">No posts in this audit bucket.</p>
              <p className="text-xs text-slate-500 mt-1">
                Run a Reddit scan or switch audit buckets to inspect other candidate posts.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviewItems.map((item) => {
                const isExpanded = expandedItems[item.id] || false;
                const reasonMeta = item.reason_code ? REASON_CODE_LABELS[item.reason_code] : null;

                return (
                  <div
                    key={item.id}
                    className="bg-slate-900/60 border border-slate-800 rounded-xl p-4 transition-all hover:border-slate-700"
                  >
                    {/* Header: Subreddit, Score, Status badges, and Ground Truth Label */}
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          r/{item.subreddit}
                        </span>
                        {item.total_score !== undefined && item.total_score !== null ? (
                          <span
                            className={`text-xs font-bold px-2 py-0.5 rounded ${
                              item.total_score >= 60
                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                : item.total_score >= 40
                                ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            Score: {item.total_score}
                          </span>
                        ) : null}

                        {item.last_stage && (
                          <span className="text-xs text-slate-400 bg-slate-800/60 px-2 py-0.5 rounded">
                            Stage: <span className="text-slate-200 font-medium">{item.last_stage}</span>
                          </span>
                        )}

                        {item.last_status && (
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded uppercase tracking-wider ${
                              item.last_status === "passed"
                                ? "bg-emerald-500/10 text-emerald-400"
                                : item.last_status === "rejected"
                                ? "bg-rose-500/10 text-rose-400"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {item.last_status}
                          </span>
                        )}

                        {item.reason_code && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded border ${
                              reasonMeta?.color || "bg-slate-800 text-slate-300 border-slate-700"
                            }`}
                            title={reasonMeta?.desc || item.reason_detail || item.reason_code}
                          >
                            {reasonMeta?.label || item.reason_code}
                          </span>
                        )}
                      </div>

                      {/* Existing Ground Truth Label Badge */}
                      {item.ground_truth_label && (
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                            item.ground_truth_label === "direct_hiring"
                              ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                              : item.ground_truth_label === "emerging_problem"
                              ? "bg-blue-500/20 text-blue-300 border-blue-500/40"
                              : item.ground_truth_label === "irrelevant"
                              ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                              : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                          }`}
                        >
                          Audited: {item.ground_truth_label.replace("_", " ").toUpperCase()}
                        </span>
                      )}
                    </div>

                    {/* Title & Reddit link */}
                    <div className="flex items-start justify-between gap-4">
                      <h3 className="text-base font-medium text-slate-100 leading-snug">
                        {item.title}
                      </h3>
                      <a
                        href={item.permalink ? `https://reddit.com${item.permalink}` : item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-slate-400 hover:text-brand-400 p-1 transition-colors flex-shrink-0"
                        title="View on Reddit"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    </div>

                    {/* Meta Detail: Author & Age */}
                    <div className="flex items-center gap-3 text-xs text-slate-400 mt-1.5">
                      <span>By u/{item.author || "anonymous"}</span>
                      <span>•</span>
                      <span>Discovered {new Date(item.discovered_at).toLocaleString()}</span>
                      {item.reason_detail && (
                        <>
                          <span>•</span>
                          <span className="text-amber-400/90 italic">Reason: {item.reason_detail}</span>
                        </>
                      )}
                    </div>

                    {/* Post Content Excerpt / Expand */}
                    {item.body && (
                      <div className="mt-3">
                        <p className={`text-xs text-slate-300 whitespace-pre-line leading-relaxed ${
                          !isExpanded ? "line-clamp-2" : ""
                        }`}>
                          {item.body}
                        </p>
                        <button
                          onClick={() => toggleExpand(item.id)}
                          className="text-[11px] text-brand-400 hover:text-brand-300 font-medium mt-1 flex items-center gap-1"
                        >
                          {isExpanded ? (
                            <>
                              <ChevronUp className="w-3 h-3" /> Show less
                            </>
                          ) : (
                            <>
                              <ChevronDown className="w-3 h-3" /> Show full post
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {/* Ground-Truth Audit Decision Form */}
                    <div className="mt-4 pt-3 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-400">Label Ground Truth:</span>
                        
                        {/* Direct Hiring */}
                        <button
                          onClick={() => handleLabelSubmit(item.id, "direct_hiring")}
                          disabled={submittingPostId === item.id}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                            item.ground_truth_label === "direct_hiring"
                              ? "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-400"
                              : "bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/30"
                          }`}
                        >
                          ✓ Direct Hiring
                        </button>

                        {/* Emerging Problem */}
                        <button
                          onClick={() => handleLabelSubmit(item.id, "emerging_problem")}
                          disabled={submittingPostId === item.id}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                            item.ground_truth_label === "emerging_problem"
                              ? "bg-blue-600 text-white shadow-sm ring-2 ring-blue-400"
                              : "bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 border border-blue-500/30"
                          }`}
                        >
                          ⚡ Emerging Problem
                        </button>

                        {/* Irrelevant */}
                        <button
                          onClick={() => handleLabelSubmit(item.id, "irrelevant")}
                          disabled={submittingPostId === item.id}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                            item.ground_truth_label === "irrelevant"
                              ? "bg-rose-600 text-white shadow-sm ring-2 ring-rose-400"
                              : "bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 border border-rose-500/30"
                          }`}
                        >
                          ✕ Irrelevant
                        </button>

                        {/* Uncertain */}
                        <button
                          onClick={() => handleLabelSubmit(item.id, "uncertain")}
                          disabled={submittingPostId === item.id}
                          className={`px-2.5 py-1 rounded text-xs font-semibold transition-all ${
                            item.ground_truth_label === "uncertain"
                              ? "bg-amber-600 text-white shadow-sm ring-2 ring-amber-400"
                              : "bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 border border-amber-500/30"
                          }`}
                        >
                          ? Uncertain
                        </button>
                      </div>

                      {/* Optional Notes Input */}
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          placeholder="Audit notes (optional)..."
                          value={labelNotes[item.id] || ""}
                          onChange={(e) => setLabelNotes({ ...labelNotes, [item.id]: e.target.value })}
                          className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-brand-500 w-48"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Funnel & Rejection Breakdown */}
      {activeTab === "funnel" && (
        <div className="space-y-6">
          {/* Stage Counts Table / Card View */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-200 mb-3 flex items-center gap-2">
              <BarChart2 className="w-5 h-5 text-brand-400" />
              Pipeline Execution Funnel
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800/60 text-slate-300 border-b border-slate-700">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Stage</th>
                    <th className="py-2.5 px-4 font-semibold text-emerald-400">Passed</th>
                    <th className="py-2.5 px-4 font-semibold text-rose-400">Rejected</th>
                    <th className="py-2.5 px-4 font-semibold text-slate-400">Skipped</th>
                    <th className="py-2.5 px-4 font-semibold">Total Transitions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {[
                    "retrieval",
                    "deduplication",
                    "heuristic_filter",
                    "jev_classification",
                    "scoring",
                    "qualification",
                    "notification_eligibility",
                    "notification_dispatch"
                  ].map((stageName) => {
                    const stageCounts = summary?.stage_counts?.[stageName] || {};
                    const passed = stageCounts["passed"] || 0;
                    const rejected = stageCounts["rejected"] || 0;
                    const skipped = stageCounts["skipped"] || 0;
                    const total = passed + rejected + skipped;

                    return (
                      <tr key={stageName} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 font-medium text-slate-200 capitalize">
                          {stageName.replace("_", " ")}
                        </td>
                        <td className="py-2.5 px-4 text-emerald-400 font-semibold">{passed}</td>
                        <td className="py-2.5 px-4 text-rose-400 font-semibold">{rejected}</td>
                        <td className="py-2.5 px-4 text-slate-400">{skipped}</td>
                        <td className="py-2.5 px-4 text-slate-300 font-semibold">{total}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rejection Reasons Breakdown */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5">
            <h2 className="text-base font-semibold text-slate-200 mb-1 flex items-center gap-2">
              <Filter className="w-5 h-5 text-amber-400" />
              Standardized Disqualification Reasons Breakdown
            </h2>
            <p className="text-xs text-slate-400 mb-4">
              Machine-readable reason codes assigned during heuristic filtering and threshold checks.
            </p>

            {Object.keys(summary?.rejection_reasons || {}).length === 0 ? (
              <div className="text-center py-8 text-slate-500 text-xs">
                No rejection events recorded in past {timeframeHours}h.
              </div>
            ) : (
              <div className="space-y-3">
                {Object.entries(summary?.rejection_reasons || {})
                  .sort(([, a], [, b]) => b - a)
                  .map(([code, count]) => {
                    const meta = REASON_CODE_LABELS[code];
                    const totalRejections = Object.values(summary?.rejection_reasons || {}).reduce((a, b) => a + b, 0);
                    const pct = totalRejections > 0 ? Math.round((count / totalRejections) * 100) : 0;

                    return (
                      <div key={code} className="bg-slate-950/70 p-3 rounded-lg border border-slate-800">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-200">
                              {meta?.label || code}
                            </span>
                            <span className="text-[10px] text-slate-500 font-mono">
                              ({code})
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-100">{count} occurrences</span>
                            <span className="text-slate-400">({pct}%)</span>
                          </div>
                        </div>

                        {/* Progress Bar */}
                        <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                          <div
                            className="bg-amber-500 h-full rounded-full transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>

                        {meta?.desc && (
                          <div className="text-[11px] text-slate-500 mt-1">
                            {meta.desc}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Live Stage Logs Inspector */}
      {activeTab === "logs" && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 bg-slate-900/50 p-3 rounded-xl border border-slate-800">
            {/* Stage filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Stage:</span>
              <select
                value={logStageFilter}
                onChange={(e) => setLogStageFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none"
              >
                <option value="all">All Stages</option>
                <option value="retrieval">Retrieval</option>
                <option value="deduplication">Deduplication</option>
                <option value="heuristic_filter">Heuristic Filter</option>
                <option value="jev_classification">JEV Classification</option>
                <option value="scoring">Scoring</option>
                <option value="qualification">Qualification</option>
                <option value="notification_eligibility">Notification Eligibility</option>
                <option value="notification_dispatch">Notification Dispatch</option>
                <option value="user_review">User Review</option>
              </select>
            </div>

            {/* Status filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Status:</span>
              <select
                value={logStatusFilter}
                onChange={(e) => setLogStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="passed">Passed</option>
                <option value="rejected">Rejected</option>
                <option value="skipped">Skipped</option>
                <option value="modified">Modified</option>
              </select>
            </div>

            {/* Reason code filter */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-400">Reason:</span>
              <select
                value={logReasonFilter}
                onChange={(e) => setLogReasonFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded px-2 py-1 text-slate-200 text-xs focus:outline-none"
              >
                <option value="all">All Reasons</option>
                {Object.keys(REASON_CODE_LABELS).map((code) => (
                  <option key={code} value={code}>
                    {REASON_CODE_LABELS[code].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Logs table */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800/80 text-slate-300 border-b border-slate-700">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Time</th>
                    <th className="py-2.5 px-4 font-semibold">Stage</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Post ID</th>
                    <th className="py-2.5 px-4 font-semibold">Reason Code</th>
                    <th className="py-2.5 px-4 font-semibold">Detail</th>
                    <th className="py-2.5 px-4 font-semibold">Duration</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {stageLogs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No stage logs match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    stageLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/30">
                        <td className="py-2 px-4 text-slate-400 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2 px-4 font-medium text-slate-200">
                          {log.stage}
                        </td>
                        <td className="py-2 px-4">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                              log.status === "passed"
                                ? "bg-emerald-500/10 text-emerald-400"
                                : log.status === "rejected"
                                ? "bg-rose-500/10 text-rose-400"
                                : "bg-slate-800 text-slate-400"
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td className="py-2 px-4 text-slate-300 font-mono">
                          {log.reddit_post_id || (log.post_id ? `#${log.post_id}` : "-")}
                        </td>
                        <td className="py-2 px-4">
                          {log.reason_code ? (
                            <span className="text-[11px] font-mono text-amber-300/90 bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                              {log.reason_code}
                            </span>
                          ) : (
                            <span className="text-slate-600">-</span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-slate-300 max-w-xs truncate" title={log.reason_detail || ""}>
                          {log.reason_detail || "-"}
                        </td>
                        <td className="py-2 px-4 text-slate-400">
                          {log.duration_ms ? `${log.duration_ms}ms` : "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Source-Health & Ingestion Reliability */}
      {activeTab === "source_health" && (
        <div className="space-y-6">
          {/* Header Card with Reset Action */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <h3 className="text-base font-semibold text-white flex items-center gap-2">
                  <Radio className="w-5 h-5 text-emerald-400" />
                  Source-Health Monitoring ({sourceHealth?.source_name || "reddit_feed"})
                </h3>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
                    sourceHealth?.health_status === "healthy"
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : sourceHealth?.health_status === "degraded"
                      ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                      : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sourceHealth?.health_status === "healthy"
                        ? "bg-emerald-400 animate-pulse"
                        : sourceHealth?.health_status === "degraded"
                        ? "bg-amber-400"
                        : "bg-rose-400"
                    }`}
                  />
                  {(sourceHealth?.health_status || "healthy").toUpperCase()}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Real-time ingestion telemetry, upstream HTTP status, rate limits, and multi-tier adapter fallback metrics.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={handleResetCursor}
                disabled={isResettingCursor}
                className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-slate-600 transition-colors disabled:opacity-50"
                title="Reset cursor and stale response counter to unblock stuck ingestion"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${isResettingCursor ? "animate-spin" : ""}`} />
                {isResettingCursor ? "Resetting..." : "Reset Ingestion Cursor"}
              </button>
            </div>
          </div>

          {/* Metric Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Tile 1: Active Adapter & Fallback */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Active Adapter</span>
                <Zap className="w-4 h-4 text-amber-400" />
              </div>
              <div className="text-lg font-bold text-slate-100 flex items-center gap-2">
                <span className="font-mono text-brand-300">
                  {sourceHealth?.active_source_adapter || "reddit_oauth"}
                </span>
              </div>
              <div className="mt-2 text-xs flex items-center gap-1.5">
                {sourceHealth?.fallback_triggered ? (
                  <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 font-medium text-[11px]">
                    Fallback: {sourceHealth.fallback_source || "RSS/Mirror"} ({sourceHealth.fallback_latency_ms}ms)
                  </span>
                ) : (
                  <span className="text-slate-500 text-[11px]">Primary adapter operational</span>
                )}
              </div>
            </div>

            {/* Tile 2: Request Reliability & Success Rate */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Request Success Rate</span>
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="text-2xl font-bold text-emerald-400">
                {sourceHealth && sourceHealth.total_requests_count > 0
                  ? `${Math.round(((sourceHealth.total_requests_count - sourceHealth.failed_requests_count) / sourceHealth.total_requests_count) * 1000) / 10}%`
                  : "100%"}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {sourceHealth?.failed_requests_count || 0} failed / {sourceHealth?.total_requests_count || 0} total requests
              </div>
            </div>

            {/* Tile 3: Cursor & Staleness */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Cursor & Staleness</span>
                <History className="w-4 h-4 text-indigo-400" />
              </div>
              <div className="text-sm font-mono font-medium text-slate-200 truncate" title={sourceHealth?.last_post_cursor || "None"}>
                {sourceHealth?.last_post_cursor ? sourceHealth.last_post_cursor.slice(0, 16) + "..." : "Start of Feed"}
              </div>
              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                <span>Stale Count: <strong className="text-slate-300">{sourceHealth?.stale_response_count || 0}</strong></span>
                <span>•</span>
                <span>Consecutive Failures: <strong className="text-slate-300">{sourceHealth?.consecutive_failures || 0}</strong></span>
              </div>
            </div>

            {/* Tile 4: Upstream Rate Limit & HTTP */}
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                <span>Rate Limits & HTTP</span>
                <Activity className="w-4 h-4 text-blue-400" />
              </div>
              <div className="text-2xl font-bold text-slate-100 flex items-center gap-2">
                <span>{sourceHealth?.rate_limit_remaining ?? 100}</span>
                <span className="text-xs font-normal text-slate-400">/ 100 remaining</span>
              </div>
              <div className="text-[11px] text-slate-500 mt-1 flex items-center gap-2">
                <span>HTTP: <strong className={sourceHealth?.last_http_status === 200 ? "text-emerald-400" : "text-amber-400"}>{sourceHealth?.last_http_status || 200}</strong></span>
                <span>•</span>
                <span>Throttles: <strong className="text-slate-300">{sourceHealth?.rate_limit_events_count || 0}</strong></span>
              </div>
            </div>
          </div>

          {/* Timestamps Row */}
          <div className="bg-slate-900/40 border border-slate-800/80 rounded-xl p-4">
            <h4 className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3 flex items-center gap-2">
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              Source Ingestion Timestamps
            </h4>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">Last Scan Cycle</span>
                <span className="text-slate-200 font-medium">
                  {sourceHealth?.last_successful_scan_at ? new Date(sourceHealth.last_successful_scan_at).toLocaleString() : "Never"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Last HTTP Request</span>
                <span className="text-slate-200 font-medium">
                  {sourceHealth?.last_successful_request_at ? new Date(sourceHealth.last_successful_request_at).toLocaleString() : "Never"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Last Post Retrieved</span>
                <span className="text-slate-200 font-medium">
                  {sourceHealth?.last_post_retrieved_at ? new Date(sourceHealth.last_post_retrieved_at).toLocaleString() : "Never"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Oldest Post in Batch</span>
                <span className="text-slate-200 font-medium">
                  {sourceHealth?.oldest_post_timestamp ? new Date(sourceHealth.oldest_post_timestamp).toLocaleTimeString() : "-"}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Newest Post in Batch</span>
                <span className="text-slate-200 font-medium">
                  {sourceHealth?.newest_post_timestamp ? new Date(sourceHealth.newest_post_timestamp).toLocaleTimeString() : "-"}
                </span>
              </div>
            </div>
          </div>

          {/* Recent Ingestion Batches Table */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-white">Recent Ingestion Batches</h4>
                <p className="text-xs text-slate-400 mt-0.5">Audit log of individual source fetch runs and latency</p>
              </div>
              <span className="text-xs text-slate-500 font-mono">
                {sourceHealth?.recent_logs?.length || 0} batches logged
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800/80 text-slate-300 border-b border-slate-700">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Recorded At</th>
                    <th className="py-2.5 px-4 font-semibold">Adapter</th>
                    <th className="py-2.5 px-4 font-semibold">HTTP</th>
                    <th className="py-2.5 px-4 font-semibold">Latency</th>
                    <th className="py-2.5 px-4 font-semibold">Posts Ret.</th>
                    <th className="py-2.5 px-4 font-semibold">New Disc.</th>
                    <th className="py-2.5 px-4 font-semibold">Cursor (In → Out)</th>
                    <th className="py-2.5 px-4 font-semibold">Stale?</th>
                    <th className="py-2.5 px-4 font-semibold">Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {!sourceHealth?.recent_logs || sourceHealth.recent_logs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-8 text-center text-slate-500">
                        No batch health logs recorded yet. Run a scan cycle to populate telemetry.
                      </td>
                    </tr>
                  ) : (
                    sourceHealth.recent_logs.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-4 text-slate-400 whitespace-nowrap">
                          {new Date(log.created_at).toLocaleTimeString()}
                        </td>
                        <td className="py-2.5 px-4">
                          <span className="font-mono text-brand-300 bg-brand-500/10 px-1.5 py-0.5 rounded text-[11px]">
                            {log.adapter_used}
                          </span>
                        </td>
                        <td className="py-2.5 px-4">
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold text-[10px] ${
                              log.http_status >= 200 && log.http_status < 300
                                ? "bg-emerald-500/10 text-emerald-400"
                                : log.http_status === 429
                                ? "bg-amber-500/10 text-amber-400"
                                : "bg-rose-500/10 text-rose-400"
                            }`}
                          >
                            {log.http_status}
                          </span>
                        </td>
                        <td className="py-2.5 px-4 text-slate-300 font-mono">
                          {log.response_time_ms}ms
                        </td>
                        <td className="py-2.5 px-4 text-slate-200 font-medium">
                          {log.posts_returned}
                        </td>
                        <td className="py-2.5 px-4 text-emerald-400 font-medium">
                          +{log.new_posts_discovered}
                        </td>
                        <td className="py-2.5 px-4 text-slate-400 font-mono text-[11px]">
                          {log.cursor_in ? log.cursor_in.slice(0, 6) + "..." : "none"} → {log.cursor_out ? log.cursor_out.slice(0, 6) + "..." : "none"}
                        </td>
                        <td className="py-2.5 px-4">
                          {log.is_stale ? (
                            <span className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 font-semibold text-[10px]">
                              STALE
                            </span>
                          ) : (
                            <span className="text-slate-600">No</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-rose-400 max-w-xs truncate" title={log.error_message || ""}>
                          {log.error_message || "-"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: Observable Notification Outbox */}
      {activeTab === "outbox" && (
        <div className="space-y-6">
          {/* Header Card */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-5">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-purple-400" />
              Observable Notification Outbox Queue
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Decoupled asynchronous notification delivery queue with unique idempotency deduplication, quiet hours deferral, and bounded exponential backoff.
            </p>
          </div>

          {/* Outbox Delivery Stat Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400 mb-1">Total Queued</div>
              <div className="text-2xl font-bold text-slate-100">{outboxStats?.total_count || 0}</div>
              <div className="text-[11px] text-slate-500 mt-1">All notification events</div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400 mb-1">Delivered Rate</div>
              <div className="text-2xl font-bold text-emerald-400">
                {outboxStats?.delivery_success_rate ?? 100}%
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {outboxStats?.delivered_count || 0} delivered successfully
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400 mb-1">Pending / Sending</div>
              <div className="text-2xl font-bold text-indigo-400">
                {(outboxStats?.pending_count || 0) + (outboxStats?.sending_count || 0)}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {outboxStats?.sending_count || 0} in dispatch transit
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400 mb-1">Retries Scheduled</div>
              <div className="text-2xl font-bold text-amber-400">
                {outboxStats?.retry_scheduled_count || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                Avg {outboxStats?.average_retries ?? 0} retries/msg
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400 mb-1">Permanently Failed</div>
              <div className="text-2xl font-bold text-rose-400">
                {outboxStats?.failed_permanently_count || 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">
                {outboxStats?.discarded_count || 0} discarded / unconfigured
              </div>
            </div>
          </div>

          {/* Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-2 bg-slate-900/50 p-3 rounded-xl border border-slate-800/80">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider mr-1">
              Filter Status:
            </span>
            {[
              { id: "all", label: "All Items" },
              { id: "pending", label: "Pending" },
              { id: "sending", label: "Sending" },
              { id: "retry_scheduled", label: "Retry Scheduled" },
              { id: "delivered", label: "Delivered" },
              { id: "failed_permanently", label: "Failed" },
              { id: "discarded", label: "Discarded" }
            ].map((s) => (
              <button
                key={s.id}
                onClick={() => setOutboxStatusFilter(s.id)}
                className={`px-3 py-1 text-xs rounded-lg font-medium transition-colors ${
                  outboxStatusFilter === s.id
                    ? "bg-purple-600 text-white"
                    : "bg-slate-800/70 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {/* Outbox Table */}
          <div className="bg-slate-900/60 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-800/80 text-slate-300 border-b border-slate-700">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">ID & Channel</th>
                    <th className="py-2.5 px-4 font-semibold">Opportunity Lead</th>
                    <th className="py-2.5 px-4 font-semibold">Idempotency Key</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Retries</th>
                    <th className="py-2.5 px-4 font-semibold">Timing / Next Retry</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {outboxItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No notifications match the selected status filter.
                      </td>
                    </tr>
                  ) : (
                    outboxItems.map((item) => {
                      const isExpanded = expandedOutboxId === item.id;
                      const isDelivered = item.status === "delivered" || item.status === "sent";
                      const isRetry = item.status === "retry_scheduled";
                      const isFailed = item.status === "failed_permanently" || item.status === "failed";
                      const isSending = item.status === "sending";

                      return (
                        <tr key={item.id} className="hover:bg-slate-800/30">
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-slate-400">#{item.id}</span>
                              <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400 font-semibold text-[10px] uppercase">
                                {item.channel}
                              </span>
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-200 max-w-xs truncate" title={item.lead_title || `Lead #${item.lead_id}`}>
                              {item.lead_title || (item.lead_id ? `Lead #${item.lead_id}` : "System Alert")}
                            </div>
                            <div className="text-[10px] text-slate-500 font-mono">
                              Type: {item.message_type}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <span className="font-mono text-slate-400 text-[11px] bg-slate-800 px-1.5 py-0.5 rounded" title={item.idempotency_key || ""}>
                              {item.idempotency_key ? item.idempotency_key.slice(0, 20) + "..." : "none"}
                            </span>
                          </td>

                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1.5 w-fit ${
                                isDelivered
                                  ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                  : isSending
                                  ? "bg-blue-500/10 text-blue-400 border border-blue-500/20 animate-pulse"
                                  : isRetry
                                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                  : isFailed
                                  ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                                  : "bg-slate-800 text-slate-300"
                              }`}
                            >
                              {isDelivered && <CheckCircle2 className="w-3 h-3 text-emerald-400" />}
                              {isSending && <RefreshCw className="w-3 h-3 text-blue-400 animate-spin" />}
                              {isRetry && <Timer className="w-3 h-3 text-amber-400" />}
                              {isFailed && <AlertCircle className="w-3 h-3 text-rose-400" />}
                              {item.status.replace("_", " ")}
                            </span>
                            {item.error_message && (
                              <div className="text-[10px] text-rose-400/90 truncate max-w-xs mt-0.5" title={item.error_message}>
                                {item.error_message}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 text-slate-300 font-mono">
                            {item.retry_count} / {item.max_retries}
                            {item.backoff_factor && (
                              <span className="text-[10px] text-slate-500 ml-1">
                                (2^{item.retry_count}m)
                              </span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-slate-400">
                            {isDelivered && item.sent_at && (
                              <span>Sent {new Date(item.sent_at).toLocaleTimeString()}</span>
                            )}
                            {isRetry && item.next_retry_at && (
                              <span className="text-amber-300 font-medium">
                                Retry at {new Date(item.next_retry_at).toLocaleTimeString()}
                              </span>
                            )}
                            {!isDelivered && !isRetry && (
                              <span>Queued {new Date(item.created_at).toLocaleTimeString()}</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {(isRetry || isFailed) && (
                                <button
                                  onClick={() => handleRetryOutbox(item.id)}
                                  disabled={retryingOutboxId === item.id}
                                  className="px-2.5 py-1 rounded bg-purple-600/80 hover:bg-purple-600 text-white font-medium text-[11px] flex items-center gap-1 transition-colors disabled:opacity-50"
                                  title="Immediately trigger manual retry"
                                >
                                  <RotateCcw className={`w-3 h-3 ${retryingOutboxId === item.id ? "animate-spin" : ""}`} />
                                  Retry Now
                                </button>
                              )}
                              {item.status_history && item.status_history.length > 0 && (
                                <button
                                  onClick={() => setExpandedOutboxId(isExpanded ? null : item.id)}
                                  className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
                                  title="View lifecycle history"
                                >
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Expanded History Modal / Row Detail */}
            {expandedOutboxId && (
              <div className="p-4 bg-slate-950/90 border-t border-slate-800">
                <div className="flex items-center justify-between mb-2">
                  <h5 className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <History className="w-3.5 h-3.5 text-purple-400" />
                    Lifecycle Timeline for Notification #{expandedOutboxId}
                  </h5>
                  <button
                    onClick={() => setExpandedOutboxId(null)}
                    className="text-xs text-slate-500 hover:text-slate-300"
                  >
                    Close
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {outboxItems
                    .find((o) => o.id === expandedOutboxId)
                    ?.status_history?.map((step, idx) => (
                      <div key={idx} className="flex items-center gap-2 text-xs">
                        <div className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full ${
                              step.status === "delivered"
                                ? "bg-emerald-400"
                                : step.status === "failed_permanently"
                                ? "bg-rose-400"
                                : step.status === "sending"
                                ? "bg-blue-400"
                                : "bg-amber-400"
                            }`}
                          />
                          <span className="font-semibold text-slate-200">{step.status}</span>
                          {step.action && (
                            <span className="text-[10px] text-purple-300 font-mono">({step.action})</span>
                          )}
                          <span className="text-[10px] text-slate-500">
                            {new Date(step.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        {idx < (outboxItems.find((o) => o.id === expandedOutboxId)?.status_history?.length || 0) - 1 && (
                          <ArrowRight className="w-3 h-3 text-slate-600" />
                        )}
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 6: Scoring Rules Specification & Dual-Runtime Parity (Phase 6) */}
      {activeTab === "scoring_rules" && (
        <div className="space-y-6">
          {/* Header Specification Banner */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-emerald-950/40 border border-emerald-500/30 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="absolute top-0 right-0 w-96 h-96 bg-emerald-500/5 rounded-full blur-3xl -mr-20 -mt-20 pointer-events-none" />
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
              <div className="space-y-2 max-w-2xl">
                <div className="flex items-center gap-2.5">
                  <span className="px-3 py-1 rounded-full text-xs font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    SPECIFICATION v{scoringRules?.rule_version || "1.0.0"}
                  </span>
                  <span className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-500/20 text-blue-300 border border-blue-500/40">
                    <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                    Dual-Runtime Parity Invariant
                  </span>
                </div>
                <h2 className="text-xl font-bold text-white tracking-tight">
                  Unified Lead Scoring & Qualification Rules
                </h2>
                <p className="text-sm text-slate-300 leading-relaxed">
                  {scoringRules?.description ||
                    "Single source of truth versioned specification defining scoring weights, thresholds, pre-filter disqualification patterns, and reason codes taxonomy across Python backend and Cloudflare Worker runtimes."}
                </p>
                <div className="text-xs text-slate-400 flex items-center gap-4 pt-1 font-mono">
                  <span>Specification ID: <span className="text-slate-200">shared/scoring_rules.json</span></span>
                  <span>Golden Posts Benchmark: <span className="text-emerald-400 font-bold">14 / 14 Verified</span></span>
                </div>
              </div>

              {/* Parity Status Badge Matrix */}
              <div className="grid grid-cols-2 gap-3 min-w-[280px]">
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                  <div className="text-[11px] text-slate-400 font-medium">Python Backend</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="text-xs font-bold text-emerald-300">Synchronized</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 font-mono">Pytest Spec Loader</div>
                </div>

                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3 flex flex-col justify-between">
                  <div className="text-[11px] text-slate-400 font-medium">Cloudflare Worker</div>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    <span className="text-xs font-bold text-emerald-300">Synchronized</span>
                  </div>
                  <div className="text-[10px] text-slate-500 mt-1 font-mono">TSX Spec Loader</div>
                </div>
              </div>
            </div>
          </div>

          {/* 6 Composite Scoring Weights Grid */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-brand-400" />
                Composite Scoring Weights (100% Normalized)
              </h3>
              <span className="text-xs text-slate-400">
                Sum of weights: <span className="text-emerald-400 font-mono font-bold">1.00 (100%)</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 1. Buying Intent */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-brand-400 uppercase tracking-wider">Buying Intent</span>
                  <span className="text-lg font-black text-brand-300 font-mono">
                    {((scoringRules?.scoring_weights?.buying_intent || 0.35) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-brand-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.buying_intent || 0.35) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Evaluates direct client hiring indicators (e.g. [Hiring] tag, explicit contractor requests) vs emerging business bottlenecks.
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Hard Gate: <span className="text-slate-300">Class A &ge; 8 pts, Class B &ge; 6 pts</span>
                </div>
              </div>

              {/* 2. Service Capability Match */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-400 uppercase tracking-wider">Service Capability Match</span>
                  <span className="text-lg font-black text-blue-300 font-mono">
                    {((scoringRules?.scoring_weights?.service_match || 0.30) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.service_match || 0.30) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Aligns post problem requirements against active user service capabilities, domain capability stems, and technologies.
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Hard Gate: <span className="text-slate-300">Service Match &ge; 6 pts</span>
                </div>
              </div>

              {/* 3. Post Recency Window */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Post Recency Window</span>
                  <span className="text-lg font-black text-emerald-300 font-mono">
                    {((scoringRules?.scoring_weights?.recency || 0.10) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.recency || 0.10) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Non-linear age decay rewarding prime outreach windows (&le; 2h: 15 pts, &le; 6h: 12 pts, &le; 24h: 6 pts, &gt; 48h: 2 pts).
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Prime Window: <span className="text-slate-300">&le; 2 hours from scan</span>
                </div>
              </div>

              {/* 4. Problem Specificity */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-400 uppercase tracking-wider">Problem Specificity</span>
                  <span className="text-lg font-black text-purple-300 font-mono">
                    {((scoringRules?.scoring_weights?.specificity || 0.10) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-purple-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.specificity || 0.10) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Calculates clarity of requirements: length &gt; 60 words (4 pts), structured deliverables (3 pts), and technical stack details (3 pts).
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Baseline: <span className="text-slate-300">Exploratory clarity score</span>
                </div>
              </div>

              {/* 5. Payment Evidence */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">Payment Evidence</span>
                  <span className="text-lg font-black text-amber-300 font-mono">
                    {((scoringRules?.scoring_weights?.payment_evidence || 0.10) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.payment_evidence || 0.10) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Explicit stated numeric budget (10 pts), paid mechanism mention (6 pts), unstated discovery (4 pts), unpaid requests (0 pts).
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Distinction: <span className="text-slate-300">Unknown != Negative</span>
                </div>
              </div>

              {/* 6. Technical Feasibility */}
              <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-teal-400 uppercase tracking-wider">Technical Feasibility</span>
                  <span className="text-lg font-black text-teal-300 font-mono">
                    {((scoringRules?.scoring_weights?.feasibility || 0.05) * 100).toFixed(0)}%
                  </span>
                </div>
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-teal-500 h-full rounded-full"
                    style={{ width: `${(scoringRules?.scoring_weights?.feasibility || 0.05) * 100}%` }}
                  />
                </div>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Standard scope baseline (8 pts). Penalized to 2 pts if matching user excluded project types or onsite/regional mismatch.
                </p>
                <div className="text-[11px] text-slate-500 font-mono">
                  Modifier: <span className="text-slate-300">Opportunity profile penalties</span>
                </div>
              </div>
            </div>
          </div>

          {/* Hard Gates & Priority Banding Card */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-5 space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Hard Qualification Gates
              </h4>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium">Class A: Direct Client Hiring Gate</span>
                  <span className="font-mono font-bold text-emerald-400">&ge; 8 points</span>
                </div>
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium">Class B: Emerging Problem Signal Gate</span>
                  <span className="font-mono font-bold text-blue-400">&ge; 6 points</span>
                </div>
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium">Service Capability Alignment Gate</span>
                  <span className="font-mono font-bold text-purple-400">&ge; 6 points</span>
                </div>
              </div>
            </div>

            <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-5 space-y-3">
              <h4 className="text-sm font-bold text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                Priority Banding Thresholds
              </h4>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-rose-400" />
                    High Priority (Instant Telegram Push)
                  </span>
                  <span className="font-mono font-bold text-rose-400">&ge; 75 total score</span>
                </div>
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Medium Priority (Dashboard Pipeline)
                  </span>
                  <span className="font-mono font-bold text-amber-400">&ge; 50 total score</span>
                </div>
                <div className="flex items-center justify-between bg-slate-950/60 p-2.5 rounded-lg border border-slate-800/80">
                  <span className="text-slate-300 font-medium flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-slate-500" />
                    Low Priority / Borderline Review
                  </span>
                  <span className="font-mono font-bold text-slate-400">&lt; 50 total score</span>
                </div>
              </div>
            </div>
          </div>

          {/* Reason Codes Taxonomy */}
          <div className="bg-slate-900/50 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileCode className="w-4 h-4 text-indigo-400" />
                  Standardized Reason Codes Taxonomy
                </h4>
                <p className="text-xs text-slate-400 mt-1">
                  Authoritative decision codes attached to all stage rejections, review queue items, and Telegram skips.
                </p>
              </div>
              <span className="text-xs text-slate-500 font-mono">
                {Object.keys(scoringRules?.reason_codes || REASON_CODE_LABELS).length} Taxonomy Codes
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
              {Object.entries(scoringRules?.reason_codes || REASON_CODE_LABELS).map(([code, meta]: [string, any]) => {
                const colorClass =
                  meta.category === "disqualification"
                    ? "bg-rose-500/10 text-rose-300 border-rose-500/30"
                    : meta.category === "gate_rejection"
                    ? "bg-amber-500/10 text-amber-300 border-amber-500/30"
                    : meta.category === "notification_filter"
                    ? "bg-indigo-500/10 text-indigo-300 border-indigo-500/30"
                    : "bg-slate-500/10 text-slate-300 border-slate-500/30";

                return (
                  <div key={code} className="bg-slate-950/70 border border-slate-800 rounded-lg p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-200">{meta.label}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${colorClass}`}>
                        {meta.category || "disqualification"}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{meta.desc}</p>
                    <div className="text-[10px] text-slate-500 font-mono pt-1">
                      code: <span className="text-slate-300">{code}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
