"use client";

import { useState, useEffect } from "react";
import { Lead } from "@/lib/types";
import { api } from "@/lib/api";
import { 
  X, 
  ExternalLink, 
  Copy, 
  Check, 
  Sparkles, 
  Clock, 
  Send, 
  Edit3, 
  Save, 
  RotateCw,
  AlertCircle,
  HelpCircle,
  CheckCircle2,
  DollarSign,
  ChevronRight,
  FileText,
  MessageSquare,
  Cpu,
  Target,
  Lightbulb,
  ThumbsUp,
  ThumbsDown,
  Rocket,
  Compass,
  ShieldAlert,
  Briefcase,
  Code,
  Layers
} from "lucide-react";

interface LeadDetailModalProps {
  lead: Lead | null;
  onClose: () => void;
  onLeadUpdated: (updated: Lead) => void;
}

export function LeadDetailModal({ lead, onClose, onLeadUpdated }: LeadDetailModalProps) {
  if (!lead) return null;

  const [activeTab, setActiveTab] = useState<"dm" | "proposal" | "approach" | "notes">("dm");
  const [copied, setCopied] = useState(false);
  const [copiedFirstStep, setCopiedFirstStep] = useState(false);
  const [isEditingDM, setIsEditingDM] = useState(false);
  const [editedDMText, setEditedDMText] = useState("");
  const [notesText, setNotesText] = useState(lead.notes || "");
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  // Phase 7 Strategic Client Approach & Intelligence
  const approach = lead.client_approach || lead.score_explanation?.client_approach;
  const pitchType = lead.approach_pitch_type || approach?.pitch_type || "fixed_price_mvp";
  const extractedProblem = lead.extracted_problem || approach?.extracted_problem;
  const potentialSolution = lead.potential_solution || approach?.potential_solution;
  const technologies = (lead.technologies_involved && lead.technologies_involved.length > 0)
    ? lead.technologies_involved
    : (approach?.technologies_involved || []);

  const firstStepOffer = approach?.first_step_offer || approach?.low_risk_first_step;
  const rationaleText = approach?.rationale || approach?.tactical_rationale;
  const warningsList = approach?.pitfalls_to_watch || approach?.scope_creep_warnings || [];

  const handleCopyFirstStep = () => {
    if (!firstStepOffer) return;
    navigator.clipboard.writeText(firstStepOffer);
    setCopiedFirstStep(true);
    setTimeout(() => setCopiedFirstStep(false), 2000);
  };

  // Phase 3 User feedback and granular outcome states
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);
  const [showRejectReasonModal, setShowRejectReasonModal] = useState(false);
  const [selectedRejectReason, setSelectedRejectReason] = useState(lead.feedback_reason || "wrong_tech");
  const [rejectNotes, setRejectNotes] = useState(lead.feedback_notes || "");
  const [isSubmittingOutcome, setIsSubmittingOutcome] = useState(false);
  
  // AI regeneration state
  const [customPrompt, setCustomPrompt] = useState("");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const latestMsg = lead.generated_messages?.[0];
  const currentDM = latestMsg?.user_edited_dm || latestMsg?.reddit_dm_draft || "";

  useEffect(() => {
    setEditedDMText(currentDM);
    setNotesText(lead.notes || "");
    setSelectedRejectReason(lead.feedback_reason || "wrong_tech");
    setRejectNotes(lead.feedback_notes || "");
    setIsEditingDM(false);
    setShowRejectReasonModal(false);
  }, [lead]);

  const handleFeedback = async (feedback: string, reason?: string, notes?: string) => {
    setIsSubmittingFeedback(true);
    try {
      const updated = await api.recordLeadFeedback(lead.id, feedback, reason, notes);
      onLeadUpdated(updated);
      setShowRejectReasonModal(false);
    } catch (err: any) {
      alert("Failed to record feedback: " + err.message);
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  const handleOutcomeChange = async (outcomeStatus: string) => {
    setIsSubmittingOutcome(true);
    try {
      const updated = await api.updateLeadOutcome(lead.id, outcomeStatus);
      onLeadUpdated(updated);
    } catch (err: any) {
      alert("Failed to update outcome: " + err.message);
    } finally {
      setIsSubmittingOutcome(false);
    }
  };

  const handleCopyDM = () => {
    navigator.clipboard.writeText(isEditingDM ? editedDMText : currentDM);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveDM = async () => {
    if (!latestMsg) return;
    try {
      const updatedMsg = await api.editGeneratedDM(lead.id, latestMsg.id, editedDMText);
      // Update local lead state
      const updatedMessages = [updatedMsg, ...(lead.generated_messages.slice(1))];
      const updatedLead = { ...lead, generated_messages: updatedMessages };
      onLeadUpdated(updatedLead);
      setIsEditingDM(false);
    } catch (err: any) {
      alert("Failed to save edited draft: " + err.message);
    }
  };

  const handleSaveNotes = async () => {
    setIsSavingNotes(true);
    try {
      const updated = await api.updateLeadNotes(lead.id, notesText);
      onLeadUpdated(updated);
    } catch (err: any) {
      alert("Failed to save notes: " + err.message);
    } finally {
      setIsSavingNotes(false);
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    try {
      const updated = await api.updateLeadStatus(lead.id, newStatus);
      onLeadUpdated(updated);
    } catch (err: any) {
      alert("Failed to update status: " + err.message);
    }
  };

  const handleRegenerate = async () => {
    setIsRegenerating(true);
    setRegenError(null);
    try {
      const newMsg = await api.regenerateProposal(lead.id, customPrompt);
      const updatedMessages = [newMsg, ...(lead.generated_messages || [])];
      const updatedLead = { ...lead, generated_messages: updatedMessages };
      onLeadUpdated(updatedLead);
      setEditedDMText(newMsg.reddit_dm_draft);
      setCustomPrompt("");
    } catch (err: any) {
      setRegenError(err.message || "Failed to regenerate proposal");
    } finally {
      setIsRegenerating(false);
    }
  };

  const breakdown = lead.score_explanation?.breakdown || {
    buying_intent: { score: lead.buying_intent_score, max: 30 },
    service_match: { score: lead.service_match_score, max: 25 },
    recency: { score: lead.recency_score, max: 15 },
    problem_specificity: { score: lead.specificity_score, max: 10 },
    payment_evidence: { score: lead.payment_evidence_score, max: 10 },
    feasibility: { score: lead.feasibility_score, max: 10 }
  };

  const statuses = [
    { key: "new", label: "New" },
    { key: "saved", label: "Saved" },
    { key: "contacted", label: "Contacted" },
    { key: "responded", label: "Responded" },
    { key: "converted", label: "Converted 🎉" },
    { key: "dismissed", label: "Dismissed" }
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm animate-fadeIn">
      <div 
        className="glass-panel w-full max-w-4xl max-h-[92vh] rounded-2xl bg-slate-900 border border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center gap-2.5 flex-wrap">
            {lead.opportunity_class === "emerging" ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                Class B: Emerging Opportunity
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <Target className="w-3.5 h-3.5 text-emerald-400" />
                Class A: Direct Opportunity
              </span>
            )}

            {/* Dynamic Source & Community Badge */}
            {(lead.source_type === "hacker_news" || lead.post.source_type === "hacker_news") ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <span className="font-bold text-[10px] bg-amber-500/25 px-1 py-0.2 rounded text-amber-300 leading-none">HN</span>
                {lead.post.subreddit}
              </span>
            ) : (lead.source_type === "job_feed" || lead.post.source_type === "job_feed") ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-md bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
                <Briefcase className="w-3.5 h-3.5 text-cyan-400" />
                {lead.post.subreddit}
              </span>
            ) : (
              <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-reddit-orange/10 text-reddit-orange border border-reddit-orange/20">
                r/{lead.post.subreddit}
              </span>
            )}
            <span className="text-xs text-slate-400">
              {(lead.source_type === "hacker_news" || lead.post.source_type === "hacker_news" || lead.source_type === "job_feed" || lead.post.source_type === "job_feed")
                ? (lead.post.author ? `@${lead.post.author}` : "anonymous")
                : `u/${lead.post.author || "anonymous"}`}
            </span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Score: {lead.total_score}/100
            </span>

            {/* Strategic Pitch Angle Badge */}
            {pitchType && (
              <span className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full border ${
                pitchType === "hourly_troubleshooting"
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  : pitchType === "exploratory_discovery_audit"
                  ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                  : pitchType === "monthly_retainer"
                  ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              }`}>
                <Briefcase className="w-3.5 h-3.5" />
                {pitchType === "fixed_price_mvp"
                  ? "Fixed-Price MVP"
                  : pitchType === "hourly_troubleshooting"
                  ? "Hourly Spike"
                  : pitchType === "exploratory_discovery_audit"
                  ? "Discovery Audit"
                  : pitchType === "monthly_retainer"
                  ? "Monthly Retainer"
                  : pitchType.replace(/_/g, " ")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href={lead.post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              <ExternalLink className={`w-3.5 h-3.5 ${
                (lead.source_type === "hacker_news" || lead.post.source_type === "hacker_news")
                  ? "text-amber-400"
                  : (lead.source_type === "job_feed" || lead.post.source_type === "job_feed")
                  ? "text-cyan-400"
                  : "text-reddit-orange"
              }`} />
              {(lead.source_type === "hacker_news" || lead.post.source_type === "hacker_news")
                ? "Open Hacker News Post"
                : (lead.source_type === "job_feed" || lead.post.source_type === "job_feed")
                ? "Open Job Listing"
                : "Open Reddit Post"}
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Status Pipeline Progress Bar */}
        <div className="px-5 py-2.5 bg-slate-950/40 border-b border-slate-800/80 flex items-center justify-between gap-1 overflow-x-auto">
          <div className="text-xs font-medium text-slate-400 shrink-0 mr-2">Pipeline Status:</div>
          <div className="flex items-center gap-1.5 shrink-0">
            {statuses.map((s) => (
              <button
                key={s.key}
                onClick={() => handleStatusChange(s.key)}
                className={`px-3 py-1 text-xs font-medium rounded-lg transition-all ${
                  lead.status === s.key
                    ? "bg-brand-600 text-white shadow-sm font-semibold"
                    : "bg-slate-800/60 text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* User Relevance Feedback & Granular Outcome Bar (Phase 3 Personalization) */}
        <div className="px-5 py-2.5 bg-slate-900/90 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-300">Relevance Feedback:</span>
            
            {/* Relevant */}
            <button
              onClick={() => handleFeedback("relevant")}
              disabled={isSubmittingFeedback}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                lead.user_feedback === "relevant"
                  ? "bg-emerald-500/25 text-emerald-300 border border-emerald-500/50 shadow-sm"
                  : "bg-slate-800/80 hover:bg-emerald-500/10 text-slate-300 hover:text-emerald-300 border border-slate-700/60"
              }`}
              title="Mark lead as a relevant, qualified opportunity"
            >
              <ThumbsUp className="w-3.5 h-3.5 text-emerald-400" />
              Relevant
            </button>

            {/* Not Relevant */}
            <button
              onClick={() => setShowRejectReasonModal(true)}
              disabled={isSubmittingFeedback}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                lead.user_feedback === "not_relevant"
                  ? "bg-rose-500/25 text-rose-300 border border-rose-500/50 shadow-sm"
                  : "bg-slate-800/80 hover:bg-rose-500/10 text-slate-300 hover:text-rose-300 border border-slate-700/60"
              }`}
              title="Mark lead as not relevant and specify reason for profile tuning"
            >
              <ThumbsDown className="w-3.5 h-3.5 text-rose-400" />
              Not Relevant
              {lead.feedback_reason && <span className="text-[10px] text-rose-400/90">({lead.feedback_reason.replace(/_/g, " ")})</span>}
            </button>

            {/* Pursued */}
            <button
              onClick={() => handleFeedback("pursued")}
              disabled={isSubmittingFeedback}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-all ${
                lead.user_feedback === "pursued"
                  ? "bg-blue-500/25 text-blue-300 border border-blue-500/50 shadow-sm"
                  : "bg-slate-800/80 hover:bg-blue-500/10 text-slate-300 hover:text-blue-300 border border-slate-700/60"
              }`}
              title="Mark lead as pursued (contacted or actively working on proposal)"
            >
              <Rocket className="w-3.5 h-3.5 text-blue-400" />
              Pursued
            </button>
          </div>

          {/* Granular Outcome Selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-slate-400">Outcome:</span>
            <select
              value={lead.outcome_status || ""}
              onChange={(e) => e.target.value && handleOutcomeChange(e.target.value)}
              disabled={isSubmittingOutcome}
              className="bg-slate-800 border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-1 focus:ring-1 focus:ring-blue-500 outline-none"
            >
              <option value="">No outcome yet</option>
              <option value="replied">Replied</option>
              <option value="discussion_started">Discussion started</option>
              <option value="proposal_requested">Proposal requested</option>
              <option value="won">Won 🎉</option>
              <option value="lost">Lost</option>
              <option value="closed_no_response">Closed / No response</option>
            </select>
          </div>
        </div>

        {/* Modal Body: Split view (Left: Post & Evidence, Right: Outreach & AI) */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (5 Cols): Post text, Evidence, Score */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 leading-snug mb-2">
                {lead.post.title}
              </h2>

              {/* Status & Dimension Pills */}
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  lead.budget_status === "explicit"
                    ? "bg-emerald-500/10 text-emerald-300 border-emerald-500/30"
                    : lead.budget_status === "unpaid"
                    ? "bg-rose-500/10 text-rose-300 border-rose-500/30"
                    : "bg-slate-800 text-slate-300 border-slate-700/60"
                }`}>
                  Budget: {lead.budget_status === "explicit" ? "Stated in post" : lead.budget_status === "unpaid" ? "Unpaid / Equity" : "Unstated (Discovery Required)"}
                </span>

                <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                  lead.deadline_status === "explicit"
                    ? "bg-blue-500/10 text-blue-300 border-blue-500/30"
                    : "bg-slate-800 text-slate-400 border-slate-700/60"
                }`}>
                  Timeline: {lead.deadline_status === "explicit" ? "Explicit deadline stated" : "Unstated"}
                </span>
              </div>

              {/* Class B Hypothesis Rationale Banner */}
              {lead.opportunity_class === "emerging" && lead.score_explanation?.opportunity_rationale && (
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200 leading-relaxed mb-3 flex items-start gap-2.5">
                  <Lightbulb className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-amber-300 mb-0.5">Emerging Problem Signal (Hypothesis)</div>
                    <p className="text-amber-200/90">{lead.score_explanation.opportunity_rationale}</p>
                  </div>
                </div>
              )}

              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-300 whitespace-pre-wrap leading-relaxed max-h-56 overflow-y-auto">
                {lead.post.body || <span className="text-slate-500 italic">No post body text provided.</span>}
              </div>
            </div>

            {/* Phase 7 Synthesized Lead Intelligence: Problem, Solution, Tech */}
            {(extractedProblem || potentialSolution || technologies.length > 0) && (
              <div className="p-4 rounded-xl bg-slate-950/60 border border-brand-500/30 space-y-3">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-brand-300">
                  <Compass className="w-4 h-4 text-brand-400" />
                  <span>Lead Intelligence Synthesis</span>
                </div>

                {extractedProblem && (
                  <div className="text-xs space-y-1">
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Extracted Business Problem
                    </div>
                    <p className="text-slate-200 leading-relaxed bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      {extractedProblem}
                    </p>
                  </div>
                )}

                {potentialSolution && (
                  <div className="text-xs space-y-1">
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Suggested Architectural Solution
                    </div>
                    <p className="text-emerald-300/95 leading-relaxed bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-500/20">
                      {potentialSolution}
                    </p>
                  </div>
                )}

                {technologies.length > 0 && (
                  <div className="text-xs space-y-1">
                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">
                      Technologies Involved
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {technologies.map((tech, idx) => (
                        <span
                          key={idx}
                          className="px-2 py-0.5 rounded-md text-[11px] font-mono font-medium bg-slate-800 text-slate-300 border border-slate-700/80"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Explainable Scoring Breakdown */}
            <div className="p-4 rounded-xl bg-slate-950/50 border border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                <span>Score Breakdown</span>
                <span className="text-brand-400">{lead.total_score} / 100</span>
              </div>

              {/* Individual Score Bars */}
              <div className="space-y-2 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                    <span>Buying Intent</span>
                    <span className="text-slate-300 font-medium">{breakdown.buying_intent.score} / {breakdown.buying_intent.max}</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-rose-500 h-full rounded-full transition-all" 
                      style={{ width: `${(breakdown.buying_intent.score / breakdown.buying_intent.max) * 100}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                    <span>Service Match</span>
                    <span className="text-slate-300 font-medium">{breakdown.service_match.score} / {breakdown.service_match.max}</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-brand-500 h-full rounded-full transition-all" 
                      style={{ width: `${(breakdown.service_match.score / breakdown.service_match.max) * 100}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                    <span>Recency</span>
                    <span className="text-slate-300 font-medium">{breakdown.recency.score} / {breakdown.recency.max}</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-emerald-500 h-full rounded-full transition-all" 
                      style={{ width: `${(breakdown.recency.score / breakdown.recency.max) * 100}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] text-slate-400 mb-0.5">
                    <span>Payment / Budget Evidence</span>
                    <span className="text-slate-300 font-medium">{breakdown.payment_evidence.score} / {breakdown.payment_evidence.max}</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div 
                      className="bg-amber-500 h-full rounded-full transition-all" 
                      style={{ width: `${(breakdown.payment_evidence.score / breakdown.payment_evidence.max) * 100}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Structured Evidence Dimensions: Positive, Negative, Unknown */}
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                <span className="text-[11px] font-semibold text-slate-300">Evidence Dimensions:</span>

                {/* Positive Evidence */}
                {((lead.score_explanation?.evidence_dimensions?.positive && lead.score_explanation.evidence_dimensions.positive.length > 0) ||
                  (lead.score_explanation?.evidence_quotes && lead.score_explanation.evidence_quotes.length > 0)) && (
                  <div className="p-2 rounded-lg bg-emerald-950/20 border border-emerald-500/20 text-[11px]">
                    <div className="font-semibold text-emerald-400 mb-1 flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      Positive Signals
                    </div>
                    <ul className="space-y-0.5 text-emerald-300/90 list-disc list-inside">
                      {(lead.score_explanation?.evidence_dimensions?.positive || lead.score_explanation.evidence_quotes).map((q, idx) => (
                        <li key={idx} className="leading-snug">{q}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Negative Evidence / Disqualifiers */}
                {lead.score_explanation?.evidence_dimensions?.negative && lead.score_explanation.evidence_dimensions.negative.length > 0 && (
                  <div className="p-2 rounded-lg bg-rose-950/20 border border-rose-500/20 text-[11px]">
                    <div className="font-semibold text-rose-400 mb-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Disqualifiers / Negative Evidence
                    </div>
                    <ul className="space-y-0.5 text-rose-300/90 list-disc list-inside">
                      {lead.score_explanation.evidence_dimensions.negative.map((item, idx) => (
                        <li key={idx} className="leading-snug">{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Unknown / Unstated Information */}
                {lead.score_explanation?.evidence_dimensions?.unknown && lead.score_explanation.evidence_dimensions.unknown.length > 0 && (
                  <div className="p-2 rounded-lg bg-slate-900/80 border border-slate-700/60 text-[11px]">
                    <div className="font-semibold text-amber-300 mb-1 flex items-center gap-1">
                      <HelpCircle className="w-3 h-3" />
                      Unknown / Unstated Information
                    </div>
                    <ul className="space-y-0.5 text-slate-300 list-disc list-inside">
                      {lead.score_explanation.evidence_dimensions.unknown.map((u, idx) => (
                        <li key={idx} className="leading-snug">{u}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Uncertainties / Risks */}
                {lead.score_explanation?.uncertainties && lead.score_explanation.uncertainties.length > 0 && (
                  <div className="p-2 rounded-lg bg-amber-950/20 border border-amber-500/20 text-[11px]">
                    <div className="font-semibold text-amber-400 mb-1 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      Uncertainties / Discovery Questions
                    </div>
                    <ul className="space-y-0.5 text-amber-300/90 list-disc list-inside">
                      {lead.score_explanation.uncertainties.map((u, idx) => (
                        <li key={idx} className="leading-snug">{u}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>

            {/* TypeSafe AI Jev Decision Card */}
            {lead.score_explanation?.jev_decision && (
              <div className="p-4 rounded-xl bg-violet-950/20 border border-violet-500/30 space-y-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-200">
                  <div className="flex items-center gap-1.5 text-violet-400">
                    <Cpu className="w-4 h-4" />
                    <span>TypeSafe AI Jev Decision</span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 font-mono">
                    {lead.score_explanation.jev_decision.model || "jev-latest"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Hiring Probability (Noul)</div>
                    <div className="text-sm font-bold text-emerald-400 mt-0.5">
                      {Math.round((lead.score_explanation.jev_decision.hiring_probability || 0) * 100)}%
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Conf: {Math.round((lead.score_explanation.jev_decision.confidence || 0.9) * 100)}%
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Subreddit Context (Choice)</div>
                    <div className="text-xs font-semibold text-slate-200 capitalize mt-0.5 truncate">
                      {(lead.score_explanation.jev_decision.subreddit_suitability || "hiring_market").replace(/_/g, " ")}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {lead.score_explanation.jev_decision.latency_ms || 14}ms latency
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Client Urgency (Choice)</div>
                    <div className={`text-xs font-semibold capitalize mt-0.5 ${
                      lead.score_explanation.jev_decision.urgency === "immediate"
                        ? "text-rose-400"
                        : "text-amber-400"
                    }`}>
                      {lead.score_explanation.jev_decision.urgency || "standard"}
                    </div>
                    <div className="text-[10px] text-slate-500">Non-Autoregressive</div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800">
                    <div className="text-[10px] text-slate-400 font-medium">Decision Source</div>
                    <div className="text-xs font-semibold text-slate-300 mt-0.5">
                      {lead.score_explanation.jev_decision.is_live ? "Live TypeSafe API" : "Calibrated Classifier"}
                    </div>
                    <div className="text-[10px] text-slate-500">Schema-constrained</div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right Column (7 Cols): Tabs for DM Draft, Proposal, Notes, Regeneration */}
          <div className="lg:col-span-7 flex flex-col space-y-4">
            {/* Tab switchers */}
            <div className="flex items-center gap-2 border-b border-slate-800 pb-2">
              <button
                onClick={() => setActiveTab("dm")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "dm"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                <MessageSquare className="w-3.5 h-3.5" />
                Direct Outreach Draft
              </button>

              <button
                onClick={() => setActiveTab("proposal")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "proposal"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                Detailed Proposal
              </button>

              <button
                onClick={() => setActiveTab("approach")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "approach"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                <Compass className="w-3.5 h-3.5" />
                Strategic Approach
              </button>

              <button
                onClick={() => setActiveTab("notes")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  activeTab === "notes"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                Private Notes
              </button>
            </div>

            {/* TAB CONTENT: DIRECT OUTREACH DRAFT */}
            {activeTab === "dm" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <span>Generated outreach message ready to send</span>
                    {latestMsg?.model_used && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {latestMsg.model_used.split("/").pop()}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {isEditingDM ? (
                      <button
                        onClick={handleSaveDM}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-sm"
                      >
                        <Save className="w-3.5 h-3.5" />
                        Save Draft
                      </button>
                    ) : (
                      <button
                        onClick={() => setIsEditingDM(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        Edit Draft
                      </button>
                    )}

                    <button
                      onClick={handleCopyDM}
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                        copied
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-brand-600 hover:bg-brand-500 text-white shadow-sm"
                      }`}
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      {copied ? "Copied to Clipboard!" : "Copy DM Draft"}
                    </button>
                  </div>
                </div>

                {isEditingDM ? (
                  <textarea
                    value={editedDMText}
                    onChange={(e) => setEditedDMText(e.target.value)}
                    rows={6}
                    className="w-full p-3.5 rounded-xl bg-slate-950 border border-brand-500/50 text-sm text-slate-200 focus:outline-none focus:ring-1 focus:ring-brand-500 leading-relaxed font-sans"
                  />
                ) : (
                  <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-sm text-slate-200 leading-relaxed whitespace-pre-wrap font-sans">
                    {currentDM || "No DM draft available."}
                  </div>
                )}

                {/* Why Relevant Callout */}
                {latestMsg?.why_relevant && (
                  <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/20 text-xs text-blue-300">
                    <span className="font-semibold">Why this matches your profile: </span>
                    {latestMsg.why_relevant}
                  </div>
                )}

                {/* AI Regeneration Bar */}
                <div className="pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand-400" />
                    Regenerate Proposal with AI
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Custom instructions (e.g., 'Emphasize my Next.js speed', 'Make it shorter')..."
                      value={customPrompt}
                      onChange={(e) => setCustomPrompt(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && handleRegenerate()}
                      className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-brand-500"
                    />
                    <button
                      onClick={handleRegenerate}
                      disabled={isRegenerating}
                      className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <RotateCw className={`w-3.5 h-3.5 ${isRegenerating ? "animate-spin" : ""}`} />
                      {isRegenerating ? "Generating..." : "Regenerate"}
                    </button>
                  </div>
                  {regenError && (
                    <div className="text-xs text-rose-400">{regenError}</div>
                  )}
                </div>
              </div>
            )}

            {/* TAB CONTENT: DETAILED PROPOSAL */}
            {activeTab === "proposal" && (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
                  {latestMsg?.detailed_proposal || "No extended proposal generated."}
                </div>

                {/* Suggested Deliverables & Questions */}
                {latestMsg?.suggested_deliverables?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800 space-y-2">
                    <span className="text-xs font-semibold text-slate-200">Suggested Starter Deliverables:</span>
                    <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                      {latestMsg.suggested_deliverables.map((d, idx) => (
                        <li key={idx}>{d}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {latestMsg?.clarification_questions?.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-slate-950/50 border border-slate-800 space-y-2">
                    <span className="text-xs font-semibold text-slate-200">Recommended Questions Before Quoting:</span>
                    <ul className="space-y-1 text-xs text-slate-300 list-disc list-inside">
                      {latestMsg.clarification_questions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: STRATEGIC CLIENT APPROACH */}
            {activeTab === "approach" && (
              <div className="space-y-4">
                {approach ? (
                  <>
                    {/* Header: Recommended Pitch Angle & Tactical Rationale */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <Briefcase className="w-4 h-4 text-brand-400" />
                          <span className="text-xs font-bold text-slate-100">Recommended Strategic Pitch</span>
                        </div>
                        <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${
                          pitchType === "hourly_troubleshooting"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                            : pitchType === "exploratory_discovery_audit"
                            ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                            : pitchType === "monthly_retainer"
                            ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                            : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        }`}>
                          {pitchType === "fixed_price_mvp"
                            ? "Fixed-Price MVP"
                            : pitchType === "hourly_troubleshooting"
                            ? "Hourly Troubleshooting Spike"
                            : pitchType === "exploratory_discovery_audit"
                            ? "Exploratory Discovery Audit"
                            : pitchType === "monthly_retainer"
                            ? "Monthly Retainer"
                            : pitchType.replace(/_/g, " ")}
                        </span>
                      </div>

                      <div className="text-xs text-slate-300 leading-relaxed bg-slate-900/60 p-3 rounded-lg border border-slate-800/80">
                        <span className="font-semibold text-slate-200">Tactical Rationale: </span>
                        {rationaleText}
                      </div>
                    </div>

                    {/* Low-Risk First-Step Offer */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-brand-500/30 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs font-bold text-brand-300">
                          <Target className="w-4 h-4 text-brand-400" />
                          <span>Low-Risk First-Step Offer</span>
                        </div>
                        <button
                          onClick={handleCopyFirstStep}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
                            copiedFirstStep
                              ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                              : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60"
                          }`}
                          title="Copy first-step offer text to clipboard"
                        >
                          {copiedFirstStep ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                          {copiedFirstStep ? "Copied Offer!" : "Copy First Step"}
                        </button>
                      </div>
                      <div className="p-3 rounded-lg bg-brand-950/20 border border-brand-500/20 text-xs text-brand-100 font-medium leading-relaxed">
                        {firstStepOffer}
                      </div>
                    </div>

                    {/* Pricing & Framing Strategy */}
                    <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                        <DollarSign className="w-4 h-4 text-emerald-400" />
                        <span>Pricing & Framing Strategy</span>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/70 p-3 rounded-lg border border-slate-800">
                        {approach.pricing_framing}
                      </p>
                    </div>

                    {/* Scope-Creep Red Flags */}
                    {warningsList.length > 0 && (
                      <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/30 space-y-2.5">
                        <div className="flex items-center gap-2 text-xs font-bold text-rose-300">
                          <ShieldAlert className="w-4 h-4 text-rose-400" />
                          <span>Scope-Creep Red Flags & Boundaries</span>
                        </div>
                        <ul className="space-y-1.5 text-xs text-rose-200/90 list-disc list-inside">
                          {warningsList.map((warning, idx) => (
                            <li key={idx} className="leading-relaxed">{warning}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="p-8 text-center text-xs text-slate-500 bg-slate-950/50 rounded-xl border border-slate-800">
                    No strategic client approach synthesized for this lead.
                  </div>
                )}
              </div>
            )}

            {/* TAB CONTENT: PRIVATE NOTES */}
            {activeTab === "notes" && (
              <div className="space-y-3">
                <p className="text-xs text-slate-400">
                  Keep track of outreach dates, quotes provided, replies received, or client context.
                </p>
                <textarea
                  value={notesText}
                  onChange={(e) => setNotesText(e.target.value)}
                  placeholder="e.g. Sent Reddit DM on Friday afternoon. Client replied asking for portfolio links..."
                  rows={8}
                  className="w-full p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-slate-200 focus:outline-none focus:border-brand-500 leading-relaxed"
                />
                <button
                  onClick={handleSaveNotes}
                  disabled={isSavingNotes}
                  className="px-4 py-2 rounded-lg text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white transition-all shadow-sm"
                >
                  {isSavingNotes ? "Saving..." : "Save Notes"}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Reject Reason Modal Popup */}
      {showRejectReasonModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <div className="glass-panel w-full max-w-md p-6 rounded-2xl bg-slate-900 border border-slate-700 shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                <ThumbsDown className="w-4 h-4 text-rose-400" />
                Why is this lead Not Relevant?
              </h3>
              <button
                onClick={() => setShowRejectReasonModal(false)}
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Your feedback trains personalized recommendations (e.g. proposing negative keywords or subreddit exclusions).
            </p>

            <div className="space-y-2">
              {[
                { id: "wrong_tech", label: "Wrong Tech Stack", desc: "Requires technologies or skills outside your core services" },
                { id: "budget_too_low", label: "Budget Too Low / Unpaid", desc: "Compensation is below your minimum threshold or unpaid" },
                { id: "location_mismatch", label: "Location Mismatch", desc: "Requires on-site presence or non-compatible timezone" },
                { id: "not_hiring", label: "Not Actually Hiring", desc: "Post is general advice, project showcase, or discussion" },
                { id: "low_quality", label: "Low Quality / Spam", desc: "Vague scope, homework assignment, or spam" }
              ].map((reason) => (
                <label
                  key={reason.id}
                  className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                    selectedRejectReason === reason.id
                      ? "bg-rose-500/10 border-rose-500/40 text-slate-100"
                      : "bg-slate-950/50 border-slate-800 text-slate-300 hover:bg-slate-800/40"
                  }`}
                >
                  <input
                    type="radio"
                    name="rejectReason"
                    value={reason.id}
                    checked={selectedRejectReason === reason.id}
                    onChange={(e) => setSelectedRejectReason(e.target.value)}
                    className="mt-0.5 text-rose-500 focus:ring-rose-400"
                  />
                  <div className="flex-1 text-xs">
                    <div className="font-semibold text-slate-200">{reason.label}</div>
                    <div className="text-[11px] text-slate-400">{reason.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Additional Notes (Optional)
              </label>
              <textarea
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                placeholder="e.g. specifically asked for WordPress plugin development..."
                rows={2}
                className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs text-slate-200 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setShowRejectReasonModal(false)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={() => handleFeedback("not_relevant", selectedRejectReason, rejectNotes)}
                disabled={isSubmittingFeedback}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition-all shadow-sm"
              >
                {isSubmittingFeedback ? "Saving..." : "Save Feedback"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
