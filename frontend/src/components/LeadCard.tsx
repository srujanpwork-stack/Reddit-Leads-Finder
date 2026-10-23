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
  Cpu
} from "lucide-react";

interface LeadCardProps {
  lead: Lead;
  onSelect: (lead: Lead) => void;
  onStatusChange?: (leadId: number, newStatus: string) => void;
}

export function LeadCard({ lead, onSelect, onStatusChange }: LeadCardProps) {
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
      className="glass-card group relative p-5 rounded-xl cursor-pointer bg-slate-900/60 border border-slate-800/80 hover:border-blue-500/40 hover:bg-slate-900/90 transition-all shadow-sm"
    >
      {/* Header row: Subreddit, Age, Priority, Total Score */}
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-semibold px-2 py-0.5 rounded-md bg-reddit-orange/10 text-reddit-orange border border-reddit-orange/20">
            r/{lead.post.subreddit}
          </span>
          <span className="text-xs text-slate-400 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {formatAge(lead.post.post_created_at)}
          </span>
          {lead.post.author && lead.post.author !== "[deleted]" && (
            <span className="text-xs text-slate-500">by u/{lead.post.author}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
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

      {/* Matching Evidence / Why Selected */}
      {lead.score_explanation?.evidence_quotes?.[0] && (
        <div className="mb-3 px-2.5 py-1.5 rounded-lg bg-slate-800/50 border border-slate-800 text-[11px] text-slate-300 flex items-start gap-1.5">
          <span className="text-blue-400 font-semibold shrink-0">Signal:</span>
          <span className="truncate italic">"{lead.score_explanation.evidence_quotes[0]}"</span>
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
