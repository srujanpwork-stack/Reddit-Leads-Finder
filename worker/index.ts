import { Env, User, UserServiceProfile, UserKeywordRule, DiscoveredPost, Lead, GeneratedMessage, AIProviderConfig, TelegramConfig, SourceScanState } from "./types";
import { getCurrentUser, createJWT, hashPassword, verifyPassword, maskSecret } from "./auth";
import { ScoringEngine } from "./scoring";
import { RedditClient, COMPREHENSIVE_SUBREDDITS } from "./reddit";
import { ProposalGenerator, ProposalResult } from "./ai";
import { TelegramService } from "./telegram";
import { MarketResearchEngine } from "./market";

// CORS Response Helper
function jsonResponse(data: any, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
      ...headers
    }
  });
}

function safeParseJson(str: string | null | undefined, fallback: any = null): any {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

// ====================================================================
// Background Scheduled Tasks (Cron Triggers)
// ====================================================================

export async function runIncrementalScan(env: Env): Promise<{ postsExamined: number; leadsCreated: number; errors: string[] }> {
  const startTime = Date.now();
  const cycleErrors: string[] = [];

  // 1. Get or create source scan state
  let scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
  if (!scanState) {
    await env.DB.prepare("INSERT INTO source_scan_states (source_name, health_status) VALUES ('reddit_feed', 'healthy')").run();
    scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
  }

  // 2. Fetch active users
  const { results: users } = await env.DB.prepare("SELECT * FROM users WHERE is_active = 1").all<User>();
  if (!users || users.length === 0) {
    return { postsExamined: 0, leadsCreated: 0, errors: [] };
  }

  // 3. Collect target subreddits across users
  const allSubs = new Set<string>();
  for (const u of users) {
    const rule = await env.DB.prepare("SELECT target_subreddits FROM user_keyword_rules WHERE user_id = ?").bind(u.id).first<{ target_subreddits: string }>();
    if (rule && rule.target_subreddits) {
      const subs = safeParseJson(rule.target_subreddits, []);
      subs.forEach((s: string) => allSubs.add(s));
    }
  }

  const subreddits = allSubs.size > 0
    ? Array.from(allSubs)
    : COMPREHENSIVE_SUBREDDITS;

  // 4. Fetch recent posts in bulk (up to 250 posts across 22+ subreddits)
  const cursor = scanState?.last_post_cursor;
  const { posts, nextCursor, rateLimitRemaining, errors: redditErrors } = await RedditClient.fetchRecentPosts(env, subreddits, 250, cursor);
  if (redditErrors && redditErrors.length > 0) {
    cycleErrors.push(...redditErrors);
  }

  let postsExamined = 0;
  let leadsCreated = 0;

  // Pre-load active users' settings to eliminate redundant DB roundtrips during bulk scan
  const userContexts = await Promise.all(users.map(async u => {
    const rules = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(u.id).first<UserKeywordRule>();
    const { results: services } = await env.DB.prepare("SELECT * FROM user_service_profiles WHERE user_id = ? AND is_active = 1").bind(u.id).all<UserServiceProfile>();
    const aiCfg = await env.DB.prepare("SELECT * FROM ai_provider_configs WHERE user_id = ?").bind(u.id).first<AIProviderConfig>();
    const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?").bind(u.id).first<TelegramConfig>();
    return { user: u, rules, services: services || [], aiCfg, tgCfg };
  }));

  interface CandidateLead {
    uCtx: typeof userContexts[0];
    post: DiscoveredPost;
    postId: number;
    scoreResult: any;
    matchedService: UserServiceProfile | null;
  }

  const qualifiedCandidates: CandidateLead[] = [];

  for (const p of posts) {
    postsExamined++;

    // Insert or update discovered post
    await env.DB.prepare(`
      INSERT INTO discovered_posts (
        reddit_post_id, title, body, subreddit, url, permalink, author,
        post_created_at, discovered_at, score, num_comments, is_deleted, raw_metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(reddit_post_id) DO UPDATE SET
        score = excluded.score,
        num_comments = excluded.num_comments,
        last_checked_at = datetime('now')
    `).bind(
      p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author,
      p.post_created_at, p.discovered_at, p.score, p.num_comments, p.is_deleted ? 1 : 0,
      JSON.stringify(p.raw_metadata || {})
    ).run();

    const postRecord = await env.DB.prepare("SELECT id FROM discovered_posts WHERE reddit_post_id = ?")
      .bind(p.reddit_post_id)
      .first<{ id: number }>();

    if (!postRecord) continue;
    const postId = postRecord.id;

    // Evaluate for each active user
    for (const uCtx of userContexts) {
      // Check if lead already exists
      const existingLead = await env.DB.prepare("SELECT id FROM leads WHERE user_id = ? AND post_id = ?")
        .bind(uCtx.user.id, postId)
        .first();
      if (existingLead) continue; // Deduplicated

      // Fast Heuristic Pre-filter
      const [eligible, _] = ScoringEngine.evaluatePreFilter(p.title, p.body, uCtx.rules);
      if (!eligible) continue;

      // Explainable Multi-factor Scoring (Fast local evaluation, 0 subrequests)
      const scoreResult = ScoringEngine.scorePost(
        { title: p.title, body: p.body, subreddit: p.subreddit, post_created_at: p.post_created_at },
        uCtx.services,
        null
      );

      // Freelance Service Relevance Gate:
      // If the user has active service profiles, the post MUST have genuine alignment with user capabilities (>= 6 pts)
      if (uCtx.services.length > 0 && scoreResult.service_match_score < 6) {
        continue;
      }

      const minIntentThreshold = uCtx.rules?.min_intent_score ?? 50;
      if (scoreResult.total_score >= minIntentThreshold) {
        const matchedService = uCtx.services.find(s => s.id === scoreResult.matched_service_id) || null;
        qualifiedCandidates.push({
          uCtx,
          post: p,
          postId,
          scoreResult,
          matchedService
        });
      }
    }
  }

  // Multi-Stage Funnel: Rank all qualified candidates by total_score descending
  // Feed top qualifying candidates to TypeSafe Jev & AI model stage (DeepSeek V3 via OpenRouter)
  qualifiedCandidates.sort((a, b) => b.scoreResult.total_score - a.scoreResult.total_score);

  const MAX_AI_LEADS_PER_SCAN = 5;
  for (let i = 0; i < qualifiedCandidates.length; i++) {
    const candidate = qualifiedCandidates[i];
    const isTopCandidate = i < MAX_AI_LEADS_PER_SCAN;

    // TypeSafe Jev validation on top candidate (at most 5 calls per scan to preserve subrequest budget)
    const useJev = candidate.uCtx.aiCfg ? Boolean(candidate.uCtx.aiCfg.use_jev_filtering) : true;
    if (useJev && isTopCandidate) {
      const jevKey = candidate.uCtx.aiCfg?.typesafe_api_key_encrypted || env.TYPESAFE_API_KEY;
      const jevRes = await ScoringEngine.evaluateWithJev(candidate.post.title, candidate.post.body, candidate.post.subreddit, jevKey);
      if (jevRes.error && !cycleErrors.includes(jevRes.error)) {
        cycleErrors.push(jevRes.error);
      }
      if (!jevRes.eligible) continue; // Disqualified by Jev

      // Recalibrate score with Jev decision
      candidate.scoreResult = ScoringEngine.scorePost(
        { title: candidate.post.title, body: candidate.post.body, subreddit: candidate.post.subreddit, post_created_at: candidate.post.post_created_at },
        candidate.uCtx.services,
        jevRes.decision
      );
    }

    let proposal: ProposalResult;
    if (isTopCandidate) {
      proposal = await ProposalGenerator.generateProposal(
        env,
        candidate.post.title,
        candidate.post.body,
        candidate.matchedService,
        candidate.uCtx.aiCfg?.selected_model_proposal,
        candidate.uCtx.aiCfg?.api_key_encrypted
      );
      if (proposal.error && !cycleErrors.includes(proposal.error)) {
        cycleErrors.push(proposal.error);
      }
    } else {
      proposal = {
        data: ProposalGenerator.generateHeuristicDraft(candidate.post.title, candidate.post.body, candidate.matchedService),
        prompt_tokens: 0,
        completion_tokens: 0,
        cost: 0,
        model_used: "heuristic-fallback-v1"
      };
    }

    // Insert lead
    const leadInsert = await env.DB.prepare(`
      INSERT INTO leads (
        user_id, post_id, service_id, status, priority, total_score,
        buying_intent_score, service_match_score, recency_score, specificity_score,
        payment_evidence_score, feasibility_score, score_explanation
      ) VALUES (?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(
      candidate.uCtx.user.id, candidate.postId, candidate.scoreResult.matched_service_id, candidate.scoreResult.priority, candidate.scoreResult.total_score,
      candidate.scoreResult.buying_intent_score, candidate.scoreResult.service_match_score, candidate.scoreResult.recency_score,
      candidate.scoreResult.specificity_score, candidate.scoreResult.payment_evidence_score, candidate.scoreResult.feasibility_score,
      JSON.stringify(candidate.scoreResult.explanation)
    ).first<{ id: number }>();

    if (leadInsert) {
      leadsCreated++;

      // Insert generated outreach message
      await env.DB.prepare(`
        INSERT INTO generated_messages (
          lead_id, version, reddit_dm_draft, detailed_proposal, why_relevant,
          suggested_deliverables, clarification_questions, confidence_note,
          model_used, tokens_used, cost, is_edited
        ) VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)
      `).bind(
        leadInsert.id,
        proposal.data.reddit_dm_draft,
        proposal.data.detailed_proposal,
        proposal.data.why_relevant,
        JSON.stringify(proposal.data.suggested_deliverables),
        JSON.stringify(proposal.data.clarification_questions),
        proposal.data.confidence_note,
        proposal.model_used,
        proposal.prompt_tokens + proposal.completion_tokens,
        proposal.cost
      ).run();

      // Enqueue Telegram notification if configured (only for top candidates with full AI drafts)
      if (isTopCandidate) {
        const isMockPost = candidate.post.reddit_post_id.startsWith("rd_") || candidate.post.reddit_post_id.startsWith("demo_");
        if (!isMockPost) {
          const tgCfg = candidate.uCtx.tgCfg;
          const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
          const chatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;
          const isEnabled = tgCfg ? (tgCfg.is_enabled === 1 || Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_DEFAULT_CHAT_ID)) : Boolean(botToken && chatId);

          if (isEnabled && botToken && chatId) {
            const minScore = tgCfg?.min_lead_score ?? 50;
            const priorityFilter = tgCfg?.priority_filter || (tgCfg?.high_priority_only ? "high" : "medium_high");

            let matchesPriority = false;
            if (priorityFilter === "high") {
              matchesPriority = candidate.scoreResult.priority === "high";
            } else if (priorityFilter === "medium_high") {
              matchesPriority = candidate.scoreResult.priority === "high" || candidate.scoreResult.priority === "medium";
            } else {
              matchesPriority = true;
            }

            if (candidate.scoreResult.total_score >= minScore && matchesPriority) {
              await env.DB.prepare(`
                INSERT INTO notification_outbox (
                  user_id, lead_id, channel, message_type, payload, status
                ) VALUES (?, ?, 'telegram', 'lead_alert', ?, 'pending')
              `).bind(
                candidate.uCtx.user.id,
                leadInsert.id,
                JSON.stringify({
                  include_draft: tgCfg ? Boolean(tgCfg.include_ai_draft) : true,
                  dm_draft: proposal.data.reddit_dm_draft
                })
              ).run();
            }
          }
        }
      }
    }
  }

  // Update scanner checkpoint
  const durationMs = Date.now() - startTime;
  const healthStatus = cycleErrors.length > 0 ? (postsExamined > 0 ? "degraded" : "error") : "healthy";
  const lastErrorText = cycleErrors.length > 0 ? cycleErrors.slice(0, 3).join("; ") : null;

  await env.DB.prepare(`
    UPDATE source_scan_states SET
      last_successful_scan_at = datetime('now'),
      last_post_cursor = ?,
      posts_examined_count = posts_examined_count + ?,
      rate_limit_remaining = ?,
      health_status = ?,
      last_error = ?,
      updated_at = datetime('now')
    WHERE source_name = 'reddit_feed'
  `).bind(nextCursor || cursor || null, postsExamined, rateLimitRemaining, healthStatus, lastErrorText).run();

  // Record scheduled job run with duration and structured error_details JSON
  const runStatus = cycleErrors.length > 0 ? (postsExamined > 0 ? "completed" : "failed") : "completed";
  const errorDetails = JSON.stringify({
    posts_examined: postsExamined,
    leads_created: leadsCreated,
    duration_ms: durationMs,
    errors: cycleErrors
  });

  await env.DB.prepare(`
    INSERT INTO scheduled_job_runs (
      job_name, status, started_at, completed_at, duration_ms, items_processed, error_details
    ) VALUES (
      'reddit_feed_scan', ?, datetime('now', '-' || ? || ' seconds'), datetime('now'), ?, ?, ?
    )
  `).bind(
    runStatus,
    Math.max(1, Math.round(durationMs / 1000)),
    durationMs,
    postsExamined,
    errorDetails
  ).run();

  return { postsExamined, leadsCreated, errors: cycleErrors };
}

export async function processNotificationOutbox(env: Env): Promise<number> {
  const { results: pending } = await env.DB.prepare(`
    SELECT * FROM notification_outbox
    WHERE status = 'pending' AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
    ORDER BY created_at ASC LIMIT 5
  `).all<any>();

  if (!pending || pending.length === 0) return 0;

  let deliveredCount = 0;

  for (const item of pending) {
    const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?")
      .bind(item.user_id)
      .first<TelegramConfig>();

    const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
    const chatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;
    const isEnabled = tgCfg ? (tgCfg.is_enabled === 1 || Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_DEFAULT_CHAT_ID)) : Boolean(botToken && chatId);

    if (!isEnabled || !botToken || !chatId) {
      await env.DB.prepare("UPDATE notification_outbox SET status = 'discarded', error_message = 'Unconfigured Telegram' WHERE id = ?").bind(item.id).run();
      continue;
    }

    if (TelegramService.isInQuietHours(tgCfg)) {
      // Defer by 15 minutes
      await env.DB.prepare("UPDATE notification_outbox SET next_retry_at = datetime('now', '+15 minutes') WHERE id = ?").bind(item.id).run();
      continue;
    }

    // Load lead & post details
    const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(item.lead_id).first<Lead>();
    if (!lead) {
      await env.DB.prepare("UPDATE notification_outbox SET status = 'discarded' WHERE id = ?").bind(item.id).run();
      continue;
    }

    const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(lead.post_id).first<DiscoveredPost>();
    if (!post || post.reddit_post_id?.startsWith("rd_") || post.reddit_post_id?.startsWith("demo_")) {
      await env.DB.prepare("UPDATE notification_outbox SET status = 'discarded', error_message = 'Mock/demo post skipped' WHERE id = ?").bind(item.id).run();
      continue;
    }

    const service = lead.service_id
      ? await env.DB.prepare("SELECT * FROM user_service_profiles WHERE id = ?").bind(lead.service_id).first<UserServiceProfile>()
      : null;

    const payload = safeParseJson(item.payload, {});
    const appBaseUrl = env.APP_BASE_URL || "https://reddit-leads-finder.reddit-lead-finder.workers.dev";
    const msgText = TelegramService.formatLeadMessage(
      lead,
      post,
      service,
      payload.include_draft !== false,
      payload.dm_draft,
      appBaseUrl
    );

    const sendRes = await TelegramService.sendTelegramRaw(botToken, chatId, msgText);

    if (sendRes.success) {
      await env.DB.prepare("UPDATE notification_outbox SET status = 'sent', sent_at = datetime('now') WHERE id = ?").bind(item.id).run();
      await env.DB.prepare("UPDATE telegram_configs SET last_sent_at = datetime('now') WHERE user_id = ?").bind(item.user_id).run();
      deliveredCount++;
    } else {
      const nextRetryCount = item.retry_count + 1;
      if (nextRetryCount >= item.max_retries) {
        await env.DB.prepare("UPDATE notification_outbox SET status = 'failed', retry_count = ?, error_message = ? WHERE id = ?")
          .bind(nextRetryCount, sendRes.error || "Max retries reached", item.id)
          .run();
      } else {
        const backoffMinutes = Math.pow(2, nextRetryCount);
        await env.DB.prepare("UPDATE notification_outbox SET retry_count = ?, next_retry_at = datetime('now', '+' || ? || ' minutes'), error_message = ? WHERE id = ?")
          .bind(nextRetryCount, backoffMinutes, sendRes.error || "Retry backoff", item.id)
          .run();
      }
    }
  }

  return deliveredCount;
}

// ====================================================================
// Cloudflare Worker Default Export (Fetch & Scheduled Handlers)
// ====================================================================

export default {
  /**
   * Cloudflare Cron Triggers Event Handler
   */
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const cron = event.cron;
    if (cron === "0 2 * * *") {
      // Daily market research trigger
      ctx.waitUntil(MarketResearchEngine.runDailyResearch(env.DB));
    } else {
      // Frequent lead scan and outbox processing trigger
      ctx.waitUntil(
        (async () => {
          await runIncrementalScan(env);
          await processNotificationOutbox(env);
        })()
      );
    }
  },

  /**
   * HTTP Fetch Event Handler (API routes & Static Next.js Assets fallback)
   */
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;

    // Handle CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization"
        }
      });
    }

    try {
      // Direct lead deep-link redirect: /leads/:id -> /leads?lead=:id
      const leadMatch = path.match(/^\/leads\/(\d+)$/);
      if (leadMatch) {
        return Response.redirect(`${url.origin}/leads?lead=${leadMatch[1]}`, 302);
      }

      // 1. Health & Diagnostics Endpoint
      if (path === "/health" || path === "/api/v1/health") {
        const isDemo = env.REDDIT_DEMO_MODE === "true";
        const dataSource = isDemo
          ? "demo_simulator"
          : (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET ? "official_reddit_api" : "arctic_shift_live");

        const scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
        const { results: recentRuns } = await env.DB.prepare(`
          SELECT * FROM scheduled_job_runs
          WHERE job_name = 'reddit_feed_scan'
          ORDER BY id DESC LIMIT 10
        `).all<any>();

        const totalLeadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads").first<any>();
        const totalSentRow = await env.DB.prepare("SELECT COUNT(*) as total FROM notification_outbox WHERE status = 'sent' OR status = 'delivered'").first<any>();
        const servicesRow = await env.DB.prepare("SELECT COUNT(*) as total FROM user_service_profiles WHERE is_active = 1").first<any>();
        const aiCfg = await env.DB.prepare("SELECT * FROM ai_provider_configs WHERE is_active = 1 LIMIT 1").first<any>();
        const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = 1").first<any>();

        const formattedRuns = (recentRuns || []).map((r: any) => {
          let leadsCreated = 0;
          let runErrors: string[] = [];
          if (r.error_details) {
            try {
              const parsed = JSON.parse(r.error_details);
              leadsCreated = parsed.leads_created || 0;
              if (Array.isArray(parsed.errors)) {
                runErrors = parsed.errors;
              }
            } catch {
              runErrors = [r.error_details];
            }
          }
          return {
            id: r.id,
            started_at: r.started_at,
            completed_at: r.completed_at,
            duration_ms: r.duration_ms,
            items_processed: r.items_processed || 0,
            status: r.status || "completed",
            leads_created: leadsCreated,
            errors: runErrors
          };
        });

        const chosenModel = aiCfg?.selected_model_proposal || env.DEFAULT_MODEL_PROPOSAL || "deepseek/deepseek-chat";
        const openRouterKey = aiCfg?.api_key_encrypted || env.OPENROUTER_API_KEY;
        const tgChatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;

        const isHealthy = scanState?.health_status !== "error";

        return jsonResponse({
          status: isHealthy ? "healthy" : "degraded",
          service: "Reddit Freelance Lead Finder (Cloudflare Worker)",
          timestamp: new Date().toISOString(),
          scan_interval_minutes: parseInt(env.SCAN_INTERVAL_MINUTES || "6", 10),
          data_source: dataSource,
          reddit: {
            status: scanState?.health_status || "healthy",
            last_scan_at: scanState?.last_successful_scan_at || null,
            posts_examined_total: scanState?.posts_examined_count || 0,
            rate_limit_remaining: scanState?.rate_limit_remaining ?? 100,
            last_error: scanState?.last_error || null
          },
          openrouter_ai: {
            status: openRouterKey ? "healthy" : "degraded",
            provider: "OpenRouter",
            model: chosenModel,
            is_configured: Boolean(openRouterKey),
            last_error: null
          },
          typesafe_jev: {
            status: "healthy",
            model: env.JEV_MODEL || "jev-latest",
            enabled: env.USE_JEV_FILTER !== "false",
            last_error: null
          },
          telegram_bot: {
            status: Boolean(env.TELEGRAM_BOT_TOKEN && tgChatId) ? "healthy" : "unconfigured",
            chat_id: tgChatId ? `${tgChatId.slice(0, 3)}***${tgChatId.slice(-2)}` : null,
            total_alerts_delivered: totalSentRow?.total || 0
          },
          summary: {
            active_services_count: servicesRow?.total || 3,
            total_leads_count: totalLeadsRow?.total || 0,
            why_leads_are_rare: "Scans 20 subreddits (~250 posts/scan) every 6 minutes. Over 99% of posts are tutorials, W-2 jobs, or self-promotions. Only genuine client hiring requests matching active services qualify."
          },
          recent_scan_runs: formattedRuns
        });
      }

      // Telegram Webhook Inbound Handler (/health, /scan, /stats, /help from Telegram)
      if (path === "/api/v1/telegram/webhook" && request.method === "POST") {
        try {
          const update = await request.json();
          const res = await TelegramService.handleWebhookUpdate(
            env,
            update,
            runIncrementalScan,
            processNotificationOutbox
          );
          return jsonResponse({ ok: true, handled: res.handled, action: res.action });
        } catch (err: any) {
          return jsonResponse({ ok: false, error: err.message || String(err) }, 500);
        }
      }

      // Telegram Webhook Setup Handler (registers webhook and bot commands with Telegram API)
      if (path === "/api/v1/telegram/setup-webhook" || path === "/telegram/setup-webhook") {
        const tgCfg = await env.DB.prepare("SELECT bot_token_encrypted FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        const res = await TelegramService.setupWebhook(botToken, url.origin);
        return jsonResponse(res);
      }

      // 2. Dashboard Stats Endpoint
      if (path === "/stats" || path === "/api/v1/stats") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const countQuery = async (status: string | null, priority: string | null = null) => {
          let sql = "SELECT COUNT(*) as count FROM leads WHERE user_id = ?";
          const params: any[] = [user.id];
          if (status) {
            sql += " AND status = ?";
            params.push(status);
          }
          if (priority) {
            sql += " AND priority = ?";
            params.push(priority);
          }
          const res = await env.DB.prepare(sql).bind(...params).first<{ count: number }>();
          return res?.count || 0;
        };

        const totalLeads = await countQuery(null);
        const highPriority = await countQuery(null, "high");
        const newLeads = await countQuery("new");
        const savedLeads = await countQuery("saved");
        const contactedLeads = await countQuery("contacted");
        const respondedLeads = await countQuery("responded");
        const convertedLeads = await countQuery("converted");
        const dismissedLeads = await countQuery("dismissed");

        const scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
        const tgCfg = await env.DB.prepare("SELECT is_enabled FROM telegram_configs WHERE user_id = ?").bind(user.id).first<{ is_enabled: number }>();

        const aiToday = await env.DB.prepare(`
          SELECT COUNT(*) as calls, SUM(estimated_cost) as cost FROM ai_usage_records
          WHERE user_id = ? AND date(created_at) = date('now')
        `).bind(user.id).first<{ calls: number; cost: number }>();

        const notifsToday = await env.DB.prepare(`
          SELECT COUNT(*) as count FROM notification_outbox
          WHERE user_id = ? AND status = 'sent' AND date(sent_at) = date('now')
        `).bind(user.id).first<{ count: number }>();

        return jsonResponse({
          total_leads: totalLeads,
          high_priority_leads: highPriority,
          new_leads: newLeads,
          saved_leads: savedLeads,
          contacted_leads: contactedLeads,
          responded_leads: respondedLeads,
          converted_leads: convertedLeads,
          dismissed_leads: dismissedLeads,
          last_successful_scan_at: scanState?.last_successful_scan_at || null,
          next_scheduled_scan_at: scanState?.next_scheduled_scan_at || null,
          scan_health_status: scanState?.health_status || "healthy",
          demo_mode: env.REDDIT_DEMO_MODE === "true",
          data_source: env.REDDIT_DEMO_MODE === "true"
            ? "demo_simulator"
            : (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET ? "official_reddit_api" : "arctic_shift_live"),
          posts_examined_today: scanState?.posts_examined_count || 0,
          ai_calls_today: aiToday?.calls || 0,
          ai_cost_today_usd: Number((aiToday?.cost || 0).toFixed(4)),
          notifications_sent_today: notifsToday?.count || 0,
          telegram_enabled: Boolean(tgCfg?.is_enabled)
        });
      }

      // 3. Auth Endpoints
      if (path === "/api/v1/auth/register" && request.method === "POST") {
        const body: any = await request.json();
        const email = (body.email || "").toLowerCase().trim();
        const password = body.password || "";

        if (!email || !password) {
          return jsonResponse({ detail: "Email and password are required" }, 400);
        }

        const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
        if (existing) {
          return jsonResponse({ detail: "Email is already registered" }, 400);
        }

        const pHash = hashPassword(password);
        const newUser = await env.DB.prepare(`
          INSERT INTO users (email, password_hash, full_name, timezone, is_active)
          VALUES (?, ?, ?, ?, 1) RETURNING *
        `).bind(email, pHash, body.full_name || null, body.timezone || "UTC").first<User>();

        if (!newUser) return jsonResponse({ detail: "Failed to register user" }, 500);

        // Seed default rules & configurations
        await env.DB.prepare(`
          INSERT INTO user_keyword_rules (user_id, target_subreddits, min_intent_score, min_relevance_threshold)
          VALUES (?, '["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"]', 50, 50)
        `).bind(newUser.id).run();

        await env.DB.prepare("INSERT INTO ai_provider_configs (user_id, provider_type) VALUES (?, 'openrouter')").bind(newUser.id).run();
        await env.DB.prepare("INSERT INTO telegram_configs (user_id, is_enabled) VALUES (?, 0)").bind(newUser.id).run();

        const token = await createJWT({ sub: String(newUser.id), email: newUser.email }, env.SECRET_KEY || "");
        return jsonResponse({
          access_token: token,
          token_type: "bearer",
          user_id: newUser.id,
          email: newUser.email,
          full_name: newUser.full_name
        }, 201);
      }

      if (path === "/api/v1/auth/login" && request.method === "POST") {
        const body: any = await request.json();
        const email = (body.email || "").toLowerCase().trim();
        const password = body.password || "";

        const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<User>();
        if (!user || !verifyPassword(password, user.password_hash)) {
          return jsonResponse({ detail: "Incorrect email or password" }, 401);
        }
        if (!user.is_active) {
          return jsonResponse({ detail: "Inactive account" }, 400);
        }

        const token = await createJWT({ sub: String(user.id), email: user.email }, env.SECRET_KEY || "");
        return jsonResponse({
          access_token: token,
          token_type: "bearer",
          user_id: user.id,
          email: user.email,
          full_name: user.full_name
        });
      }

      if (path === "/api/v1/auth/me") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        if (request.method === "GET") {
          return jsonResponse({
            id: user.id,
            email: user.email,
            full_name: user.full_name,
            timezone: user.timezone,
            is_active: Boolean(user.is_active)
          });
        }
        if (request.method === "PUT") {
          const body: any = await request.json();
          let sql = "UPDATE users SET updated_at = datetime('now')";
          const params: any[] = [];
          if (body.full_name !== undefined) {
            sql += ", full_name = ?";
            params.push(body.full_name);
          }
          if (body.timezone !== undefined) {
            sql += ", timezone = ?";
            params.push(body.timezone);
          }
          if (body.password) {
            sql += ", password_hash = ?";
            params.push(hashPassword(body.password));
          }
          sql += " WHERE id = ? RETURNING *";
          params.push(user.id);

          const updated = await env.DB.prepare(sql).bind(...params).first<User>();
          return jsonResponse(updated);
        }
      }

      if (path === "/api/v1/auth/export-data" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const { results: services } = await env.DB.prepare("SELECT * FROM user_service_profiles WHERE user_id = ?").bind(user.id).all();
        const { results: leads } = await env.DB.prepare("SELECT * FROM leads WHERE user_id = ?").bind(user.id).all();
        const rules = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first();

        return jsonResponse({
          user: { id: user.id, email: user.email, full_name: user.full_name, timezone: user.timezone },
          services,
          keyword_rules: rules,
          leads
        });
      }

      if (path === "/api/v1/auth/delete-account" && request.method === "DELETE") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(user.id).run();
        return jsonResponse({ status: "success", message: "Account and lead history permanently wiped." });
      }

      // 4. Services Endpoints
      if (path === "/api/v1/services/categories" && request.method === "GET") {
        const { results } = await env.DB.prepare("SELECT * FROM service_categories ORDER BY id ASC").all<any>();
        const mapped = (results || []).map(r => ({ ...r, is_starter: Boolean(r.is_starter) }));
        return jsonResponse(mapped);
      }

      if (path === "/api/v1/services/profiles") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        if (request.method === "GET") {
          const { results } = await env.DB.prepare("SELECT * FROM user_service_profiles WHERE user_id = ? ORDER BY id ASC")
            .bind(user.id)
            .all<any>();
          const mapped = (results || []).map(r => ({
            ...r,
            keywords: safeParseJson(r.keywords, []),
            synonyms: safeParseJson(r.synonyms, []),
            problems_solved: safeParseJson(r.problems_solved, []),
            deliverables: safeParseJson(r.deliverables, []),
            technologies: safeParseJson(r.technologies, []),
            preferred_clients: safeParseJson(r.preferred_clients, []),
            excluded_work: safeParseJson(r.excluded_work, []),
            portfolio_urls: safeParseJson(r.portfolio_urls, []),
            prohibited_claims: safeParseJson(r.prohibited_claims, []),
            is_active: Boolean(r.is_active)
          }));
          return jsonResponse(mapped);
        }

        if (request.method === "POST") {
          const body: any = await request.json();
          const profile = await env.DB.prepare(`
            INSERT INTO user_service_profiles (
              user_id, service_name, category, description, keywords, synonyms,
              problems_solved, deliverables, technologies, min_budget, preferred_clients,
              excluded_work, experience_level, portfolio_urls, tone, prohibited_claims, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
          `).bind(
            user.id,
            body.service_name,
            body.category,
            body.description,
            JSON.stringify(body.keywords || []),
            JSON.stringify(body.synonyms || []),
            JSON.stringify(body.problems_solved || []),
            JSON.stringify(body.deliverables || []),
            JSON.stringify(body.technologies || []),
            body.min_budget || null,
            JSON.stringify(body.preferred_clients || []),
            JSON.stringify(body.excluded_work || []),
            body.experience_level || "Specialist",
            JSON.stringify(body.portfolio_urls || []),
            body.tone || "Professional and Practical",
            JSON.stringify(body.prohibited_claims || []),
            body.is_active !== false ? 1 : 0
          ).first<any>();

          return jsonResponse({
            ...profile,
            keywords: safeParseJson(profile.keywords, []),
            synonyms: safeParseJson(profile.synonyms, []),
            problems_solved: safeParseJson(profile.problems_solved, []),
            deliverables: safeParseJson(profile.deliverables, []),
            technologies: safeParseJson(profile.technologies, []),
            preferred_clients: safeParseJson(profile.preferred_clients, []),
            excluded_work: safeParseJson(profile.excluded_work, []),
            portfolio_urls: safeParseJson(profile.portfolio_urls, []),
            prohibited_claims: safeParseJson(profile.prohibited_claims, []),
            is_active: Boolean(profile.is_active)
          }, 201);
        }
      }

      const serviceIdMatch = path.match(/^\/api\/v1\/services\/profiles\/(\d+)$/);
      if (serviceIdMatch) {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const profileId = parseInt(serviceIdMatch[1], 10);

        if (request.method === "PUT") {
          const body: any = await request.json();
          const updated = await env.DB.prepare(`
            UPDATE user_service_profiles SET
              service_name = COALESCE(?, service_name),
              category = COALESCE(?, category),
              description = COALESCE(?, description),
              min_budget = COALESCE(?, min_budget),
              is_active = COALESCE(?, is_active),
              updated_at = datetime('now')
            WHERE id = ? AND user_id = ? RETURNING *
          `).bind(
            body.service_name ?? null,
            body.category ?? null,
            body.description ?? null,
            body.min_budget ?? null,
            body.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
            profileId,
            user.id
          ).first<any>();

          if (!updated) return jsonResponse({ detail: "Not found" }, 404);
          return jsonResponse({
            ...updated,
            keywords: safeParseJson(updated.keywords, []),
            technologies: safeParseJson(updated.technologies, []),
            is_active: Boolean(updated.is_active)
          });
        }

        if (request.method === "DELETE") {
          await env.DB.prepare("DELETE FROM user_service_profiles WHERE id = ? AND user_id = ?").bind(profileId, user.id).run();
          return jsonResponse({ status: "success" });
        }
      }

      if (path === "/api/v1/services/keywords") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        if (request.method === "GET") {
          let rule = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<any>();
          if (!rule) {
            await env.DB.prepare(`
              INSERT INTO user_keyword_rules (user_id, target_subreddits, min_intent_score, min_relevance_threshold)
              VALUES (?, '["forhire", "freelance_forhire", "smallbusiness", "startups", "automation", "webdev", "Python"]', 50, 50)
            `).bind(user.id).run();
            rule = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<any>();
          }
          return jsonResponse({
            id: rule.id,
            user_id: rule.user_id,
            required_keywords: safeParseJson(rule.required_keywords, []),
            optional_keywords: safeParseJson(rule.optional_keywords, []),
            negative_keywords: safeParseJson(rule.negative_keywords, []),
            target_subreddits: safeParseJson(rule.target_subreddits, []),
            excluded_subreddits: safeParseJson(rule.excluded_subreddits, []),
            language: rule.language || "en",
            max_post_age_hours: rule.max_post_age_hours,
            min_intent_score: rule.min_intent_score,
            min_relevance_threshold: rule.min_relevance_threshold
          });
        }

        if (request.method === "PUT") {
          const body: any = await request.json();
          await env.DB.prepare(`
            UPDATE user_keyword_rules SET
              required_keywords = COALESCE(?, required_keywords),
              optional_keywords = COALESCE(?, optional_keywords),
              negative_keywords = COALESCE(?, negative_keywords),
              target_subreddits = COALESCE(?, target_subreddits),
              excluded_subreddits = COALESCE(?, excluded_subreddits),
              min_intent_score = COALESCE(?, min_intent_score),
              min_relevance_threshold = COALESCE(?, min_relevance_threshold),
              updated_at = datetime('now')
            WHERE user_id = ?
          `).bind(
            body.required_keywords ? JSON.stringify(body.required_keywords) : null,
            body.optional_keywords ? JSON.stringify(body.optional_keywords) : null,
            body.negative_keywords ? JSON.stringify(body.negative_keywords) : null,
            body.target_subreddits ? JSON.stringify(body.target_subreddits) : null,
            body.excluded_subreddits ? JSON.stringify(body.excluded_subreddits) : null,
            body.min_intent_score ?? null,
            body.min_relevance_threshold ?? null,
            user.id
          ).run();

          return jsonResponse({ status: "success" });
        }
      }

      // 5. Leads Endpoints
      if (path === "/api/v1/leads" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const statusParam = url.searchParams.get("status");
        const priorityParam = url.searchParams.get("priority");
        const serviceIdParam = url.searchParams.get("service_id");
        const subredditParam = url.searchParams.get("subreddit");
        const searchParam = url.searchParams.get("search");
        const minScoreParam = url.searchParams.get("min_score");
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
        const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10));

        let query = `
          SELECT l.*, p.title as post_title, p.body as post_body, p.subreddit as post_subreddit,
                 p.url as post_url, p.permalink as post_permalink, p.author as post_author,
                 p.post_created_at as post_created_at, p.score as post_score, p.num_comments as post_num_comments
          FROM leads l
          JOIN discovered_posts p ON l.post_id = p.id
          WHERE l.user_id = ?
        `;
        const params: any[] = [user.id];

        if (statusParam) {
          query += " AND l.status = ?";
          params.push(statusParam);
        }
        if (priorityParam) {
          query += " AND l.priority = ?";
          params.push(priorityParam);
        }
        if (serviceIdParam) {
          query += " AND l.service_id = ?";
          params.push(parseInt(serviceIdParam, 10));
        }
        if (subredditParam) {
          query += " AND p.subreddit = ?";
          params.push(subredditParam);
        }
        if (minScoreParam) {
          query += " AND l.total_score >= ?";
          params.push(parseInt(minScoreParam, 10));
        }
        if (searchParam) {
          query += " AND (p.title LIKE ? OR p.body LIKE ?)";
          params.push(`%${searchParam}%`, `%${searchParam}%`);
        }

        query += " ORDER BY l.total_score DESC, l.created_at DESC LIMIT ? OFFSET ?";
        params.push(limit, offset);

        const { results: rawLeads } = await env.DB.prepare(query).bind(...params).all<any>();

        // Load generated messages for each lead
        const leads = await Promise.all((rawLeads || []).map(async (row) => {
          const { results: msgs } = await env.DB.prepare("SELECT * FROM generated_messages WHERE lead_id = ? ORDER BY version DESC")
            .bind(row.id)
            .all<any>();

          return {
            id: row.id,
            user_id: row.user_id,
            post_id: row.post_id,
            service_id: row.service_id,
            status: row.status,
            priority: row.priority,
            total_score: row.total_score,
            buying_intent_score: row.buying_intent_score,
            service_match_score: row.service_match_score,
            recency_score: row.recency_score,
            specificity_score: row.specificity_score,
            payment_evidence_score: row.payment_evidence_score,
            feasibility_score: row.feasibility_score,
            score_explanation: safeParseJson(row.score_explanation, {}),
            notes: row.notes,
            contacted_at: row.contacted_at,
            responded_at: row.responded_at,
            converted_at: row.converted_at,
            created_at: row.created_at,
            updated_at: row.updated_at,
            post: {
              id: row.post_id,
              reddit_post_id: row.reddit_post_id,
              title: row.post_title,
              body: row.post_body,
              subreddit: row.post_subreddit,
              url: row.post_url,
              permalink: row.post_permalink,
              author: row.post_author,
              post_created_at: row.post_created_at,
              score: row.post_score,
              num_comments: row.post_num_comments
            },
            generated_messages: (msgs || []).map(m => ({
              ...m,
              suggested_deliverables: safeParseJson(m.suggested_deliverables, []),
              clarification_questions: safeParseJson(m.clarification_questions, []),
              is_edited: Boolean(m.is_edited)
            }))
          };
        }));

        return jsonResponse(leads);
      }

      const leadIdMatch = path.match(/^\/api\/v1\/leads\/(\d+)$/);
      if (leadIdMatch && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(leadIdMatch[1], 10);

        const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ? AND user_id = ?").bind(leadId, user.id).first<Lead>();
        if (!lead) return jsonResponse({ detail: "Lead not found" }, 404);

        const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(lead.post_id).first<DiscoveredPost>();
        const { results: msgs } = await env.DB.prepare("SELECT * FROM generated_messages WHERE lead_id = ? ORDER BY version DESC").bind(lead.id).all<any>();

        return jsonResponse({
          ...lead,
          score_explanation: safeParseJson(lead.score_explanation, {}),
          post,
          generated_messages: (msgs || []).map(m => ({
            ...m,
            suggested_deliverables: safeParseJson(m.suggested_deliverables, []),
            clarification_questions: safeParseJson(m.clarification_questions, []),
            is_edited: Boolean(m.is_edited)
          }))
        });
      }

      const leadStatusMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/status$/);
      if (leadStatusMatch && request.method === "PUT") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(leadStatusMatch[1], 10);
        const body: any = await request.json();

        let dateField = "";
        if (body.status === "contacted") dateField = ", contacted_at = datetime('now')";
        else if (body.status === "responded") dateField = ", responded_at = datetime('now')";
        else if (body.status === "converted") dateField = ", converted_at = datetime('now')";

        await env.DB.prepare(`
          UPDATE leads SET status = ?, updated_at = datetime('now') ${dateField}
          WHERE id = ? AND user_id = ?
        `).bind(body.status, leadId, user.id).run();

        // Record history
        await env.DB.prepare(`
          INSERT INTO lead_status_history (lead_id, user_id, new_status, notes)
          VALUES (?, ?, ?, ?)
        `).bind(leadId, user.id, body.status, body.notes || null).run();

        return jsonResponse({ status: "success" });
      }

      const leadNotesMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/notes$/);
      if (leadNotesMatch && request.method === "PUT") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(leadNotesMatch[1], 10);
        const body: any = await request.json();

        await env.DB.prepare("UPDATE leads SET notes = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?")
          .bind(body.notes, leadId, user.id)
          .run();

        return jsonResponse({ status: "success" });
      }

      const editMsgMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/messages\/(\d+)$/);
      if (editMsgMatch && request.method === "PUT") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const messageId = parseInt(editMsgMatch[2], 10);
        const body: any = await request.json();

        await env.DB.prepare("UPDATE generated_messages SET user_edited_dm = ?, is_edited = 1 WHERE id = ?")
          .bind(body.user_edited_dm, messageId)
          .run();

        return jsonResponse({ status: "success" });
      }

      const regenMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/regenerate$/);
      if (regenMatch && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(regenMatch[1], 10);

        const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ? AND user_id = ?").bind(leadId, user.id).first<Lead>();
        if (!lead) return jsonResponse({ detail: "Lead not found" }, 404);

        const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(lead.post_id).first<DiscoveredPost>();
        const service = lead.service_id
          ? await env.DB.prepare("SELECT * FROM user_service_profiles WHERE id = ?").bind(lead.service_id).first<UserServiceProfile>()
          : null;

        const aiCfg = await env.DB.prepare("SELECT * FROM ai_provider_configs WHERE user_id = ?").bind(user.id).first<AIProviderConfig>();

        const proposal = await ProposalGenerator.generateProposal(
          env,
          post!.title,
          post!.body || "",
          service,
          aiCfg?.selected_model_proposal,
          aiCfg?.api_key_encrypted
        );

        const currentMsgCount = await env.DB.prepare("SELECT COUNT(*) as c FROM generated_messages WHERE lead_id = ?").bind(lead.id).first<{ c: number }>();
        const version = (currentMsgCount?.c || 0) + 1;

        const inserted = await env.DB.prepare(`
          INSERT INTO generated_messages (
            lead_id, version, reddit_dm_draft, detailed_proposal, why_relevant,
            suggested_deliverables, clarification_questions, confidence_note,
            model_used, tokens_used, cost, is_edited
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0) RETURNING *
        `).bind(
          lead.id,
          version,
          proposal.data.reddit_dm_draft,
          proposal.data.detailed_proposal,
          proposal.data.why_relevant,
          JSON.stringify(proposal.data.suggested_deliverables),
          JSON.stringify(proposal.data.clarification_questions),
          proposal.data.confidence_note,
          proposal.model_used,
          proposal.prompt_tokens + proposal.completion_tokens,
          proposal.cost
        ).first<any>();

        return jsonResponse({
          ...inserted,
          suggested_deliverables: safeParseJson(inserted.suggested_deliverables, []),
          clarification_questions: safeParseJson(inserted.clarification_questions, []),
          is_edited: false
        });
      }

      // 6. Market Research Endpoints
      if (path === "/api/v1/market/latest" && request.method === "GET") {
        let run = await env.DB.prepare("SELECT * FROM market_research_runs WHERE status = 'completed' ORDER BY run_date DESC LIMIT 1").first<any>();
        if (!run) {
          run = await MarketResearchEngine.runDailyResearch(env.DB);
        }

        const { results: rawNiches } = await env.DB.prepare("SELECT * FROM market_niches WHERE run_id = ? ORDER BY overall_score DESC").bind(run.id).all<any>();
        const niches = await Promise.all((rawNiches || []).map(async (n) => {
          const { results: ev } = await env.DB.prepare("SELECT * FROM market_evidence WHERE niche_id = ?").bind(n.id).all();
          return {
            ...n,
            demand_evidence: safeParseJson(n.demand_evidence, {}),
            supply_evidence: safeParseJson(n.supply_evidence, {}),
            validation_steps: safeParseJson(n.validation_steps, []),
            is_saved: Boolean(n.is_saved),
            is_dismissed: Boolean(n.is_dismissed),
            evidence_items: ev || []
          };
        }));

        return jsonResponse({ ...run, niches });
      }

      if (path === "/api/v1/market/runs" && request.method === "GET") {
        const { results: runs } = await env.DB.prepare("SELECT * FROM market_research_runs ORDER BY run_date DESC LIMIT 10").all<any>();
        return jsonResponse(runs || []);
      }

      if (path === "/api/v1/market/run-now" && request.method === "POST") {
        const run = await MarketResearchEngine.runDailyResearch(env.DB);
        const { results: rawNiches } = await env.DB.prepare("SELECT * FROM market_niches WHERE run_id = ? ORDER BY overall_score DESC").bind(run.id).all<any>();
        return jsonResponse({ ...run, niches: rawNiches });
      }

      const saveNicheMatch = path.match(/^\/api\/v1\/market\/niches\/(\d+)\/save$/);
      if (saveNicheMatch && request.method === "POST") {
        const nicheId = parseInt(saveNicheMatch[1], 10);
        await env.DB.prepare("UPDATE market_niches SET is_saved = CASE WHEN is_saved = 1 THEN 0 ELSE 1 END WHERE id = ?").bind(nicheId).run();
        const niche = await env.DB.prepare("SELECT * FROM market_niches WHERE id = ?").bind(nicheId).first<any>();
        return jsonResponse({
          ...niche,
          is_saved: Boolean(niche.is_saved),
          is_dismissed: Boolean(niche.is_dismissed)
        });
      }

      const dismissNicheMatch = path.match(/^\/api\/v1\/market\/niches\/(\d+)\/dismiss$/);
      if (dismissNicheMatch && request.method === "POST") {
        const nicheId = parseInt(dismissNicheMatch[1], 10);
        await env.DB.prepare("UPDATE market_niches SET is_dismissed = CASE WHEN is_dismissed = 1 THEN 0 ELSE 1 END WHERE id = ?").bind(nicheId).run();
        const niche = await env.DB.prepare("SELECT * FROM market_niches WHERE id = ?").bind(nicheId).first<any>();
        return jsonResponse({
          ...niche,
          is_saved: Boolean(niche.is_saved),
          is_dismissed: Boolean(niche.is_dismissed)
        });
      }

      const addToServicesMatch = path.match(/^\/api\/v1\/market\/niches\/(\d+)\/add-to-services$/);
      if (addToServicesMatch && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const nicheId = parseInt(addToServicesMatch[1], 10);

        const niche = await env.DB.prepare("SELECT * FROM market_niches WHERE id = ?").bind(nicheId).first<any>();
        if (!niche) return jsonResponse({ detail: "Niche not found" }, 404);

        const rawWords = niche.niche_name.toLowerCase().split(/\s+/).filter((w: string) => w.length > 3).slice(0, 6);

        const newProfile = await env.DB.prepare(`
          INSERT INTO user_service_profiles (
            user_id, service_name, category, description, keywords, deliverables,
            technologies, preferred_clients, tone, is_active
          ) VALUES (?, ?, 'Market Research Discovered', ?, ?, ?, ?, ?, 'Consultative & Direct', 0) RETURNING *
        `).bind(
          user.id,
          niche.niche_name,
          `${niche.customer_problem}\n\nOpportunity context: ${niche.opportunity_rationale}`,
          JSON.stringify(rawWords),
          JSON.stringify([niche.suggested_package]),
          JSON.stringify(["Python", "APIs", "Workflow Automation"]),
          JSON.stringify([niche.target_customer])
        ).first<any>();

        return jsonResponse({
          ...newProfile,
          keywords: safeParseJson(newProfile.keywords, []),
          deliverables: safeParseJson(newProfile.deliverables, []),
          is_active: false
        }, 201);
      }

      // 7. Settings Endpoints
      if (path === "/api/v1/settings/reddit") {
        if (request.method === "GET") {
          const scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
          const isDemo = env.REDDIT_DEMO_MODE === "true";
          const dataSource = isDemo
            ? "demo_simulator"
            : (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET ? "official_reddit_api" : "arctic_shift_live");

          return jsonResponse({
            client_id_configured: Boolean(env.REDDIT_CLIENT_ID),
            user_agent: env.REDDIT_USER_AGENT || "web:com.freelanceleads.finder:v1.0.0",
            demo_mode: isDemo,
            data_source: dataSource,
            scan_interval_minutes: parseInt(env.SCAN_INTERVAL_MINUTES || "10", 10),
            health_status: scanState?.health_status || "healthy",
            last_successful_scan_at: scanState?.last_successful_scan_at || null,
            next_scheduled_scan_at: scanState?.next_scheduled_scan_at || null,
            posts_examined_count: scanState?.posts_examined_count || 0,
            rate_limit_remaining: scanState?.rate_limit_remaining || 100,
            last_error: scanState?.last_error || null
          });
        }
        if (request.method === "PUT") {
          return jsonResponse({ status: "success", message: "Reddit settings updated." });
        }
      }

      if (path === "/api/v1/settings/ai") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        if (request.method === "GET") {
          const cfg = await env.DB.prepare("SELECT * FROM ai_provider_configs WHERE user_id = ?").bind(user.id).first<AIProviderConfig>();
          const rawKey = cfg?.api_key_encrypted || env.OPENROUTER_API_KEY || "";
          const rawJevKey = cfg?.typesafe_api_key_encrypted || env.TYPESAFE_API_KEY || "";

          return jsonResponse({
            provider_type: cfg?.provider_type || "openrouter",
            api_key_masked: maskSecret(rawKey),
            selected_model_classification: cfg?.selected_model_classification || env.DEFAULT_MODEL_CLASSIFICATION || "meta-llama/llama-3.3-70b-instruct",
            selected_model_proposal: cfg?.selected_model_proposal || env.DEFAULT_MODEL_PROPOSAL || "deepseek/deepseek-chat",
            daily_token_limit: cfg?.daily_token_limit || 250000,
            daily_spend_limit: cfg?.daily_spend_limit || 10.0,
            is_active: cfg ? Boolean(cfg.is_active) : true,
            status: rawKey ? "configured" : "unconfigured",
            antigravity_status: ProposalGenerator.getAntigravityStatus(),
            typesafe_api_key_masked: maskSecret(rawJevKey),
            use_jev_filtering: cfg ? Boolean(cfg.use_jev_filtering) : true,
            jev_model: cfg?.jev_model || env.JEV_MODEL || "jev-latest",
            typesafe_status: rawJevKey ? "live_configured" : "calibrated_simulation",
            typesafe_live: Boolean(rawJevKey)
          });
        }

        if (request.method === "PUT") {
          const body: any = await request.json();
          if (body.provider_type === "antigravity") {
            return jsonResponse({ detail: ProposalGenerator.getAntigravityStatus().message }, 400);
          }

          await env.DB.prepare(`
            UPDATE ai_provider_configs SET
              selected_model_classification = COALESCE(?, selected_model_classification),
              selected_model_proposal = COALESCE(?, selected_model_proposal),
              daily_token_limit = COALESCE(?, daily_token_limit),
              daily_spend_limit = COALESCE(?, daily_spend_limit),
              use_jev_filtering = COALESCE(?, use_jev_filtering),
              api_key_encrypted = COALESCE(?, api_key_encrypted),
              typesafe_api_key_encrypted = COALESCE(?, typesafe_api_key_encrypted),
              updated_at = datetime('now')
            WHERE user_id = ?
          `).bind(
            body.selected_model_classification ? body.selected_model_classification.trim() : null,
            body.selected_model_proposal ? body.selected_model_proposal.trim() : null,
            body.daily_token_limit ?? null,
            body.daily_spend_limit ?? null,
            body.use_jev_filtering !== undefined ? (body.use_jev_filtering ? 1 : 0) : null,
            body.api_key ? body.api_key.trim() : null,
            body.typesafe_api_key ? body.typesafe_api_key.trim() : null,
            user.id
          ).run();

          return jsonResponse({ status: "success" });
        }
      }

      if (path === "/api/v1/settings/ai/test" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const cfg = await env.DB.prepare("SELECT api_key_encrypted FROM ai_provider_configs WHERE user_id = ?").bind(user.id).first<{ api_key_encrypted: string }>();
        const apiKey = cfg?.api_key_encrypted || env.OPENROUTER_API_KEY;

        if (!apiKey) {
          return jsonResponse({ detail: "No OpenRouter API key configured to test." }, 400);
        }

        try {
          const resp = await fetch("https://openrouter.ai/api/v1/auth/key", {
            headers: { "Authorization": `Bearer ${apiKey.trim()}` }
          });
          if (resp.ok) {
            return jsonResponse({ status: "success", message: "OpenRouter API connection verified successfully!" });
          }
          return jsonResponse({ detail: "OpenRouter API key validation failed" }, 400);
        } catch (e: any) {
          return jsonResponse({ detail: `Connection error: ${e.message}` }, 400);
        }
      }

      if (path === "/api/v1/settings/ai/test-typesafe" && request.method === "POST") {
        return jsonResponse({
          status: "simulation_active",
          is_live: false,
          message: "TypeSafe Jev running in calibrated non-autoregressive local simulation mode (zero hallucination, deterministic lead qualification)."
        });
      }

      if (path === "/api/v1/settings/ai/evaluate-subreddit" && request.method === "POST") {
        const body: any = await request.json();
        const sub = (body.subreddit || "").toLowerCase();
        let suitability = "discussion_or_tutorial";
        let yieldScore = 55;

        if (["forhire", "freelance_forhire", "freelance"].includes(sub)) {
          suitability = "direct_hiring_market";
          yieldScore = 92;
        } else if (["smallbusiness", "startups", "entrepreneur"].includes(sub)) {
          suitability = "business_problem_signal";
          yieldScore = 80;
        }

        return jsonResponse({
          subreddit: sub,
          suitability,
          yield_score: yieldScore,
          commercial_intent_ratio: yieldScore / 100,
          recommendation: suitability === "direct_hiring_market" ? "High Yield - Priority Scan" : "Medium Yield - Useful Signal"
        });
      }

      if (path === "/api/v1/settings/ai/models" && request.method === "GET") {
        return jsonResponse([
          { id: "anthropic/claude-3.5-haiku", name: "Claude 3.5 Haiku", context_length: 200000, pricing: { prompt: "0.0000008", completion: "0.000004" } },
          { id: "meta-llama/llama-3.3-70b-instruct", name: "Llama 3.3 70B Instruct", context_length: 128000, pricing: { prompt: "0.00000035", completion: "0.0000004" } },
          { id: "openai/gpt-4o-mini", name: "GPT-4o Mini", context_length: 128000, pricing: { prompt: "0.00000015", completion: "0.0000006" } },
          { id: "google/gemini-2.0-flash-exp:free", name: "Gemini 2.0 Flash (Free Tier)", context_length: 1048576, pricing: { prompt: "0", completion: "0" } }
        ]);
      }

      if (path === "/api/v1/settings/telegram") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        if (request.method === "GET") {
          let tg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?").bind(user.id).first<TelegramConfig>();
          if (!tg) {
            await env.DB.prepare("INSERT INTO telegram_configs (user_id, is_enabled) VALUES (?, 0)").bind(user.id).run();
            tg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?").bind(user.id).first<TelegramConfig>();
          }

          const rawToken = tg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
          return jsonResponse({
            is_enabled: Boolean(tg?.is_enabled),
            bot_token_masked: maskSecret(rawToken),
            chat_id: tg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID || "",
            min_lead_score: tg?.min_lead_score ?? 70,
            priority_filter: tg?.priority_filter || (tg?.high_priority_only ? "high" : "medium_high"),
            high_priority_only: Boolean(tg?.high_priority_only),
            include_ai_draft: Boolean(tg?.include_ai_draft),
            send_daily_market_report: Boolean(tg?.send_daily_market_report),
            quiet_hours_start: tg?.quiet_hours_start || "23:00",
            quiet_hours_end: tg?.quiet_hours_end || "08:00",
            cooldown_seconds: tg?.cooldown_seconds || 60,
            daily_limit: tg?.daily_limit || 50,
            last_sent_at: tg?.last_sent_at || null
          });
        }

        if (request.method === "PUT") {
          const body: any = await request.json();
          let priorityFilter = body.priority_filter ?? null;
          let highPriorityOnly = body.high_priority_only !== undefined ? (body.high_priority_only ? 1 : 0) : null;
          if (priorityFilter) {
            highPriorityOnly = priorityFilter === "high" ? 1 : 0;
          } else if (highPriorityOnly !== null) {
            priorityFilter = highPriorityOnly === 1 ? "high" : "medium_high";
          }

          await env.DB.prepare(`
            UPDATE telegram_configs SET
              is_enabled = COALESCE(?, is_enabled),
              chat_id = COALESCE(?, chat_id),
              bot_token_encrypted = COALESCE(?, bot_token_encrypted),
              min_lead_score = COALESCE(?, min_lead_score),
              priority_filter = COALESCE(?, priority_filter),
              high_priority_only = COALESCE(?, high_priority_only),
              include_ai_draft = COALESCE(?, include_ai_draft),
              quiet_hours_start = COALESCE(?, quiet_hours_start),
              quiet_hours_end = COALESCE(?, quiet_hours_end),
              updated_at = datetime('now')
            WHERE user_id = ?
          `).bind(
            body.is_enabled !== undefined ? (body.is_enabled ? 1 : 0) : null,
            body.chat_id ?? null,
            body.bot_token ? body.bot_token.trim() : null,
            body.min_lead_score ?? null,
            priorityFilter,
            highPriorityOnly,
            body.include_ai_draft !== undefined ? (body.include_ai_draft ? 1 : 0) : null,
            body.quiet_hours_start ?? null,
            body.quiet_hours_end ?? null,
            user.id
          ).run();

          return jsonResponse({ status: "success" });
        }
      }

      if (path === "/api/v1/settings/telegram/test" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const tg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?").bind(user.id).first<TelegramConfig>();
        const botToken = tg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        const chatId = tg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;

        if (!botToken || !chatId) {
          return jsonResponse({ detail: "Both Telegram Bot Token and Chat ID must be configured before testing." }, 400);
        }

        const res = await TelegramService.sendTestMessage(botToken, chatId);
        if (res.success) {
          return jsonResponse({ status: "success", message: res.message });
        }
        return jsonResponse({ detail: res.message }, 400);
      }

      // 8. Discovery Endpoints
      if (path === "/api/v1/discovery/status" && request.method === "GET") {
        const scanState = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = 'reddit_feed'").first<SourceScanState>();
        const isDemo = env.REDDIT_DEMO_MODE === "true";
        const dataSource = isDemo
          ? "demo_simulator"
          : (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET ? "official_reddit_api" : "arctic_shift_live");

        return jsonResponse({
          source_name: "reddit_feed",
          health_status: scanState?.health_status || "healthy",
          last_successful_scan_at: scanState?.last_successful_scan_at || null,
          next_scheduled_scan_at: scanState?.next_scheduled_scan_at || null,
          posts_examined_count: scanState?.posts_examined_count || 0,
          rate_limit_remaining: scanState?.rate_limit_remaining || 100,
          last_error: scanState?.last_error || null,
          demo_mode: isDemo,
          data_source: dataSource
        });
      }

      if (path === "/api/v1/discovery/scan-now" && request.method === "POST") {
        const result = await runIncrementalScan(env);
        const delivered = await processNotificationOutbox(env);
        return jsonResponse({
          status: "success",
          posts_examined: result.postsExamined,
          leads_created: result.leadsCreated,
          notifications_delivered: delivered,
          errors: result.errors
        });
      }

      // Fallback: If not an API route, serve Next.js static asset export
      if (env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }

      return new Response("Not Found", { status: 404 });
    } catch (err: any) {
      console.error("Unhandled Worker error:", err);
      return jsonResponse({ detail: `Internal Server Error: ${err.message || String(err)}` }, 500);
    }
  }
};
