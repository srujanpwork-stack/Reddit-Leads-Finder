import { TelegramConfig, Lead, DiscoveredPost, UserServiceProfile } from "./types";

export function escapeHtml(text?: string | null): string {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export class TelegramService {
  static API_BASE = "https://api.telegram.org";

  /**
   * Checks if current time is within user's quiet hours (supports midnight wrap).
   */
  static isInQuietHours(config: TelegramConfig, currentDt?: Date): boolean {
    if (!config.quiet_hours_start || !config.quiet_hours_end) {
      return false;
    }

    const now = currentDt || new Date();
    const currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();

    try {
      const [startH, startM] = config.quiet_hours_start.split(":").map(Number);
      const [endH, endM] = config.quiet_hours_end.split(":").map(Number);

      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      if (startMinutes <= endMinutes) {
        return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
      } else {
        // Wraps midnight (e.g. 23:00 to 08:00)
        return currentMinutes >= startMinutes || currentMinutes <= endMinutes;
      }
    } catch {
      return false;
    }
  }

  /**
   * Formats lead notification using Telegram HTML markup.
   */
  static formatLeadMessage(
    lead: Lead,
    post: DiscoveredPost,
    service?: UserServiceProfile | null,
    includeDraft: boolean = true,
    dmDraftText?: string | null,
    webBaseUrl: string = "https://reddit-leads-finder.reddit-lead-finder.workers.dev"
  ): string {
    const oppClass = lead.opportunity_class || "direct";
    const budgetStatus = lead.budget_status || "unstated";
    const deadlineStatus = lead.deadline_status || "unstated";

    const headerLine = oppClass === "emerging"
      ? `<b>💡 Class B: Emerging Opportunity (Hypothesis) — ${(lead.priority || "high").toUpperCase()} PRIORITY</b>\n`
      : `<b>🔥 Class A: Direct Opportunity — ${(lead.priority || "high").toUpperCase()} PRIORITY</b>\n`;

    const serviceName = escapeHtml(service ? service.service_name : "General Freelance");
    const subreddit = escapeHtml(post.subreddit);
    const score = lead.total_score;

    let whyMatched = "Explicit client request, relevant service match, and high buying intent.";
    let hypothesisLine = "";
    if (lead.score_explanation) {
      try {
        const parsed = JSON.parse(lead.score_explanation);
        if (parsed.evidence_quotes && parsed.evidence_quotes.length > 0) {
          whyMatched = parsed.evidence_quotes[0];
        }
        if (oppClass === "emerging" && parsed.opportunity_rationale) {
          hypothesisLine = `<b>Hypothesis:</b> ${escapeHtml(parsed.opportunity_rationale)}\n`;
        }
      } catch {}
    }

    let budgetBadge = "Unstated (Inquire during discovery)";
    if (budgetStatus === "explicit") {
      budgetBadge = "Explicit (Stated in post)";
    } else if (budgetStatus === "unpaid") {
      budgetBadge = "Unpaid / Equity (Proceed with caution)";
    }

    const isMock = post.reddit_post_id?.startsWith("rd_") || post.reddit_post_id?.startsWith("demo_");
    const redditLink = isMock
      ? `<b>Subreddit:</b> <a href="https://www.reddit.com/r/${subreddit}">r/${subreddit}</a>`
      : `<b>Original Post:</b> <a href="${escapeHtml(post.url)}">View on Reddit</a>`;

    const lines = [
      headerLine,
      `<b>Service:</b> ${serviceName}`,
      `<b>Subreddit:</b> r/${subreddit}`,
      `<b>Lead Score:</b> ${score}/100`,
      `<b>Budget:</b> ${budgetBadge}`,
    ];

    if (deadlineStatus === "explicit") {
      lines.push("<b>Timeline:</b> Explicit deadline stated");
    }

    lines.push(
      `\n<b>Post:</b> ${escapeHtml(post.title)}\n`,
      hypothesisLine,
      `<b>Why it matched:</b> ${escapeHtml(whyMatched)}\n`,
      redditLink
    );

    const filteredLines = lines.filter(Boolean);

    if (includeDraft && dmDraftText) {
      const truncated = dmDraftText.length > 600 ? dmDraftText.slice(0, 590) + "..." : dmDraftText;
      filteredLines.push(`\n<b>Suggested DM:</b>\n<i>"${escapeHtml(truncated)}"</i>`);
    }

    const leadUrl = `${webBaseUrl}/leads?lead=${lead.id}`;
    filteredLines.push("\n<b>Quick Feedback:</b>");
    filteredLines.push(
      `<a href="${leadUrl}&action=feedback&feedback=relevant">[👍 Relevant]</a>  ` +
      `<a href="${leadUrl}&action=feedback&feedback=not_relevant">[👎 Not Relevant]</a>  ` +
      `<a href="${leadUrl}&action=feedback&feedback=pursued">[🚀 Pursued]</a>`
    );
    filteredLines.push(`\n<b>Dashboard:</b> <a href="${leadUrl}">Open Lead Details</a>`);

    return filteredLines.join("\n");
  }

  /**
   * Formats interactive inline keyboard for lead alert.
   */
  static formatLeadKeyboard(leadId: number, postUrl?: string): any {
    const rows: any[][] = [
      [
        { text: "👍 Relevant", callback_data: `fb:${leadId}:relevant` },
        { text: "👎 Not Relevant", callback_data: `fb:${leadId}:not_relevant` },
        { text: "🚀 Pursued", callback_data: `fb:${leadId}:pursued` }
      ],
      [
        { text: "🎯 View Strategy", callback_data: `strategy:${leadId}` },
        { text: "📝 Outreach Draft", callback_data: `draft:${leadId}` }
      ]
    ];
    if (postUrl) {
      rows.push([{ text: "🔗 Open Post", url: postUrl }]);
    }
    return { inline_keyboard: rows };
  }

  /**
   * Answers a Telegram callback query to dismiss client loading spinners.
   */
  static async answerCallbackQuery(
    botToken: string,
    callbackQueryId: string,
    text?: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!botToken || !callbackQueryId) {
      return { success: false, error: "Missing botToken or callbackQueryId" };
    }
    try {
      const resp = await fetch(`${this.API_BASE}/bot${botToken}/answerCallbackQuery`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          callback_query_id: callbackQueryId,
          text: text || "Action processed!",
          show_alert: false
        })
      });
      return { success: resp.ok };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Sends raw message via Telegram Bot API with optional inline keyboard.
   */
  static async sendTelegramRaw(
    botToken: string,
    chatId: string,
    text: string,
    replyMarkup?: any
  ): Promise<{ success: boolean; error?: string }> {
    if (!botToken || !chatId) {
      return { success: false, error: "Missing Telegram bot token or chat ID" };
    }

    try {
      const payload: any = {
        chat_id: chatId,
        text,
        parse_mode: "HTML",
        disable_web_page_preview: true
      };
      if (replyMarkup) {
        payload.reply_markup = replyMarkup;
      }

      const resp = await fetch(`${this.API_BASE}/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (resp.ok) {
        return { success: true };
      } else {
        const errText = await resp.text();
        return { success: false, error: `Telegram error (${resp.status}): ${errText.slice(0, 200)}` };
      }
    } catch (e: any) {
      return { success: false, error: `Network error sending Telegram alert: ${e.message || String(e)}` };
    }
  }

  static DEFAULT_BOT_COMMANDS = [
    { command: "health", description: "System health, APIs status & past scan cycles" },
    { command: "scan", description: "Trigger an immediate live scan for leads" },
    { command: "leads", description: "View latest qualified freelance leads" },
    { command: "stats", description: "Leads count, priorities & source breakdown" },
    { command: "analytics", description: "Outcome conversion funnels & win rates" },
    { command: "market", description: "Market research niches & demand gaps" },
    { command: "communities", description: "Candidate communities & yield rankings" },
    { command: "sources", description: "Multi-source adapter health & telemetry" },
    { command: "pipeline", description: "Decision funnel & rejection reasons breakdown" },
    { command: "outbox", description: "Notification outbox queue delivery status" },
    { command: "services", description: "Active service profiles & preferences" },
    { command: "help", description: "Show complete bot commands & action guide" }
  ];

  /**
   * Registers bot command autocomplete menu with Telegram Bot API via setMyCommands,
   * sets the scope for all private chats, and activates the chat menu button.
   */
  static async registerBotCommands(botToken: string): Promise<{ success: boolean; commands_count?: number; error?: string }> {
    if (!botToken) return { success: false, error: "Missing botToken" };
    try {
      // 1. Default commands
      const res = await fetch(`${this.API_BASE}/bot${botToken}/setMyCommands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commands: this.DEFAULT_BOT_COMMANDS })
      });
      const data: any = await res.json();

      // 2. All private chats scope
      await fetch(`${this.API_BASE}/bot${botToken}/setMyCommands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commands: this.DEFAULT_BOT_COMMANDS,
          scope: { type: "all_private_chats" }
        })
      });

      // 3. Activate Menu Button in chats
      await fetch(`${this.API_BASE}/bot${botToken}/setChatMenuButton`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ menu_button: { type: "commands" } })
      });

      return {
        success: Boolean(data?.ok),
        commands_count: this.DEFAULT_BOT_COMMANDS.length,
        error: data?.description
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Inspects current webhook status, URL, pending update count, and last delivery errors from Telegram.
   */
  static async getWebhookInfo(botToken: string): Promise<{ success: boolean; webhook_info?: any; error?: string }> {
    if (!botToken) return { success: false, error: "Missing botToken" };
    try {
      const res = await fetch(`${this.API_BASE}/bot${botToken}/getWebhookInfo`);
      const data: any = await res.json();
      return {
        success: Boolean(data?.ok),
        webhook_info: data?.result || {}
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Deletes webhook registration so long polling (getUpdates) can operate without 409 conflict.
   */
  static async deleteWebhook(botToken: string): Promise<{ success: boolean; result?: any; error?: string }> {
    if (!botToken) return { success: false, error: "Missing botToken" };
    try {
      const res = await fetch(`${this.API_BASE}/bot${botToken}/deleteWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ drop_pending_updates: false })
      });
      const data: any = await res.json();
      return {
        success: Boolean(data?.ok),
        result: data
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Tests Telegram credentials by sending a live ping and auto-registers slash commands.
   */
  static async sendTestMessage(botToken: string, chatId: string): Promise<{ success: boolean; message: string }> {
    // Automatically register autocomplete commands with Telegram
    await this.registerBotCommands(botToken);

    const text = `🚀 <b>Reddit Freelance Lead Finder</b>\n\n` +
      `Telegram notification test successful! Your bot is connected and will receive instant alerts ` +
      `for high-priority opportunities matching your services.`;

    const result = await this.sendTelegramRaw(botToken, chatId, text);
    if (result.success) {
      return { success: true, message: "Test message delivered successfully to Telegram! Bot commands synced." };
    }
    return { success: false, message: result.error || "Failed to deliver Telegram test message" };
  }

  /**
   * Formats comprehensive system health and past 10 scan cycles for /health command.
   */
  static formatHealthMessage(data: {
    timestamp: string;
    scanIntervalMinutes: number;
    reddit: {
      status: "healthy" | "degraded" | "error";
      lastScanAt: string | null;
      postsExaminedTotal: number;
      lastError: string | null;
    };
    ai: {
      status: "healthy" | "degraded" | "error";
      provider: string;
      model: string;
      isConfigured: boolean;
      lastError: string | null;
    };
    jev: {
      status: "healthy" | "degraded";
      model: string;
      enabled: boolean;
      lastError: string | null;
    };
    telegram: {
      status: "healthy" | "disconnected";
      chatId: string;
      totalSent: number;
    };
    recentRuns: Array<{
      id: number;
      startedAt: string;
      completedAt: string | null;
      durationMs: number | null;
      itemsProcessed: number;
      status: string;
      leadsCreated: number;
      errorSummary: string | null;
    }>;
    activeServicesCount: number;
    totalLeadsCount: number;
  }): string {
    const isOverallHealthy = data.reddit.status === "healthy" && data.ai.status !== "error";
    const overallEmoji = isOverallHealthy ? "🟢" : (data.reddit.status === "error" || data.ai.status === "error" ? "🔴" : "🟡");
    const overallText = isOverallHealthy ? "Operational" : (overallEmoji === "🔴" ? "Errors Detected" : "Degraded / Retrying");

    const lines: string[] = [
      `🩺 <b>Reddit Freelance Leads Finder — Health Report</b>`,
      `<i>Status as of ${escapeHtml(data.timestamp)}</i>\n`,
      `<b>Overall Status:</b> ${overallEmoji} <b>${overallText}</b>`,
      `<b>Scan Schedule:</b> Every ${data.scanIntervalMinutes} minutes (Cloudflare Cron)\n`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `<b>🔌 External Services & APIs</b>`,
      `• <b>Reddit Feed (Arctic Shift):</b> ${data.reddit.status === "healthy" ? "🟢 Operational" : (data.reddit.status === "degraded" ? "🟡 Retrying" : "🔴 Failing")}`,
    ];

    if (data.reddit.lastError) {
      lines.push(`  ↳ <i>Recent issue: ${escapeHtml(data.reddit.lastError.slice(0, 100))}</i>`);
    }

    lines.push(
      `• <b>AI Outreach (OpenRouter):</b> ${data.ai.status === "healthy" ? "🟢 Operational" : (data.ai.status === "degraded" ? "🟡 Fallback active" : "🔴 Error")} (<code>${escapeHtml(data.ai.model)}</code>)`
    );
    if (data.ai.lastError) {
      lines.push(`  ↳ <i>Recent issue: ${escapeHtml(data.ai.lastError.slice(0, 100))}</i>`);
    }

    lines.push(
      `• <b>Jev Decision Model:</b> ${data.jev.status === "healthy" ? "🟢 Active" : "🟡 Simulation"} (<code>${escapeHtml(data.jev.model)}</code>)`,
      `• <b>Telegram Bot:</b> 🟢 Connected (Chat ID: <code>${escapeHtml(data.telegram.chatId)}</code>)\n`,
      `━━━━━━━━━━━━━━━━━━━━`,
      `<b>⏱ Past 10 Scan Cycles (Last ~60 mins)</b>`
    );

    if (!data.recentRuns || data.recentRuns.length === 0) {
      lines.push(`<i>No scan cycles recorded yet. A scan runs every ${data.scanIntervalMinutes} minutes.</i>`);
    } else {
      const numbers = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
      const nowMs = Date.now();
      data.recentRuns.slice(0, 10).forEach((run, idx) => {
        const num = numbers[idx] || `[${idx + 1}]`;
        const runDt = new Date(run.startedAt.endsWith("Z") ? run.startedAt : run.startedAt + " UTC");
        const minsAgo = isNaN(runDt.getTime()) ? 0 : Math.max(0, Math.round((nowMs - runDt.getTime()) / 60000));
        const timeStr = isNaN(runDt.getTime())
          ? run.startedAt
          : `${String(runDt.getUTCHours()).padStart(2, "0")}:${String(runDt.getUTCMinutes()).padStart(2, "0")} UTC`;

        const statusBadge = run.status === "completed" ? "OK" : (run.status === "degraded" ? "WARN" : "ERR");
        const statusIcon = run.status === "completed" ? "✅" : (run.status === "degraded" ? "⚠️" : "❌");
        const durationStr = run.durationMs ? `${(run.durationMs / 1000).toFixed(1)}s` : "-";

        lines.push(
          `${num} ${timeStr} (${minsAgo}m ago) — <b>${run.itemsProcessed} posts</b> | <b>${run.leadsCreated} leads</b> [${statusIcon} ${statusBadge}] (${durationStr})`
        );
        if (run.errorSummary) {
          lines.push(`   ↳ <i>⚠️ ${escapeHtml(run.errorSummary.slice(0, 90))}</i>`);
        }
      });
    }

    lines.push(
      `\n━━━━━━━━━━━━━━━━━━━━`,
      `<b>💡 Why leads are rare:</b>`,
      `The bot scans <b>target freelance & client subreddits</b> every 6 minutes (~250 posts/scan).`,
      `Over 99% of Reddit posts are developer showcases, W-2 jobs, or unrelated gigs. The engine strictly passes only genuine freelance clients seeking your active services (<b>AI Agents</b>, <b>n8n/Zapier</b>, <b>Python Automation</b>).`
    );

    return lines.join("\n");
  }

  /**
   * Sets up Telegram Webhook and registers bot commands with Telegram API.
   */
  static async setupWebhook(
    botToken: string,
    originUrl: string,
    customWebhookUrl?: string | null
  ): Promise<{ success: boolean; webhookResult?: any; commandsResult?: any; error?: string }> {
    if (!botToken) return { success: false, error: "Missing botToken" };
    const webhookUrl = customWebhookUrl ? customWebhookUrl.trim() : `${originUrl.replace(/\/+$/, "")}/api/v1/telegram/webhook`;

    try {
      const whResp = await fetch(`${this.API_BASE}/bot${botToken}/setWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: webhookUrl,
          allowed_updates: ["message", "callback_query"]
        })
      });
      const whData = await whResp.json();
      const cmdData = await this.registerBotCommands(botToken);

      return {
        success: Boolean((whData as any)?.ok),
        webhookResult: whData,
        commandsResult: cmdData
      };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
    }
  }

  /**
   * Processes inbound webhook updates from Telegram.
   * Handles commands (/health, /scan, /stats, /leads, /lead, /strategy, /draft, /feedback,
   * /outcome, /analytics, /market, /communities, /promote, /sources, /reset_cursor,
   * /pipeline, /outbox, /retry_outbox, /services, /help) and interactive callback queries.
   */
  static async handleWebhookUpdate(
    env: any,
    update: any,
    runScanFn: (env: any) => Promise<{ postsExamined: number; leadsCreated: number; errors: string[] }>,
    processOutboxFn: (env: any) => Promise<number>
  ): Promise<{ handled: boolean; action?: string }> {
    // -------------------------------------------------------------
    // 1. Process Telegram Inline Button Callback Queries
    // -------------------------------------------------------------
    if (update?.callback_query) {
      const cb = update.callback_query;
      const cbChatId = String(cb.message?.chat?.id || cb.from?.id || "");
      const data = String(cb.data || "");

      const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE chat_id = ? OR chat_id IS NULL LIMIT 1")
        .bind(cbChatId)
        .first();
      const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
      const defaultChatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;

      if (cbChatId !== defaultChatId && defaultChatId) {
        await this.answerCallbackQuery(botToken, cb.id, "Unauthorized chat ID");
        return { handled: true, action: "unauthorized_callback" };
      }

      if (data.startsWith("fb:")) {
        const parts = data.split(":");
        const leadId = parseInt(parts[1], 10);
        const feedback = parts[2];
        if (!isNaN(leadId) && ["relevant", "not_relevant", "pursued"].includes(feedback)) {
          await env.DB.prepare(`
            UPDATE leads
            SET user_feedback = ?, updated_at = datetime('now')
            WHERE id = ?
          `).bind(feedback, leadId).run();

          await env.DB.prepare(`
            INSERT INTO lead_feedback (lead_id, user_id, feedback, feedback_reason, feedback_notes, created_at)
            VALUES (?, 1, ?, 'telegram_button', 'Recorded via Telegram inline button', datetime('now'))
          `).bind(leadId, feedback).run();

          await this.answerCallbackQuery(botToken, cb.id, `Recorded: ${feedback.toUpperCase()}! 👍`);
          await this.sendTelegramRaw(botToken, cbChatId, `✅ <b>Feedback Recorded:</b> Lead #${leadId} marked as <b>${feedback}</b>.`);
          return { handled: true, action: `feedback_${feedback}` };
        }
      } else if (data.startsWith("outcome:")) {
        const parts = data.split(":");
        const leadId = parseInt(parts[1], 10);
        const outcome = parts[2];
        if (!isNaN(leadId)) {
          await env.DB.prepare(`
            UPDATE leads
            SET outcome_status = ?, outcome_updated_at = datetime('now'), updated_at = datetime('now')
            WHERE id = ?
          `).bind(outcome, leadId).run();

          await this.answerCallbackQuery(botToken, cb.id, `Outcome updated to ${outcome}!`);
          const emoji = outcome === "won" ? "🎉🍾" : "✅";
          await this.sendTelegramRaw(botToken, cbChatId, `${emoji} <b>Outcome Updated:</b> Lead #${leadId} is now <b>${outcome.replace(/_/g, " ")}</b>!`);
          return { handled: true, action: `outcome_${outcome}` };
        }
      } else if (data.startsWith("strategy:")) {
        const leadId = parseInt(data.split(":")[1], 10);
        await this.answerCallbackQuery(botToken, cb.id, "Loading strategy...");
        await this.sendLeadStrategy(env, botToken, cbChatId, leadId);
        return { handled: true, action: "view_strategy" };
      } else if (data.startsWith("draft:")) {
        const leadId = parseInt(data.split(":")[1], 10);
        await this.answerCallbackQuery(botToken, cb.id, "Loading outreach proposal...");
        await this.sendLeadDraft(env, botToken, cbChatId, leadId);
        return { handled: true, action: "view_draft" };
      }

      await this.answerCallbackQuery(botToken, cb.id, "Action processed");
      return { handled: true, action: "callback_processed" };
    }

    // -------------------------------------------------------------
    // 2. Process Telegram Text Commands
    // -------------------------------------------------------------
    const message = update?.message;
    if (!message || !message.text) return { handled: false };

    const chatId = String(message.chat?.id || "");
    const rawText = message.text.trim();
    const parts = rawText.split(/\s+/);
    let command = parts[0].toLowerCase().replace(/@.+$/, "");
    let commandArg = parts.slice(1).join(" ").trim();

    // Support clickable shorthand syntax like /lead_12, /strategy_12, /draft_12, /promote_nocode
    if (command.startsWith("/lead_")) {
      commandArg = command.slice(6);
      command = "/lead";
    } else if (command.startsWith("/strategy_")) {
      commandArg = command.slice(10);
      command = "/strategy";
    } else if (command.startsWith("/draft_")) {
      commandArg = command.slice(7);
      command = "/draft";
    } else if (command.startsWith("/promote_")) {
      commandArg = command.slice(9);
      command = "/promote";
    }

    // Load user's telegram config
    const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE chat_id = ? OR chat_id IS NULL LIMIT 1")
      .bind(chatId)
      .first();

    const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
    const defaultChatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;

    // Security check: Only respond to the authorized chat ID
    if (chatId !== defaultChatId && defaultChatId) {
      await this.sendTelegramRaw(
        botToken,
        chatId,
        `🔒 <b>Unauthorized Chat ID:</b> <code>${chatId}</code>\nPlease configure this chat ID in your settings dashboard.`
      );
      return { handled: true, action: "unauthorized" };
    }

    // -------------------------------------------------------------
    // Command: /health
    // -------------------------------------------------------------
    if (command === "/health") {
      const scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first();
      const { results: recentRuns } = await env.DB.prepare(`
        SELECT * FROM scheduled_job_runs
        WHERE job_name = 'reddit_feed_scan'
        ORDER BY id DESC LIMIT 10
      `).all();

      const totalLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads").first();
      const totalSentRow = await env.DB.prepare("SELECT COUNT(*) as total FROM notification_outbox WHERE status = 'sent' OR status = 'delivered'").first();
      const servicesRow = await env.DB.prepare("SELECT COUNT(*) as total FROM user_service_profiles WHERE is_active = 1").first();
      const aiCfg = await env.DB.prepare("SELECT * FROM ai_provider_configs WHERE is_active = 1 LIMIT 1").first();

      const formattedRuns = (recentRuns || []).map((r: any) => {
        let leadsCreated = 0;
        let errorSummary: string | null = null;
        if (r.error_details) {
          try {
            const parsed = JSON.parse(r.error_details);
            leadsCreated = parsed.leads_created || 0;
            if (parsed.errors && Array.isArray(parsed.errors) && parsed.errors.length > 0) {
              errorSummary = parsed.errors.slice(0, 2).join("; ");
            }
          } catch {
            errorSummary = r.error_details;
          }
        }
        return {
          id: r.id,
          startedAt: r.started_at,
          completedAt: r.completed_at,
          durationMs: r.duration_ms,
          itemsProcessed: r.items_processed || 0,
          status: r.status || "completed",
          leadsCreated,
          errorSummary
        };
      });

      const chosenModel = aiCfg?.selected_model_proposal || env.DEFAULT_MODEL_PROPOSAL || "deepseek/deepseek-chat";
      const openRouterKey = aiCfg?.api_key_encrypted || env.OPENROUTER_API_KEY;

      const healthData = {
        timestamp: new Date().toUTCString(),
        scanIntervalMinutes: parseInt(env.SCAN_INTERVAL_MINUTES || "6", 10),
        reddit: {
          status: (scanState?.health_status === "degraded" || scanState?.last_error ? "degraded" : "healthy") as "healthy" | "degraded",
          lastScanAt: scanState?.last_successful_scan_at || null,
          postsExaminedTotal: scanState?.posts_examined_count || 0,
          lastError: scanState?.last_error || null
        },
        ai: {
          status: (openRouterKey ? "healthy" : "degraded") as "healthy" | "degraded",
          provider: "OpenRouter",
          model: chosenModel,
          isConfigured: Boolean(openRouterKey),
          lastError: null
        },
        jev: {
          status: "healthy" as const,
          model: env.JEV_MODEL || "jev-latest",
          enabled: env.USE_JEV_FILTER !== "false",
          lastError: null
        },
        telegram: {
          status: "healthy" as const,
          chatId,
          totalSent: totalSentRow?.total || 0
        },
        recentRuns: formattedRuns,
        activeServicesCount: servicesRow?.total || 3,
        totalLeadsCount: totalLeadsRow?.total || 0
      };

      const healthMsg = this.formatHealthMessage(healthData);
      await this.sendTelegramRaw(botToken, chatId, healthMsg);
      return { handled: true, action: "health" };
    }

    // -------------------------------------------------------------
    // Command: /scan
    // -------------------------------------------------------------
    if (command === "/scan") {
      await this.sendTelegramRaw(
        botToken,
        chatId,
        `🔍 <b>Initiating live scan across target subreddits & sources...</b>\n<i>Please wait a few seconds.</i>`
      );
      const startTime = Date.now();
      const res = await runScanFn(env);
      await processOutboxFn(env);
      const elapsed = Date.now() - startTime;

      let reply = `✅ <b>Live Scan Complete (${elapsed}ms)</b>\n\n` +
        `• <b>Posts Examined:</b> ${res.postsExamined} posts\n` +
        `• <b>New Qualified Leads:</b> ${res.leadsCreated}\n`;

      if (res.leadsCreated > 0) {
        reply += `\n🚀 <i>High-priority leads have been sent to your Telegram!</i>`;
      } else {
        reply += `\n<i>No new matching freelance opportunities in this window. Filtered out showcases, jobs, and irrelevant posts.</i>`;
      }

      if (res.errors && res.errors.length > 0) {
        reply += `\n\n⚠️ <b>Scan Warnings:</b>\n${res.errors.slice(0, 3).map((e: string) => `• <code>${escapeHtml(e)}</code>`).join("\n")}`;
      }

      await this.sendTelegramRaw(botToken, chatId, reply);
      return { handled: true, action: "scan" };
    }

    // -------------------------------------------------------------
    // Command: /leads [limit] or /latest
    // -------------------------------------------------------------
    if (command === "/leads" || command === "/latest") {
      const limit = Math.max(1, Math.min(10, parseInt(commandArg, 10) || 5));
      await this.sendLeadsList(env, botToken, chatId, limit);
      return { handled: true, action: "leads" };
    }

    // -------------------------------------------------------------
    // Command: /lead <id>
    // -------------------------------------------------------------
    if (command === "/lead") {
      const leadId = parseInt(commandArg, 10);
      if (isNaN(leadId)) {
        await this.sendTelegramRaw(botToken, chatId, "⚠️ <b>Usage:</b> <code>/lead &lt;id&gt;</code> (e.g. <code>/lead 12</code>)");
        return { handled: true, action: "lead_missing_id" };
      }
      await this.sendLeadCard(env, botToken, chatId, leadId);
      return { handled: true, action: "lead_detail" };
    }

    // -------------------------------------------------------------
    // Command: /strategy <id>
    // -------------------------------------------------------------
    if (command === "/strategy") {
      const leadId = parseInt(commandArg, 10);
      if (isNaN(leadId)) {
        await this.sendTelegramRaw(botToken, chatId, "⚠️ <b>Usage:</b> <code>/strategy &lt;id&gt;</code> (e.g. <code>/strategy 12</code>)");
        return { handled: true, action: "strategy_missing_id" };
      }
      await this.sendLeadStrategy(env, botToken, chatId, leadId);
      return { handled: true, action: "lead_strategy" };
    }

    // -------------------------------------------------------------
    // Command: /draft <id>
    // -------------------------------------------------------------
    if (command === "/draft") {
      const leadId = parseInt(commandArg, 10);
      if (isNaN(leadId)) {
        await this.sendTelegramRaw(botToken, chatId, "⚠️ <b>Usage:</b> <code>/draft &lt;id&gt;</code> (e.g. <code>/draft 12</code>)");
        return { handled: true, action: "draft_missing_id" };
      }
      await this.sendLeadDraft(env, botToken, chatId, leadId);
      return { handled: true, action: "lead_draft" };
    }

    // -------------------------------------------------------------
    // Command: /feedback <id> <relevant|not_relevant|pursued> [reason]
    // -------------------------------------------------------------
    if (command === "/feedback") {
      const tokens = commandArg.split(/\s+/);
      const leadId = parseInt(tokens[0], 10);
      const feedback = (tokens[1] || "").toLowerCase();
      const reason = tokens.slice(2).join(" ") || null;

      if (isNaN(leadId) || !["relevant", "not_relevant", "pursued"].includes(feedback)) {
        await this.sendTelegramRaw(
          botToken,
          chatId,
          "⚠️ <b>Usage:</b> <code>/feedback &lt;lead_id&gt; &lt;relevant|not_relevant|pursued&gt; [reason]</code>\n" +
          "<i>Example: /feedback 12 relevant great client budget</i>"
        );
        return { handled: true, action: "feedback_invalid" };
      }

      await env.DB.prepare(`
        UPDATE leads
        SET user_feedback = ?, feedback_reason = ?, updated_at = datetime('now')
        WHERE id = ?
      `).bind(feedback, reason, leadId).run();

      await env.DB.prepare(`
        INSERT INTO lead_feedback (lead_id, user_id, feedback, feedback_reason, feedback_notes, created_at)
        VALUES (?, 1, ?, ?, 'Recorded via Telegram command', datetime('now'))
      `).bind(leadId, feedback, reason).run();

      await this.sendTelegramRaw(
        botToken,
        chatId,
        `✅ <b>Feedback Recorded:</b> Lead #${leadId} marked as <b>${feedback}</b>${reason ? ` (${escapeHtml(reason)})` : ""}.\n` +
        `<i>Your feedback actively personalizes future scoring recommendations.</i>`
      );
      return { handled: true, action: `feedback_${feedback}` };
    }

    // -------------------------------------------------------------
    // Command: /outcome <id> <status>
    // -------------------------------------------------------------
    if (command === "/outcome") {
      const tokens = commandArg.split(/\s+/);
      const leadId = parseInt(tokens[0], 10);
      const outcome = (tokens[1] || "").toLowerCase();
      const validOutcomes = ["replied", "discussion_started", "proposal_requested", "won", "lost", "closed_no_response"];

      if (isNaN(leadId) || !validOutcomes.includes(outcome)) {
        await this.sendTelegramRaw(
          botToken,
          chatId,
          `⚠️ <b>Usage:</b> <code>/outcome &lt;id&gt; &lt;status&gt;</code>\n\n` +
          `<b>Valid statuses:</b>\n` +
          `• <code>replied</code>\n• <code>discussion_started</code>\n• <code>proposal_requested</code>\n• <code>won</code>\n• <code>lost</code>\n• <code>closed_no_response</code>`
        );
        return { handled: true, action: "outcome_invalid" };
      }

      await env.DB.prepare(`
        UPDATE leads
        SET outcome_status = ?, outcome_updated_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).bind(outcome, leadId).run();

      const emoji = outcome === "won" ? "🎉🍾" : "✅";
      await this.sendTelegramRaw(
        botToken,
        chatId,
        `${emoji} <b>Outcome Updated:</b> Lead #${leadId} status set to <b>${outcome.replace(/_/g, " ")}</b>!`
      );
      return { handled: true, action: `outcome_${outcome}` };
    }

    // -------------------------------------------------------------
    // Command: /analytics
    // -------------------------------------------------------------
    if (command === "/analytics") {
      await this.sendAnalytics(env, botToken, chatId);
      return { handled: true, action: "analytics" };
    }

    // -------------------------------------------------------------
    // Command: /market (or /niches)
    // -------------------------------------------------------------
    if (command === "/market" || command === "/niches") {
      await this.sendMarketReport(env, botToken, chatId);
      return { handled: true, action: "market" };
    }

    // -------------------------------------------------------------
    // Command: /communities (or /candidates)
    // -------------------------------------------------------------
    if (command === "/communities" || command === "/candidates") {
      await this.sendCommunitiesReport(env, botToken, chatId);
      return { handled: true, action: "communities" };
    }

    // -------------------------------------------------------------
    // Command: /promote <subreddit>
    // -------------------------------------------------------------
    if (command === "/promote") {
      const sub = commandArg.replace(/^r\//i, "").trim();
      if (!sub) {
        await this.sendTelegramRaw(botToken, chatId, "⚠️ <b>Usage:</b> <code>/promote &lt;subreddit&gt;</code> (e.g. <code>/promote nocode</code>)");
        return { handled: true, action: "promote_missing" };
      }
      await this.promoteCommunity(env, botToken, chatId, sub);
      return { handled: true, action: "promote" };
    }

    // -------------------------------------------------------------
    // Command: /sources
    // -------------------------------------------------------------
    if (command === "/sources") {
      await this.sendSourcesReport(env, botToken, chatId);
      return { handled: true, action: "sources" };
    }

    // -------------------------------------------------------------
    // Command: /reset_cursor [source]
    // -------------------------------------------------------------
    if (command === "/reset_cursor") {
      await this.resetSourceCursor(env, botToken, chatId, commandArg);
      return { handled: true, action: "reset_cursor" };
    }

    // -------------------------------------------------------------
    // Command: /pipeline
    // -------------------------------------------------------------
    if (command === "/pipeline") {
      await this.sendPipelineReport(env, botToken, chatId);
      return { handled: true, action: "pipeline" };
    }

    // -------------------------------------------------------------
    // Command: /outbox
    // -------------------------------------------------------------
    if (command === "/outbox") {
      await this.sendOutboxReport(env, botToken, chatId);
      return { handled: true, action: "outbox" };
    }

    // -------------------------------------------------------------
    // Command: /retry_outbox
    // -------------------------------------------------------------
    if (command === "/retry_outbox") {
      await this.retryOutbox(env, botToken, chatId, processOutboxFn);
      return { handled: true, action: "retry_outbox" };
    }

    // -------------------------------------------------------------
    // Command: /services
    // -------------------------------------------------------------
    if (command === "/services") {
      await this.sendServicesReport(env, botToken, chatId);
      return { handled: true, action: "services" };
    }

    // -------------------------------------------------------------
    // Command: /stats
    // -------------------------------------------------------------
    if (command === "/stats") {
      const totalLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads").first<any>();
      const highLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads WHERE priority = 'high'").first<any>();
      const medLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads WHERE priority = 'medium'").first<any>();
      const deliveredRow = await env.DB.prepare("SELECT COUNT(*) as total FROM notification_outbox WHERE status = 'sent' OR status = 'delivered'").first<any>();
      const scanState = await env.DB.prepare("SELECT posts_examined_count, last_successful_scan_at FROM source_scan_states WHERE source_name = 'reddit_feed'").first<any>();

      const statsMsg = `📊 <b>Freelance Leads Finder — Stats</b>\n\n` +
        `• <b>Total Discovered Leads:</b> ${totalLeadsRow?.total || 0}\n` +
        `• <b>High Priority Leads:</b> 🔥 ${highLeadsRow?.total || 0}\n` +
        `• <b>Medium Priority Leads:</b> ⚡ ${medLeadsRow?.total || 0}\n` +
        `• <b>Alerts Delivered to Telegram:</b> 📬 ${deliveredRow?.total || 0}\n` +
        `• <b>Total Posts Analyzed:</b> 📡 ${scanState?.posts_examined_count || 0}\n` +
        `• <b>Last Scan:</b> ${scanState?.last_successful_scan_at || "Never"}\n\n` +
        `<i>Send /analytics for conversion funnels or /leads for recent opportunities.</i>`;

      await this.sendTelegramRaw(botToken, chatId, statsMsg);
      return { handled: true, action: "stats" };
    }

    // -------------------------------------------------------------
    // Command: /start or /help
    // -------------------------------------------------------------
    if (command === "/start" || command === "/help") {
      await this.sendHelpMessage(botToken, chatId);
      return { handled: true, action: "help" };
    }

    return { handled: false };
  }

  /**
   * Helper: Sends list of recent qualified leads.
   */
  static async sendLeadsList(env: any, botToken: string, chatId: string, limit: number): Promise<void> {
    const { results: leads } = await env.DB.prepare(`
      SELECT l.id, l.total_score, l.priority, l.opportunity_class, l.approach_pitch_type, l.status,
             p.title, p.subreddit, p.url, p.source_type
      FROM leads l
      JOIN discovered_posts p ON l.post_id = p.id
      ORDER BY l.id DESC
      LIMIT ?
    `).bind(limit).all();

    if (!leads || leads.length === 0) {
      await this.sendTelegramRaw(botToken, chatId, "📭 <i>No qualified leads discovered yet. Send /scan to run an immediate scan!</i>");
      return;
    }

    const lines: string[] = [
      `📋 <b>Latest ${leads.length} Qualified Opportunities:</b>\n`
    ];

    leads.forEach((l: any) => {
      const scoreBadge = l.priority === "high" ? "🔥" : "⚡";
      const sourceTag = l.source_type === "hacker_news" ? "HN" : (l.source_type === "job_feed" ? "Job" : `r/${l.subreddit || "feed"}`);
      const pitch = (l.approach_pitch_type || "fixed_price_mvp").replace(/_/g, " ");
      const rawTitle = l.title || "Untitled Opportunity";
      const titleTrunc = rawTitle.length > 75 ? rawTitle.slice(0, 72) + "..." : rawTitle;

      lines.push(
        `<b>#${l.id}</b> ${scoreBadge} <b>${l.total_score || 0}/100</b> [${sourceTag}]\n` +
        `<b>${escapeHtml(titleTrunc)}</b>\n` +
        `🎯 Pitch: <code>${pitch}</code> | Status: <code>${l.status || "new"}</code>\n` +
        `👉 /lead_${l.id} · /strategy_${l.id} · /draft_${l.id}\n`
      );
    });

    lines.push(`<i>Tap any /lead_ID link above to view full proposal and strategy.</i>`);
    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends comprehensive card for a specific lead.
   */
  static async sendLeadCard(env: any, botToken: string, chatId: string, leadId: number): Promise<void> {
    const lead = await env.DB.prepare(`
      SELECT l.*, p.title, p.body, p.subreddit, p.url, p.source_type, p.author, p.post_created_at
      FROM leads l
      JOIN discovered_posts p ON l.post_id = p.id
      WHERE l.id = ?
    `).bind(leadId).first<any>();

    if (!lead) {
      await this.sendTelegramRaw(botToken, chatId, `❌ <b>Lead #${leadId} not found.</b> Send /leads to see recent items.`);
      return;
    }

    const oppClass = lead.opportunity_class === "emerging" ? "💡 Class B (Emerging)" : "🔥 Class A (Direct)";
    const sourceTag = lead.source_type === "hacker_news" ? `Hacker News (${lead.subreddit || "ask_hn"})` : (lead.source_type === "job_feed" ? `Job Feed (${lead.subreddit || "public"})` : `r/${lead.subreddit || "freelance"}`);
    const authorTag = lead.source_type === "reddit" ? `u/${lead.author || "anon"}` : `@${lead.author || "anon"}`;
    const pitch = (lead.approach_pitch_type || "fixed_price_mvp").replace(/_/g, " ");
    const leadPriority = (lead.priority || "medium").toUpperCase();

    const lines: string[] = [
      `🎯 <b>Lead #${lead.id} — ${oppClass}</b>\n`,
      `• <b>Score:</b> <b>${lead.total_score || 0}/100</b> (${leadPriority} priority)`,
      `• <b>Source:</b> ${escapeHtml(sourceTag)} by ${escapeHtml(authorTag)}`,
      `• <b>Budget Status:</b> ${lead.budget_status || "unstated"}`,
      `• <b>Recommended Pitch:</b> <code>${pitch}</code>`,
      `• <b>User Feedback:</b> ${lead.user_feedback || "unreviewed"}`,
      `• <b>Outcome Status:</b> ${lead.outcome_status || "pending"}\n`,
      `<b>Title:</b> ${escapeHtml(lead.title || "Untitled Opportunity")}\n`
    ];

    if (lead.extracted_problem) {
      lines.push(`<b>Identified Problem:</b>\n<i>${escapeHtml(lead.extracted_problem)}</i>\n`);
    }

    if (lead.potential_solution) {
      lines.push(`<b>Suggested Solution:</b>\n<i>${escapeHtml(lead.potential_solution)}</i>\n`);
    }

    const postLink = lead.url ? `🔗 <a href="${escapeHtml(lead.url)}">Open Original Post</a>\n\n` : "";
    lines.push(
      postLink +
      `<b>Quick Commands:</b>\n` +
      `• /strategy_${lead.id} — View pricing & low-risk offer\n` +
      `• /draft_${lead.id} — View ready-to-copy client proposal\n` +
      `• <code>/feedback ${lead.id} relevant</code>\n` +
      `• <code>/outcome ${lead.id} won</code>`
    );

    const keyboard = this.formatLeadKeyboard(lead.id, lead.url);
    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"), keyboard);
  }

  /**
   * Helper: Sends Strategic Client Approach for a lead.
   */
  static async sendLeadStrategy(env: any, botToken: string, chatId: string, leadId: number): Promise<void> {
    const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(leadId).first<any>();
    if (!lead) {
      await this.sendTelegramRaw(botToken, chatId, `❌ <b>Lead #${leadId} not found.</b>`);
      return;
    }

    let approach: any = null;
    if (lead.client_approach) {
      try { approach = JSON.parse(lead.client_approach); } catch {}
    }
    if (!approach && lead.score_explanation) {
      try {
        const exp = JSON.parse(lead.score_explanation);
        approach = exp.client_approach;
      } catch {}
    }

    const pitchType = lead.approach_pitch_type || approach?.pitch_type || "fixed_price_mvp";
    const firstStep = approach?.first_step_offer || approach?.low_risk_first_step || "Propose a discovery spike to de-risk delivery.";
    const rationale = approach?.rationale || approach?.tactical_rationale || "Direct engagement aligned with stated deliverables.";
    const pricing = approach?.pricing_strategy || approach?.pricing_framing || "Quote with 50% upfront milestone deposit.";
    const rawWarnings = approach?.pitfalls_to_watch || approach?.scope_creep_warnings || [];
    const warnings: string[] = Array.isArray(rawWarnings) ? rawWarnings : (rawWarnings ? [String(rawWarnings)] : []);
    
    let rawTech = approach?.technologies_involved;
    if (!rawTech && lead.technologies_involved) {
      try { rawTech = JSON.parse(lead.technologies_involved); } catch { rawTech = [lead.technologies_involved]; }
    }
    const techList: string[] = Array.isArray(rawTech) ? rawTech : (rawTech ? [String(rawTech)] : []);
    const tech = techList.join(", ") || "General Stack";

    const lines: string[] = [
      `🎯 <b>Strategic Client Approach — Lead #${leadId}</b>\n`,
      `• <b>Recommended Pitch Strategy:</b> <code>${pitchType.replace(/_/g, " ")}</code>`,
      `• <b>Technologies:</b> <code>${escapeHtml(tech)}</code>\n`,
      `<b>💡 Tactical Rationale:</b>`,
      `<i>${escapeHtml(rationale)}</i>\n`,
      `<b>🚀 Low-Risk First-Step Offer:</b>`,
      `<i>${escapeHtml(firstStep)}</i>\n`,
      `<b>💰 Pricing Strategy & Framing:</b>`,
      `<i>${escapeHtml(pricing)}</i>\n`
    ];

    if (warnings.length > 0) {
      lines.push(`<b>⚠️ Scope Creep Warnings & Red Flags:</b>`);
      warnings.forEach((w: string) => {
        lines.push(`• <i>${escapeHtml(w)}</i>`);
      });
      lines.push("");
    }

    lines.push(`👉 Tap /draft_${leadId} to view the ready-to-copy client outreach message.`);
    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends AI outreach proposal draft for a lead.
   */
  static async sendLeadDraft(env: any, botToken: string, chatId: string, leadId: number): Promise<void> {
    const msg = await env.DB.prepare(`
      SELECT * FROM generated_messages
      WHERE lead_id = ?
      ORDER BY id DESC LIMIT 1
    `).bind(leadId).first<any>();

    if (!msg) {
      await this.sendTelegramRaw(botToken, chatId, `<i>No outreach draft generated yet for Lead #${leadId}. Check back in a moment.</i>`);
      return;
    }

    const draftText = msg.user_edited_dm || msg.reddit_dm_draft || "";
    const model = (msg.model_used || "OpenRouter").split("/").pop();

    const lines: string[] = [
      `📝 <b>Client Outreach Proposal — Lead #${leadId}</b>`,
      `<i>Model: ${escapeHtml(model)} (${draftText.split(/\s+/).length} words)</i>\n`,
      `<code>${escapeHtml(draftText)}</code>\n`,
      `<i>Tip: Tap the text block above to copy the message in one click!</i>`
    ];

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends outcome conversion analytics.
   */
  static async sendAnalytics(env: any, botToken: string, chatId: string): Promise<void> {
    const stats = await env.DB.prepare(`
      SELECT
        COUNT(*) as total,
        SUM(CASE WHEN user_feedback IS NOT NULL AND user_feedback != 'unreviewed' THEN 1 ELSE 0 END) as reviewed,
        SUM(CASE WHEN user_feedback = 'pursued' THEN 1 ELSE 0 END) as pursued,
        SUM(CASE WHEN outcome_status IN ('replied', 'discussion_started', 'proposal_requested', 'won') THEN 1 ELSE 0 END) as replied,
        SUM(CASE WHEN outcome_status = 'won' THEN 1 ELSE 0 END) as won
      FROM leads
    `).first<any>();

    const total = stats?.total || 0;
    const reviewed = stats?.reviewed || 0;
    const pursued = stats?.pursued || 0;
    const replied = stats?.replied || 0;
    const won = stats?.won || 0;

    const reviewRate = total > 0 ? ((reviewed / total) * 100).toFixed(1) : "0.0";
    const pursuitRate = reviewed > 0 ? ((pursued / reviewed) * 100).toFixed(1) : "0.0";
    const responseRate = pursued > 0 ? ((replied / pursued) * 100).toFixed(1) : "0.0";
    const winRate = pursued > 0 ? ((won / pursued) * 100).toFixed(1) : "0.0";

    const topPitch = await env.DB.prepare(`
      SELECT approach_pitch_type, COUNT(*) as cnt
      FROM leads
      WHERE approach_pitch_type IS NOT NULL
      GROUP BY approach_pitch_type
      ORDER BY cnt DESC LIMIT 1
    `).first<any>();

    const lines: string[] = [
      `📈 <b>Lead Intelligence & Outcome Analytics</b>\n`,
      `<b>Funnel Telemetry:</b>`,
      `• Discovered Leads: <b>${total}</b>`,
      `• Human Reviewed: <b>${reviewed}</b> (${reviewRate}%)`,
      `• Actively Pursued: <b>${pursued}</b> (${pursuitRate}%)`,
      `• Client Replied: <b>${replied}</b> (${responseRate}%)`,
      `• Deals Won: <b>${won}</b> 🎉 (Win Rate: ${winRate}%)\n`,
      `<b>Top Strategic Pitch:</b> <code>${(topPitch?.approach_pitch_type || "fixed_price_mvp").replace(/_/g, " ")}</code> (${topPitch?.cnt || 0} leads)`,
      `\n<i>Send /leads to view active qualified opportunities.</i>`
    ];

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends latest Market Research Niche Intelligence.
   */
  static async sendMarketReport(env: any, botToken: string, chatId: string): Promise<void> {
    const run = await env.DB.prepare("SELECT * FROM market_research_runs ORDER BY id DESC LIMIT 1").first<any>();
    if (!run) {
      await this.sendTelegramRaw(botToken, chatId, "📊 <i>No market research runs recorded yet. The engine runs daily to discover high-yield niches.</i>");
      return;
    }

    const { results: niches } = await env.DB.prepare(`
      SELECT * FROM market_niches
      WHERE run_id = ?
      ORDER BY overall_score DESC LIMIT 5
    `).bind(run.id).all();

    const lines: string[] = [
      `📊 <b>Market Niche Intelligence</b>`,
      `<i>Run Date: ${escapeHtml(run.run_date || "Recent")} (${niches.length} top ranked niches)</i>\n`
    ];

    niches.forEach((n: any, idx: number) => {
      const title = n.niche_name || n.niche_title || "Market Niche";
      const customer = n.target_customer || n.target_community || "Clients";
      const oppScore = n.overall_score ?? n.composite_opportunity_score ?? 0;
      const supplyScore = n.supply_score ?? n.supply_gap_score ?? 0;
      const pricing = n.starter_price_estimate || n.estimated_starter_pricing || "$250 - $750";
      const deliverable = n.suggested_package || n.starter_deliverable || "Custom deliverable package";

      lines.push(
        `<b>#{idx + 1} ${escapeHtml(title)}</b> (${escapeHtml(customer)})\n` +
        `• Opportunity: <b>${oppScore}/100</b> | Demand: ${n.demand_score || 0}/100 | Supply: ${supplyScore}/100\n` +
        `• Pricing: <b>${escapeHtml(pricing)}</b>\n` +
        `• Deliverable: <i>${escapeHtml(deliverable)}</i>\n`
      );
    });

    lines.push(`<i>Send /communities to see empirical yield from candidate subreddits.</i>`);
    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends Community Discovery & Candidate Yield rankings.
   */
  static async sendCommunitiesReport(env: any, botToken: string, chatId: string): Promise<void> {
    const { results: candidates } = await env.DB.prepare(`
      SELECT * FROM candidate_communities
      ORDER BY yield_per_100 DESC LIMIT 6
    `).all();

    const scanState = await env.DB.prepare("SELECT exploration_budget_used FROM source_scan_states WHERE source_name = 'reddit_feed'").first<any>();
    const budgetUsed = scanState?.exploration_budget_used || 0;

    const lines: string[] = [
      `🌐 <b>Community Discovery & Candidate Yield</b>`,
      `Exploration Budget: <b>${budgetUsed} / 500 trial posts</b>\n`
    ];

    if (!candidates || candidates.length === 0) {
      lines.push(`<i>No candidate communities trialed yet. The discovery engine evaluates new subreddits automatically.</i>`);
    } else {
      candidates.forEach((c: any) => {
        const sub = c.subreddit || c.community_name || "";
        const subClean = sub.replace(/^r\//i, "");
        const yieldScore = c.yield_per_100 ?? c.qualified_lead_yield_per_100 ?? 0;
        const statusBadge = c.status === "promoted" ? "✅ Promoted" : (c.status === "trialing" ? "🧪 Trialing" : "Candidate");
        lines.push(
          `• <b>r/${escapeHtml(subClean)}</b> — <b>${yieldScore} leads/100</b> [${statusBadge}]\n` +
          `  ↳ <i>${escapeHtml(c.discovery_rationale || "Demand signal observed")}</i>\n` +
          `  ↳ Promote: /promote_${subClean}\n`
        );
      });
    }

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Promotes candidate community into active scanning.
   */
  static async promoteCommunity(env: any, botToken: string, chatId: string, subreddit: string): Promise<void> {
    const subClean = subreddit.replace(/^r\//i, "").trim().toLowerCase();
    const rules = await env.DB.prepare("SELECT target_subreddits FROM user_keyword_rules WHERE user_id = 1").first<any>();

    let subs: string[] = [];
    if (rules?.target_subreddits) {
      try { subs = JSON.parse(rules.target_subreddits); } catch {}
    }

    if (!subs.includes(subClean)) {
      subs.push(subClean);
      await env.DB.prepare(`
        UPDATE user_keyword_rules
        SET target_subreddits = ?, updated_at = datetime('now')
        WHERE user_id = 1
      `).bind(JSON.stringify(subs)).run();
    }

    await env.DB.prepare(`
      UPDATE candidate_communities
      SET status = 'promoted', updated_at = datetime('now')
      WHERE subreddit = ? OR subreddit = ?
    `).bind(subClean, `r/${subClean}`).run();

    await this.sendTelegramRaw(
      botToken,
      chatId,
      `🚀 <b>Promoted r/${escapeHtml(subClean)} to Active Target Communities!</b>\n\n` +
      `The scanner will now monitor <b>r/${escapeHtml(subClean)}</b> automatically on every 6-minute cycle.`
    );
  }

  /**
   * Helper: Sends Multi-Source Adapter Telemetry.
   */
  static async sendSourcesReport(env: any, botToken: string, chatId: string): Promise<void> {
    const { results: states } = await env.DB.prepare("SELECT * FROM source_scan_states").all();

    const lines: string[] = [
      `📡 <b>Multi-Source Ingestion Telemetry</b>\n`
    ];

    if (!states || states.length === 0) {
      lines.push(`<i>No source scan state records found.</i>`);
    } else {
      states.forEach((s: any) => {
        const isHealthy = s.health_status === "healthy" && !s.last_error;
        const emoji = isHealthy ? "🟢" : "🟡";
        lines.push(
          `${emoji} <b>${escapeHtml(s.source_name)}</b> [${s.health_status || "active"}]\n` +
          `• Posts Examined: <b>${s.posts_examined_count || 0}</b>\n` +
          `• Last Scan: ${s.last_successful_scan_at || "Never"}\n` +
          `• Stale Responses: ${s.stale_response_count || 0}`
        );
        if (s.last_error) {
          lines.push(`• <i>Last issue: ${escapeHtml(s.last_error.slice(0, 80))}</i>`);
        }
        lines.push("");
      });
    }

    lines.push(`<i>Send /reset_cursor to force a fresh ingestion window.</i>`);
    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Resets scan cursor.
   */
  static async resetSourceCursor(env: any, botToken: string, chatId: string, sourceName?: string): Promise<void> {
    const target = sourceName?.trim();
    if (target) {
      await env.DB.prepare(`
        UPDATE source_scan_states
        SET cursor = NULL, stale_response_count = 0, health_status = 'healthy', last_error = NULL
        WHERE source_name = ?
      `).bind(target).run();
      await this.sendTelegramRaw(botToken, chatId, `🔄 <b>Cursor Reset:</b> Ingestion cursor cleared for <code>${escapeHtml(target)}</code>.`);
    } else {
      await env.DB.prepare(`
        UPDATE source_scan_states
        SET cursor = NULL, stale_response_count = 0, health_status = 'healthy', last_error = NULL
      `).run();
      await this.sendTelegramRaw(botToken, chatId, `🔄 <b>All Cursors Reset:</b> Ingestion cursors cleared for all sources.`);
    }
  }

  /**
   * Helper: Sends pipeline decision funnel & rejection reasons report.
   */
  static async sendPipelineReport(env: any, botToken: string, chatId: string): Promise<void> {
    const { results: stageCounts } = await env.DB.prepare(`
      SELECT stage, COUNT(*) as cnt FROM pipeline_stage_logs GROUP BY stage
    `).all();

    const { results: topReasons } = await env.DB.prepare(`
      SELECT reason_code, COUNT(*) as cnt
      FROM pipeline_stage_logs
      WHERE reason_code IS NOT NULL
      GROUP BY reason_code
      ORDER BY cnt DESC LIMIT 5
    `).all();

    const lines: string[] = [
      `⚙️ <b>Pipeline Decision Observability</b>`,
      `Specification: <code>scoring_rules.json (v1.0.0)</code>\n`,
      `<b>Stage Funnel Counts:</b>`
    ];

    (stageCounts || []).forEach((sc: any) => {
      lines.push(`• <b>${sc.stage}:</b> ${sc.cnt} evaluations`);
    });

    lines.push(`\n<b>Top Disqualification Reasons:</b>`);
    (topReasons || []).forEach((tr: any) => {
      lines.push(`• <code>${tr.reason_code}</code>: ${tr.cnt} posts discarded`);
    });

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends Notification Outbox delivery queue report.
   */
  static async sendOutboxReport(env: any, botToken: string, chatId: string): Promise<void> {
    const { results: counts } = await env.DB.prepare(`
      SELECT status, COUNT(*) as cnt FROM notification_outbox GROUP BY status
    `).all();

    let total = 0;
    let delivered = 0;
    const lines: string[] = [
      `📬 <b>Notification Outbox Delivery Status</b>\n`
    ];

    (counts || []).forEach((c: any) => {
      total += c.cnt;
      if (c.status === "sent" || c.status === "delivered") delivered += c.cnt;
      lines.push(`• <b>${c.status}:</b> ${c.cnt}`);
    });

    const successRate = total > 0 ? ((delivered / total) * 100).toFixed(1) : "100.0";
    lines.push(`\n<b>Delivery Success Rate:</b> ${successRate}%`);
    lines.push(`\n<i>Send /retry_outbox to retry any pending or failed alerts.</i>`);

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Retries failed/pending notification outbox items.
   */
  static async retryOutbox(
    env: any,
    botToken: string,
    chatId: string,
    processOutboxFn: (env: any) => Promise<number>
  ): Promise<void> {
    const res = await env.DB.prepare(`
      UPDATE notification_outbox
      SET status = 'pending', next_retry_at = datetime('now')
      WHERE status IN ('failed', 'failed_permanently', 'retry_scheduled')
    `).run();

    const reDispatched = await processOutboxFn(env);
    await this.sendTelegramRaw(
      botToken,
      chatId,
      `📬 <b>Outbox Retried:</b> Re-queued failed alerts. Dispatched <b>${reDispatched}</b> notifications to Telegram!`
    );
  }

  /**
   * Helper: Sends active service profiles & opportunity preferences.
   */
  static async sendServicesReport(env: any, botToken: string, chatId: string): Promise<void> {
    const { results: services } = await env.DB.prepare(`
      SELECT * FROM user_service_profiles WHERE is_active = 1
    `).all();

    const rules = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = 1").first<any>();

    const lines: string[] = [
      `🛠️ <b>Active Service Profiles & Preferences</b>\n`
    ];

    if (!services || services.length === 0) {
      lines.push(`<i>No active service profiles found. Configure services in your web dashboard.</i>\n`);
    } else {
      services.forEach((s: any) => {
        lines.push(
          `• <b>${escapeHtml(s.service_name)}</b>\n` +
          `  ↳ Min Budget: $${s.min_budget || 0} | Rate: $${s.hourly_rate || 0}/hr\n` +
          `  ↳ Problems: <i>${escapeHtml((s.target_problems || "").slice(0, 70))}</i>`
        );
      });
      lines.push("");
    }

    if (rules) {
      lines.push(`<b>Opportunity Preferences:</b>`);
      lines.push(`• Preferred: <code>${rules.preferred_project_types || "mvp, api_integration"}</code>`);
      lines.push(`• Excluded: <code>${rules.excluded_project_types || "wordpress, crypto"}</code>`);
      lines.push(`• Remote: <code>${rules.remote_preferences || "remote_only"}</code>`);
    }

    await this.sendTelegramRaw(botToken, chatId, lines.join("\n"));
  }

  /**
   * Helper: Sends comprehensive help menu.
   */
  static async sendHelpMessage(botToken: string, chatId: string): Promise<void> {
    const msg = `🤖 <b>Freelance Leads Finder Bot — Commands Guide</b>\n\n` +
      `<b>⚡ Discovery & Live Control</b>\n` +
      `• /scan — Trigger an immediate live scan across all sources\n` +
      `• /health — Check bot health, external APIs & recent scan runs\n` +
      `• /sources — View multi-source status (Reddit, HN, Job Feed)\n` +
      `• /reset_cursor — Reset stuck scan cursors to pull fresh posts\n\n` +
      `<b>📋 Leads & Client Strategy</b>\n` +
      `• /leads [limit] — View latest qualified freelance opportunities\n` +
      `• /lead &lt;id&gt; — View full details & strategy for a specific lead\n` +
      `• /strategy &lt;id&gt; — View low-risk first offer & pricing tactics\n` +
      `• /draft &lt;id&gt; — View ready-to-copy client outreach message\n\n` +
      `<b>🏷️ Lead Feedback & Outcomes</b>\n` +
      `• <code>/feedback &lt;id&gt; &lt;relevant|not_relevant|pursued&gt;</code>\n` +
      `• <code>/outcome &lt;id&gt; &lt;replied|won|lost...&gt;</code>\n\n` +
      `<b>📊 Market & Intelligence</b>\n` +
      `• /analytics — Full-funnel conversion rates & win rates\n` +
      `• /market — Daily market research niches & pricing gaps\n` +
      `• /communities — Candidate subreddits & yield rankings\n` +
      `• /promote &lt;sub&gt; — Promote a candidate subreddit to scanner\n\n` +
      `<b>⚙️ Observability & Settings</b>\n` +
      `• /stats — Quick count of discovered leads & priorities\n` +
      `• /pipeline — Decision funnel & top rejection reasons\n` +
      `• /outbox — Notification queue delivery status\n` +
      `• /retry_outbox — 1-Click retry all failed notifications\n` +
      `• /services — View active service profiles & preferences\n` +
      `• /help — Show this commands menu\n\n` +
      `<i>Tip: In any lead alert or list, tap /lead_ID to inspect that opportunity!</i>`;

    await this.sendTelegramRaw(botToken, chatId, msg);
  }
}

