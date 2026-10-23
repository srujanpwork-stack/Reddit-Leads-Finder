"use client";

import { useState, useEffect } from "react";
import { 
  Settings as SettingsIcon, 
  Key, 
  Send, 
  Shield, 
  Sparkles, 
  Check, 
  AlertCircle, 
  RefreshCw, 
  Download, 
  Trash2,
  ExternalLink,
  Bot,
  HelpCircle,
  Cpu
} from "lucide-react";
import { api } from "@/lib/api";
import { RedditSettings, AIProviderSettings, TelegramSettings } from "@/lib/types";

export default function SettingsPage() {
  const [reddit, setReddit] = useState<RedditSettings | null>(null);
  const [ai, setAI] = useState<AIProviderSettings | null>(null);
  const [telegram, setTelegram] = useState<TelegramSettings | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Form states
  const [redditForm, setRedditForm] = useState({
    client_id: "",
    client_secret: "",
    user_agent: "",
    demo_mode: true,
    scan_interval_minutes: 5
  });

  const [aiForm, setAIForm] = useState({
    api_key: "",
    selected_model_classification: "meta-llama/llama-3.3-70b-instruct",
    selected_model_proposal: "anthropic/claude-3.5-haiku",
    daily_token_limit: 250000,
    daily_spend_limit: 10.0
  });

  const [typesafeForm, setTypesafeForm] = useState({
    typesafe_api_key: "",
    use_jev_filtering: true,
    jev_model: "jev-latest"
  });

  const [tgForm, setTgForm] = useState({
    bot_token: "",
    chat_id: "",
    is_enabled: false,
    min_lead_score: 70,
    high_priority_only: true,
    include_ai_draft: true,
    send_daily_market_report: false,
    quiet_hours_start: "23:00",
    quiet_hours_end: "08:00"
  });

  // Action status states
  const [redditStatus, setRedditStatus] = useState<string | null>(null);
  const [aiStatus, setAIStatus] = useState<string | null>(null);
  const [typesafeStatus, setTypesafeStatus] = useState<string | null>(null);
  const [tgStatus, setTgStatus] = useState<string | null>(null);
  const [isTestingAI, setIsTestingAI] = useState(false);
  const [isTestingTypesafe, setIsTestingTypesafe] = useState(false);
  const [isTestingTG, setIsTestingTG] = useState(false);
  const [testedSubreddit, setTestedSubreddit] = useState("forhire");
  const [subredditResult, setSubredditResult] = useState<any | null>(null);
  const [isEvaluatingSub, setIsEvaluatingSub] = useState(false);

  const loadSettings = async () => {
    try {
      const [rData, aData, tData] = await Promise.all([
        api.getRedditSettings(),
        api.getAISettings(),
        api.getTelegramSettings()
      ]);
      setReddit(rData);
      setAI(aData);
      setTelegram(tData);

      if (rData) {
        setRedditForm({
          client_id: "",
          client_secret: "",
          user_agent: rData.user_agent,
          demo_mode: rData.demo_mode,
          scan_interval_minutes: rData.scan_interval_minutes
        });
      }

      if (aData) {
        setAIForm({
          api_key: "",
          selected_model_classification: aData.selected_model_classification,
          selected_model_proposal: aData.selected_model_proposal,
          daily_token_limit: aData.daily_token_limit,
          daily_spend_limit: aData.daily_spend_limit
        });
        setTypesafeForm({
          typesafe_api_key: "",
          use_jev_filtering: aData.use_jev_filtering ?? true,
          jev_model: aData.jev_model || "jev-latest"
        });
      }

      if (tData) {
        setTgForm({
          bot_token: "",
          chat_id: tData.chat_id || "",
          is_enabled: tData.is_enabled,
          min_lead_score: tData.min_lead_score,
          high_priority_only: tData.high_priority_only,
          include_ai_draft: tData.include_ai_draft,
          send_daily_market_report: tData.send_daily_market_report,
          quiet_hours_start: tData.quiet_hours_start || "23:00",
          quiet_hours_end: tData.quiet_hours_end || "08:00"
        });
      }
    } catch (err) {
      console.error("Failed to load settings:", err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadSettings();
  }, []);

  // Save Handlers
  const handleSaveReddit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        user_agent: redditForm.user_agent,
        demo_mode: redditForm.demo_mode,
        scan_interval_minutes: redditForm.scan_interval_minutes
      };
      if (redditForm.client_id.trim()) payload.client_id = redditForm.client_id.trim();
      if (redditForm.client_secret.trim()) payload.client_secret = redditForm.client_secret.trim();

      const updated = await api.updateRedditSettings(payload);
      setReddit(updated);
      setRedditStatus("Reddit settings saved!");
      setTimeout(() => setRedditStatus(null), 3000);
    } catch (err: any) {
      alert("Failed to save Reddit settings: " + err.message);
    }
  };

  const handleSaveAI = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        selected_model_classification: aiForm.selected_model_classification,
        selected_model_proposal: aiForm.selected_model_proposal,
        daily_token_limit: aiForm.daily_token_limit,
        daily_spend_limit: aiForm.daily_spend_limit
      };
      if (aiForm.api_key.trim()) payload.api_key = aiForm.api_key.trim();

      const updated = await api.updateAISettings(payload);
      setAI(updated);
      setAIStatus("AI Provider settings saved!");
      setTimeout(() => setAIStatus(null), 3000);
    } catch (err: any) {
      alert("Failed to save AI settings: " + err.message);
    }
  };

  const handleTestAI = async () => {
    setIsTestingAI(true);
    try {
      const res = await api.testAIConnection();
      alert(res.message);
    } catch (err: any) {
      alert("AI Connection Test Failed: " + err.message);
    } finally {
      setIsTestingAI(false);
    }
  };

  const handleSaveTypesafe = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        use_jev_filtering: typesafeForm.use_jev_filtering,
        jev_model: typesafeForm.jev_model
      };
      if (typesafeForm.typesafe_api_key.trim()) {
        payload.typesafe_api_key = typesafeForm.typesafe_api_key.trim();
      }
      const updated = await api.updateAISettings(payload);
      setAI(updated);
      setTypesafeStatus("TypeSafe Jev settings saved!");
      setTimeout(() => setTypesafeStatus(null), 3000);
    } catch (err: any) {
      alert("Failed to save TypeSafe settings: " + err.message);
    }
  };

  const handleTestTypesafe = async () => {
    setIsTestingTypesafe(true);
    try {
      const res = await api.testTypeSafeConnection();
      alert(res.message);
    } catch (err: any) {
      alert("TypeSafe Jev Test Failed: " + err.message);
    } finally {
      setIsTestingTypesafe(false);
    }
  };

  const handleEvaluateSubreddit = async () => {
    if (!testedSubreddit.trim()) return;
    setIsEvaluatingSub(true);
    try {
      const res = await api.evaluateSubredditWithJev(testedSubreddit.trim());
      setSubredditResult(res);
    } catch (err: any) {
      alert("Subreddit evaluation failed: " + err.message);
    } finally {
      setIsEvaluatingSub(false);
    }
  };

  const handleSaveTelegram = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload: any = {
        chat_id: tgForm.chat_id.trim(),
        is_enabled: tgForm.is_enabled,
        min_lead_score: tgForm.min_lead_score,
        high_priority_only: tgForm.high_priority_only,
        include_ai_draft: tgForm.include_ai_draft,
        send_daily_market_report: tgForm.send_daily_market_report,
        quiet_hours_start: tgForm.quiet_hours_start,
        quiet_hours_end: tgForm.quiet_hours_end
      };
      if (tgForm.bot_token.trim()) payload.bot_token = tgForm.bot_token.trim();

      const updated = await api.updateTelegramSettings(payload);
      setTelegram(updated);
      setTgStatus("Telegram settings saved!");
      setTimeout(() => setTgStatus(null), 3000);
    } catch (err: any) {
      alert("Failed to save Telegram settings: " + err.message);
    }
  };

  const handleTestTelegram = async () => {
    setIsTestingTG(true);
    try {
      const res = await api.testTelegramConnection();
      alert(res.message);
    } catch (err: any) {
      alert("Telegram Test Failed: " + err.message);
    } finally {
      setIsTestingTG(false);
    }
  };

  const handleExportData = async () => {
    try {
      const data = await api.exportUserData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reddit-leads-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      alert("Export failed: " + err.message);
    }
  };

  const handleDeleteAccount = async () => {
    if (!confirm("Are you sure you want to permanently delete your account and all stored lead history? This action is irreversible.")) return;
    try {
      await api.deleteAccount();
      alert("Your account and all associated data have been permanently wiped.");
      window.location.reload();
    } catch (err: any) {
      alert("Deletion failed: " + err.message);
    }
  };

  if (isLoading) {
    return <div className="p-16 text-center text-slate-500 text-sm">Loading settings...</div>;
  }

  return (
    <div className="space-y-8 animate-fadeIn max-w-4xl mx-auto">
      {/* Header */}
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
          System & Integration Settings
        </h1>
        <p className="text-xs sm:text-sm text-slate-400">
          Configure Reddit API credentials, AI inference models, optional Telegram alerts, and data retention.
        </p>
      </div>

      {/* 1. Reddit API Configuration */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-reddit-orange/10 flex items-center justify-center text-reddit-orange border border-reddit-orange/20">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Reddit API & Polling Configuration</h2>
              <p className="text-xs text-slate-400">Official OAuth2 access client or Demo Simulator mode</p>
            </div>
          </div>

          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
            reddit?.demo_mode
              ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
              : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
          }`}>
            {reddit?.demo_mode ? "Demo Data Mode Active" : "Live OAuth API Connected"}
          </span>
        </div>

        <form onSubmit={handleSaveReddit} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Reddit Client ID</label>
              <input
                type="text"
                placeholder={reddit?.client_id_configured ? "•••••••••••• (Configured)" : "Paste Reddit App Client ID"}
                value={redditForm.client_id}
                onChange={(e) => setRedditForm({ ...redditForm, client_id: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Reddit Client Secret</label>
              <input
                type="password"
                placeholder={reddit?.client_id_configured ? "•••••••••••• (Configured)" : "Paste Reddit App Secret"}
                value={redditForm.client_secret}
                onChange={(e) => setRedditForm({ ...redditForm, client_secret: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">User-Agent Header</label>
              <input
                type="text"
                value={redditForm.user_agent}
                onChange={(e) => setRedditForm({ ...redditForm, user_agent: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Scan Interval (Minutes)</label>
              <input
                type="number"
                min="1"
                max="60"
                value={redditForm.scan_interval_minutes}
                onChange={(e) => setRedditForm({ ...redditForm, scan_interval_minutes: parseInt(e.target.value) || 5 })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <input
              type="checkbox"
              id="demo_mode"
              checked={redditForm.demo_mode}
              onChange={(e) => setRedditForm({ ...redditForm, demo_mode: e.target.checked })}
              className="w-4 h-4 rounded bg-slate-950 border-slate-800 accent-brand-500"
            />
            <label htmlFor="demo_mode" className="text-xs text-slate-300 font-medium cursor-pointer">
              Run in <strong>Demo Simulator Mode</strong> (Generates realistic verified hiring posts without requiring Reddit OAuth approval)
            </label>
          </div>

          <div className="flex items-center justify-between pt-2">
            <div className="text-[11px] text-slate-500">
              Last successful scan: {reddit?.last_successful_scan_at ? new Date(reddit.last_successful_scan_at).toLocaleTimeString() : "Pending"}
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition-all"
            >
              {redditStatus || "Save Reddit Settings"}
            </button>
          </div>
        </form>
      </div>

      {/* 2. AI Provider Configuration */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-brand-500/10 flex items-center justify-center text-brand-400 border border-brand-500/20">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">AI Provider & Proposal Generation</h2>
              <p className="text-xs text-slate-400">OpenRouter multi-model integration and budget controls</p>
            </div>
          </div>

          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-300">
            Key: {ai?.api_key_masked || "Unconfigured (Heuristic Mode)"}
          </span>
        </div>

        <form onSubmit={handleSaveAI} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-300 mb-1">OpenRouter API Key</label>
            <div className="flex gap-2">
              <input
                type="password"
                placeholder={ai?.api_key_masked || "sk-or-v1-..."}
                value={aiForm.api_key}
                onChange={(e) => setAIForm({ ...aiForm, api_key: e.target.value })}
                className="flex-1 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500 font-mono"
              />
              <button
                type="button"
                onClick={handleTestAI}
                disabled={isTestingAI}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
              >
                {isTestingAI ? "Testing..." : "Test Key"}
              </button>
            </div>
            <span className="text-[10px] text-slate-500">Stored symmetrically encrypted using Fernet at rest.</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Proposal Generation Model</label>
              <select
                value={aiForm.selected_model_proposal}
                onChange={(e) => setAIForm({ ...aiForm, selected_model_proposal: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              >
                <option value="anthropic/claude-3.5-haiku">Anthropic Claude 3.5 Haiku (Recommended)</option>
                <option value="meta-llama/llama-3.3-70b-instruct">Meta Llama 3.3 70B Instruct (Fast & Inexpensive)</option>
                <option value="google/gemini-2.0-flash-001">Google Gemini 2.0 Flash</option>
                <option value="openai/gpt-4o-mini">OpenAI GPT-4o Mini</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Classification Model</label>
              <select
                value={aiForm.selected_model_classification}
                onChange={(e) => setAIForm({ ...aiForm, selected_model_classification: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              >
                <option value="meta-llama/llama-3.3-70b-instruct">Meta Llama 3.3 70B Instruct</option>
                <option value="google/gemini-2.0-flash-001">Google Gemini 2.0 Flash</option>
                <option value="openai/gpt-4o-mini">OpenAI GPT-4o Mini</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Daily Token Budget Limit</label>
              <input
                type="number"
                min="5000"
                max="1000000"
                step="5000"
                value={aiForm.daily_token_limit}
                onChange={(e) => setAIForm({ ...aiForm, daily_token_limit: parseInt(e.target.value) || 250000 })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Daily Spend Limit ($ USD)</label>
              <input
                type="number"
                min="1"
                max="100"
                step="0.5"
                value={aiForm.daily_spend_limit}
                onChange={(e) => setAIForm({ ...aiForm, daily_spend_limit: parseFloat(e.target.value) || 10.0 })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>
          </div>

          {/* Antigravity OAuth Status Disclosure Card (Section 7.2 requirement) */}
          <div className="p-4 rounded-xl bg-slate-950/80 border border-amber-500/20 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>Antigravity OAuth Status: Verified Unavailable</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              {ai?.antigravity_status?.message || "Google Antigravity does not currently expose a public third-party OAuth endpoint allowing standalone external web services to consume arbitrary Gemini API tokens outside the IDE. Use the OpenRouter provider configured with Gemini 2.0 Flash or Claude 3.5 Haiku."}
            </p>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition-all"
            >
              {aiStatus || "Save AI Settings"}
            </button>
          </div>
        </form>
      </div>

      {/* 2.5 TypeSafe AI: Jev Decision Model Configuration */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-violet-500/10 flex items-center justify-center text-violet-400 border border-violet-500/20">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">TypeSafe AI — Jev Decision Model</h2>
              <p className="text-xs text-slate-400">Non-autoregressive System One decision engine for zero-hallucination lead & subreddit filtering</p>
            </div>
          </div>

          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
            ai?.typesafe_live
              ? "bg-violet-500/10 text-violet-400 border-violet-500/20"
              : "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
          }`}>
            {ai?.typesafe_live ? "Live TypeSafe API (/v1/systemone)" : "Calibrated Non-Autoregressive Simulator"}
          </span>
        </div>

        <form onSubmit={handleSaveTypesafe} className="space-y-4 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-semibold text-slate-300">TypeSafe AI API Key</label>
              <a
                href="https://typesafe.ai"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-violet-400 hover:text-violet-300 flex items-center gap-1"
              >
                typesafe.ai <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="flex gap-2">
              <input
                type="password"
                placeholder={ai?.typesafe_api_key_masked || "Optional — leave blank to use Calibrated Simulator"}
                value={typesafeForm.typesafe_api_key}
                onChange={(e) => setTypesafeForm({ ...typesafeForm, typesafe_api_key: e.target.value })}
                className="flex-1 p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-violet-500 font-mono"
              />
              <button
                type="button"
                onClick={handleTestTypesafe}
                disabled={isTestingTypesafe}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600/20 hover:bg-violet-600/30 text-violet-300 border border-violet-500/30 transition-colors disabled:opacity-50"
              >
                {isTestingTypesafe ? "Validating..." : "Test Jev API"}
              </button>
            </div>
            <span className="text-[10px] text-slate-500">
              When unconfigured, the system runs with the calibrated non-autoregressive decision model locally (parallel evaluation of <code className="text-slate-400 font-mono">is_hiring_client</code>, <code className="text-slate-400 font-mono">is_disqualified</code>, and <code className="text-slate-400 font-mono">buying_intent_score</code>).
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Jev Model</label>
              <select
                value={typesafeForm.jev_model}
                onChange={(e) => setTypesafeForm({ ...typesafeForm, jev_model: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              >
                <option value="jev-latest">jev-latest (Recommended)</option>
                <option value="jev-1.0">jev-1.0 (Stable)</option>
              </select>
            </div>

            <div className="flex items-center">
              <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800 w-full mt-5">
                <input
                  type="checkbox"
                  id="use_jev_filtering"
                  checked={typesafeForm.use_jev_filtering}
                  onChange={(e) => setTypesafeForm({ ...typesafeForm, use_jev_filtering: e.target.checked })}
                  className="w-4 h-4 rounded bg-slate-950 border-slate-800 accent-violet-500"
                />
                <label htmlFor="use_jev_filtering" className="text-xs text-slate-300 font-medium cursor-pointer">
                  Filter posts & subreddits with <strong>TypeSafe Jev</strong>
                </label>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-500 text-white shadow-sm transition-all"
            >
              {typesafeStatus || "Save TypeSafe Jev Settings"}
            </button>
          </div>
        </form>

        {/* Interactive Jev Subreddit Evaluation Sandbox */}
        <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-semibold text-slate-200">
              Interactive Subreddit Intent Evaluator (Jev System One)
            </div>
            <span className="text-[10px] text-slate-500">Evaluates community commercial yield</span>
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={testedSubreddit}
              onChange={(e) => setTestedSubreddit(e.target.value)}
              placeholder="e.g. forhire, smallbusiness, learnpython"
              className="flex-1 p-2 rounded-lg bg-slate-900 border border-slate-800 text-slate-200 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={handleEvaluateSubreddit}
              disabled={isEvaluatingSub}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              {isEvaluatingSub ? "Evaluating..." : "Evaluate Subreddit"}
            </button>
          </div>

          {subredditResult && (
            <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-xs space-y-1.5 animate-fadeIn">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white">r/{subredditResult.subreddit}</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                  subredditResult.recommended
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                }`}>
                  {subredditResult.tier.toUpperCase().replace("_", " ")} • {Math.round(subredditResult.confidence * 100)}% Confidence
                </span>
              </div>
              <p className="text-[11px] text-slate-400">{subredditResult.rationale}</p>
            </div>
          )}
        </div>
      </div>

      {/* 3. Telegram Notifications Configuration */}
      <div className="p-6 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-sky-500/10 flex items-center justify-center text-sky-400 border border-sky-500/20">
              <Send className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-100">Telegram Bot Notifications (Optional)</h2>
              <p className="text-xs text-slate-400">Receive instant mobile alerts with clickable Reddit post links and generated drafts</p>
            </div>
          </div>

          <span className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
            tgForm.is_enabled
              ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
              : "bg-slate-800 text-slate-400"
          }`}>
            {tgForm.is_enabled ? "Enabled" : "Disabled (Dashboard Only)"}
          </span>
        </div>

        <form onSubmit={handleSaveTelegram} className="space-y-4 text-xs">
          <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
            <input
              type="checkbox"
              id="tg_enabled"
              checked={tgForm.is_enabled}
              onChange={(e) => setTgForm({ ...tgForm, is_enabled: e.target.checked })}
              className="w-4 h-4 rounded bg-slate-950 border-slate-800 accent-brand-500"
            />
            <label htmlFor="tg_enabled" className="text-xs text-slate-300 font-medium cursor-pointer">
              Enable Telegram push notifications for qualified leads
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Telegram Bot Token</label>
              <input
                type="password"
                placeholder={telegram?.bot_token_masked || "123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ"}
                value={tgForm.bot_token}
                onChange={(e) => setTgForm({ ...tgForm, bot_token: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Your Telegram Chat ID</label>
              <input
                type="text"
                placeholder="e.g. 987654321"
                value={tgForm.chat_id}
                onChange={(e) => setTgForm({ ...tgForm, chat_id: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Quiet Hours Start (UTC)</label>
              <input
                type="text"
                placeholder="23:00"
                value={tgForm.quiet_hours_start}
                onChange={(e) => setTgForm({ ...tgForm, quiet_hours_start: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Quiet Hours End (UTC)</label>
              <input
                type="text"
                placeholder="08:00"
                value={tgForm.quiet_hours_end}
                onChange={(e) => setTgForm({ ...tgForm, quiet_hours_end: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <button
              type="button"
              onClick={handleTestTelegram}
              disabled={isTestingTG || !tgForm.chat_id}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
            >
              {isTestingTG ? "Sending..." : "Send Test Ping"}
            </button>

            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition-all"
            >
              {tgStatus || "Save Telegram Settings"}
            </button>
          </div>
        </form>
      </div>

      {/* 4. Privacy, Data Export & Deletion */}
      <div className="p-6 rounded-2xl bg-slate-900/40 border border-slate-800 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-400" />
            Privacy, Compliance & Data Management
          </h2>
          <p className="text-xs text-slate-400">
            Export all stored configurations and lead history, or permanently wipe your account.
          </p>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            onClick={handleExportData}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Export Stored Leads & Settings (JSON)
          </button>

          <button
            onClick={handleDeleteAccount}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Wipe Account & Lead History
          </button>
        </div>
      </div>
    </div>
  );
}
