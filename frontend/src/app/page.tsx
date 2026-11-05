"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { 
  Sparkles, 
  Flame, 
  SlidersHorizontal,
  ChevronRight,
  Send,
  Terminal,
  Smartphone,
  CheckCircle2,
  TrendingUp,
  Activity,
  Layers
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
        setTgSyncMsg(`Synced ${res.commands_count || 12} bot commands`);
        setTimeout(() => setTgSyncMsg(null), 4000);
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
      api.getStats().then((s) => setStats(s)).catch(() => null);
    } catch (e: any) {
      alert("Error changing status: " + e.message);
    }
  };

  // Filter leads based on active tab
  const filteredLeads = leads.filter((lead) => {
    if (activeTab === "high") return lead.priority === "high";
    if (activeTab === "new") return lead.status === "new";
    if (activeTab === "contacted") return lead.status === "contacted";
    if (activeTab === "saved") return lead.status === "saved";
    return lead.status !== "dismissed";
  });

  return (
    <div className="space-y-6">
      {/* Editorial Workspace Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[#1a202c]">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            <span className="text-[11px] font-mono text-slate-400 uppercase tracking-wider">
              Reddit Lead Intelligence
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            Freelance Opportunity Stream
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Real-time hiring intent and automated client outreach tailored to your services.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/leads"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-[#141924] hover:bg-[#1a2232] text-slate-200 border border-[#242e42] transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
            Filter Feed
          </Link>
          <Link
            href="/pipeline"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-blue-600 hover:bg-blue-500 text-white transition-colors"
          >
            <Activity className="w-3.5 h-3.5" />
            Outreach Pipeline
          </Link>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Card 1: Total Leads */}
        <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331]">
          <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider mb-1">
            Total Discovered
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats ? stats.total_leads : leads.length}
            </span>
            <span className="text-xs font-mono text-blue-400">
              {stats ? `+${stats.new_leads} new` : "Live"}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            From 22 priority subreddits
          </div>
        </div>

        {/* Card 2: High Priority Leads */}
        <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331]">
          <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider mb-1">
            High Priority
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-rose-400 font-mono tabular-nums">
              {stats ? stats.high_priority_leads : leads.filter(l => l.priority === "high").length}
            </span>
            <span className="text-xs font-mono text-rose-400/70">
              Score ≥ 70
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Verified hiring intent
          </div>
        </div>

        {/* Card 3: Outreach Contacted */}
        <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331]">
          <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider mb-1">
            Outreach Contacted
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats?.contacted_leads || 0}
            </span>
            <span className="text-xs font-mono text-emerald-400">
              {stats?.converted_leads || 0} won
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Tracked in pipeline
          </div>
        </div>

        {/* Card 4: AI & Cost */}
        <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331]">
          <div className="text-[11px] font-mono text-slate-500 uppercase tracking-wider mb-1">
            AI Proposals / Spend
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold text-white font-mono tabular-nums">
              {stats?.ai_calls_today || 0}
            </span>
            <span className="text-xs font-mono text-slate-400">
              ${stats?.ai_cost_today_usd?.toFixed(3) || "0.000"}
            </span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Telegram: {stats?.telegram_enabled ? "Active" : "Ready"}
          </div>
        </div>
      </div>

      {/* Main Content Area: Feed & Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (8 cols): Leads Feed */}
        <div className="lg:col-span-8 space-y-3.5">
          {/* Segmented Filter Control */}
          <div className="flex items-center justify-between flex-wrap gap-2 pb-1">
            <div className="flex items-center gap-1 p-0.5 rounded-md bg-[#0e1219] border border-[#1c2331]">
              <button
                onClick={() => setActiveTab("all")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === "all" ? "bg-[#1d2636] text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                All ({leads.length})
              </button>
              <button
                onClick={() => setActiveTab("high")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === "high" ? "bg-rose-500/20 text-rose-300 border border-rose-500/30" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                High Priority
              </button>
              <button
                onClick={() => setActiveTab("new")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === "new" ? "bg-[#1d2636] text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                New
              </button>
              <button
                onClick={() => setActiveTab("contacted")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === "contacted" ? "bg-[#1d2636] text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Contacted
              </button>
              <button
                onClick={() => setActiveTab("saved")}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  activeTab === "saved" ? "bg-[#1d2636] text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Saved
              </button>
            </div>

            <Link
              href="/leads"
              className="text-xs text-blue-400 hover:text-blue-300 font-medium flex items-center gap-1"
            >
              Full Feed <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Leads List */}
          {isLoading ? (
            <div className="p-12 text-center text-slate-500 text-xs font-mono">
              Loading qualified leads...
            </div>
          ) : filteredLeads.length === 0 ? (
            <div className="p-10 rounded-lg bg-[#0e1219] border border-[#1c2331] text-center space-y-2">
              <div className="text-xs font-semibold text-slate-300">No leads in this filter</div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Trigger a live scan with the top-bar button or broaden your service profile keywords in Settings.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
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

        {/* Right Column (4 cols): Telegram Bot Center & Market Research */}
        <div className="lg:col-span-4 space-y-4">
          {/* Telegram Mobile Center */}
          <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-sky-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200 font-mono">
                  Telegram Bot
                </h2>
              </div>
              <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                telegramStatus?.is_configured
                  ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                  : "bg-amber-500/10 text-amber-400 border-amber-500/20"
              }`}>
                {telegramStatus?.is_configured ? "Connected" : "Setup Required"}
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Receive real-time lead alerts and trigger commands right from your mobile device.
            </p>

            <div className="space-y-1.5">
              <div className="text-[11px] font-mono text-slate-500 flex items-center justify-between">
                <span>Active Commands:</span>
                <span className="text-sky-400">12</span>
              </div>
              <div className="flex flex-wrap gap-1 font-mono text-[10px]">
                {["/scan", "/leads", "/health", "/stats", "/analytics", "/market"].map((cmd) => (
                  <span
                    key={cmd}
                    className="px-1.5 py-0.5 rounded bg-[#131924] border border-[#1e2638] text-sky-300"
                  >
                    {cmd}
                  </span>
                ))}
              </div>
            </div>

            {tgSyncMsg && (
              <div className="p-2 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] flex items-center gap-1.5 font-mono">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{tgSyncMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[#1a202c]">
              <button
                type="button"
                onClick={handleDashboardSyncTg}
                disabled={isSyncingTg}
                className="text-xs text-sky-400 hover:text-sky-300 font-medium flex items-center gap-1 disabled:opacity-50"
              >
                <Terminal className="w-3.5 h-3.5" />
                {isSyncingTg ? "Syncing..." : "Sync Bot Commands"}
              </button>

              <Link
                href="/settings"
                className="text-xs text-slate-400 hover:text-slate-200 flex items-center gap-0.5"
              >
                Settings <ChevronRight className="w-3 h-3" />
              </Link>
            </div>
          </div>

          {/* Daily Market Research */}
          <div className="p-4 rounded-lg bg-[#0e1219] border border-[#1c2331] space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-200 font-mono">
                  Market Niches
                </h2>
              </div>
              <Link
                href="/market"
                className="text-xs text-blue-400 hover:text-blue-300 flex items-center gap-0.5"
              >
                All <ChevronRight className="w-3 h-3" />
              </Link>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Autonomous daily scan uncovering high-demand freelance service opportunities.
            </p>

            {marketRun?.niches && marketRun.niches.length > 0 ? (
              <div className="space-y-2">
                {marketRun.niches.slice(0, 3).map((niche) => (
                  <div 
                    key={niche.id}
                    className="p-3 rounded-md bg-[#131822] border border-[#1e2638] space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-200 leading-snug">
                        {niche.niche_name}
                      </h4>
                      <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                        {niche.overall_score.toFixed(0)}/100
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-400 line-clamp-2">
                      {niche.customer_problem}
                    </p>

                    <div className="flex items-center justify-between pt-1 border-t border-[#1b2230] text-[10px] text-slate-500 font-mono">
                      <span>Est: {niche.starter_price_estimate}</span>
                      <span className="text-slate-400">{niche.learning_difficulty}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded bg-[#131822] text-center text-xs text-slate-500 font-mono">
                Market analysis scheduled daily.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lead Detail Modal */}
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