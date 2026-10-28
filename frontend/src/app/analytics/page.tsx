"use client";

import { useState, useEffect } from "react";
import { 
  BarChart3, 
  TrendingUp, 
  DollarSign, 
  Clock, 
  Target, 
  Lightbulb, 
  Briefcase, 
  Compass, 
  Users, 
  CheckCircle2, 
  AlertTriangle, 
  ShieldCheck, 
  HelpCircle, 
  ArrowRight, 
  Zap, 
  RefreshCw,
  Award,
  Layers,
  ChevronRight
} from "lucide-react";
import { api } from "@/lib/api";
import { OutcomeAnalyticsResponse } from "@/lib/types";

export default function AnalyticsPage() {
  const [data, setData] = useState<OutcomeAnalyticsResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [daysFilter, setDaysFilter] = useState<number | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<"pitch" | "subreddit" | "class" | "service">("pitch");

  const loadData = async (days?: number) => {
    setIsLoading(true);
    try {
      const res = await api.getOutcomeAnalytics(days);
      setData(res);
    } catch (err) {
      console.error("Failed to load outcome analytics:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData(daysFilter);
  }, [daysFilter]);

  const funnel = data?.funnel;
  const timing = data?.timing_and_cost;

  return (
    <div className="space-y-6 pb-12 animate-fadeIn">
      {/* Header & Timeframe Selector */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-100 flex items-center gap-2.5">
            <BarChart3 className="w-6 h-6 text-brand-400" />
            Outcome & Conversion Analytics
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Full-funnel conversion telemetry, strategic approach win rates, latency & AI unit economics.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Timeframe Filter Buttons */}
          <div className="inline-flex p-1 rounded-xl bg-slate-900 border border-slate-800 text-xs font-medium">
            <button
              onClick={() => setDaysFilter(undefined)}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                daysFilter === undefined
                  ? "bg-brand-600 text-white shadow-sm font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              All Time
            </button>
            <button
              onClick={() => setDaysFilter(30)}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                daysFilter === 30
                  ? "bg-brand-600 text-white shadow-sm font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              30 Days
            </button>
            <button
              onClick={() => setDaysFilter(7)}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                daysFilter === 7
                  ? "bg-brand-600 text-white shadow-sm font-semibold"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              7 Days
            </button>
          </div>

          <button
            onClick={() => loadData(daysFilter)}
            disabled={isLoading}
            className="p-2 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors disabled:opacity-50"
            title="Refresh analytics data"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin text-brand-400" : ""}`} />
          </button>
        </div>
      </div>

      {/* Section 9.1 Mandate Alert Banner: Pending vs Lost Outcomes */}
      {funnel && funnel.pending_outcomes_count > 0 && (
        <div className="p-4 rounded-xl bg-blue-950/30 border border-blue-500/25 flex items-start gap-3 text-xs leading-relaxed text-blue-200">
          <ShieldCheck className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-blue-300 flex items-center gap-2">
              <span>Section 9.1 Data Integrity Protocol Active</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-blue-500/20 text-blue-300">
                {funnel.pending_outcomes_count} Pending Evaluation
              </span>
            </div>
            <p className="text-blue-200/90">
              Unreviewed or pending leads are tracked explicitly as pending rather than conflated with lost deals.
              Conversion rates are guarded by sample sufficiency badges below to avoid calculating false zero-rates on tiny samples.
            </p>
          </div>
        </div>
      )}

      {/* Top Metric Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {/* Discovered / Review Rate */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Review Rate</span>
            <Target className="w-3.5 h-3.5 text-slate-500" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-slate-100">
            {funnel ? Math.round(funnel.review_rate * 100) : 0}%
          </div>
          <div className="text-[11px] text-slate-400">
            {funnel?.reviewed_leads || 0} of {funnel?.total_leads || 0} reviewed
          </div>
        </div>

        {/* Pursuit Rate */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Pursuit Rate</span>
            <Zap className="w-3.5 h-3.5 text-blue-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-blue-400">
            {funnel ? Math.round(funnel.pursuit_rate * 100) : 0}%
          </div>
          <div className="text-[11px] text-slate-400">
            {funnel?.pursued_leads || 0} leads reached out
          </div>
        </div>

        {/* Response Rate */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Client Reply Rate</span>
            <Users className="w-3.5 h-3.5 text-purple-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-purple-300">
            {funnel ? Math.round(funnel.response_rate * 100) : 0}%
          </div>
          <div className="text-[11px] text-slate-400">
            {funnel?.response_count || 0} client replies received
          </div>
        </div>

        {/* Conversion / Win Rate */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Win Rate</span>
            <Award className="w-3.5 h-3.5 text-emerald-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-emerald-400">
            {funnel ? Math.round(funnel.conversion_rate * 100) : 0}%
          </div>
          <div className="text-[11px] text-emerald-300/80">
            {funnel?.won_count || 0} deals closed won 🎉
          </div>
        </div>

        {/* Discovery Latency */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Discovery Latency</span>
            <Clock className="w-3.5 h-3.5 text-amber-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-amber-300">
            {timing ? timing.median_discovery_delay_minutes : 0}m
          </div>
          <div className="text-[11px] text-slate-400">
            Avg: {timing ? timing.avg_discovery_delay_minutes : 0}m from post
          </div>
        </div>

        {/* AI Unit Economics */}
        <div className="p-4 rounded-xl bg-slate-900/80 border border-slate-800 space-y-1">
          <div className="text-[11px] font-medium text-slate-400 uppercase tracking-wider flex items-center justify-between">
            <span>Cost / Useful Lead</span>
            <DollarSign className="w-3.5 h-3.5 text-brand-400" />
          </div>
          <div className="text-xl sm:text-2xl font-bold text-brand-400">
            ${timing ? timing.cost_per_useful_lead_usd.toFixed(3) : "0.000"}
          </div>
          <div className="text-[11px] text-slate-400">
            Spend: ${timing ? timing.total_ai_cost_usd.toFixed(2) : "0.00"}
          </div>
        </div>
      </div>

      {/* Visual Conversion Funnel Flow */}
      <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-brand-400" />
            End-to-End Opportunity Conversion Funnel
          </h2>
          <div className="text-xs text-slate-400">
            {funnel?.total_leads || 0} Total Discovered Posts
          </div>
        </div>

        {/* Funnel Step Bars */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {/* Step 1: Discovered */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">1. Discovered</span>
              <span className="font-bold text-slate-100">{funnel?.total_leads || 0}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div className="bg-slate-500 h-full rounded-full w-full" />
            </div>
            <div className="text-[11px] text-slate-500">100% of pipeline</div>
          </div>

          {/* Step 2: Reviewed */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">2. Reviewed</span>
              <span className="font-bold text-blue-300">{funnel?.reviewed_leads || 0}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-blue-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${(funnel?.review_rate || 0) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-blue-400/90">
              {funnel ? Math.round(funnel.review_rate * 100) : 0}% of discovered
            </div>
          </div>

          {/* Step 3: Pursued */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">3. Pursued</span>
              <span className="font-bold text-indigo-300">{funnel?.pursued_leads || 0}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-indigo-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${(funnel?.pursuit_rate || 0) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-indigo-400/90">
              {funnel ? Math.round(funnel.pursuit_rate * 100) : 0}% of reviewed
            </div>
          </div>

          {/* Step 4: Responded */}
          <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">4. Responded</span>
              <span className="font-bold text-purple-300">{funnel?.response_count || 0}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-purple-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${(funnel?.response_rate || 0) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-purple-400/90">
              {funnel ? Math.round(funnel.response_rate * 100) : 0}% reply rate
            </div>
          </div>

          {/* Step 5: Won */}
          <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 space-y-2 relative overflow-hidden">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-300">5. Won 🎉</span>
              <span className="font-bold text-emerald-400">{funnel?.won_count || 0}</span>
            </div>
            <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
              <div 
                className="bg-emerald-500 h-full rounded-full transition-all duration-500" 
                style={{ width: `${(funnel?.conversion_rate || 0) * 100}%` }}
              />
            </div>
            <div className="text-[11px] text-emerald-400">
              {funnel ? Math.round(funnel.conversion_rate * 100) : 0}% win rate
            </div>
          </div>
        </div>

        {/* Funnel sub-breakdown: losses vs pending */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800/60 text-xs text-slate-400">
          <div className="flex items-center gap-4 flex-wrap">
            <span>Closed Losses: <b className="text-slate-300">{funnel?.lost_count || 0}</b></span>
            <span>Closed / No Reply: <b className="text-slate-300">{funnel?.closed_no_response_count || 0}</b></span>
            <span>Pending Outcomes: <b className="text-blue-300">{funnel?.pending_outcomes_count || 0}</b></span>
          </div>
          {timing?.cost_per_won_lead_usd ? (
            <div className="text-emerald-400/90 font-medium">
              Cost per Won Deal: ${timing.cost_per_won_lead_usd.toFixed(2)}
            </div>
          ) : null}
        </div>
      </div>

      {/* Multi-Dimensional Breakdowns Segmented View */}
      <div className="space-y-4">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-800 pb-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab("pitch")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === "pitch"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Briefcase className="w-3.5 h-3.5" />
            Strategic Pitch Angle
          </button>

          <button
            onClick={() => setActiveTab("subreddit")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === "subreddit"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Compass className="w-3.5 h-3.5" />
            Source Communities
          </button>

          <button
            onClick={() => setActiveTab("class")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === "class"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Target className="w-3.5 h-3.5" />
            Opportunity Class (A vs B)
          </button>

          <button
            onClick={() => setActiveTab("service")}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              activeTab === "service"
                ? "bg-brand-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Services & Score Bands
          </button>
        </div>

        {/* TAB 1: STRATEGIC PITCH ANGLE BREAKDOWN */}
        {activeTab === "pitch" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data?.by_pitch_type && data.by_pitch_type.length > 0 ? (
              data.by_pitch_type.map((p) => (
                <div
                  key={p.pitch_type}
                  className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-bold text-slate-100 flex items-center gap-2">
                        <span>{p.label}</span>
                        {p.has_sufficient_data ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                            Sufficient Data
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30" title="Pursued count < 2; sample size small">
                            Preliminary Sample
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">
                        {p.pitch_type}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-lg font-bold text-emerald-400">
                        {Math.round(p.conversion_rate * 100)}%
                      </div>
                      <div className="text-[10px] text-slate-400 uppercase">Win Rate</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-center">
                    <div className="p-2 rounded-lg bg-slate-950/60">
                      <div className="text-xs font-semibold text-slate-200">{p.total_leads}</div>
                      <div className="text-[10px] text-slate-500">Assigned</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950/60">
                      <div className="text-xs font-semibold text-blue-300">{p.pursued_count}</div>
                      <div className="text-[10px] text-slate-500">Pursued</div>
                    </div>
                    <div className="p-2 rounded-lg bg-slate-950/60">
                      <div className="text-xs font-semibold text-purple-300">{p.response_count}</div>
                      <div className="text-[10px] text-slate-500">Replies</div>
                    </div>
                    <div className="p-2 rounded-lg bg-emerald-950/30 border border-emerald-500/20">
                      <div className="text-xs font-semibold text-emerald-300">{p.won_count}</div>
                      <div className="text-[10px] text-emerald-400/80">Won 🎉</div>
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="col-span-2 p-8 text-center text-xs text-slate-500 bg-slate-900/40 rounded-xl border border-slate-800">
                No pitch angle telemetry recorded yet. Assign leads strategic pitches to view conversion comparison.
              </div>
            )}
          </div>
        )}

        {/* TAB 2: SOURCE COMMUNITIES (SUBREDDIT RANKING TABLE) */}
        {activeTab === "subreddit" && (
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                Community Conversion & Quality Performance
              </h3>
              <span className="text-xs text-slate-400">
                {data?.by_subreddit?.length || 0} Subreddits Monitored
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-[10px] uppercase tracking-wider text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="p-3.5 font-semibold">Subreddit</th>
                    <th className="p-3.5 font-semibold">Discovered</th>
                    <th className="p-3.5 font-semibold">Reviewed</th>
                    <th className="p-3.5 font-semibold">Relevance Rate</th>
                    <th className="p-3.5 font-semibold">Pursued</th>
                    <th className="p-3.5 font-semibold">Won</th>
                    <th className="p-3.5 font-semibold">Conversion Rate</th>
                    <th className="p-3.5 font-semibold text-right">Sample Reliability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {data?.by_subreddit && data.by_subreddit.length > 0 ? (
                    data.by_subreddit.map((s) => (
                      <tr key={s.subreddit} className="hover:bg-slate-800/40 transition-colors">
                        <td className="p-3.5 font-semibold text-reddit-orange">
                          r/{s.subreddit}
                        </td>
                        <td className="p-3.5 text-slate-200">{s.total_leads}</td>
                        <td className="p-3.5 text-slate-300">{s.reviewed_count}</td>
                        <td className="p-3.5">
                          <span className="font-medium text-blue-300">
                            {Math.round(s.relevance_rate * 100)}%
                          </span>
                        </td>
                        <td className="p-3.5 text-indigo-300">{s.pursued_count}</td>
                        <td className="p-3.5 font-bold text-emerald-400">{s.won_count}</td>
                        <td className="p-3.5">
                          <span className="font-bold text-emerald-400">
                            {Math.round(s.conversion_rate * 100)}%
                          </span>
                        </td>
                        <td className="p-3.5 text-right">
                          {s.has_sufficient_data ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                              <CheckCircle2 className="w-3 h-3" />
                              Reliable (≥3)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 border border-slate-700">
                              Low Volume (&lt;3)
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="p-8 text-center text-slate-500">
                        No community conversion telemetry recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: OPPORTUNITY CLASS COMPARISON (CLASS A VS CLASS B) */}
        {activeTab === "class" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data?.by_opportunity_class && data.by_opportunity_class.map((c) => {
              const isDirect = c.opportunity_class === "direct";
              return (
                <div 
                  key={c.opportunity_class}
                  className={`p-5 rounded-2xl border space-y-4 ${
                    isDirect 
                      ? "bg-slate-900/90 border-emerald-500/30" 
                      : "bg-slate-900/90 border-amber-500/30"
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="text-base font-bold text-slate-100 flex items-center gap-2">
                        {isDirect ? <Target className="w-4 h-4 text-emerald-400" /> : <Lightbulb className="w-4 h-4 text-amber-400" />}
                        {c.label}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {isDirect ? "Direct hiring posts & RFPs" : "Emerging problems & workflow friction"}
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-xl font-bold text-emerald-400">
                        {Math.round(c.conversion_rate * 100)}%
                      </div>
                      <div className="text-[10px] text-slate-400 uppercase">Win Rate</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-2 pt-2 border-t border-slate-800/80 text-center">
                    <div className="p-2.5 rounded-lg bg-slate-950/60">
                      <div className="text-sm font-semibold text-slate-200">{c.total_leads}</div>
                      <div className="text-[10px] text-slate-500">Discovered</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/60">
                      <div className="text-sm font-semibold text-slate-200">{c.reviewed_count}</div>
                      <div className="text-[10px] text-slate-500">Reviewed</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-950/60">
                      <div className="text-sm font-semibold text-blue-300">{c.pursued_count}</div>
                      <div className="text-[10px] text-slate-500">Pursued</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-emerald-950/30 border border-emerald-500/20">
                      <div className="text-sm font-semibold text-emerald-300">{c.won_count}</div>
                      <div className="text-[10px] text-emerald-400/80">Won 🎉</div>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-300 leading-relaxed">
                    <span className="font-semibold text-slate-200">Recommended Stance: </span>
                    {isDirect 
                      ? "Direct leads respond best to 'Fixed-Price MVP' or rapid turnaround troubleshooting with immediate code deliverable."
                      : "Emerging Class B leads respond best to 'Exploratory Discovery Audits' offering to diagnose bottlenecks before quoting."
                    }
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 4: SERVICES & SCORE BANDS */}
        {activeTab === "service" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Score Bands */}
            <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Target className="w-4 h-4 text-brand-400" />
                Performance by Quality Score Band
              </h3>

              <div className="space-y-3">
                {data?.by_score_band && data.by_score_band.map((b) => (
                  <div key={b.band} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-bold text-slate-200 capitalize">
                        {b.band} Score Band
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {b.total_leads} leads ({b.pursued_count} pursued, {b.won_count} won)
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-emerald-400">
                        {Math.round(b.conversion_rate * 100)}%
                      </span>
                      <div className="text-[10px] text-slate-500">Win Rate</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Service Matches */}
            <div className="p-5 rounded-xl bg-slate-900/80 border border-slate-800 space-y-4">
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-400" />
                Performance by Configured Service Profile
              </h3>

              <div className="space-y-3">
                {data?.by_service && data.by_service.length > 0 ? (
                  data.by_service.map((svc) => (
                    <div key={svc.service_id} className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-between">
                      <div>
                        <div className="text-xs font-bold text-slate-200">
                          {svc.service_name}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Category: {svc.category} • {svc.total_leads} matched ({svc.won_count} won)
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-sm font-bold text-emerald-400">
                          {Math.round(svc.conversion_rate * 100)}%
                        </span>
                        <div className="text-[10px] text-slate-500">Win Rate</div>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-6 text-center text-xs text-slate-500">
                    No service profile conversion telemetry recorded yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
