"use client";

import { useState, useEffect } from "react";
import { 
  TrendingUp, 
  Sparkles, 
  Layers, 
  Check, 
  Bookmark, 
  ExternalLink, 
  RefreshCw, 
  HelpCircle,
  Briefcase,
  PlusCircle,
  Clock,
  ArrowRight
} from "lucide-react";
import { api } from "@/lib/api";
import { MarketResearchRun, MarketNiche } from "@/lib/types";

export default function MarketResearchPage() {
  const [latestRun, setLatestRun] = useState<MarketResearchRun | null>(null);
  const [runsList, setRunsList] = useState<MarketResearchRun[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [addedNiches, setAddedNiches] = useState<Record<number, boolean>>({});

  const loadData = async (runId?: number) => {
    try {
      const [runs, current] = await Promise.all([
        api.getMarketRuns(),
        api.getLatestMarketResearch()
      ]);
      setRunsList(runs || []);
      setLatestRun(current || null);
      if (current) setSelectedRunId(current.id);
    } catch (err) {
      console.error("Failed to load market research:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRunNow = async () => {
    setIsRefreshing(true);
    try {
      const newRun = await api.triggerMarketResearchNow();
      setLatestRun(newRun);
      setSelectedRunId(newRun.id);
      api.getMarketRuns().then((r) => setRunsList(r || []));
    } catch (err: any) {
      alert("Failed to run market research: " + err.message);
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleToggleSave = async (nicheId: number) => {
    try {
      const updated = await api.toggleSaveNiche(nicheId);
      if (latestRun) {
        const updatedNiches = latestRun.niches.map((n) => (n.id === nicheId ? updated : n));
        setLatestRun({ ...latestRun, niches: updatedNiches });
      }
    } catch (err: any) {
      alert("Error: " + err.message);
    }
  };

  const handleAddToServices = async (nicheId: number) => {
    try {
      await api.addNicheToServices(nicheId);
      setAddedNiches((prev) => ({ ...prev, [nicheId]: true }));
      setTimeout(() => {
        setAddedNiches((prev) => ({ ...prev, [nicheId]: false }));
      }, 4000);
    } catch (err: any) {
      alert("Failed to add niche to services: " + err.message);
    }
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 rounded-2xl bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/40 border border-slate-800 shadow-xl">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 mb-1">
            <TrendingUp className="w-3.5 h-3.5" />
            Independent Daily Opportunity Scanner
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Emerging Freelance Niches & Supply Gaps
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Analyzes public requests across communities independently of your keywords to discover high-demand, underserved freelance opportunities.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {runsList.length > 1 && (
            <select
              value={selectedRunId || ""}
              onChange={(e) => {
                const id = parseInt(e.target.value);
                setSelectedRunId(id);
                const found = runsList.find((r) => r.id === id);
                if (found) setLatestRun(found);
              }}
              className="p-2 rounded-xl bg-slate-800 border border-slate-700 text-xs text-slate-200 focus:outline-none"
            >
              {runsList.map((r) => (
                <option key={r.id} value={r.id}>
                  Report: {new Date(r.run_date).toLocaleDateString()} ({r.niches_discovered} niches)
                </option>
              ))}
            </select>
          )}

          <button
            onClick={handleRunNow}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-md shadow-brand-600/20 transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            {isRefreshing ? "Analyzing Market..." : "Run Research Now"}
          </button>
        </div>
      </div>

      {/* Run Summary Bar */}
      {latestRun && (
        <div className="flex items-center justify-between flex-wrap gap-4 px-5 py-3 rounded-xl bg-slate-900/60 border border-slate-800 text-xs">
          <div className="flex items-center gap-4 text-slate-400">
            <span>
              Report Date: <strong className="text-slate-200">{new Date(latestRun.run_date).toLocaleString()}</strong>
            </span>
            <span>
              Posts Sampled: <strong className="text-slate-200">{latestRun.posts_analyzed}</strong>
            </span>
            <span>
              Ranked Niches: <strong className="text-slate-200">{latestRun.niches_discovered}</strong>
            </span>
          </div>

          <div className="text-[11px] text-slate-400 flex items-center gap-1">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            Independent market scoring active
          </div>
        </div>
      )}

      {/* Ranked Niches Cards List */}
      {isLoading ? (
        <div className="p-16 text-center text-slate-500 text-sm">
          Loading market research data...
        </div>
      ) : !latestRun || latestRun.niches.length === 0 ? (
        <div className="p-16 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
          <TrendingUp className="w-8 h-8 text-slate-600 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-300">No market research reports generated yet</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Click "Run Research Now" to evaluate cross-community Reddit demand and discover underserved opportunities.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          {latestRun.niches.map((niche, index) => {
            const isAdded = addedNiches[niche.id];

            return (
              <div
                key={niche.id}
                className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800/90 hover:border-slate-700/80 transition-all space-y-5 shadow-sm"
              >
                {/* Header: Rank, Niche Name, Target Customer, Overall Score */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold px-2 py-0.5 rounded bg-brand-500/20 text-brand-300 border border-brand-500/30">
                        Rank #{index + 1}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                        Target: {niche.target_customer}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                        Confidence: {niche.confidence_level}
                      </span>
                    </div>

                    <h3 className="text-base sm:text-lg font-bold text-slate-100">
                      {niche.niche_name}
                    </h3>
                  </div>

                  {/* Niche Score Badge */}
                  <div className="flex items-center gap-3">
                    <div className="text-right">
                      <div className="text-xs text-slate-400">Opportunity Score</div>
                      <div className="text-2xl font-black text-brand-400">
                        {niche.overall_score.toFixed(0)}
                        <span className="text-xs text-slate-500 font-normal">/100</span>
                      </div>
                    </div>

                    <button
                      onClick={() => handleToggleSave(niche.id)}
                      className={`p-2 rounded-lg border transition-colors ${
                        niche.is_saved
                          ? "bg-amber-500/20 text-amber-400 border-amber-500/30"
                          : "bg-slate-800/80 text-slate-400 border-slate-700 hover:text-slate-200"
                      }`}
                      title={niche.is_saved ? "Saved niche" : "Save niche"}
                    >
                      <Bookmark className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Problem & Opportunity Rationale */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                    <span className="font-semibold text-slate-200">The Customer Problem:</span>
                    <p className="text-slate-400 leading-relaxed">{niche.customer_problem}</p>
                  </div>

                  <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 space-y-1">
                    <span className="font-semibold text-slate-200">Why the Opportunity Exists:</span>
                    <p className="text-slate-400 leading-relaxed">{niche.opportunity_rationale}</p>
                  </div>
                </div>

                {/* Score Signals 5-Bar Breakdown */}
                <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-2">
                  <span className="text-[11px] font-semibold text-slate-300">Factor Scoring Breakdown:</span>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px]">
                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Demand (30%)</span>
                        <span className="text-slate-200 font-semibold">{niche.demand_score.toFixed(0)}</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                        <div className="bg-brand-500 h-full" style={{ width: `${niche.demand_score}%` }}></div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Supply Gap (25%)</span>
                        <span className="text-slate-200 font-semibold">{niche.supply_score.toFixed(0)}</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                        <div className="bg-indigo-500 h-full" style={{ width: `${niche.supply_score}%` }}></div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Pay Intent (20%)</span>
                        <span className="text-slate-200 font-semibold">{niche.willingness_to_pay_score.toFixed(0)}</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                        <div className="bg-emerald-500 h-full" style={{ width: `${niche.willingness_to_pay_score}%` }}></div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Beginner Fit (15%)</span>
                        <span className="text-slate-200 font-semibold">{niche.feasibility_score.toFixed(0)}</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                        <div className="bg-amber-500 h-full" style={{ width: `${niche.feasibility_score}%` }}></div>
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between text-slate-400 mb-0.5">
                        <span>Repeatability (10%)</span>
                        <span className="text-slate-200 font-semibold">{niche.repeatability_score.toFixed(0)}</span>
                      </div>
                      <div className="w-full bg-slate-800 h-1 rounded-full overflow-hidden">
                        <div className="bg-rose-500 h-full" style={{ width: `${niche.repeatability_score}%` }}></div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Package & Validation Steps */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-300">Suggested Service Package:</span>
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {niche.starter_price_estimate}
                      </span>
                    </div>
                    <p className="text-slate-400 p-3 rounded-lg bg-slate-950/60 border border-slate-800 leading-relaxed">
                      {niche.suggested_package}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <span className="font-semibold text-slate-300">Recommended Market Validation Steps:</span>
                    <ul className="space-y-1 text-slate-400 p-3 rounded-lg bg-slate-950/60 border border-slate-800 list-disc list-inside">
                      {niche.validation_steps.map((step, idx) => (
                        <li key={idx} className="leading-relaxed">{step}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Action Row: Add to My Services */}
                <div className="pt-3 border-t border-slate-800 flex items-center justify-between flex-wrap gap-3">
                  <div className="text-xs text-slate-500 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5" />
                    <span>Learning Difficulty: <strong className="text-slate-300">{niche.learning_difficulty}</strong></span>
                  </div>

                  <button
                    onClick={() => handleAddToServices(niche.id)}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all shadow-sm ${
                      isAdded
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                    }`}
                  >
                    {isAdded ? <Check className="w-3.5 h-3.5" /> : <PlusCircle className="w-3.5 h-3.5 text-brand-400" />}
                    {isAdded ? "Added to Draft Services!" : "Add Niche to Service Research List"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
