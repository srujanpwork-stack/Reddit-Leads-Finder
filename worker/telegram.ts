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
}
