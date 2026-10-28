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
  ArrowUpDown,
  Target,
  Lightbulb,
  ThumbsUp,
  ThumbsDown,
  Rocket,
  Zap,
  CheckCircle2
} from "lucide-react";
import { api } from "@/lib/api";
import { Lead, UserServiceProfile, PersonalizationInsights } from "@/lib/types";
import { LeadCard } from "@/components/LeadCard";
import { LeadDetailModal } from "@/components/LeadDetailModal";

export default function LeadsFeedPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [services, setServices] = useState<UserServiceProfile[]>([]);
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Phase 3 Personalization Insights
  const [insights, setInsights] = useState<PersonalizationInsights | null>(null);
  const [showTuningPanel, setShowTuningPanel] = useState(false);

  // Filter States
  const [search, setSearch] = useState("");
  const [selectedClass, setSelectedClass] = useState<string>("all");
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [selectedServiceId, setSelectedServiceId] = useState<string>("all");
  const [selectedSubreddit, setSelectedSubreddit] = useState<string>("all");
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedFeedback, setSelectedFeedback] = useState<string>("all");
  const [selectedOutcome, setSelectedOutcome] = useState<string>("all");
  const [selectedPitchType, setSelectedPitchType] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);
  const [sortBy, setSortBy] = useState<"score" | "newest">("score");

  const loadInsights = async () => {
    try {
      const data = await api.getPersonalizationInsights();
      setInsights(data);
    } catch (e) {
      console.warn("Could not load personalization insights:", e);
    }
  };

  const loadLeads = async () => {
    setIsLoading(true);
    try {
      const [leadsData, servicesData] = await Promise.all([
        api.getLeads({
          status: selectedStatus !== "all" ? selectedStatus : undefined,
          priority: selectedPriority !== "all" ? selectedPriority : undefined,
          opportunity_class: selectedClass !== "all" ? selectedClass : undefined,
          user_feedback: selectedFeedback !== "all" ? selectedFeedback : undefined,
          outcome_status: selectedOutcome !== "all" ? selectedOutcome : undefined,
          pitch_type: selectedPitchType !== "all" ? selectedPitchType : undefined,
          source_type: selectedSource !== "all" ? selectedSource : undefined,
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
    loadInsights();
  }, []);

  useEffect(() => {
    loadLeads();
  }, [selectedClass, selectedSource, selectedServiceId, selectedSubreddit, selectedPriority, selectedStatus, selectedFeedback, selectedOutcome, selectedPitchType, minScore]);

  // Support deep-linking to a specific lead from Telegram alerts or external links (?lead=ID or ?lead_id=ID)
  // and handle quick feedback action deep-links (?action=feedback&feedback=relevant)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const targetParam = params.get("lead") || params.get("lead_id");
      const action = params.get("action");
      const feedback = params.get("feedback");

      if (targetParam) {
        const targetId = parseInt(targetParam, 10);
        if (!isNaN(targetId)) {
          if (action === "feedback" && feedback) {
            api.recordLeadFeedback(targetId, feedback).then((updated) => {
              setLeads((prev) => prev.map((l) => (l.id === targetId ? updated : l)));
              setSelectedLead(updated);
              loadInsights();
            }).catch((e) => console.warn("Failed to record deep-linked feedback:", e));
          } else {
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

  const handleQuickFeedback = async (leadId: number, feedback: string) => {
    try {
      const updated = await api.recordLeadFeedback(leadId, feedback);
      setLeads((prev) => prev.map((l) => (l.id === leadId ? updated : l)));
      if (selectedLead?.id === leadId) setSelectedLead(updated);
      loadInsights();
    } catch (e: any) {
      alert("Error recording feedback: " + e.message);
    }
  };

  const handleApplyRecommendation = async (rec: any) => {
    try {
      await api.applyPersonalizationRecommendation({
        recommendation_type: rec.recommendation_type,
        value: rec.value
      });
      alert(`Recommendation applied: ${rec.title}`);
      loadInsights();
      loadLeads();
    } catch (e: any) {
      alert("Failed to apply recommendation: " + e.message);
    }
  };

  const handleResetFilters = () => {
    setSearch("");
    setSelectedClass("all");
    setSelectedSource("all");
    setSelectedPitchType("all");
    setSelectedServiceId("all");
    setSelectedSubreddit("all");
    setSelectedPriority("all");
    setSelectedStatus("all");
    setSelectedFeedback("all");
    setSelectedOutcome("all");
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
            Search, filter, and inspect verified client requests discovered from Reddit, Hacker News, and Job Feeds.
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

      {/* Personalization Tuning Insights Banner (Phase 3) */}
      {insights && insights.total_feedback_count > 0 && (
        <div className="p-4 rounded-xl bg-gradient-to-r from-blue-950/40 via-purple-950/30 to-slate-900 border border-blue-500/20 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-400">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-semibold text-slate-200 flex items-center gap-2">
                  Personalization Active
                  <span className="text-[11px] font-normal px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    {Math.round(insights.relevance_rate * 100)}% Relevance Rate
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {insights.total_feedback_count} leads evaluated ({insights.relevant_count} relevant, {insights.pursued_count} pursued, {insights.not_relevant_count} rejected)
                </div>
              </div>
            </div>

            {insights.recommendations.length > 0 && (
              <button
                onClick={() => setShowTuningPanel(!showTuningPanel)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-500 text-white transition-all shadow-sm"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {showTuningPanel ? "Hide Recommendations" : `View Tuning Recommendations (${insights.recommendations.length})`}
              </button>
            )}
          </div>

          {/* Actionable Recommendations Accordion */}
          {showTuningPanel && insights.recommendations.length > 0 && (
            <div className="pt-3 border-t border-slate-800/80 space-y-2.5">
              <div className="text-xs font-semibold text-slate-300">
                Gradual Tuning Suggestions (1-Click Adoption):
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {insights.recommendations.map((rec) => (
                  <div key={rec.id} className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-100">{rec.title}</div>
                      <button
                        onClick={() => handleApplyRecommendation(rec)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shrink-0 transition-colors"
                      >
                        Adopt 1-Click
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">{rec.description}</p>
                    <div className="text-[10px] text-blue-400/90 font-medium">Impact: {rec.impact}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="p-4 rounded-xl bg-slate-900/70 border border-slate-800 space-y-3">
        {/* Opportunity Class Segmented Tabs */}
        <div className="flex items-center gap-2 p-1 rounded-lg bg-slate-950 border border-slate-800/80 w-full sm:w-fit overflow-x-auto">
          <button
            onClick={() => setSelectedClass("all")}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              selectedClass === "all"
                ? "bg-slate-800 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            All Opportunities
          </button>

          <button
            onClick={() => setSelectedClass("direct")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              selectedClass === "direct"
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 shadow-sm"
                : "text-slate-400 hover:text-emerald-300"
            }`}
          >
            <Target className="w-3.5 h-3.5 text-emerald-400" />
            Direct (Class A)
          </button>

          <button
            onClick={() => setSelectedClass("emerging")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all whitespace-nowrap ${
              selectedClass === "emerging"
                ? "bg-amber-500/20 text-amber-300 border border-amber-500/40 shadow-sm"
                : "text-slate-400 hover:text-amber-300"
            }`}
          >
            <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
            Emerging (Class B)
          </button>
        </div>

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
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
          {/* Source filter (Phase 8) */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Source</label>
            <select
              value={selectedSource}
              onChange={(e) => setSelectedSource(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Sources</option>
              <option value="reddit">Reddit</option>
              <option value="hacker_news">Hacker News</option>
              <option value="job_feed">Job Feeds</option>
            </select>
          </div>

          {/* Strategic Pitch Angle filter (Phase 7) */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Pitch Angle</label>
            <select
              value={selectedPitchType}
              onChange={(e) => setSelectedPitchType(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Pitches</option>
              <option value="fixed_price_mvp">Fixed-Price MVP</option>
              <option value="hourly_troubleshooting">Hourly Spike</option>
              <option value="exploratory_discovery_audit">Discovery Audit</option>
              <option value="monthly_retainer">Monthly Retainer</option>
            </select>
          </div>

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

          {/* User Feedback filter (Phase 3) */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">User Feedback</label>
            <select
              value={selectedFeedback}
              onChange={(e) => setSelectedFeedback(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Feedback</option>
              <option value="unreviewed">Unreviewed</option>
              <option value="relevant">Relevant (👍)</option>
              <option value="not_relevant">Not Relevant (👎)</option>
              <option value="pursued">Pursued (🚀)</option>
            </select>
          </div>

          {/* Granular Outcome filter (Phase 3) */}
          <div>
            <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">Outreach Outcome</label>
            <select
              value={selectedOutcome}
              onChange={(e) => setSelectedOutcome(e.target.value)}
              className="w-full p-2 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
            >
              <option value="all">All Outcomes</option>
              <option value="replied">Replied</option>
              <option value="discussion_started">Discussion Started</option>
              <option value="proposal_requested">Proposal Requested</option>
              <option value="won">Won 🎉</option>
              <option value="lost">Lost</option>
              <option value="closed_no_response">Closed / No response</option>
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

          {/* Status & Min Score Reset */}
          <div className="flex items-end gap-2">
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
              onFeedback={handleQuickFeedback}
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
