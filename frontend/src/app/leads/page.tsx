"use client";

import { useState, useEffect } from "react";
import { 
  Sparkles, 
  Search, 
  Filter, 
  Flame, 
  RotateCcw,
  SlidersHorizontal,
  ChevronDown,
  Layers,
  ArrowUpDown
} from "lucide-react";
import { api } from "@/lib/api";
import { Lead, UserServiceProfile } from "@/lib/types";
import { LeadCard } from "@/components/LeadCard";
import { LeadDetailModal } from "@/components/LeadDetailModal";

export default function LeadsFeedPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [services, setServices] = useState<UserServiceProfile[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Filter States
  const [search, setSearch] = useState("");
  const [selectedServiceId, setSelectedServiceId] = useState<string>("all");
  const [selectedSubreddit, setSelectedSubreddit] = useState<string>("all");
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);
  const [sortBy, setSortBy] = useState<"score" | "newest">("score");

  const loadLeads = async () => {
    setIsLoading(true);
    try {
      const [leadsData, servicesData] = await Promise.all([
        api.getLeads({
          status: selectedStatus !== "all" ? selectedStatus : undefined,
          priority: selectedPriority !== "all" ? selectedPriority : undefined,
          service_id: selectedServiceId !== "all" ? parseInt(selectedServiceId) : undefined,
          subreddit: selectedSubreddit !== "all" ? selectedSubreddit : undefined,
          min_score: minScore > 0 ? minScore : undefined,
          search: search.trim() ? search.trim() : undefined,
          limit: 100
        }),
        api.getServiceProfiles()
      ]);
      setLeads(leadsData || []);
      setServices(servicesData || []);
    } catch (err) {
      console.error("Failed to load leads:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadLeads();
  }, [selectedServiceId, selectedSubreddit, selectedPriority, selectedStatus, minScore]);

  // Support deep-linking to a specific lead from Telegram alerts or external links (?lead=ID or ?lead_id=ID)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const targetParam = params.get("lead") || params.get("lead_id");
      if (targetParam) {
        const targetId = parseInt(targetParam, 10);
        if (!isNaN(targetId)) {
          const found = leads.find((l) => l.id === targetId);
          if (found) {
            setSelectedLead(found);
          } else if (!isLoading) {
            api.getLead(targetId).then((lead) => {
              if (lead) setSelectedLead(lead);
            }).catch((e) => console.warn("Failed to load deep-linked lead:", e));
          }
        }
      }
    }
  }, [leads, isLoading]);

  // Extract unique subreddits from leads
  const subreddits = Array.from(new Set(leads.map((l) => l.post.subreddit))).filter(Boolean);

  // Sorting
  const sortedLeads = [...leads].sort((a, b) => {
    if (sortBy === "score") {
      return b.total_score - a.total_score;
    } else {
      return new Date(b.post.post_created_at).getTime() - new Date(a.post.post_created_at).getTime();
    }
  });

  const handleStatusChange = async (leadId: number, newStatus: string) => {
    try {
      const updated = await api.updateLeadStatus(leadId, newStatus);
      setLeads((prev) => prev.map((l) => (l.id === leadId ? updated : l)));
      if (selectedLead?.id === leadId) setSelectedLead(updated);
    } catch (e: any) {
      alert("Error updating status: " + e.message);
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setSelectedServiceId("all");
    setSelectedSubreddit("all");
    setSelectedPriority("all");
    setSelectedStatus("all");
    setMinScore(0);
    setSortBy("score");
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
            Qualified Leads Feed
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Search, filter, and inspect verified client requests discovered from Reddit.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Sort toggle */}
          <button
            onClick={() => setSortBy(sortBy === "score" ? "newest" : "score")}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 border border-slate-800 text-slate-200 hover:bg-slate-800 transition-colors"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-brand-400" />
            Sort: {sortBy === "score" ? "Highest Score" : "Newest Post"}
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
        {/* Search bar */}
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search keywords in title or post body (e.g. 'n8n', 'landing page', 'fix bug')..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && loadLeads()}
            className="w-full pl-9 pr-4 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-brand-500"
          />
        </div>

        {/* Dropdown Filters Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {/* Service filter */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Service Match</label>
            <select
              value={selectedServiceId}
              onChange={(e) => setSelectedServiceId(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Services</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>{s.service_name}</option>
              ))}
            </select>
          </div>

          {/* Subreddit filter */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Subreddit</label>
            <select
              value={selectedSubreddit}
              onChange={(e) => setSelectedSubreddit(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Communities</option>
              {subreddits.map((sub) => (
                <option key={sub} value={sub}>r/{sub}</option>
              ))}
            </select>
          </div>

          {/* Priority filter */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Priority</label>
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Priorities</option>
              <option value="high">High Priority (≥ 70)</option>
              <option value="medium">Medium Priority (50-69)</option>
              <option value="low">Low Priority (&lt; 50)</option>
            </select>
          </div>

          {/* Status filter */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Pipeline Status</label>
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">Active (Exclude Dismissed)</option>
              <option value="new">New</option>
              <option value="saved">Saved</option>
              <option value="contacted">Contacted</option>
              <option value="responded">Responded</option>
              <option value="converted">Converted</option>
              <option value="dismissed">Dismissed</option>
            </select>
          </div>

          {/* Min Score & Reset */}
          <div className="flex items-end gap-2 col-span-2 sm:col-span-1">
            <div className="flex-1">
              <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                Min Score ({minScore})
              </label>
              <input
                type="range"
                min="0"
                max="90"
                step="5"
                value={minScore}
                onChange={(e) => setMinScore(parseInt(e.target.value))}
                className="w-full h-2 bg-slate-950 rounded-lg appearance-none cursor-pointer accent-brand-500"
              />
            </div>
            <button
              onClick={handleResetFilters}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 transition-colors"
              title="Reset all filters"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Leads Result Feed */}
      {isLoading ? (
        <div className="p-16 text-center text-slate-500 text-sm">
          Loading filtered leads...
        </div>
      ) : sortedLeads.length === 0 ? (
        <div className="p-16 rounded-2xl bg-slate-900/40 border border-slate-800 text-center space-y-3">
          <Filter className="w-8 h-8 text-slate-600 mx-auto" />
          <h3 className="text-sm font-semibold text-slate-300">No leads match your active filters</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            Try loosening score filters, selecting "All Communities", or clicking Reset Filters.
          </p>
          <button
            onClick={handleResetFilters}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-brand-600 text-white"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedLeads.map((lead) => (
            <LeadCard
              key={lead.id}
              lead={lead}
              onSelect={(l) => setSelectedLead(l)}
              onStatusChange={handleStatusChange}
            />
          ))}
        </div>
      )}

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
