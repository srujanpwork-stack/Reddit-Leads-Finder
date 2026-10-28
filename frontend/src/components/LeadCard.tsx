"use client";

import { useState } from "react";
import { Lead } from "@/lib/types";
import { 
  Flame, 
  ExternalLink, 
  Copy, 
  Check, 
  Clock, 
  MessageSquare, 
  DollarSign, 
  Sparkles,
  Bookmark,
  CheckCircle,
  XCircle,
  Cpu,
  Target,
  Lightbulb,
  HelpCircle,
  ThumbsUp,
  ThumbsDown,
  Rocket,
  Briefcase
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

  // Phase 7 Client Approach Pitch and Tech
  const pitchType = lead.approach_pitch_type || lead.client_approach?.pitch_type || lead.score_explanation?.client_approach?.pitch_type;
  const technologies = (lead.technologies_involved && lead.technologies_involved.length > 0)
    ? lead.technologies_involved
    : (lead.client_approach?.technologies_involved || lead.score_explanation?.client_approach?.technologies_involved || []);

  // Color-coded priority pill
  const priorityConfig = {
    high: {
      badgeBg: "bg-rose-500/10 text-rose-400 border-rose-500/20",
      icon: Flame,
      label: "High Priority"
    },
    medium: {
      badgeBg: "bg-amber-500/10 text-amber-400 border-amber-500/20",
      icon: Sparkles,
      label: "Medium Priority"
    },
    low: {
      badgeBg: "bg-slate-500/10 text-slate-400 border-slate-500/20",
      icon: Clock,
      label: "Low Priority"
    }
  }[lead.priority];

  const PriorityIcon = priorityConfig.icon;

  return (
    <div 
      onClick={() => onSelect(lead)}
      className={`glass-card group relative p-5 rounded-xl cursor-pointer bg-slate-900/60 border ${
        isEmerging 
          ? "border-amber-500/30 hover:border-amber-400/50 hover:bg-slate-900/90" 
          : "border-slate-800/80 hover:border-blue-500/40 hover:bg-slate-900/90"
      } transition-all shadow-sm`}
    >
      {/* Header row: Opportunity Class, Subreddit, Age, Priority, Total Score */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Opportunity Class Pill */}
          {isEmerging ? (
            <span 
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30"
              title="Class B: Emerging business problem / automation bottleneck hypothesis"
            >
              <Lightbulb className="w-3 h-3 text-amber-400" />
              Class B: Emerging
            </span>
          ) : (
            <span 
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              title="Class A: Direct hiring intent or software development request"
            >
              <Target className="w-3 h-3 text-emerald-400" />
              Class A: Direct
            </span>
          )}

          {/* Dynamic Source & Community Badge */}
          {(lead.source_type === "hacker_news" || lead.post.source_type === "hacker_news") ? (
            <span 
              className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/30"
              title="Discovered via Hacker News"
            >
              <span className="font-bold text-[10px] bg-amber-500/25 px-1 py-0.2 rounded text-amber-300 leading-none">HN</span>
              {lead.post.subreddit}
            </span>
          ) : (lead.source_type === "job_feed" || lead.post.source_type === "job_feed") ? (
            <span 
              className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-400 border border-cyan-500/30"
              title="Discovered via Public Job Feed"
            >
              <Briefcase className="w-3 h-3 text-cyan-400" />
              {lead.post.subreddit}
            </span>
          ) : (
            <span 
              className="text-xs font-semibold px-2 py-0.5 rounded-md bg-reddit-orange/10 text-reddit-orange border border-reddit-orange/20"
              title="Discovered via Reddit"
            >
              r/{lead.post.subreddit}
            </span>
          )}

          {/* Budget status badge */}
          {budgetStatus === "explicit" ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <DollarSign className="w-3 h-3" />
              Budget Stated
            </span>
          ) : budgetStatus === "unpaid" ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-400 border border-rose-500/20">
              Unpaid / Equity
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-slate-800 text-slate-400 border border-slate-700/60" title="Budget not specified in post — inquire during discovery">
              <HelpCircle className="w-3 h-3 text-slate-500" />
              Budget Unstated
            </span>
          )}

          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatAge(lead.post.post_created_at)}
          </span>

          {/* User Feedback Badge */}
          {lead.user_feedback === "relevant" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              👍 Relevant
            </span>
          )}
          {lead.user_feedback === "not_relevant" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30" title={lead.feedback_reason ? `Reason: ${lead.feedback_reason}` : undefined}>
              👎 Not Relevant
            </span>
          )}
          {lead.user_feedback === "pursued" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
              🚀 Pursued
            </span>
          )}

          {/* Granular Outcome Badge */}
          {lead.outcome_status && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-md bg-purple-500/15 text-purple-300 border border-purple-500/30 capitalize">
              {lead.outcome_status.replace(/_/g, " ")}
            </span>
          )}

          {/* Strategic Pitch Angle Pill */}
          {pitchType && (
            <span 
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                pitchType === "hourly_troubleshooting"
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/30"
                  : pitchType === "exploratory_discovery_audit"
                  ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                  : pitchType === "monthly_retainer"
                  ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/30"
                  : "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
              }`}
              title={`Strategic Client Pitch: ${pitchType}`}
            >
              <Briefcase className="w-3 h-3" />
              {pitchType === "fixed_price_mvp"
                ? "Fixed MVP"
                : pitchType === "hourly_troubleshooting"
                ? "Hourly Spike"
                : pitchType === "exploratory_discovery_audit"
                ? "Discovery Audit"
                : pitchType === "monthly_retainer"
                ? "Retainer"
                : pitchType.replace(/_/g, " ")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* TypeSafe Jev Model Badge */}
          {lead.score_explanation?.jev_decision?.hiring_probability !== undefined && (
            <span 
              className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border bg-violet-500/10 text-violet-300 border-violet-500/25"
              title={`TypeSafe Jev: ${Math.round((lead.score_explanation.jev_decision.hiring_probability || 0) * 100)}% validated hiring probability`}
            >
              <Cpu className="w-3 h-3 text-violet-400" />
              Jev: {Math.round(lead.score_explanation.jev_decision.hiring_probability * 100)}%
            </span>
          )}

          {/* Priority Badge */}
          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${priorityConfig.badgeBg}`}>
            <PriorityIcon className="w-3 h-3" />
            {lead.total_score}/100
          </span>
        </div>
      </div>

      {/* Post Title */}
      <h3 className="text-sm sm:text-base font-semibold text-slate-100 group-hover:text-blue-400 transition-colors line-clamp-2 mb-2 leading-snug">
        {lead.post.title}
      </h3>

      {/* Excerpt snippet */}
      {lead.post.body && (
        <p className="text-xs text-slate-400 line-clamp-2 mb-3 font-normal leading-relaxed">
          {lead.post.body}
        </p>
      )}

      {/* Class B Opportunity Rationale or Signal Quote */}
      {isEmerging && lead.score_explanation?.opportunity_rationale ? (
        <div className="mb-3 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200/90 flex items-start gap-1.5">
          <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
          <span><b>Hypothesis:</b> {lead.score_explanation.opportunity_rationale}</span>
        </div>
      ) : lead.score_explanation?.evidence_quotes?.[0] ? (
        <div className="mb-3 px-2.5 py-1.5 rounded-lg bg-slate-800/50 border border-slate-800 text-[11px] text-slate-300 flex items-start gap-1.5">
          <span className="text-blue-400 font-semibold shrink-0">Signal:</span>
          <span className="truncate italic">"{lead.score_explanation.evidence_quotes[0]}"</span>
        </div>
      ) : null}

      {/* Technologies Involved Chips */}
      {technologies.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {technologies.slice(0, 4).map((tech, idx) => (
            <span
              key={idx}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 border border-slate-700/60"
            >
              {tech}
            </span>
          ))}
          {technologies.length > 4 && (
            <span className="text-[10px] text-slate-500">+{technologies.length - 4} more</span>
          )}
        </div>
      )}

      {/* Footer controls: Copy DM button, Reddit Link, Pipeline Status */}
      <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-800/60 mt-auto">
        <div className="flex items-center gap-2">
          {/* Copy DM draft button */}
          <button
            onClick={handleCopyDM}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-all ${
              copied
                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700/60"
            }`}
            title="Copy customized Reddit DM draft to clipboard"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
            {copied ? "Copied!" : "Copy DM"}
          </button>

          {/* Canonical Reddit Post link */}
          <a
            href={lead.post.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-reddit-orange transition-colors"
            title="View original post on Reddit"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reddit</span>
          </a>

          {/* Quick Feedback Actions */}
          {onFeedback && (
            <div className="flex items-center gap-1 border-l border-slate-800 pl-2">
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "relevant"); }}
                className={`p-1 rounded text-xs transition-colors ${lead.user_feedback === "relevant" ? "bg-emerald-500/25 text-emerald-300" : "text-slate-400 hover:text-emerald-400 hover:bg-slate-800"}`}
                title="Mark Relevant"
              >
                <ThumbsUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "not_relevant"); }}
                className={`p-1 rounded text-xs transition-colors ${lead.user_feedback === "not_relevant" ? "bg-rose-500/25 text-rose-300" : "text-slate-400 hover:text-rose-400 hover:bg-slate-800"}`}
                title="Mark Not Relevant"
              >
                <ThumbsDown className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={(e) => { e.stopPropagation(); onFeedback(lead.id, "pursued"); }}
                className={`p-1 rounded text-xs transition-colors ${lead.user_feedback === "pursued" ? "bg-blue-500/25 text-blue-300" : "text-slate-400 hover:text-blue-400 hover:bg-slate-800"}`}
                title="Mark Pursued"
              >
                <Rocket className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Quick Pipeline Status Chips */}
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => handleStatusClick(e, lead.status === "saved" ? "new" : "saved")}
            className={`p-1.5 rounded-md text-xs transition-colors ${
              lead.status === "saved" 
                ? "bg-amber-500/20 text-amber-400" 
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
            title={lead.status === "saved" ? "Unsave lead" : "Save lead"}
          >
            <Bookmark className="w-3.5 h-3.5" />
          </button>

          <button
            onClick={(e) => handleStatusClick(e, lead.status === "contacted" ? "new" : "contacted")}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors ${
              lead.status === "contacted"
                ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                : "text-slate-400 hover:text-slate-200 hover:bg-slate-800"
            }`}
          >
            <CheckCircle className="w-3 h-3" />
            {lead.status === "contacted" ? "Contacted" : "Mark Contacted"}
          </button>
        </div>
      </div>
    </div>
  );
}
