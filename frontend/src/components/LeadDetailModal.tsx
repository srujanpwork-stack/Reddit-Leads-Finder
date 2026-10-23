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
  Cpu
} from "lucide-react";

interface LeadDetailModalProps {
  lead: Lead | null;
  onClose: () => void;
  onLeadUpdated: (updated: Lead) => void;
}

export function LeadDetailModal({ lead, onClose, onLeadUpdated }: LeadDetailModalProps) {
  if (!lead) return null;

  const [activeTab, setActiveTab] = useState<"dm" | "proposal" | "scoring" | "notes">("dm");
  const [copied, setCopied] = useState(false);
  const [isEditingDM, setIsEditingDM] = useState(false);
  const [editedDMText, setEditedDMText] = useState("");
  const [notesText, setNotesText] = useState(lead.notes || "");
  const [isSavingNotes, setIsSavingNotes] = useState(false);
  
  // AI regeneration state
  const [customPrompt, setCustomPrompt] = useState("");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);

  const latestMsg = lead.generated_messages?.[0];
  const currentDM = latestMsg?.user_edited_dm || latestMsg?.reddit_dm_draft || "";

  useEffect(() => {
    setEditedDMText(currentDM);
    setNotesText(lead.notes || "");
    setIsEditingDM(false);
  }, [lead]);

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
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-md bg-reddit-orange/10 text-reddit-orange border border-reddit-orange/20">
              r/{lead.post.subreddit}
            </span>
            <span className="text-xs text-slate-400">
              u/{lead.post.author || "anonymous"}
            </span>
            <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Score: {lead.total_score}/100
            </span>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={lead.post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5 text-reddit-orange" />
              Open Reddit Post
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

        {/* Modal Body: Split view (Left: Post & Evidence, Right: Outreach & AI) */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column (5 Cols): Post text, Evidence, Score */}
          <div className="lg:col-span-5 space-y-4">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 leading-snug mb-2">
                {lead.post.title}
              </h2>
              <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs text-slate-300 whitespace-pre-wrap leading-relaxed max-h-64 overflow-y-auto">
                {lead.post.body || <span className="text-slate-500 italic">No post body text provided.</span>}
              </div>
            </div>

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

              {/* Evidence & Uncertainties */}
              {lead.score_explanation?.evidence_quotes?.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] font-semibold text-slate-300">Supporting Evidence:</span>
                  <ul className="mt-1 space-y-1 text-[11px] text-emerald-400/90 list-disc list-inside">
                    {lead.score_explanation.evidence_quotes.map((q, idx) => (
                      <li key={idx} className="truncate">{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {lead.score_explanation?.uncertainties?.length > 0 && (
                <div className="pt-2 border-t border-slate-800/80">
                  <span className="text-[11px] font-semibold text-slate-300">Uncertainties / Risks:</span>
                  <ul className="mt-1 space-y-1 text-[11px] text-amber-400/90 list-disc list-inside">
                    {lead.score_explanation.uncertainties.map((u, idx) => (
                      <li key={idx} className="truncate">{u}</li>
                    ))}
                  </ul>
                </div>
              )}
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
                Reddit DM Draft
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

            {/* TAB CONTENT: REDDIT DM DRAFT */}
            {activeTab === "dm" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="text-xs text-slate-400 flex items-center gap-2">
                    <span>Generated outreach message ready for Reddit DM</span>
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
    </div>
  );
}
