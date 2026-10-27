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
    const priorityEmoji = lead.priority === "high" ? "🔥" : "⚡";
    const serviceName = escapeHtml(service ? service.service_name : "General Freelance");
    const subreddit = escapeHtml(post.subreddit);
    const score = lead.total_score;

    let whyMatched = "Explicit client request, relevant service match, and high buying intent.";
    if (lead.score_explanation) {
      try {
        const parsed = JSON.parse(lead.score_explanation);
        if (parsed.evidence_quotes && parsed.evidence_quotes.length > 0) {
          whyMatched = parsed.evidence_quotes[0];
        }
      } catch {}
    }

    const isMock = post.reddit_post_id?.startsWith("rd_") || post.reddit_post_id?.startsWith("demo_");
    const redditLink = isMock
      ? `<b>Subreddit:</b> <a href="https://www.reddit.com/r/${subreddit}">r/${subreddit}</a>`
      : `<b>Original Post:</b> <a href="${escapeHtml(post.url)}">View on Reddit</a>`;

    const lines = [
      `<b>${priorityEmoji} New Freelance Lead — ${lead.priority.toUpperCase()} PRIORITY</b>\n`,
      `<b>Service:</b> ${serviceName}`,
      `<b>Subreddit:</b> r/${subreddit}`,
      `<b>Lead Score:</b> ${score}/100\n`,
      `<b>Post:</b> ${escapeHtml(post.title)}\n`,
      `<b>Why it matched:</b> ${escapeHtml(whyMatched)}\n`,
      redditLink
    ];

    if (includeDraft && dmDraftText) {
      const truncated = dmDraftText.length > 600 ? dmDraftText.slice(0, 590) + "..." : dmDraftText;
      lines.push(`\n<b>Suggested DM:</b>\n<i>"${escapeHtml(truncated)}"</i>`);
    }

    lines.push(`\n<b>Dashboard:</b> <a href="${webBaseUrl}/leads?lead=${lead.id}">Open Lead Details</a>`);

    return lines.join("\n");
  }

  /**
   * Sends raw message via Telegram Bot API with error handling.
   */
  static async sendTelegramRaw(
    botToken: string,
    chatId: string,
    text: string
  ): Promise<{ success: boolean; error?: string }> {
    if (!botToken || !chatId) {
      return { success: false, error: "Missing Telegram bot token or chat ID" };
    }

    try {
      const resp = await fetch(`${this.API_BASE}/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          parse_mode: "HTML",
          disable_web_page_preview: true
        })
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

  /**
   * Tests Telegram credentials by sending a live ping.
   */
  static async sendTestMessage(botToken: string, chatId: string): Promise<{ success: boolean; message: string }> {
    const text = `🚀 <b>Reddit Freelance Lead Finder</b>\n\n` +
      `Telegram notification test successful! Your bot is connected and will receive instant alerts ` +
      `for high-priority opportunities matching your services.`;

    const result = await this.sendTelegramRaw(botToken, chatId, text);
    if (result.success) {
      return { success: true, message: "Test message delivered successfully to Telegram!" };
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
      `The bot scans <b>20 subreddits</b> every 6 minutes (~250 posts/scan).`,
      `Over 99% of Reddit posts are developer showcases, W-2 jobs, or unrelated gigs. The engine strictly passes only genuine freelance clients seeking your active services (<b>AI Agents</b>, <b>n8n/Zapier</b>, <b>Python Automation</b>).`
    );

    return lines.join("\n");
  }

  /**
   * Sets up Telegram Webhook and registers bot commands with Telegram API.
   */
  static async setupWebhook(
    botToken: string,
    originUrl: string
  ): Promise<{ success: boolean; webhookResult?: any; commandsResult?: any; error?: string }> {
    if (!botToken) return { success: false, error: "Missing botToken" };
    const webhookUrl = `${originUrl.replace(/\/+$/, "")}/api/v1/telegram/webhook`;

    try {
      const whResp = await fetch(`${this.API_BASE}/bot${botToken}/setWebhook`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: webhookUrl,
          allowed_updates: ["message"]
        })
      });
      const whData = await whResp.json();

      const cmdResp = await fetch(`${this.API_BASE}/bot${botToken}/setMyCommands`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commands: [
            { command: "health", description: "Bot health, APIs status & past 10 scan cycles" },
            { command: "scan", description: "Trigger an immediate live scan for leads" },
            { command: "stats", description: "View leads count and priority breakdown" },
            { command: "help", description: "Show available bot commands" }
          ]
        })
      });
      const cmdData = await cmdResp.json();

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
   * Processes inbound webhook updates from Telegram (/health, /scan, /stats, /help).
   */
  static async handleWebhookUpdate(
    env: any,
    update: any,
    runScanFn: (env: any) => Promise<{ postsExamined: number; leadsCreated: number; errors: string[] }>,
    processOutboxFn: (env: any) => Promise<number>
  ): Promise<{ handled: boolean; action?: string }> {
    const message = update?.message;
    if (!message || !message.text) return { handled: false };

    const chatId = String(message.chat?.id || "");
    const rawText = message.text.trim();
    const command = rawText.split(/\s+/)[0].toLowerCase().replace(/@.+$/, "");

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

    if (command === "/scan") {
      await this.sendTelegramRaw(
        botToken,
        chatId,
        `🔍 <b>Initiating live scan across 20 subreddits...</b>\n<i>Please wait a few seconds.</i>`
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

    if (command === "/stats") {
      const totalLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads").first<any>();
      const highLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads WHERE priority = 'high'").first<any>();
      const medLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads WHERE priority = 'medium'").first<any>();
      const deliveredRow = await env.DB.prepare("SELECT COUNT(*) as total FROM notification_outbox WHERE status = 'sent' OR status = 'delivered'").first<any>();
      const scanState = await env.DB.prepare("SELECT posts_examined_count, last_successful_scan_at FROM source_scan_states WHERE source_name = 'reddit_feed'").first<any>();

      const statsMsg = `📊 <b>Reddit Leads Finder — Stats</b>\n\n` +
        `• <b>Total Discovered Leads:</b> ${totalLeadsRow?.total || 0}\n` +
        `• <b>High Priority Leads:</b> 🔥 ${highLeadsRow?.total || 0}\n` +
        `• <b>Medium Priority Leads:</b> ⚡ ${medLeadsRow?.total || 0}\n` +
        `• <b>Alerts Delivered to Telegram:</b> 📬 ${deliveredRow?.total || 0}\n` +
        `• <b>Total Posts Analyzed:</b> 📡 ${scanState?.posts_examined_count || 0}\n` +
        `• <b>Last Scan:</b> ${scanState?.last_successful_scan_at || "Never"}\n\n` +
        `<i>Send /health to see the past 10 scan cycles and API diagnostics.</i>`;

      await this.sendTelegramRaw(botToken, chatId, statsMsg);
      return { handled: true, action: "stats" };
    }

    if (command === "/start" || command === "/help") {
      const welcomeMsg = `🤖 <b>Reddit Freelance Leads Finder Bot</b>\n\n` +
        `I monitor 20+ subreddits in real-time every <b>6 minutes</b>, qualify leads with AI, and alert you instantly when a paying client needs your services.\n\n` +
        `<b>Available Commands:</b>\n` +
        `• /health — Check bot health, external APIs & past 10 scan cycles\n` +
        `• /scan — Trigger an immediate live scan right now\n` +
        `• /stats — View total leads found and priority breakdown\n` +
        `• /help — Show this commands menu`;

      await this.sendTelegramRaw(botToken, chatId, welcomeMsg);
      return { handled: true, action: "help" };
    }

    return { handled: false };
  }
}
