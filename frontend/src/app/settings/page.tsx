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
  Cpu,
  Target,
  Lightbulb,
  Terminal,
  Smartphone,
  CheckCircle2,
  MessageSquare,
  Copy
} from "lucide-react";
import { api } from "@/lib/api";
import { RedditSettings, AIProviderSettings, TelegramSettings } from "@/lib/types";

const POPULAR_AI_MODELS = [
  {
    group: "Recommended & Cost-Efficient (90%+ Cheaper than Haiku)",
    models: [
      { id: "deepseek/deepseek-chat", label: "DeepSeek V3 (Natural Human-like Tone, $0.14/$0.28 per M — Recommended)" },
      { id: "google/gemini-2.0-flash-001", label: "Google Gemini 2.0 Flash (Ultra-Fast 400ms, $0.10/$0.40 per M)" },
      { id: "openai/gpt-4o-mini", label: "OpenAI GPT-4o Mini (Reliable & Fast, $0.15/$0.60 per M)" },
      { id: "google/gemini-2.0-flash-exp:free", label: "Google Gemini 2.0 Flash Experimental (100% Free on OpenRouter)" },
      { id: "meta-llama/llama-3.3-70b-instruct", label: "Meta Llama 3.3 70B Instruct (Open Source 70B, $0.12/$0.30 per M)" },
      { id: "anthropic/claude-3.5-haiku", label: "Anthropic Claude 3.5 Haiku (Pricier: $0.80/$4.00 per M)" }
    ]
  },
  {
    group: "Frontier & Advanced Reasoning",
    models: [
      { id: "anthropic/claude-3.7-sonnet", label: "Anthropic Claude 3.7 Sonnet (Latest Flagship Reasoning)" },
      { id: "anthropic/claude-3.5-sonnet", label: "Anthropic Claude 3.5 Sonnet (Superior Writing Quality)" },
      { id: "openai/gpt-4o", label: "OpenAI GPT-4o (Flagship Multimodal)" },
      { id: "openai/o3-mini", label: "OpenAI o3-mini (High-Deliberation Reasoning)" },
      { id: "deepseek/deepseek-r1", label: "DeepSeek R1 (Frontier Deep Reasoning)" },
      { id: "google/gemini-2.5-flash", label: "Google Gemini 2.5 Flash (Next-Gen)" },
      { id: "qwen/qwen-2.5-72b-instruct", label: "Qwen 2.5 72B Instruct" },
      { id: "mistralai/mistral-large-2411", label: "Mistral Large 2411" }
    ]
  },
  {
    group: "Free Models on OpenRouter (Zero Cost)",
    models: [
      { id: "google/gemini-2.0-flash-exp:free", label: "Google Gemini 2.0 Flash Experimental (Free)" },
      { id: "google/gemini-2.0-pro-exp-02-05:free", label: "Google Gemini 2.0 Pro Experimental (Free)" },
      { id: "meta-llama/llama-3.1-8b-instruct:free", label: "Meta Llama 3.1 8B Instruct (Free)" },
      { id: "deepseek/deepseek-r1:free", label: "DeepSeek R1 (Free Tier)" }
    ]
  }
];

