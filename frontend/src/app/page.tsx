"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  Sparkles, 
  Flame, 
  Clock, 
  Bookmark, 
  CheckCircle, 
  TrendingUp, 
  AlertCircle, 
  RefreshCw, 
  SlidersHorizontal,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Send,
  Terminal,
  Smartphone,
  CheckCircle2
} from "lucide-react";
import { api } from "@/lib/api";
import { Lead, DashboardStats, MarketResearchRun, TelegramStatus } from "@/lib/types";
import { LeadCard } from "@/components/LeadCard";
import { LeadDetailModal } from "@/components/LeadDetailModal";

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [marketRun, setMarketRun] = useState<MarketResearchRun | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<TelegramStatus | null>(null);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [activeTab, setActiveTab] = useState<"all" | "high" | "new" | "contacted" | "saved">("all");
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncingTg, setIsSyncingTg] = useState(false);
  const [tgSyncMsg, setTgSyncMsg] = useState<string | null>(null);

  const loadData = async () => {
    try {
      const [statsData, leadsData, marketData, tgData] = await Promise.all([
        api.getStats().catch(() => null),
        api.getLeads({ limit: 12 }),
        api.getLatestMarketResearch().catch(() => null),
        api.getTelegramStatus().catch(() => null)
      ]);
      if (statsData) setStats(statsData);
      setLeads(leadsData || []);
      if (marketData) setMarketRun(marketData);
      if (tgData) setTelegramStatus(tgData);
    } catch (err) {
      console.error("Failed to load dashboard data:", err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleDashboardSyncTg = async () => {
    setIsSyncingTg(true);
    setTgSyncMsg(null);
    try {
      const res = await api.syncTelegramCommands();
      if (res.success) {
        setTgSyncMsg(`Synced ${res.commands_count || 12} commands with Telegram!`);
        setTimeout(() => setTgSyncMsg(null), 5000);
      } else {
        alert("Failed to sync commands: " + (res.error || "Check bot token in Settings"));
      }
    } catch (err: any) {
      alert("Telegram sync error: " + err.message);
    } finally {
      setIsSyncingTg(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleRefresh = () => loadData();
    window.addEventListener("refresh_leads", handleRefresh);
    return () => window.removeEventListener("refresh_leads", handleRefresh);
  }, []);

  const handleStatusChange = async (leadId: number, newStatus: string) => {
    try {
      const updated = await api.updateLeadStatus(leadId, newStatus);
      setLeads((prev) => prev.map((l) => (l.id === leadId ? updated : l)));
      if (selectedLead?.id === leadId) setSelectedLead(updated);
      // Reload stats
      api.getStats().then((s) => setStats(s)).catch(() => null);
    } catch (e: any) {
      alert("Error changing status: " + e.message);
    }
  };

  // Filter leads based on active quick tab
  const filteredLeads = leads.filter((lead) => {
    if (activeTab === "high") return lead.priority === "high";
    if (activeTab === "new") return lead.status === "new";
    if (activeTab === "contacted") return lead.status === "contacted";
    if (activeTab === "saved") return lead.status === "saved";
    return lead.status !== "dismissed";
  });

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Hero Welcome & Source Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-brand-950/40 border border-slate-800 shadow-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            Multi-Source Ingestion Active (Reddit • Hacker News • Job Feeds)
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Freelance Lead Intelligence
          </h1>
          <p className="text-sm text-slate-400 max-w-2xl">
            Detecting high-intent freelance and contract opportunities across Reddit, Hacker News, and Public Job Feeds in real-time.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/leads"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all shadow-sm"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Advanced Filters
          </Link>
          <Link
            href="/market"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/20 transition-all"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            Market Niches
          </Link>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total & New Leads */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Total Discovered</span>
            <Sparkles className="w-4 h-4 text-brand-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-white">
              {stats ? stats.total_leads : leads.length}
            </span>
            <span className="text-xs text-brand-400 font-medium">
              {stats ? `${stats.new_leads} new` : "Fresh"}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-2">
            Scanned from active subreddits
          </div>
        </div>

        {/* Card 2: High Priority Opportunities */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>High Priority Leads</span>
            <Flame className="w-4 h-4 text-rose-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-rose-400">
              {stats ? stats.high_priority_leads : leads.filter(l => l.priority === "high").length}
            </span>
            <span className="text-xs text-rose-500/80 font-medium">Score ≥ 70</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-2">
            Strong buying intent & budget evidence
          </div>
        </div>

        {/* Card 3: Contacted & Conversion */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Pipeline Contacted</span>
            <Send className="w-4 h-4 text-blue-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-white">
              {stats?.contacted_leads || 0}
            </span>
            <span className="text-xs text-emerald-400 font-medium">
              {stats?.converted_leads || 0} won
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-2">
            Manual outreach tracked in dashboard
          </div>
        </div>

        {/* Card 4: AI & Notification Status */}
        <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 flex flex-col justify-between">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>AI Proposals & Budget</span>
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold text-white">
              {stats?.ai_calls_today || 0}
            </span>
            <span className="text-xs text-slate-400 font-medium">
              ${stats?.ai_cost_today_usd?.toFixed(3) || "0.000"} today
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-2">
            Telegram: {stats?.telegram_enabled ? "Connected" : "Optional"}
          </div>
        </div>
      </div>

      {/* Main Content Area: Leads Feed & Daily Market Niche Spotlight */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left Column (8 Cols): Qualified Leads Feed */}
        <div className="lg:col-span-8 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-900 border border-slate-800">
              <button
                onClick={() => setActiveTab("all")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "all" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                All Opportunities ({leads.length})
              </button>
              <button
                onClick={() => setActiveTab("high")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors ${
                  activeTab === "high" ? "bg-rose-500/20 text-rose-400 border border-rose-500/30" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Flame className="w-3 h-3" />
                High Priority
              </button>
              <button
                onClick={() => setActiveTab("new")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "new" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                New
              </button>
              <button
                onClick={() => setActiveTab("contacted")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "contacted" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Contacted
              </button>
              <button
                onClick={() => setActiveTab("saved")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "saved" ? "bg-slate-800 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Saved
              </button>
            </div>

            <Link
              href="/leads"
              className="text-xs text-brand-400 hover:text-brand-300 font-medium flex items-center gap-1"
            >
              View Full Leads Feed <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Leads List */}
          {isLoading ? (
            <div className="p-12 text-center text-slate-500 text-sm">
              Loading qualified leads...
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-12 rounded-xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
              <Sparkles className="w-8 h-8 text-slate-600 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-300">No leads in this filter tab</h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Click "Scan Now" in the top bar to pull fresh Reddit posts or adjust your service keywords in My Services.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3.5">
              {filteredLeads.map((lead) => (
                <LeadCard
                  key={lead.id}
                  lead={lead}
                  onSelect={(l) => setSelectedLead(l)}
                  onStatusChange={handleStatusChange}
                />
              ))}
            </div>
          )}
        </div>

        {/* Right Column (4 Cols): Telegram Mobile Bot & Market Research */}
        <div className="lg:col-span-4 space-y-4">
          {/* Telegram Mobile Command Center Widget */}
          <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 via-slate-900/80 to-sky-950/30 border border-slate-800 space-y-4 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-sky-500/10 flex items-center justify-center text-sky-400 border border-sky-500/20">
                  <Smartphone className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-slate-100 flex items-center gap-1.5">
                  Telegram Mobile Bot
                </h2>
              </div>

              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                telegramStatus?.is_configured
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-400 border-amber-500/20"
              }`}>
                {telegramStatus?.is_configured ? "Bot Connected" : "Setup Required"}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Instant mobile push alerts with interactive lead actions. Type <code className="px-1 py-0.5 rounded bg-slate-800 text-sky-300 font-mono text-[11px]">/</code> in Telegram to access commands.
            </p>

            {/* Quick Command Pills */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-between">
                <span>Core Slash Commands:</span>
                <span className="text-[10px] text-sky-400 font-mono">12 Active</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["/scan", "/leads", "/health", "/stats", "/analytics", "/market", "/communities"].map((cmd) => (
                  <span
                    key={cmd}
                    className="px-2 py-0.5 rounded-md bg-slate-950/70 border border-slate-800 text-sky-300 font-mono text-[10px] font-medium"
                  >
                    {cmd}
                  </span>
                ))}
              </div>
            </div>

            {/* Sync Feedback Message */}
            {tgSyncMsg && (
              <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{tgSyncMsg}</span>
              </div>
            )}

            {/* Action buttons */}
            <div className="flex items-center justify-between pt-1 border-t border-slate-800/80">
              <button
                type="button"
                onClick={handleDashboardSyncTg}
                disabled={isSyncingTg}
                className="text-xs text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1 disabled:opacity-50 transition-colors"
              >
                <Terminal className="w-3.5 h-3.5" />
                {isSyncingTg ? "Syncing..." : "Sync Bot Commands"}
              </button>

              <Link
                href="/settings"
                className="text-xs text-slate-400 hover:text-slate-200 font-medium flex items-center gap-1 transition-colors"
              >
                Configure Bot <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-brand-500/10 flex items-center justify-center text-brand-400">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <h2 className="text-sm font-bold text-slate-100">
                  Daily Market Research
                </h2>
              </div>
              <Link 
                href="/market"
                className="text-[11px] font-semibold text-brand-400 hover:text-brand-300 flex items-center gap-0.5"
              >
                All Niches <ChevronRight className="w-3 h-3" />
              </Link>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Autonomous daily analysis of emerging freelance niches with high demand and accessible supply gaps.
            </p>

            {/* Spotlight Niches list */}
            {marketRun?.niches && marketRun.niches.length > 0 ? (
              <div className="space-y-3">
                {marketRun.niches.slice(0, 3).map((niche) => (
                  <div 
                    key={niche.id}
                    className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 hover:border-slate-700 transition-colors space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-200 leading-snug">
                        {niche.niche_name}
                      </h4>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                        {niche.overall_score.toFixed(0)}/100
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 line-clamp-2">
                      {niche.customer_problem}
                    </p>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-900 text-[10px] text-slate-500">
                      <span>Est: {niche.starter_price_estimate}</span>
                      <span className="text-brand-400 font-medium">{niche.learning_difficulty}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 rounded-xl bg-slate-950/40 text-center text-xs text-slate-500">
                Market research scheduled daily.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lead Detail Drawer / Modal */}
      {selectedLead && (
        <LeadDetailModal
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
          onLeadUpdated={(updated) => {
            setSelectedLead(updated);
            setLeads((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
          }}
        />
      )}
    </div>
  );
}
