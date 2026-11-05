"use client";

import { useState } from "react";
import { Lead } from "@/lib/types";
import { 
  ExternalLink, 
  Copy, 
  Check, 
  Clock, 
  DollarSign, 
  Bookmark,
  CheckCircle,
  ThumbsUp,
  ThumbsDown,
  Rocket
} from "lucide-react";

interface LeadCardProps {
  lead: Lead;
  onSelect: (lead: Lead) => void;
  onStatusChange?: (leadId: number, newStatus: string) => void;
  onFeedback?: (leadId: number, feedback: string) => void;
}

export function LeadCard({ lead, onSelect, onStatusChange, onFeedback }: LeadCardProps) {
  const [copied, setCopied] = useState(false);

  const formatAge = (isoDate: string) => {
    const diff = (new Date().getTime() - new Date(isoDate).getTime()) / 1000;
    const minutes = Math.floor(diff / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const latestMsg = lead.generated_messages?.[0];
  const dmDraftText = latestMsg?.user_edited_dm || latestMsg?.reddit_dm_draft || "";

  const handleCopyDM = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (dmDraftText) {
      navigator.clipboard.writeText(dmDraftText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleStatusClick = (e: React.MouseEvent, status: string) => {
    e.stopPropagation();
    if (onStatusChange) {
      onStatusChange(lead.id, status);
    }
  };

  const isEmerging = lead.opportunity_class === "emerging";
  const budgetStatus = lead.budget_status || "unstated";

  const pitchType = lead.approach_pitch_type || lead.client_approach?.pitch_type || lead.score_explanation?.client_approach?.pitch_type;
  const technologies = (lead.technologies_involved && lead.technologies_involved.length > 0)
    ? lead.technologies_involved
    : (lead.client_approach?.technologies_involved || lead.score_explanation?.client_approach?.technologies_involved || []);

  const scoreBorderColor = lead.total_score >= 70
    ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"
    : lead.total_score >= 50
    ? "text-amber-300 bg-amber-500/10 border-amber-500/20"
    : "text-slate-400 bg-slate-800/50 border-slate-700/60";

  return (
    <div 
      onClick={() => onSelect(lead)}
      className="group relative p-4 sm:p-5 rounded-lg cursor-pointer bg-[#0f131a] border border-[#1e2430] hover:border-[#2b3547] hover:bg-[#121622] transition-colors"
    >
      {/* Top Metadata Row */}
      <div className="flex items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-2 flex-wrap text-xs">
          {/* Subreddit badge */}
          <span className="font-mono text-[11px] font-semibold text-[#ff4500] bg-[#ff4500]/10 px-2 py-0.5 rounded border border-[#ff4500]/20">
            r/{lead.post.subreddit}
          </span>

          {/* Opportunity Classification */}
          {isEmerging ? (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
              Emerging Need
            </span>
          ) : (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Direct Request
            </span>
          )}

          {/* Budget status (only show when explicit or unpaid to reduce noise) */}
          {budgetStatus === "explicit" && (
            <span className="inline-flex items-center gap-0.5 text-[11px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <DollarSign className="w-3 h-3" />
              Budget Stated
            </span>
          )}
          {budgetStatus === "unpaid" && (
            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-400 border border-rose-500/20">
              Unpaid
            </span>
          )}

          {/* Pitch format pill if available */}
          {pitchType && (
            <span className="hidden sm:inline-flex text-[10px] font-mono text-slate-400 px-1.5 py-0.5 rounded bg-[#161c26] border border-[#232b3b]">
              {pitchType.replace(/_/g, " ")}
            </span>
          )}

          {/* Timestamp */}
          <span className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
            <Clock className="w-3 h-3 text-slate-600" />
            {formatAge(lead.post.post_created_at)}
          </span>
        </div>

        {/* Score Pill */}
        <div className="shrink-0 flex items-center gap-1.5">
          <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border tabular-nums ${scoreBorderColor}`}>
            {lead.total_score}<span className="opacity-50 text-[10px]">/100</span>
          </span>
        </div>
      </div>

      {/* Post Title */}
      <h3 className="text-sm sm:text-base font-semibold text-slate-100 group-hover:text-blue-400 transition-colors line-clamp-2 leading-snug mb-1.5">
        {lead.post.title}
      </h3>

      {/* Excerpt Body */}
      {lead.post.body && (
        <p className="text-xs text-slate-400 line-clamp-2 mb-3 leading-relaxed font-normal">
          {lead.post.body}
        </p>
      )}

      {/* Signal / Hypothesis Quote */}
      {isEmerging && lead.score_explanation?.opportunity_rationale ? (
        <div className="mb-3 pl-2.5 py-0.5 border-l-2 border-amber-500/40 text-[11px] text-amber-200/90 leading-snug">
          <span className="font-semibold text-amber-300">Hypothesis:</span> {lead.score_explanation.opportunity_rationale}
        </div>
      ) : lead.score_explanation?.evidence_quotes?.[0] ? (
        <div className="mb-3 pl-2.5 py-0.5 border-l-2 border-blue-500/40 text-[11px] text-slate-300 italic leading-snug">
          "{lead.score_explanation.evidence_quotes[0]}"
        </div>
      ) : null}

      {/* Tech Stack Chips */}
      {technologies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {technologies.slice(0, 5).map((tech, idx) => (
            <span
              key={idx}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#151b26] text-slate-300 border border-[#21293a]"
            >
              {tech}
            </span>
          ))}
          {technologies.length > 5 && (
            <span className="text-[10px] font-mono text-slate-500">+{technologies.length - 5}</span>
          )}
        </div>
      )}

      {/* Action Footer */}
      <div className="flex items-center justify-between gap-3 pt-2.5 border-t border-[#1a212e] text-xs">
        <div className="flex items-center gap-2">
          {/* Copy DM Button */}
          <button
            onClick={handleCopyDM}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors ${
              copied
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                : "bg-[#18202c] hover:bg-[#202a3a] text-slate-200 border border-[#28354a]"
            }`}
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3 text-slate-400" />}
            {copied ? "Copied" : "Copy Outreach"}
          </button>

          {/* Reddit Link */}
          <a
            href={lead.post.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200 transition-colors px-2 py-1"
          >
            <ExternalLink className="w-3 h-3" />
            <span>Reddit</span>
          </a>

          {/* Feedback thumbs */}
          {onFeedback && (
            <div className="flex items-center gap-1 pl-1 border-l border-[#1f2838]">
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "relevant"); }}
                className={`p-1 rounded transition-colors ${
                  lead.user_feedback === "relevant"
                    ? "text-emerald-400 bg-emerald-500/10"
                    : "text-slate-500 hover:text-emerald-400 hover:bg-[#18202c]"
                }`}
                title="Mark Relevant"
              >
                <ThumbsUp className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "not_relevant"); }}
                className={`p-1 rounded transition-colors ${
                  lead.user_feedback === "not_relevant"
                    ? "text-rose-400 bg-rose-500/10"
                    : "text-slate-500 hover:text-rose-400 hover:bg-[#18202c]"
                }`}
                title="Mark Not Relevant"
              >
                <ThumbsDown className="w-3 h-3" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "pursued"); }}
                className={`p-1 rounded transition-colors ${
                  lead.user_feedback === "pursued"
                    ? "text-blue-400 bg-blue-500/10"
                    : "text-slate-500 hover:text-blue-400 hover:bg-[#18202c]"
                }`}
                title="Mark Pursued"
              >
                <Rocket className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>

        {/* Quick status actions */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={(e) => handleStatusClick(e, lead.status === "saved" ? "new" : "saved")}
            className={`p-1 rounded transition-colors ${
              lead.status === "saved"
                ? "text-amber-400 bg-amber-500/10"
                : "text-slate-500 hover:text-slate-200 hover:bg-[#18202c]"
            }`}
            title={lead.status === "saved" ? "Saved" : "Save Lead"}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={(e) => handleStatusClick(e, lead.status === "contacted" ? "new" : "contacted")}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
              lead.status === "contacted"
                ? "bg-blue-500/15 text-blue-300 border border-blue-500/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-[#18202c]"
            }`}
          >
            <CheckCircle className="w-3 h-3" />
            <span>{lead.status === "contacted" ? "Contacted" : "Mark Sent"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}