const ALL_PRESET_IDS = new Set(POPULAR_AI_MODELS.flatMap(g => g.models.map(m => m.id)));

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
    selected_model_proposal: "deepseek/deepseek-chat",
    daily_token_limit: 250000,
    daily_spend_limit: 10.0
  });

  const [isCustomProposalModel, setIsCustomProposalModel] = useState(false);
  const [isCustomClassificationModel, setIsCustomClassificationModel] = useState(false);

  const [typesafeForm, setTypesafeForm] = useState({
    typesafe_api_key: "",
    use_jev_filtering: true,
    jev_model: "jev-latest"
  });

  const [tgForm, setTgForm] = useState({
    bot_token: "",
    chat_id: "",
    is_enabled: false,
    min_lead_score: 50,
    priority_filter: "medium_high" as "high" | "medium_high" | "all",
    high_priority_only: false,
    include_ai_draft: true,
    notify_direct_opportunities: true,
    notify_emerging_opportunities: false,
    min_direct_score: 70,
    min_emerging_score: 60,
    send_daily_market_report: false,
    quiet_hours_start: "",
    quiet_hours_end: ""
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
  const [isSyncingCommands, setIsSyncingCommands] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState<string | null>(null);
  const [customWebhookUrl, setCustomWebhookUrl] = useState("");
  const [isSettingWebhook, setIsSettingWebhook] = useState(false);
  const [webhookStatusMsg, setWebhookStatusMsg] = useState<string | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<any | null>(null);
  const [isLoadingWebhookInfo, setIsLoadingWebhookInfo] = useState(false);
  const [isDeletingWebhook, setIsDeletingWebhook] = useState(false);
  const [hasCopiedBotFather, setHasCopiedBotFather] = useState(false);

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
        if (aData.selected_model_proposal && !ALL_PRESET_IDS.has(aData.selected_model_proposal)) {
          setIsCustomProposalModel(true);
        }
        if (aData.selected_model_classification && !ALL_PRESET_IDS.has(aData.selected_model_classification)) {
          setIsCustomClassificationModel(true);
        }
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
          min_lead_score: tData.min_lead_score ?? 50,
          priority_filter: tData.priority_filter || (tData.high_priority_only ? "high" : "medium_high"),
          high_priority_only: tData.high_priority_only,
          include_ai_draft: tData.include_ai_draft ?? true,
          notify_direct_opportunities: tData.notify_direct_opportunities ?? true,
          notify_emerging_opportunities: tData.notify_emerging_opportunities ?? false,
          min_direct_score: tData.min_direct_score ?? tData.min_lead_score ?? 70,
          min_emerging_score: tData.min_emerging_score ?? 60,
          send_daily_market_report: tData.send_daily_market_report ?? false,
          quiet_hours_start: tData.quiet_hours_start || "",
          quiet_hours_end: tData.quiet_hours_end || ""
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
        selected_model_classification: aiForm.selected_model_classification.trim(),
        selected_model_proposal: aiForm.selected_model_proposal.trim(),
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
        min_lead_score: Number(tgForm.min_lead_score),
        priority_filter: tgForm.priority_filter,
        high_priority_only: tgForm.priority_filter === "high",
        include_ai_draft: tgForm.include_ai_draft,
        notify_direct_opportunities: tgForm.notify_direct_opportunities,
        notify_emerging_opportunities: tgForm.notify_emerging_opportunities,
        min_direct_score: Number(tgForm.min_direct_score),
        min_emerging_score: Number(tgForm.min_emerging_score),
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

  const handleSyncCommands = async () => {
    setIsSyncingCommands(true);
    setSyncStatusMsg(null);
    try {
      const res = await api.syncTelegramCommands();
      if (res.success) {
        setSyncStatusMsg(`Successfully registered ${res.commands_count || 12} commands with Telegram Bot API! The "/" autocomplete menu is now active in your Telegram app.`);
        setTimeout(() => setSyncStatusMsg(null), 8000);
      } else {
        alert("Failed to sync bot commands: " + (res.error || "Unknown error"));
      }
    } catch (err: any) {
      alert("Failed to sync commands: " + err.message);
    } finally {
      setIsSyncingCommands(false);
    }
  };

  const handleSetupWebhook = async () => {
    setIsSettingWebhook(true);
    setWebhookStatusMsg(null);
    try {
      const res = await api.setupTelegramWebhook(customWebhookUrl || undefined);
      if (res.success) {
        setWebhookStatusMsg("Webhook and slash commands successfully registered with Telegram!");
        setTimeout(() => setWebhookStatusMsg(null), 8000);
      } else {
        alert("Webhook setup failed: " + (res.error || "Check your bot token"));
      }
    } catch (err: any) {
      alert("Webhook setup error: " + err.message);
    } finally {
      setIsSettingWebhook(false);
    }
  };

  const handleCheckWebhook = async () => {
    setIsLoadingWebhookInfo(true);
    try {
      const res = await api.getTelegramWebhookInfo();
      if (res.success) {
        setWebhookInfo(res.webhook_info);
      } else {
        alert("Failed to get webhook info: " + (res.error || "Unknown error"));
      }
    } catch (err: any) {
      alert("Error checking webhook: " + err.message);
    } finally {
      setIsLoadingWebhookInfo(false);
    }
  };

  const handleDeleteWebhook = async () => {
    setIsDeletingWebhook(true);
    try {
      const res = await api.deleteTelegramWebhook();
      if (res.success) {
        setWebhookStatusMsg("Webhook removed from Telegram! Long-polling is now active for local development.");
        setWebhookInfo({ url: "", pending_update_count: 0 });
        setTimeout(() => setWebhookStatusMsg(null), 8000);
      } else {
        alert("Failed to remove webhook: " + (res.error || "Unknown error"));
      }
    } catch (err: any) {
      alert("Error clearing webhook: " + err.message);
    } finally {
      setIsDeletingWebhook(false);
    }
  };

  const handleCopyBotFather = () => {
    const text = `health - System health, APIs status & past scan cycles
scan - Trigger an immediate live scan for leads
leads - View latest qualified freelance leads
stats - Leads count, priorities & source breakdown
analytics - Outcome conversion funnels & win rates
market - Market research niches & demand gaps
communities - Candidate communities & yield rankings
sources - Multi-source adapter health & telemetry
pipeline - Decision funnel & rejection reasons breakdown
outbox - Notification outbox queue delivery status
services - Active service profiles & preferences
help - Show complete bot commands & action guide`;
    navigator.clipboard.writeText(text);
    setHasCopiedBotFather(true);
    setTimeout(() => setHasCopiedBotFather(false), 3000);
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

          <div className="space-y-3">
            {/* Proposal Generation Model */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="block font-semibold text-slate-300">
                  Proposal & Outreach Generation Model
                </label>
                <a
                  href="https://openrouter.ai/models"
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-brand-400 hover:text-brand-300 flex items-center gap-1"
                >
                  Browse models on OpenRouter <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={isCustomProposalModel ? "__custom__" : aiForm.selected_model_proposal}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setIsCustomProposalModel(true);
                    } else {
                      setIsCustomProposalModel(false);
                      setAIForm({ ...aiForm, selected_model_proposal: e.target.value });
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500 text-xs"
                >
                  {POPULAR_AI_MODELS.map((group) => (
                    <optgroup key={group.group} label={group.group}>
                      {group.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="__custom__">✏️ Custom Model (type any OpenRouter ID)...</option>
                </select>

                {isCustomProposalModel ? (
                  <input
                    type="text"
                    placeholder="e.g. anthropic/claude-3-opus or deepseek/deepseek-chat"
                    value={aiForm.selected_model_proposal}
                    onChange={(e) => setAIForm({ ...aiForm, selected_model_proposal: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-brand-500/50 text-slate-200 font-mono text-xs focus:outline-none focus:border-brand-500"
                  />
                ) : (
                  <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 font-mono flex items-center truncate">
                    ID: {aiForm.selected_model_proposal}
                  </div>
                )}
              </div>
            </div>

            {/* Classification Model */}
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-300">
                Lead Classification & Intent Extraction Model
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={isCustomClassificationModel ? "__custom__" : aiForm.selected_model_classification}
                  onChange={(e) => {
                    if (e.target.value === "__custom__") {
                      setIsCustomClassificationModel(true);
                    } else {
                      setIsCustomClassificationModel(false);
                      setAIForm({ ...aiForm, selected_model_classification: e.target.value });
                    }
                  }}
                  className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-brand-500 text-xs"
                >
                  {POPULAR_AI_MODELS.map((group) => (
                    <optgroup key={group.group} label={group.group}>
                      {group.models.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                  <option value="__custom__">✏️ Custom Model (type any OpenRouter ID)...</option>
                </select>

                {isCustomClassificationModel ? (
                  <input
                    type="text"
                    placeholder="e.g. meta-llama/llama-3.3-70b-instruct"
                    value={aiForm.selected_model_classification}
                    onChange={(e) => setAIForm({ ...aiForm, selected_model_classification: e.target.value })}
                    className="w-full p-2.5 rounded-xl bg-slate-950 border border-brand-500/50 text-slate-200 font-mono text-xs focus:outline-none focus:border-brand-500"
                  />
                ) : (
                  <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 font-mono flex items-center truncate">
                    ID: {aiForm.selected_model_classification}
                  </div>
                )}
              </div>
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
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-sky-500 font-mono text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Your Telegram Chat ID</label>
              <input
                type="text"
                placeholder="e.g. 987654321"
                value={tgForm.chat_id}
                onChange={(e) => setTgForm({ ...tgForm, chat_id: e.target.value })}
                className="w-full p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 focus:outline-none focus:border-sky-500 font-mono text-xs"
              />
            </div>
          </div>

          {/* Priority filter selector */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <label className="block font-semibold text-slate-300">
                Lead Priority Alert Filter
              </label>
              <span className="text-[11px] text-slate-500">
                Active: <span className="text-white font-semibold capitalize">{tgForm.priority_filter.replace("_", " & ")}</span>
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Select which lead priorities are dispatched to your Telegram bot in real time.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              {/* High Priority Only */}
              <button
                type="button"
                onClick={() => setTgForm({ ...tgForm, priority_filter: "high", high_priority_only: true })}
                className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                  tgForm.priority_filter === "high"
                    ? "bg-rose-500/10 border-rose-500/50 ring-1 ring-rose-500/30 text-white"
                    : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-rose-400">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    High Priority Only
                  </div>
                  {tgForm.priority_filter === "high" && <Check className="w-4 h-4 text-rose-400" />}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Only leads scoring ≥ 70 with concrete budgets, confirmed hiring intent, and exact skill matches.
                </p>
                <span className="text-[10px] font-mono text-rose-300/80 bg-rose-500/10 px-2 py-0.5 rounded w-fit">
                  Score ≥ 70 (Top Tier)
                </span>
              </button>

              {/* Medium & High Priority */}
              <button
                type="button"
                onClick={() => setTgForm({ ...tgForm, priority_filter: "medium_high", high_priority_only: false })}
                className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                  tgForm.priority_filter === "medium_high"
                    ? "bg-amber-500/10 border-amber-500/50 ring-1 ring-amber-500/30 text-white"
                    : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-amber-400">
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                    Medium & High Priority
                  </div>
                  {tgForm.priority_filter === "medium_high" && <Check className="w-4 h-4 text-amber-400" />}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  All leads scoring ≥ 50. Balanced alerts capturing high intent and standard client inquiries.
                </p>
                <span className="text-[10px] font-mono text-amber-300/80 bg-amber-500/10 px-2 py-0.5 rounded w-fit">
                  Score ≥ 50 (Recommended)
                </span>
              </button>

              {/* All Leads */}
              <button
                type="button"
                onClick={() => setTgForm({ ...tgForm, priority_filter: "all", high_priority_only: false })}
                className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-2 ${
                  tgForm.priority_filter === "all"
                    ? "bg-emerald-500/10 border-emerald-500/50 ring-1 ring-emerald-500/30 text-white"
                    : "bg-slate-950/60 border-slate-800 text-slate-300 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-400">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    All Qualified Leads
                  </div>
                  {tgForm.priority_filter === "all" && <Check className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[11px] text-slate-400 leading-snug">
                  Every discovered post meeting the minimum score threshold (High, Medium, and Low priorities).
                </p>
                <span className="text-[10px] font-mono text-emerald-300/80 bg-emerald-500/10 px-2 py-0.5 rounded w-fit">
                  Maximum Lead Volume
                </span>
              </button>
            </div>
          </div>

          {/* Opportunity Class Notification Preferences */}
          <div className="space-y-3 pt-2 border-t border-slate-800">
            <div>
              <label className="block font-semibold text-slate-300">
                Opportunity Class Notification Preferences
              </label>
              <p className="text-[11px] text-slate-400">
                Control which opportunity categories trigger real-time push alerts to your Telegram bot.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Class A: Direct Opportunities */}
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="tg_notify_direct"
                    checked={tgForm.notify_direct_opportunities}
                    onChange={(e) => setTgForm({ ...tgForm, notify_direct_opportunities: e.target.checked })}
                    className="w-4 h-4 mt-0.5 rounded bg-slate-950 border-slate-800 accent-emerald-500 cursor-pointer"
                  />
                  <div>
                    <label htmlFor="tg_notify_direct" className="text-xs text-slate-200 font-semibold cursor-pointer flex items-center gap-1.5">
                      <Target className="w-3.5 h-3.5 text-emerald-400" />
                      Class A: Direct Opportunities
                    </label>
                    <p className="text-[11px] text-slate-400 leading-tight pt-1">
                      Posts with explicit hiring intent, stated budgets, quotes requested, or stated rates.
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                    <span>Direct Score Threshold</span>
                    <span className="font-mono text-[11px] text-emerald-400 font-bold">≥ {tgForm.min_direct_score}</span>
                  </div>
                  <input
                    type="range"
                    min="40"
                    max="90"
                    step="5"
                    value={tgForm.min_direct_score}
                    onChange={(e) => setTgForm({ ...tgForm, min_direct_score: parseInt(e.target.value) || 70 })}
                    className="w-full accent-emerald-500 cursor-pointer"
                    disabled={!tgForm.notify_direct_opportunities}
                  />
                </div>
              </div>

              {/* Class B: Emerging Opportunities */}
              <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-3">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="tg_notify_emerging"
                    checked={tgForm.notify_emerging_opportunities}
                    onChange={(e) => setTgForm({ ...tgForm, notify_emerging_opportunities: e.target.checked })}
                    className="w-4 h-4 mt-0.5 rounded bg-slate-950 border-slate-800 accent-amber-500 cursor-pointer"
                  />
                  <div>
                    <label htmlFor="tg_notify_emerging" className="text-xs text-slate-200 font-semibold cursor-pointer flex items-center gap-1.5">
                      <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
                      Class B: Emerging Opportunities
                    </label>
                    <p className="text-[11px] text-slate-400 leading-tight pt-1">
                      Workflow bottlenecks, automation inquiries, or integration signals evaluated as discovery hypotheses.
                    </p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80">
                  <div className="flex items-center justify-between text-xs text-slate-300 mb-1">
                    <span>Emerging Score Threshold</span>
                    <span className="font-mono text-[11px] text-amber-400 font-bold">≥ {tgForm.min_emerging_score}</span>
                  </div>
                  <input
                    type="range"
                    min="30"
                    max="80"
                    step="5"
                    value={tgForm.min_emerging_score}
                    onChange={(e) => setTgForm({ ...tgForm, min_emerging_score: parseInt(e.target.value) || 60 })}
                    className="w-full accent-amber-500 cursor-pointer"
                    disabled={!tgForm.notify_emerging_opportunities}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Lead score & Draft options */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <label className="font-semibold text-slate-300">Minimum Score Threshold</label>
                <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-sky-400 border border-slate-700">
                  ≥ {tgForm.min_lead_score} / 100
                </span>
              </div>
              <input
                type="range"
                min="30"
                max="90"
                step="5"
                value={tgForm.min_lead_score}
                onChange={(e) => setTgForm({ ...tgForm, min_lead_score: parseInt(e.target.value) || 50 })}
                className="w-full accent-sky-500 cursor-pointer"
              />
              <p className="text-[10px] text-slate-500 leading-tight">
                Posts below score {tgForm.min_lead_score} remain visible in the web dashboard but will not ping Telegram.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 flex flex-col justify-between">
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  id="tg_include_draft"
                  checked={tgForm.include_ai_draft}
                  onChange={(e) => setTgForm({ ...tgForm, include_ai_draft: e.target.checked })}
                  className="w-4 h-4 mt-0.5 rounded bg-slate-950 border-slate-800 accent-sky-500 cursor-pointer"
                />
                <div>
                  <label htmlFor="tg_include_draft" className="text-xs text-slate-200 font-semibold cursor-pointer block">
                    Include AI Outreach DM Draft
                  </label>
                  <p className="text-[11px] text-slate-400 leading-tight pt-1">
                    Adds the pre-crafted outreach proposal directly inside Telegram so you can copy and send to the client with one tap.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">Quiet Hours Start (UTC)</label>
              <input
                type="text"
                placeholder="Leave blank for 24/7 alerts"
                value={tgForm.quiet_hours_start}
                onChange={(e) => setTgForm({ ...tgForm, quiet_hours_start: e.target.value })}
                className="w-full p-2.5 rounded-lg bg-[#090b10] border border-[#1c2331] text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Leave empty to disable quiet hours completely (alerts delivered 24/7).</span>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">Quiet Hours End (UTC)</label>
              <input
                type="text"
                placeholder="Leave blank for 24/7 alerts"
                value={tgForm.quiet_hours_end}
                onChange={(e) => setTgForm({ ...tgForm, quiet_hours_end: e.target.value })}
                className="w-full p-2.5 rounded-lg bg-[#090b10] border border-[#1c2331] text-xs text-slate-200 focus:outline-none focus:border-blue-500"
              />
              <span className="text-[10px] text-slate-500 mt-1 block">Format: HH:MM in UTC (e.g. 17:30 to 02:30 for Indian night).</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncCommands}
                disabled={isSyncingCommands}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-sky-950/80 hover:bg-sky-900 text-sky-300 border border-sky-800/60 transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                title="Registers bot slash commands (/scan, /leads, /health, etc.) with Telegram Bot API setMyCommands"
              >
                <Terminal className="w-3.5 h-3.5" />
                {isSyncingCommands ? "Syncing Commands..." : "Sync Commands to Telegram"}
              </button>

              <button
                type="button"
                onClick={handleTestTelegram}
                disabled={isTestingTG || !tgForm.chat_id}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors disabled:opacity-50"
              >
                {isTestingTG ? "Sending..." : "Send Test Ping"}
              </button>
            </div>

            <button
              type="submit"
              className="px-5 py-2 rounded-xl text-xs font-semibold bg-brand-600 hover:bg-brand-500 text-white shadow-sm transition-all"
            >
              {tgStatus || "Save Telegram Settings"}
            </button>
          </div>
        </form>

        {syncStatusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span className="leading-relaxed">{syncStatusMsg}</span>
          </div>
        )}

        {/* Mobile Bot Webhook Gateway & Inbound Diagnostics */}
        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-sky-400" />
              <h3 className="text-xs font-bold text-slate-200">Mobile Bot Webhook & Inbound Gateway</h3>
            </div>
            <span className="text-[11px] text-slate-400 font-mono">
              /api/v1/telegram/webhook
            </span>
          </div>

          <p className="text-[11px] text-slate-400 leading-relaxed">
            In cloud deployments (Cloudflare Worker or production domain), Telegram delivers instant push callbacks. In local development on localhost, you can either enter a public tunnel URL (ngrok/Cloudflare tunnel), or click <b>"Clear Webhook"</b> to use automatic background polling.
          </p>

          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="https://your-public-tunnel.ngrok-free.app (optional custom webhook URL)"
              value={customWebhookUrl}
              onChange={(e) => setCustomWebhookUrl(e.target.value)}
              className="flex-1 p-2.5 rounded-xl bg-slate-900 border border-slate-800 text-slate-200 font-mono text-xs focus:outline-none focus:border-sky-500"
            />
            <button
              type="button"
              onClick={handleSetupWebhook}
              disabled={isSettingWebhook}
              className="px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all shrink-0 disabled:opacity-50"
            >
              {isSettingWebhook ? "Registering..." : "Register Webhook"}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleCheckWebhook}
              disabled={isLoadingWebhookInfo}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 transition-colors disabled:opacity-50"
            >
              {isLoadingWebhookInfo ? "Checking..." : "Inspect Live Webhook Status"}
            </button>

            <button
              type="button"
              onClick={handleDeleteWebhook}
              disabled={isDeletingWebhook}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 transition-colors disabled:opacity-50"
              title="Deletes active webhook from Telegram API so long polling can run in local development without HTTP 409 conflict"
            >
              {isDeletingWebhook ? "Removing..." : "Clear Webhook (Enable Local Polling)"}
            </button>
          </div>

          {webhookInfo && (
            <div className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5 text-[11px] font-mono">
              <div className="text-slate-300 font-sans font-bold text-xs flex items-center justify-between">
                <span>Telegram API Live Webhook Diagnostic:</span>
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                  webhookInfo.url ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                }`}>
                  {webhookInfo.url ? "Webhook Active" : "Polling Active"}
                </span>
              </div>
              <div className="text-slate-400">
                <span className="text-slate-500">Registered URL:</span> {webhookInfo.url || "None (Using long polling)"}
              </div>
              <div className="text-slate-400">
                <span className="text-slate-500">Pending Telegram Updates:</span> <span className="text-sky-300 font-semibold">{webhookInfo.pending_update_count ?? 0}</span>
              </div>
              {webhookInfo.last_error_message && (
                <div className="text-rose-400">
                  <span className="text-rose-500 font-bold">Last Error:</span> {webhookInfo.last_error_message}
                </div>
              )}
            </div>
          )}

          {webhookStatusMsg && (
            <p className="text-[11px] text-emerald-400 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {webhookStatusMsg}
            </p>
          )}
        </div>

        {/* Telegram Command Center & Slash Commands Cheatsheet */}
        <div className="p-4 rounded-xl bg-slate-950/60 border border-slate-800/80 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-sky-400" />
              <h3 className="text-xs font-bold text-slate-200">Telegram Bot Command Center & Mobile Actions</h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyBotFather}
                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-sky-300 border border-slate-800 transition-colors flex items-center gap-1"
                title="Copies commands in BotFather /setcommands format"
              >
                {hasCopiedBotFather ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                {hasCopiedBotFather ? "Copied for @BotFather!" : "Copy for @BotFather"}
              </button>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
                12 Commands
              </span>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 space-y-1 text-xs text-sky-300">
            <p className="font-semibold text-slate-100 flex items-center gap-1.5">
              <Lightbulb className="w-4 h-4 text-sky-400" />
              How to see commands in Telegram:
            </p>
            <p className="text-[11px] text-sky-200/90 leading-relaxed">
              1. Tap the <b>[Menu]</b> button next to the chat text bar or type <code className="px-1 py-0.5 rounded bg-slate-900 font-mono">/</code> in your chat.<br />
              2. If Telegram has cached old commands, force-close and restart your Telegram app, or copy the commands above and send <code className="px-1 py-0.5 rounded bg-slate-900 font-mono">/setcommands</code> to <b>@BotFather</b>.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {[
              { cmd: "/health", desc: "Inspect system health, APIs status, and past 10 scan cycles", badge: "Diagnostic" },
              { cmd: "/scan", desc: "Trigger an immediate live scan cycle across configured communities", badge: "Action" },
              { cmd: "/leads", desc: "List top 5 qualified leads with score, class, budget & direct link", badge: "Leads" },
              { cmd: "/lead <id>", desc: "Deep dive inspection of a specific lead with full breakdown", badge: "Leads" },
              { cmd: "/strategy <id>", desc: "Generate tactical 3-step client acquisition strategy & proposal", badge: "AI Strategic" },
              { cmd: "/draft <id>", desc: "Generate tailored outreach message customized to client need", badge: "AI Proposal" },
              { cmd: "/stats", desc: "Overview of discovered leads, priority distribution & pipeline status", badge: "Metrics" },
              { cmd: "/analytics", desc: "Conversion funnels, win rate & outcome statistics", badge: "Analytics" },
              { cmd: "/market", desc: "Inspect top 3 daily market niches and customer problems", badge: "Market" },
              { cmd: "/communities", desc: "Subreddit yield rankings and qualified lead performance", badge: "Sources" },
              { cmd: "/sources", desc: "Multi-source adapter health, posts examined & telemetry", badge: "Telemetry" },
              { cmd: "/pipeline", desc: "Decision funnel drop-off and rejection reason code breakdown", badge: "Pipeline" },
              { cmd: "/outbox", desc: "Review notification outbox queue, pending alerts & retries", badge: "Outbox" },
              { cmd: "/services", desc: "Active service profiles, keywords and hourly rate preferences", badge: "Config" },
              { cmd: "/help", desc: "Display complete mobile cheat sheet with all action buttons", badge: "Guide" }
            ].map((item, idx) => (
              <div key={idx} className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800/80 flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-mono text-xs font-bold text-sky-300">{item.cmd}</div>
                  <div className="text-[11px] text-slate-400 leading-snug">{item.desc}</div>
                </div>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 shrink-0">
                  {item.badge}
                </span>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-lg bg-slate-900/50 border border-slate-800 space-y-1.5 text-[11px] text-slate-400">
            <div className="font-semibold text-slate-300 flex items-center gap-1.5">
              <MessageSquare className="w-3.5 h-3.5 text-brand-400" />
              Inline Interactive Keyboard Buttons:
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">👍 Mark Relevant</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">👎 Reject</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">⭐ Pursue</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">🚀 Approach Strategy</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">✍️ Draft Proposal</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">🏆 Won</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">❌ Lost</span>
            </div>
          </div>
        </div>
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
