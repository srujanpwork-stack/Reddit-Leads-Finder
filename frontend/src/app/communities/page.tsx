"use client";

import { useState, useEffect } from "react";
import {
  Compass,
  Sparkles,
  TrendingUp,
  Activity,
  CheckCircle2,
  Clock,
  Layers,
  ExternalLink,
  PlusCircle,
  RefreshCw,
  Search,
  Filter,
  Check,
  AlertCircle,
  XCircle,
  Flame,
  Zap,
  Tag,
  ShieldCheck,
  ChevronRight
} from "lucide-react";
import { api } from "@/lib/api";
import {
  CandidateCommunity,
  DemandSignal,
  CommunityTrialRun,
  CommunityDiscoverySummary
} from "@/lib/types";

export default function CommunitiesPage() {
  const [summary, setSummary] = useState<CommunityDiscoverySummary | null>(null);
  const [candidates, setCandidates] = useState<CandidateCommunity[]>([]);
  const [demandSignals, setDemandSignals] = useState<DemandSignal[]>([]);
  const [trialRuns, setTrialRuns] = useState<CommunityTrialRun[]>([]);

  const [activeTab, setActiveTab] = useState<"candidates" | "signals" | "trials">("candidates");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [trialingSubreddit, setTrialingSubreddit] = useState<string | null>(null);
  const [promotingSubreddit, setPromotingSubreddit] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [sumRes, candRes, sigRes, runRes] = await Promise.all([
        api.getCommunitySummary().catch(() => null),
        api.getCandidateCommunities().catch(() => []),
        api.getDemandSignals({ limit: 50 }).catch(() => []),
        api.getCommunityTrialRuns(undefined, 25).catch(() => [])
      ]);

      setSummary(sumRes);
      setCandidates(candRes || []);
      setDemandSignals(sigRes || []);
      setTrialRuns(runRes || []);
    } catch (err: any) {
      console.error("Failed to load community discovery data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleGenerateCandidates = async () => {
    setIsGenerating(true);
    setActionMessage(null);
    try {
      const newCandidates = await api.generateCandidateCommunities();
      setCandidates(newCandidates || []);
      const sum = await api.getCommunitySummary();
      setSummary(sum);
      setActionMessage("Generated candidate community suggestions based on observed demand patterns!");
    } catch (err: any) {
      setActionMessage(err.message || "Failed to generate candidates");
    } finally {
      setIsGenerating(false);
      setTimeout(() => setActionMessage(null), 5000);
    }
  };

  const handleRunTrial = async (subreddit: string) => {
    setTrialingSubreddit(subreddit);
    setActionMessage(null);
    try {
      const trial = await api.runCommunityTrial(subreddit, 50);
      setActionMessage(
        `Trial completed for r/${subreddit}! Analyzed ${trial.posts_retrieved} posts, found ${trial.qualified_leads} leads (${trial.yield_per_100}% yield).`
      );
      // Reload candidates, summary, and trial runs
      const [cands, sum, runs] = await Promise.all([
        api.getCandidateCommunities(),
        api.getCommunitySummary(),
        api.getCommunityTrialRuns(undefined, 25)
      ]);
      setCandidates(cands || []);
      setSummary(sum);
      setTrialRuns(runs || []);
    } catch (err: any) {
      setActionMessage(err.message || `Failed to run trial for r/${subreddit}`);
    } finally {
      setTrialingSubreddit(null);
      setTimeout(() => setActionMessage(null), 6000);
    }
  };

  const handlePromote = async (subreddit: string) => {
    setPromotingSubreddit(subreddit);
    setActionMessage(null);
    try {
      const updated = await api.promoteCandidateCommunity(subreddit);
      setCandidates((prev) =>
        prev.map((c) => (c.subreddit.toLowerCase() === subreddit.toLowerCase() ? updated : c))
      );
      const sum = await api.getCommunitySummary();
      setSummary(sum);
      setActionMessage(`Promoted r/${subreddit} to active target subreddits! Scanner will monitor it continuously.`);
    } catch (err: any) {
      setActionMessage(err.message || `Failed to promote r/${subreddit}`);
    } finally {
      setPromotingSubreddit(null);
      setTimeout(() => setActionMessage(null), 6000);
    }
  };

  const handleReject = async (subreddit: string) => {
    try {
      const updated = await api.rejectCandidateCommunity(subreddit);
      setCandidates((prev) =>
        prev.map((c) => (c.subreddit.toLowerCase() === subreddit.toLowerCase() ? updated : c))
      );
      const sum = await api.getCommunitySummary();
      setSummary(sum);
    } catch (err: any) {
      alert("Failed to dismiss candidate: " + err.message);
    }
  };

  const filteredCandidates = candidates.filter((c) => {
    if (statusFilter !== "all" && c.status !== statusFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchSub = c.subreddit.toLowerCase().includes(q);
      const matchRat = c.discovery_rationale.toLowerCase().includes(q);
      const matchCat = (c.matched_solution_categories || []).some((cat) => cat.toLowerCase().includes(q));
      if (!matchSub && !matchRat && !matchCat) return false;
    }
    return true;
  });

  const filteredSignals = demandSignals.filter((s) => {
    if (categoryFilter !== "all" && s.solution_category !== categoryFilter) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchProb = s.business_problem.toLowerCase().includes(q);
      const matchSrc = s.community_source.toLowerCase().includes(q);
      const matchTech = (s.technologies_involved || []).some((t) => t.toLowerCase().includes(q));
      if (!matchProb && !matchSrc && !matchTech) return false;
    }
    return true;
  });

  return (
    <div className="space-y-8 animate-fadeIn pb-12">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-indigo-950/40 to-slate-900 border border-slate-800 shadow-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 mb-1">
            <Compass className="w-3.5 h-3.5" />
            Phase 4: Demand-Driven Community Exploration
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Discover & Trial New Communities
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Extract recurring client problems, discover candidate subreddits based on actual demand signals, run empirical trials, and 1-click promote high-yield sources.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            id="refresh-communities-btn"
            onClick={loadData}
            disabled={isLoading}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 border border-slate-700 rounded-xl transition-all shadow-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            id="generate-candidates-btn"
            onClick={handleGenerateCandidates}
            disabled={isGenerating}
            className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 rounded-xl transition-all shadow-lg shadow-indigo-500/20 active:scale-95 disabled:opacity-50"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isGenerating ? "animate-spin" : ""}`} />
            {isGenerating ? "Generating..." : "Generate Candidates"}
          </button>
        </div>
      </div>

      {/* Action Notification Alert */}
      {actionMessage && (
        <div className="p-4 rounded-xl bg-indigo-950/50 border border-indigo-500/30 text-indigo-200 text-xs sm:text-sm flex items-center justify-between animate-fadeIn shadow-md">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{actionMessage}</span>
          </div>
          <button
            onClick={() => setActionMessage(null)}
            className="text-xs text-indigo-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Summary Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Candidate Communities</span>
            <Compass className="w-4 h-4 text-indigo-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white">
            {summary ? summary.total_candidates : candidates.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {summary?.suggested_count || 0} suggested · {summary?.promoted_count || 0} promoted
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Trialed Sources</span>
            <Activity className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white">
            {summary ? summary.trialed_count : 0}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Empirically evaluated samples
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Average Qualified Yield</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-400">
            {summary ? summary.avg_yield_per_100 : 0}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Leads per 100 sample posts
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 backdrop-blur-sm">
          <div className="flex items-center justify-between text-slate-400 text-xs mb-1">
            <span>Exploration Budget</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-white">
            {summary ? summary.exploration_budget_used : 0}
            <span className="text-xs font-normal text-slate-400"> / {summary?.exploration_budget_limit || 500}</span>
          </div>
          <div className="w-full bg-slate-800 h-1.5 rounded-full mt-2 overflow-hidden">
            <div
              className="bg-gradient-to-r from-indigo-500 to-amber-500 h-full rounded-full transition-all"
              style={{
                width: `${Math.min(
                  100,
                  ((summary?.exploration_budget_used || 0) / (summary?.exploration_budget_limit || 500)) * 100
                )}%`
              }}
            />
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <button
            id="tab-candidates"
            onClick={() => setActiveTab("candidates")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              activeTab === "candidates"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                : "text-slate-400 hover:text-white hover:bg-slate-800/50"
            }`}
          >
            Ranked Candidate Communities ({filteredCandidates.length})
          </button>
          <button
            id="tab-signals"
            onClick={() => setActiveTab("signals")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              activeTab === "signals"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                : "text-slate-400 hover:text-white hover:bg-slate-800/50"
            }`}
          >
            Recurring Demand Signals ({demandSignals.length})
          </button>
          <button
            id="tab-trials"
            onClick={() => setActiveTab("trials")}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-lg transition-all ${
              activeTab === "trials"
                ? "bg-indigo-600 text-white shadow-md shadow-indigo-600/20"
                : "text-slate-400 hover:text-white hover:bg-slate-800/50"
            }`}
          >
            Trial Audit Log ({trialRuns.length})
          </button>
        </div>

        {/* Global Search Bar */}
        <div className="relative w-48 sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
          <input
            id="community-search-input"
            type="text"
            placeholder="Search communities, tech..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-indigo-500 transition-colors"
          />
        </div>
      </div>

      {/* TAB 1: RANKED CANDIDATE COMMUNITIES */}
      {activeTab === "candidates" && (
        <div className="space-y-4">
          {/* Status Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            {["all", "suggested", "trialed", "promoted", "rejected"].map((st) => (
              <button
                key={st}
                id={`status-filter-${st}`}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1 rounded-full text-xs font-medium capitalize transition-colors ${
                  statusFilter === st
                    ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                    : "text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent"
                }`}
              >
                {st}
              </button>
            ))}
          </div>

          {filteredCandidates.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800">
              <Compass className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-300 font-medium text-sm">No candidate communities found</p>
              <p className="text-xs text-slate-500 mt-1">
                Click &quot;Generate Candidates&quot; above to discover communities matching your observed demand signals.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredCandidates.map((c) => {
                const isTrialing = trialingSubreddit === c.subreddit;
                const isPromoting = promotingSubreddit === c.subreddit;
                const isPromoted = c.status === "promoted";

                return (
                  <div
                    key={c.id}
                    className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 hover:border-slate-700 transition-all flex flex-col justify-between space-y-4 shadow-lg shadow-black/20"
                  >
                    <div>
                      {/* Subreddit Header & Status Badge */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="text-base font-bold text-white hover:text-indigo-400 transition-colors flex items-center gap-1.5">
                              r/{c.subreddit}
                              <a
                                href={`https://reddit.com/r/${c.subreddit}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-slate-500 hover:text-slate-300"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            </h2>
                          </div>
                          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                            {c.discovery_rationale}
                          </p>
                        </div>

                        {/* Status Pill */}
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                            c.status === "promoted"
                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                              : c.status === "trialed"
                              ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                              : c.status === "rejected"
                              ? "bg-red-500/10 text-red-400 border border-red-500/20"
                              : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                          }`}
                        >
                          {c.status}
                        </span>
                      </div>

                      {/* Solution Categories */}
                      <div className="flex flex-wrap gap-1.5 mt-3">
                        {(c.matched_solution_categories || []).map((cat, idx) => (
                          <span
                            key={idx}
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-slate-700/60"
                          >
                            <Tag className="w-2.5 h-2.5 text-indigo-400" />
                            {cat.replace("_", " ")}
                          </span>
                        ))}
                      </div>

                      {/* Empirical Yield Metrics if Trialed */}
                      {c.trial_posts_examined > 0 ? (
                        <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800/80 mt-4 text-center">
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Yield Rate</div>
                            <div className="text-sm font-bold text-emerald-400">
                              {c.yield_per_100}%
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {c.trial_qualified_leads}/{c.trial_posts_examined} leads
                            </div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Direct / Emerging</div>
                            <div className="text-sm font-bold text-white">
                              <span className="text-blue-400">{c.direct_yield_count}</span>
                              <span className="text-slate-500"> / </span>
                              <span className="text-purple-400">{c.emerging_yield_count}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">Class A / Class B</div>
                          </div>
                          <div>
                            <div className="text-[10px] text-slate-400 uppercase">Freshness</div>
                            <div className="text-sm font-bold text-indigo-400">
                              {c.freshness_score}%
                            </div>
                            <div className="text-[10px] text-slate-500">
                              ~{c.median_post_age_hours}h median
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-slate-950/40 border border-dashed border-slate-800 mt-4 text-center text-xs text-slate-500">
                          No trial executed yet. Run a 50-post sample trial to measure empirical lead yield.
                        </div>
                      )}
                    </div>

                    {/* Actions Toolbar */}
                    <div className="flex items-center justify-between pt-3 border-t border-slate-800/80 gap-2">
                      <div className="flex items-center gap-2">
                        {/* Run Trial Button */}
                        <button
                          id={`trial-btn-${c.subreddit}`}
                          onClick={() => handleRunTrial(c.subreddit)}
                          disabled={isTrialing}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-all disabled:opacity-50"
                        >
                          <Activity className={`w-3.5 h-3.5 text-blue-400 ${isTrialing ? "animate-spin" : ""}`} />
                          {isTrialing ? "Analyzing 50 posts..." : "Run Trial (50 posts)"}
                        </button>

                        {/* Dismiss Button */}
                        {c.status !== "rejected" && !isPromoted && (
                          <button
                            id={`reject-btn-${c.subreddit}`}
                            onClick={() => handleReject(c.subreddit)}
                            className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg hover:bg-slate-800 transition-colors"
                            title="Dismiss candidate"
                          >
                            <XCircle className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* 1-Click Promote Button */}
                      {isPromoted ? (
                        <span className="flex items-center gap-1 text-xs font-medium text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Active Scanner
                        </span>
                      ) : (
                        <button
                          id={`promote-btn-${c.subreddit}`}
                          onClick={() => handlePromote(c.subreddit)}
                          disabled={isPromoting}
                          className="flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all shadow-md shadow-emerald-600/20 active:scale-95 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {isPromoting ? "Promoting..." : "Promote to Scanner"}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: RECURRING DEMAND SIGNALS */}
      {activeTab === "signals" && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {[
                { id: "all", label: "All Categories" },
                { id: "automation_workflows", label: "Automation Workflows" },
                { id: "api_integration", label: "API Integrations" },
                { id: "data_scraping", label: "Data Scraping" },
                { id: "ai_llm_bots", label: "AI & LLM Bots" },
                { id: "mvp_development", label: "MVP Development" }
              ].map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
                    categoryFilter === cat.id
                      ? "bg-indigo-500/20 text-indigo-300 border border-indigo-500/30"
                      : "text-slate-400 hover:text-white hover:bg-slate-800/50 border border-transparent"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
            <span className="text-slate-500 text-[11px] shrink-0">
              Showing {filteredSignals.length} extracted demand patterns
            </span>
          </div>

          {filteredSignals.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800">
              <Zap className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-300 font-medium text-sm">No demand signals recorded yet</p>
              <p className="text-xs text-slate-500 mt-1">
                As newly discovered posts and qualified leads enter the pipeline, structured pain points and tech requirements appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredSignals.map((s) => (
                <div
                  key={s.id}
                  className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 flex flex-col justify-between space-y-3 shadow-md"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-indigo-400 bg-indigo-500/10 px-2.5 py-0.5 rounded-full border border-indigo-500/20">
                          r/{s.community_source}
                        </span>
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            s.opportunity_class === "direct"
                              ? "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                              : "bg-purple-500/10 text-purple-400 border border-purple-500/20"
                          }`}
                        >
                          {s.opportunity_class}
                        </span>
                      </div>

                      {/* Recurrence Count Pill */}
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20">
                        <Flame className="w-3 h-3 text-amber-400" />
                        x{s.recurrence_count}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-white mt-2.5 leading-snug">
                      {s.business_problem}
                    </h3>

                    {s.customer_context && (
                      <p className="text-[11px] text-slate-400 mt-1">
                        Client Context: <span className="text-slate-300">{s.customer_context}</span>
                      </p>
                    )}

                    {s.buying_intent_evidence && (
                      <div className="p-2 rounded-lg bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 mt-2.5">
                        <span className="text-slate-500 font-medium">Intent Evidence: </span>
                        <span className="text-slate-300 italic">&ldquo;{s.buying_intent_evidence}&rdquo;</span>
                      </div>
                    )}
                  </div>

                  {/* Technologies */}
                  <div className="pt-2 border-t border-slate-800/80 flex flex-wrap gap-1.5">
                    {(s.technologies_involved || []).map((tech, idx) => (
                      <span
                        key={idx}
                        className="text-[10px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700/50"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TRIAL AUDIT LOG */}
      {activeTab === "trials" && (
        <div className="space-y-4">
          {trialRuns.length === 0 ? (
            <div className="p-12 text-center rounded-2xl bg-slate-900/40 border border-slate-800">
              <Activity className="w-10 h-10 text-slate-600 mx-auto mb-3" />
              <p className="text-slate-300 font-medium text-sm">No trial runs recorded yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Execute a trial run on any candidate community to inspect empirical lead yield and post freshness.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-slate-900/80 border border-slate-800 overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Subreddit</th>
                      <th className="py-3 px-4">Sample Size</th>
                      <th className="py-3 px-4">Pre-Filter Passed</th>
                      <th className="py-3 px-4">Qualified Leads</th>
                      <th className="py-3 px-4">Yield / 100</th>
                      <th className="py-3 px-4">Direct / Emerging</th>
                      <th className="py-3 px-4">Median Age</th>
                      <th className="py-3 px-4">Executed At</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                    {trialRuns.map((r) => (
                      <tr key={r.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="py-3 px-4 font-sans font-bold text-white">
                          r/{r.subreddit}
                        </td>
                        <td className="py-3 px-4">{r.posts_retrieved} posts</td>
                        <td className="py-3 px-4 text-slate-400">{r.passed_prefilter}</td>
                        <td className="py-3 px-4 font-bold text-emerald-400">{r.qualified_leads}</td>
                        <td className="py-3 px-4 font-bold text-emerald-400">{r.yield_per_100}%</td>
                        <td className="py-3 px-4">
                          <span className="text-blue-400">{r.class_a_direct_count}</span>
                          <span className="text-slate-600"> / </span>
                          <span className="text-purple-400">{r.class_b_emerging_count}</span>
                        </td>
                        <td className="py-3 px-4 text-indigo-400">~{r.median_age_hours}h</td>
                        <td className="py-3 px-4 text-slate-500 font-sans">
                          {new Date(r.created_at).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit"
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
