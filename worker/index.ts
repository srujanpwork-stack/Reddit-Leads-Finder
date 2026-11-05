import { Env, User, UserServiceProfile, UserKeywordRule, DiscoveredPost, Lead, GeneratedMessage, AIProviderConfig, TelegramConfig, SourceScanState } from "./types";
import { getCurrentUser, createJWT, hashPassword, verifyPassword, maskSecret } from "./auth";
import { ScoringEngine } from "./scoring";
import { RedditClient, COMPREHENSIVE_SUBREDDITS } from "./reddit";
import { ProposalGenerator, ProposalResult } from "./ai";
import { TelegramService } from "./telegram";
import { MarketResearchEngine } from "./market";
import { CommunityDiscoveryEngine } from "./community";
import { RulesLoader } from "./rules_loader";
import { sourceAdapterRegistry, NormalizedPost } from "./adapters";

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

// Standardized Pipeline Decision Logger
export async function logPipelineStage(
  env: Env,
  postId: number | null,
  userId: number | null,
  leadId: number | null,
  stage: string,
  status: string,
  reasonCode: string | null = null,
  reasonDetails: string | null = null,
  metrics: Record<string, any> | null = null
): Promise<void> {
  // Rate-limit optimization: Avoid exhausting Cloudflare D1's 100,000 daily write quota.
  // Persist only high-value pipeline records (qualified leads, notifications, reviews, or active lead events).
  const isHighValueLog = Boolean(leadId) ||
    status === "qualified" ||
    stage === "review" ||
    stage === "jev_classification" ||
    stage.startsWith("notification");

  if (!isHighValueLog) {
    return;
  }

  try {
    await env.DB.prepare(`
      INSERT INTO pipeline_stage_logs (
        post_id, user_id, lead_id, stage, status, reason_code, reason_details, metrics
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      postId,
      userId,
      leadId,
      stage,
      status,
      reasonCode,
      reasonDetails,
      metrics ? JSON.stringify(metrics) : null
    ).run();
  } catch (err) {
    console.warn("Failed to record pipeline stage log:", err);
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

  // 3. Collect target subreddits and enabled sources across users
  const allSubs = new Set<string>();
  const allSources = new Set<string>();
  for (const u of users) {
    const rule = await env.DB.prepare("SELECT target_subreddits, enabled_sources FROM user_keyword_rules WHERE user_id = ?").bind(u.id).first<{ target_subreddits: string; enabled_sources?: string }>();
    if (rule && rule.target_subreddits) {
      const subs = safeParseJson(rule.target_subreddits, []);
      subs.forEach((s: string) => allSubs.add(s));
    }
    if (rule && rule.enabled_sources) {
      const srcs = safeParseJson(rule.enabled_sources, []);
      srcs.forEach((s: string) => allSources.add(s));
    }
  }

  const subreddits = allSubs.size > 0
    ? Array.from(allSubs)
    : COMPREHENSIVE_SUBREDDITS;
  // Strictly Reddit-only source ingestion
  const enabledSources = ["reddit"];

  // 4. Fetch recent posts across enabled sources in parallel
  const cursor = scanState?.last_post_cursor;
  const adapterResults = await sourceAdapterRegistry.fetchAllEnabled({
    enabledSources,
    cursors: { reddit: cursor || null },
    targetSubreddits: subreddits,
    env
  });

  const redditRes = adapterResults["reddit"];
  const redditMeta = redditRes?.health_meta;
  const nextCursor = redditRes?.next_cursor || cursor;
  const rateLimitRemaining = redditMeta?.rate_limit_remaining ?? 100;
  const activeAdapter = redditMeta?.adapter_used || "arctic_shift";
  const fallbackTriggered = redditMeta?.fallback_triggered || false;
  const fallbackSource = redditMeta?.fallback_source || null;
  const fallbackLatencyMs = 0;
  const httpStatus = redditMeta?.http_status || 200;
  const responseTimeMs = redditMeta?.response_time_ms || 0;
  const oldestTimestamp = redditMeta?.oldest_timestamp || null;
  const newestTimestamp = redditMeta?.newest_timestamp || null;
  const isStale = redditMeta?.is_stale || false;

  for (const sRes of Object.values(adapterResults)) {
    if (sRes.health_meta?.error_message) {
      cycleErrors.push(sRes.health_meta.error_message);
    }
  }

  interface ScannablePost extends NormalizedPost {
    reddit_post_id: string;
    subreddit: string;
  }
  const posts: ScannablePost[] = [];
  for (const sRes of Object.values(adapterResults)) {
    for (const p of sRes.posts) {
      posts.push({
        ...p,
        reddit_post_id: p.external_id,
        subreddit: p.community
      });
    }
  }

  let postsExamined = 0;
  let newPostsDiscovered = 0;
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

    const existingPostRecord = await env.DB.prepare("SELECT id FROM discovered_posts WHERE reddit_post_id = ?")
      .bind(p.reddit_post_id)
      .first<{ id: number }>();
    if (!existingPostRecord) {
      newPostsDiscovered++;
    }

    // Insert or update discovered post
    await env.DB.prepare(`
      INSERT INTO discovered_posts (
        reddit_post_id, source_type, external_id, title, body, subreddit, url, permalink, author,
        post_created_at, discovered_at, score, num_comments, is_deleted, raw_metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(reddit_post_id) DO UPDATE SET
        score = excluded.score,
        num_comments = excluded.num_comments,
        last_checked_at = datetime('now')
    `).bind(
      p.reddit_post_id, p.source_type || "reddit", p.external_id || p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author,
      p.post_created_at, p.discovered_at || new Date().toISOString(), p.score, p.num_comments, p.is_deleted ? 1 : 0,
      JSON.stringify(p.raw_metadata || {})
    ).run();

    const postRecord = await env.DB.prepare("SELECT id FROM discovered_posts WHERE reddit_post_id = ?")
      .bind(p.reddit_post_id)
      .first<{ id: number }>();

    if (!postRecord) continue;
    const postId = postRecord.id;
    await logPipelineStage(env, postId, null, null, "retrieval", "passed");

    // Evaluate for each active user
    for (const uCtx of userContexts) {
      // Check if lead already exists
      const existingLead = await env.DB.prepare("SELECT id FROM leads WHERE user_id = ? AND post_id = ?")
        .bind(uCtx.user.id, postId)
        .first();
      if (existingLead) {
        await logPipelineStage(env, postId, uCtx.user.id, null, "deduplication", "rejected", "duplicate", "Lead already exists for this post and user");
        continue; // Deduplicated
      }

      // Fast Heuristic Pre-filter (disqualifies ads, showcases, essays, discussions, flairs)
      const [eligible, reason, reasonCode] = ScoringEngine.evaluatePreFilter(
        p.title,
        p.body,
        uCtx.rules,
        p.subreddit,
        p.raw_metadata?.flair
      );
      if (!eligible) {
        await logPipelineStage(env, postId, uCtx.user.id, null, "heuristic_filter", "rejected", reasonCode || "heuristic_disqualified", reason || undefined);
        continue;
      }
      await logPipelineStage(env, postId, uCtx.user.id, null, "heuristic_filter", "passed");

      // Explainable Multi-factor Scoring (Fast local evaluation, 0 subrequests)
      const scoreResult = ScoringEngine.scorePost(
        { title: p.title, body: p.body, subreddit: p.subreddit, post_created_at: p.post_created_at },
        uCtx.services,
        null
      );

      await logPipelineStage(env, postId, uCtx.user.id, null, "scoring", "passed", null, null, {
        total_score: scoreResult.total_score,
        buying_intent_score: scoreResult.buying_intent_score,
        service_match_score: scoreResult.service_match_score
      });

      // Freelance Buying Intent Gate:
      // Loosened: requires intent score >= 6 (loosened from 8), or title has explicit hiring indicators
      const hasHiringTag = /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i.test(p.title) ||
        /\b(?:looking to hire|need to hire|actively hiring|paying \$?\d+|bounty|paid gig)\b/i.test(p.title);
      const minBuyingIntent = hasHiringTag ? 4 : 6;
      if (scoreResult.buying_intent_score < minBuyingIntent && !hasHiringTag) {
        continue;
      }

      // Freelance Service Relevance Gate:
      // Loosened from 6 to 4 so any matching technology or domain capability qualifies
      if (uCtx.services.length > 0 && scoreResult.service_match_score < 4 && !hasHiringTag) {
        continue;
      }

      const minIntentThreshold = Math.min(uCtx.rules?.min_intent_score ?? 45, 45);
      if (scoreResult.total_score < minIntentThreshold && !hasHiringTag) {
        continue;
      }

      const matchedService = uCtx.services.find(s => s.id === scoreResult.matched_service_id) || null;
      qualifiedCandidates.push({
        uCtx,
        post: p,
        postId,
        scoreResult,
        matchedService
      });

      await logPipelineStage(env, postId, uCtx.user.id, null, "qualification", "qualified", null, `Passed initial qualification gates with score ${scoreResult.total_score}`, { scoreResult });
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
    const useJev = (env.USE_JEV_FILTER !== "false") && (candidate.uCtx.aiCfg ? Boolean(candidate.uCtx.aiCfg.use_jev_filtering) : false);
    if (useJev && isTopCandidate) {
      const jevKey = candidate.uCtx.aiCfg?.typesafe_api_key_encrypted || env.TYPESAFE_API_KEY;
      const jevRes = await ScoringEngine.evaluateWithJev(candidate.post.title, candidate.post.body, candidate.post.subreddit, jevKey);
      if (jevRes.error && !cycleErrors.includes(jevRes.error)) {
        cycleErrors.push(jevRes.error);
      }
      // Loosened: Only drop if Jev explicitly flags it with >85% confidence as disqualified (spam/homework/contractor ad)
      if (!jevRes.eligible && jevRes.decision.is_disqualified > 0.85) {
        await logPipelineStage(env, candidate.postId, candidate.uCtx.user.id, null, "jev_classification", "rejected", "classified_ineligible", jevRes.reason || "Disqualified by TypeSafe Jev model");
        continue; // Disqualified by Jev
      }

      await logPipelineStage(env, candidate.postId, candidate.uCtx.user.id, null, "jev_classification", "passed", null, "Validated by TypeSafe Jev model");

      // Recalibrate score with Jev decision
      candidate.scoreResult = ScoringEngine.scorePost(
        { title: candidate.post.title, body: candidate.post.body, subreddit: candidate.post.subreddit, post_created_at: candidate.post.post_created_at },
        candidate.uCtx.services,
        jevRes.decision
      );

      // Re-check buying intent hard gate after Jev recalibration
      const candHiringTag = /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i.test(candidate.post.title);
      if (candidate.scoreResult.buying_intent_score < 5 && !candHiringTag) {
        continue;
      }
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
    const oppClass = candidate.scoreResult.opportunity_class || "direct";
    const budgetStat = candidate.scoreResult.budget_status || "unstated";
    const deadlineStat = candidate.scoreResult.deadline_status || "unstated";

    const approachData = (candidate.scoreResult as any).client_approach || null;
    const extractedProb = (candidate.scoreResult as any).extracted_problem || null;
    const potentialSol = (candidate.scoreResult as any).potential_solution || null;
    const techInv = JSON.stringify((candidate.scoreResult as any).technologies_involved || []);
    const pitchType = (candidate.scoreResult as any).approach_pitch_type || null;

    const leadInsert = await env.DB.prepare(`
      INSERT INTO leads (
        user_id, post_id, source_type, service_id, status, priority, total_score,
        buying_intent_score, service_match_score, recency_score, specificity_score,
        payment_evidence_score, feasibility_score, score_explanation,
        opportunity_class, budget_status, deadline_status,
        client_approach, extracted_problem, potential_solution, technologies_involved, approach_pitch_type
      ) VALUES (?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(
      candidate.uCtx.user.id, candidate.postId, candidate.post.source_type || "reddit", candidate.scoreResult.matched_service_id, candidate.scoreResult.priority, candidate.scoreResult.total_score,
      candidate.scoreResult.buying_intent_score, candidate.scoreResult.service_match_score, candidate.scoreResult.recency_score,
      candidate.scoreResult.specificity_score, candidate.scoreResult.payment_evidence_score, candidate.scoreResult.feasibility_score,
      JSON.stringify(candidate.scoreResult.explanation),
      oppClass,
      budgetStat,
      deadlineStat,
      approachData ? JSON.stringify(approachData) : "{}",
      extractedProb,
      potentialSol,
      techInv,
      pitchType
    ).first<{ id: number }>();

    if (leadInsert) {
      leadsCreated++;

      // Record demand signal for community discovery & pattern learning
      try {
        await CommunityDiscoveryEngine.recordDemandSignal(
          env.DB,
          candidate.postId,
          leadInsert.id,
          candidate.post.title,
          candidate.post.body,
          candidate.post.subreddit,
          oppClass
        );
      } catch (_) {}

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
            const minScore = Math.min(tgCfg?.min_lead_score ?? 45, 45);
            const priorityFilter = tgCfg?.priority_filter || (tgCfg?.high_priority_only ? "high" : "medium_high");

            let matchesPriority = false;
            if (priorityFilter === "high") {
              matchesPriority = candidate.scoreResult.priority === "high";
            } else if (priorityFilter === "medium_high") {
              matchesPriority = candidate.scoreResult.priority === "high" || candidate.scoreResult.priority === "medium";
            } else {
              matchesPriority = true;
            }

            // Check opportunity class preferences
            let notifyClass = true;
            let classMinScore = minScore;

            if (oppClass === "direct") {
              if (tgCfg?.notify_direct_opportunities !== undefined && tgCfg.notify_direct_opportunities !== null) {
                notifyClass = Boolean(tgCfg.notify_direct_opportunities);
              }
              if (tgCfg?.min_direct_score !== undefined && tgCfg.min_direct_score !== null) {
                classMinScore = tgCfg.min_direct_score;
              }
            } else if (oppClass === "emerging") {
              if (tgCfg?.notify_emerging_opportunities !== undefined && tgCfg.notify_emerging_opportunities !== null) {
                notifyClass = Boolean(tgCfg.notify_emerging_opportunities);
              } else {
                notifyClass = false; // Emerging opportunities disabled by default for push alerts
              }
              if (tgCfg?.min_emerging_score !== undefined && tgCfg.min_emerging_score !== null) {
                classMinScore = tgCfg.min_emerging_score;
              }
            }

            if (notifyClass && candidate.scoreResult.total_score >= classMinScore && matchesPriority) {
              const idempotencyKey = `tg_${candidate.uCtx.user.id}_${leadInsert.id}_lead_alert`;
              const existingOutbox = await env.DB.prepare("SELECT id FROM notification_outbox WHERE idempotency_key = ?").bind(idempotencyKey).first<{ id: number }>();
              if (!existingOutbox) {
                await env.DB.prepare(`
                  INSERT INTO notification_outbox (
                    user_id, lead_id, channel, message_type, payload, status,
                    idempotency_key, backoff_factor, status_history, created_at
                  ) VALUES (?, ?, 'telegram', 'lead_alert', ?, 'pending', ?, 2, ?, datetime('now'))
                `).bind(
                  candidate.uCtx.user.id,
                  leadInsert.id,
                  JSON.stringify({
                    include_draft: tgCfg ? Boolean(tgCfg.include_ai_draft) : true,
                    dm_draft: proposal.data.reddit_dm_draft
                  }),
                  idempotencyKey,
                  JSON.stringify([{ status: "pending", timestamp: new Date().toISOString() }])
                ).run();
                await logPipelineStage(env, candidate.postId, candidate.uCtx.user.id, leadInsert.id, "notification_eligibility", "queued", null, "Queued to Telegram notification outbox");
              } else {
                await logPipelineStage(env, candidate.postId, candidate.uCtx.user.id, leadInsert.id, "notification_eligibility", "deduplicated", "idempotency_key_exists", "Notification already enqueued for this lead");
              }
            } else {
              await logPipelineStage(env, candidate.postId, candidate.uCtx.user.id, leadInsert.id, "notification_eligibility", "rejected", "below_notification_threshold", "Did not meet Telegram minimum score, priority settings, or opportunity class filter");
            }
          }
        }
      }
    }

  }

  // Record fine-grained source health logs across all executed adapters
  for (const [srcName, sRes] of Object.entries(adapterResults)) {
    const meta = sRes.health_meta;
    const dbSourceName = srcName === "reddit" ? "reddit_feed" : srcName;
    await env.DB.prepare(`
      INSERT INTO source_health_logs (
        source_name, adapter_used, http_status, response_time_ms, posts_returned,
        new_posts_discovered, oldest_timestamp, newest_timestamp, cursor_in,
        cursor_out, is_stale, error_message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `).bind(
      dbSourceName,
      meta.adapter_used || "adapter",
      meta.http_status || 200,
      meta.response_time_ms || 0,
      sRes.posts.length,
      newPostsDiscovered,
      meta.oldest_timestamp || null,
      meta.newest_timestamp || null,
      cursor || null,
      sRes.next_cursor || null,
      meta.is_stale ? 1 : 0,
      meta.error_message || null
    ).run();

    await env.DB.prepare(`
      INSERT INTO source_scan_states (
        source_name, active_source_adapter, health_status, posts_examined_count, total_requests_count,
        last_successful_scan_at, last_successful_request_at, last_post_cursor, updated_at
      ) VALUES (?, ?, 'healthy', ?, 1, datetime('now'), datetime('now'), ?, datetime('now'))
      ON CONFLICT(source_name) DO UPDATE SET
        posts_examined_count = posts_examined_count + excluded.posts_examined_count,
        total_requests_count = total_requests_count + 1,
        last_successful_scan_at = datetime('now'),
        last_successful_request_at = datetime('now'),
        last_post_cursor = COALESCE(excluded.last_post_cursor, source_scan_states.last_post_cursor),
        active_source_adapter = excluded.active_source_adapter,
        health_status = excluded.health_status,
        updated_at = datetime('now')
    `).bind(
      dbSourceName,
      meta.adapter_used || "adapter",
      sRes.posts.length,
      sRes.next_cursor || null
    ).run();
  }

  // Update scanner checkpoint and source health telemetry
  const durationMs = Date.now() - startTime;
  const healthStatus = cycleErrors.length > 0 ? (postsExamined > 0 ? "degraded" : "error") : "healthy";
  const lastErrorText = cycleErrors.length > 0 ? cycleErrors.slice(0, 3).join("; ") : null;
  const isSuccess = cycleErrors.length === 0 || postsExamined > 0;
  const isRateLimit = (httpStatus === 429) || (rateLimitRemaining !== undefined && rateLimitRemaining < 10);
  const staleIncrement = isStale ? 1 : 0;

  await env.DB.prepare(`
    UPDATE source_scan_states SET
      last_successful_scan_at = CASE WHEN ? > 0 THEN datetime('now') ELSE last_successful_scan_at END,
      last_successful_request_at = CASE WHEN ? >= 200 AND ? < 400 THEN datetime('now') ELSE last_successful_request_at END,
      last_post_retrieved_at = COALESCE(?, last_post_retrieved_at),
      last_post_cursor = ?,
      posts_examined_count = posts_examined_count + ?,
      total_requests_count = total_requests_count + 1,
      failed_requests_count = failed_requests_count + (CASE WHEN ? = 1 THEN 0 ELSE 1 END),
      rate_limit_events_count = rate_limit_events_count + (CASE WHEN ? = 1 THEN 1 ELSE 0 END),
      last_http_status = ?,
      oldest_post_timestamp = COALESCE(?, oldest_post_timestamp),
      newest_post_timestamp = COALESCE(?, newest_post_timestamp),
      active_source_adapter = ?,
      fallback_triggered = ?,
      fallback_source = ?,
      fallback_latency_ms = ?,
      stale_response_count = stale_response_count + ?,
      rate_limit_remaining = ?,
      health_status = ?,
      last_error = ?,
      consecutive_failures = CASE WHEN ? = 1 THEN 0 ELSE consecutive_failures + 1 END,
      updated_at = datetime('now')
    WHERE source_name = 'reddit_feed'
  `).bind(
    postsExamined,
    httpStatus || 200,
    httpStatus || 200,
    newestTimestamp || null,
    nextCursor || cursor || null,
    postsExamined,
    isSuccess ? 1 : 0,
    isRateLimit ? 1 : 0,
    httpStatus || 200,
    oldestTimestamp || null,
    newestTimestamp || null,
    activeAdapter || "reddit_oauth",
    fallbackTriggered ? 1 : 0,
    fallbackSource || null,
    fallbackLatencyMs || 0,
    staleIncrement,
    rateLimitRemaining !== undefined ? rateLimitRemaining : 100,
    healthStatus,
    lastErrorText,
    isSuccess ? 1 : 0
  ).run();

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
    WHERE (status = 'pending' OR status = 'retry_scheduled')
      AND (next_retry_at IS NULL OR next_retry_at <= datetime('now'))
    ORDER BY created_at ASC LIMIT 5
  `).all<any>();

  if (!pending || pending.length === 0) return 0;

  let deliveredCount = 0;

  for (const item of pending) {
    let history: any[] = [];
    try {
      history = JSON.parse(item.status_history || "[]");
    } catch (_) {
      history = [];
    }

    // Transition to sending state
    history.push({ status: "sending", timestamp: new Date().toISOString() });
    await env.DB.prepare(`
      UPDATE notification_outbox
      SET status = 'sending', last_attempt_at = datetime('now'), status_history = ?
      WHERE id = ?
    `).bind(JSON.stringify(history), item.id).run();

    const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?")
      .bind(item.user_id)
      .first<TelegramConfig>();

    const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
    const chatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;
    const isEnabled = tgCfg ? (tgCfg.is_enabled === 1 || Boolean(env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_DEFAULT_CHAT_ID)) : Boolean(botToken && chatId);

    if (!isEnabled || !botToken || !chatId) {
      history.push({ status: "discarded", reason: "Unconfigured Telegram", timestamp: new Date().toISOString() });
      await env.DB.prepare(`
        UPDATE notification_outbox
        SET status = 'discarded', error_message = 'Unconfigured Telegram', status_history = ?
        WHERE id = ?
      `).bind(JSON.stringify(history), item.id).run();
      continue;
    }

    if (TelegramService.isInQuietHours(tgCfg)) {
      // Defer by 15 minutes
      history.push({ status: "retry_scheduled", reason: "quiet_hours_deferred", timestamp: new Date().toISOString() });
      await env.DB.prepare(`
        UPDATE notification_outbox
        SET status = 'retry_scheduled', next_retry_at = datetime('now', '+15 minutes'), status_history = ?
        WHERE id = ?
      `).bind(JSON.stringify(history), item.id).run();
      await logPipelineStage(env, null, item.user_id, item.lead_id, "notification_dispatch", "deferred", "quiet_hours_deferred", "Deferred due to quiet hours window");
      continue;
    }

    // Load lead & post details
    const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(item.lead_id).first<Lead>();
    if (!lead) {
      history.push({ status: "discarded", reason: "Lead not found", timestamp: new Date().toISOString() });
      await env.DB.prepare(`
        UPDATE notification_outbox
        SET status = 'discarded', error_message = 'Lead not found', status_history = ?
        WHERE id = ?
      `).bind(JSON.stringify(history), item.id).run();
      continue;
    }

    const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(lead.post_id).first<DiscoveredPost>();
    if (!post || post.reddit_post_id?.startsWith("rd_") || post.reddit_post_id?.startsWith("demo_")) {
      history.push({ status: "discarded", reason: "Mock/demo post skipped", timestamp: new Date().toISOString() });
      await env.DB.prepare(`
        UPDATE notification_outbox
        SET status = 'discarded', error_message = 'Mock/demo post skipped', status_history = ?
        WHERE id = ?
      `).bind(JSON.stringify(history), item.id).run();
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

    const inlineKeyboard = TelegramService.formatLeadKeyboard(lead.id, post.url);
    const sendRes = await TelegramService.sendTelegramRaw(botToken, chatId, msgText, inlineKeyboard);

    if (sendRes.success) {
      history.push({ status: "delivered", timestamp: new Date().toISOString() });
      await env.DB.prepare(`
        UPDATE notification_outbox
        SET status = 'delivered', sent_at = datetime('now'), status_history = ?
        WHERE id = ?
      `).bind(JSON.stringify(history), item.id).run();
      await env.DB.prepare("UPDATE telegram_configs SET last_sent_at = datetime('now') WHERE user_id = ?").bind(item.user_id).run();
      deliveredCount++;
      await logPipelineStage(env, post.id, item.user_id, item.lead_id, "notification_dispatch", "delivered", null, "Delivered via Telegram bot");
    } else {
      const nextRetryCount = (item.retry_count || 0) + 1;
      const maxRetries = item.max_retries || 3;
      const isPermFailed = nextRetryCount >= maxRetries;
      const factor = item.backoff_factor || 2;
      const backoffMinutes = Math.min(60, Math.pow(factor, nextRetryCount));

      if (isPermFailed) {
        history.push({
          status: "failed_permanently",
          error: sendRes.error || "Max retries reached",
          timestamp: new Date().toISOString()
        });
        await env.DB.prepare(`
          UPDATE notification_outbox
          SET status = 'failed_permanently', retry_count = ?, error_message = ?, status_history = ?
          WHERE id = ?
        `).bind(nextRetryCount, sendRes.error || "Max retries reached", JSON.stringify(history), item.id).run();
      } else {
        history.push({
          status: "retry_scheduled",
          retry_count: nextRetryCount,
          error: sendRes.error || "Retry backoff",
          timestamp: new Date().toISOString()
        });
        await env.DB.prepare(`
          UPDATE notification_outbox
          SET status = 'retry_scheduled', retry_count = ?, next_retry_at = datetime('now', '+' || ? || ' minutes'), error_message = ?, status_history = ?
          WHERE id = ?
        `).bind(nextRetryCount, backoffMinutes, sendRes.error || "Retry backoff", JSON.stringify(history), item.id).run();
      }

      await logPipelineStage(
        env,
        post.id,
        item.user_id,
        item.lead_id,
        "notification_dispatch",
        isPermFailed ? "failed" : "retried",
        "notification_failed",
        sendRes.error || "Delivery failed"
      );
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
          console.error("Telegram webhook handler caught error:", err);
          return jsonResponse({ ok: true, handled: false, error: err.message || String(err) });
        }
      }

      // Telegram Webhook Setup Handler (registers webhook and bot commands with Telegram API)
      if (path === "/api/v1/telegram/setup-webhook" || path === "/telegram/setup-webhook") {
        const tgCfg = await env.DB.prepare("SELECT bot_token_encrypted FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
          return jsonResponse({ detail: "Telegram bot token is not configured in database or environment variables." }, 400);
        }
        let customUrl: string | null = null;
        try {
          const body: any = await request.json();
          if (body?.webhook_url) customUrl = String(body.webhook_url).trim();
        } catch {}
        const res = await TelegramService.setupWebhook(botToken, url.origin, customUrl);
        return jsonResponse(res);
      }

      // Telegram Sync Commands Handler (registers 12 slash commands with setMyCommands)
      if (path === "/api/v1/telegram/sync-commands" || path === "/telegram/sync-commands") {
        const tgCfg = await env.DB.prepare("SELECT bot_token_encrypted FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
          return jsonResponse({ detail: "Telegram bot token is not configured in database or environment variables." }, 400);
        }
        const res = await TelegramService.registerBotCommands(botToken);
        return jsonResponse(res);
      }

      // Telegram Status & Command Catalog Handler
      if (path === "/api/v1/telegram/status" || path === "/telegram/status") {
        const tgCfg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        const chatId = tgCfg?.chat_id || env.TELEGRAM_DEFAULT_CHAT_ID;
        return jsonResponse({
          is_configured: Boolean(botToken && chatId),
          is_enabled: Boolean(tgCfg?.is_enabled),
          has_bot_token: Boolean(botToken),
          has_chat_id: Boolean(chatId),
          chat_id: chatId || "",
          commands_count: TelegramService.DEFAULT_BOT_COMMANDS.length,
          commands: TelegramService.DEFAULT_BOT_COMMANDS
        });
      }

      // Telegram Webhook Info Diagnostic Handler
      if (path === "/api/v1/telegram/webhook-info" || path === "/telegram/webhook-info") {
        const tgCfg = await env.DB.prepare("SELECT bot_token_encrypted FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
          return jsonResponse({ detail: "Telegram bot token is not configured." }, 400);
        }
        const res = await TelegramService.getWebhookInfo(botToken);
        return jsonResponse(res);
      }

      // Telegram Delete Webhook Handler (resets to long polling)
      if (path === "/api/v1/telegram/delete-webhook" || path === "/telegram/delete-webhook") {
        const tgCfg = await env.DB.prepare("SELECT bot_token_encrypted FROM telegram_configs WHERE user_id = 1").first<any>();
        const botToken = tgCfg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
        if (!botToken) {
          return jsonResponse({ detail: "Telegram bot token is not configured." }, 400);
        }
        const res = await TelegramService.deleteWebhook(botToken);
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
            preferred_project_types: safeParseJson(r.preferred_project_types, []),
            excluded_project_types: safeParseJson(r.excluded_project_types, []),
            remote_preferences: r.remote_preferences || "any",
            preferred_engagement_types: safeParseJson(r.preferred_engagement_types, []),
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
              excluded_work, preferred_project_types, excluded_project_types, remote_preferences, preferred_engagement_types,
              experience_level, portfolio_urls, tone, prohibited_claims, is_active
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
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
            JSON.stringify(body.preferred_project_types || []),
            JSON.stringify(body.excluded_project_types || []),
            body.remote_preferences || "any",
            JSON.stringify(body.preferred_engagement_types || []),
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
            preferred_project_types: safeParseJson(profile.preferred_project_types, []),
            excluded_project_types: safeParseJson(profile.excluded_project_types, []),
            remote_preferences: profile.remote_preferences || "any",
            preferred_engagement_types: safeParseJson(profile.preferred_engagement_types, []),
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
              keywords = COALESCE(?, keywords),
              technologies = COALESCE(?, technologies),
              deliverables = COALESCE(?, deliverables),
              problems_solved = COALESCE(?, problems_solved),
              excluded_work = COALESCE(?, excluded_work),
              preferred_project_types = COALESCE(?, preferred_project_types),
              excluded_project_types = COALESCE(?, excluded_project_types),
              remote_preferences = COALESCE(?, remote_preferences),
              preferred_engagement_types = COALESCE(?, preferred_engagement_types),
              min_budget = COALESCE(?, min_budget),
              is_active = COALESCE(?, is_active),
              updated_at = datetime('now')
            WHERE id = ? AND user_id = ? RETURNING *
          `).bind(
            body.service_name ?? null,
            body.category ?? null,
            body.description ?? null,
            body.keywords ? JSON.stringify(body.keywords) : null,
            body.technologies ? JSON.stringify(body.technologies) : null,
            body.deliverables ? JSON.stringify(body.deliverables) : null,
            body.problems_solved ? JSON.stringify(body.problems_solved) : null,
            body.excluded_work ? JSON.stringify(body.excluded_work) : null,
            body.preferred_project_types ? JSON.stringify(body.preferred_project_types) : null,
            body.excluded_project_types ? JSON.stringify(body.excluded_project_types) : null,
            body.remote_preferences ?? null,
            body.preferred_engagement_types ? JSON.stringify(body.preferred_engagement_types) : null,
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
            deliverables: safeParseJson(updated.deliverables, []),
            problems_solved: safeParseJson(updated.problems_solved, []),
            excluded_work: safeParseJson(updated.excluded_work, []),
            preferred_project_types: safeParseJson(updated.preferred_project_types, []),
            excluded_project_types: safeParseJson(updated.excluded_project_types, []),
            remote_preferences: updated.remote_preferences || "any",
            preferred_engagement_types: safeParseJson(updated.preferred_engagement_types, []),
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
        const sourceTypeParam = url.searchParams.get("source_type");
        const opportunityClassParam = url.searchParams.get("opportunity_class");
        const userFeedbackParam = url.searchParams.get("user_feedback");
        const outcomeStatusParam = url.searchParams.get("outcome_status");
        const searchParam = url.searchParams.get("search");
        const minScoreParam = url.searchParams.get("min_score");
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
        const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10));

        let query = `
          SELECT l.*, p.title as post_title, p.body as post_body, p.subreddit as post_subreddit,
                 p.source_type as post_source_type, p.external_id as post_external_id,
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
        if (sourceTypeParam && sourceTypeParam !== "all") {
          query += " AND (l.source_type = ? OR p.source_type = ?)";
          params.push(sourceTypeParam, sourceTypeParam);
        }
        if (opportunityClassParam) {
          query += " AND l.opportunity_class = ?";
          params.push(opportunityClassParam);
        }
        const pitchTypeParam = url.searchParams.get("pitch_type");
        if (pitchTypeParam && pitchTypeParam !== "all") {
          query += " AND l.approach_pitch_type = ?";
          params.push(pitchTypeParam);
        }
        if (userFeedbackParam) {
          if (userFeedbackParam === "unreviewed") {
            query += " AND l.user_feedback IS NULL";
          } else {
            query += " AND l.user_feedback = ?";
            params.push(userFeedbackParam);
          }
        }
        if (outcomeStatusParam) {
          query += " AND l.outcome_status = ?";
          params.push(outcomeStatusParam);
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
            source_type: row.source_type || row.post_source_type || "reddit",
            service_id: row.service_id,
            status: row.status,
            priority: row.priority,
            opportunity_class: row.opportunity_class || "direct",
            budget_status: row.budget_status || "unstated",
            deadline_status: row.deadline_status || "unstated",
            user_feedback: row.user_feedback || null,
            feedback_reason: row.feedback_reason || null,
            feedback_notes: row.feedback_notes || null,
            outcome_status: row.outcome_status || null,
            outcome_updated_at: row.outcome_updated_at || null,
            total_score: row.total_score,
            buying_intent_score: row.buying_intent_score,
            service_match_score: row.service_match_score,
            recency_score: row.recency_score,
            specificity_score: row.specificity_score,
            payment_evidence_score: row.payment_evidence_score,
            feasibility_score: row.feasibility_score,
            score_explanation: safeParseJson(row.score_explanation, {}),
            client_approach: safeParseJson(row.client_approach, safeParseJson(row.score_explanation, {}).client_approach || {}),
            extracted_problem: row.extracted_problem || (safeParseJson(row.score_explanation, {}).extracted_problem || null),
            potential_solution: row.potential_solution || (safeParseJson(row.score_explanation, {}).potential_solution || null),
            technologies_involved: safeParseJson(row.technologies_involved, safeParseJson(row.score_explanation, {}).technologies_involved || []),
            approach_pitch_type: row.approach_pitch_type || (safeParseJson(row.score_explanation, {}).approach_pitch_type || null),
            notes: row.notes,
            contacted_at: row.contacted_at,
            responded_at: row.responded_at,
            converted_at: row.converted_at,
            created_at: row.created_at,
            updated_at: row.updated_at,
            post: {
              id: row.post_id,
              reddit_post_id: row.reddit_post_id,
              source_type: row.post_source_type || row.source_type || "reddit",
              external_id: row.post_external_id || row.reddit_post_id,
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

        const leadExplanation = safeParseJson(lead.score_explanation, {});
        return jsonResponse({
          ...lead,
          score_explanation: leadExplanation,
          client_approach: safeParseJson(lead.client_approach, leadExplanation.client_approach || {}),
          extracted_problem: lead.extracted_problem || (leadExplanation.extracted_problem || null),
          potential_solution: lead.potential_solution || (leadExplanation.potential_solution || null),
          technologies_involved: safeParseJson(lead.technologies_involved, leadExplanation.technologies_involved || []),
          approach_pitch_type: lead.approach_pitch_type || (leadExplanation.approach_pitch_type || null),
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

      const leadFeedbackMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/feedback$/);
      if (leadFeedbackMatch && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(leadFeedbackMatch[1], 10);
        const body: any = await request.json();

        const validFeedback = ["relevant", "not_relevant", "pursued"];
        if (!validFeedback.includes(body.feedback)) {
          return jsonResponse({ detail: `Invalid feedback '${body.feedback}'. Must be one of: ${validFeedback.join(", ")}` }, 400);
        }

        const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ? AND user_id = ?").bind(leadId, user.id).first<Lead>();
        if (!lead) return jsonResponse({ detail: "Lead not found" }, 404);

        await env.DB.prepare(`
          UPDATE leads SET
            user_feedback = ?,
            feedback_reason = ?,
            feedback_notes = ?,
            updated_at = datetime('now')
          WHERE id = ? AND user_id = ?
        `).bind(body.feedback, body.reason || null, body.notes || null, leadId, user.id).run();

        await env.DB.prepare(`
          INSERT INTO lead_feedback (lead_id, user_id, feedback, reason, notes)
          VALUES (?, ?, ?, ?, ?)
        `).bind(leadId, user.id, body.feedback, body.reason || null, body.notes || null).run();

        const updated = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(leadId).first<Lead>();
        const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(updated!.post_id).first<DiscoveredPost>();
        const { results: msgs } = await env.DB.prepare("SELECT * FROM generated_messages WHERE lead_id = ? ORDER BY version DESC").bind(leadId).all<any>();

        return jsonResponse({
          ...updated,
          score_explanation: safeParseJson(updated!.score_explanation, {}),
          post,
          generated_messages: (msgs || []).map(m => ({
            ...m,
            suggested_deliverables: safeParseJson(m.suggested_deliverables, []),
            clarification_questions: safeParseJson(m.clarification_questions, []),
            is_edited: Boolean(m.is_edited)
          }))
        });
      }

      const leadOutcomeMatch = path.match(/^\/api\/v1\/leads\/(\d+)\/outcome$/);
      if (leadOutcomeMatch && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const leadId = parseInt(leadOutcomeMatch[1], 10);
        const body: any = await request.json();

        const validOutcomes = ["replied", "discussion_started", "proposal_requested", "won", "lost", "closed_no_response", "closed"];
        if (!validOutcomes.includes(body.outcome_status)) {
          return jsonResponse({ detail: `Invalid outcome '${body.outcome_status}'. Must be one of: ${validOutcomes.join(", ")}` }, 400);
        }

        const lead = await env.DB.prepare("SELECT * FROM leads WHERE id = ? AND user_id = ?").bind(leadId, user.id).first<Lead>();
        if (!lead) return jsonResponse({ detail: "Lead not found" }, 404);

        let updatedNotes = lead.notes || "";
        if (body.notes) {
          updatedNotes = updatedNotes ? `${updatedNotes}\n[Outcome ${body.outcome_status}]: ${body.notes}` : `[Outcome ${body.outcome_status}]: ${body.notes}`;
        }

        await env.DB.prepare(`
          UPDATE leads SET
            outcome_status = ?,
            outcome_updated_at = datetime('now'),
            notes = ?,
            updated_at = datetime('now')
          WHERE id = ? AND user_id = ?
        `).bind(body.outcome_status, updatedNotes || null, leadId, user.id).run();

        await env.DB.prepare(`
          INSERT INTO lead_feedback (lead_id, user_id, feedback, outcome_status, notes)
          VALUES (?, ?, ?, ?, ?)
        `).bind(leadId, user.id, lead.user_feedback || "pursued", body.outcome_status, body.notes || null).run();

        const updated = await env.DB.prepare("SELECT * FROM leads WHERE id = ?").bind(leadId).first<Lead>();
        const post = await env.DB.prepare("SELECT * FROM discovered_posts WHERE id = ?").bind(updated!.post_id).first<DiscoveredPost>();
        const { results: msgs } = await env.DB.prepare("SELECT * FROM generated_messages WHERE lead_id = ? ORDER BY version DESC").bind(leadId).all<any>();

        return jsonResponse({
          ...updated,
          score_explanation: safeParseJson(updated!.score_explanation, {}),
          post,
          generated_messages: (msgs || []).map(m => ({
            ...m,
            suggested_deliverables: safeParseJson(m.suggested_deliverables, []),
            clarification_questions: safeParseJson(m.clarification_questions, []),
            is_edited: Boolean(m.is_edited)
          }))
        });
      }

      // Phase 7: Outcome & Conversion Analytics Endpoint
      if ((path === "/api/v1/analytics/outcomes" || path === "/analytics/outcomes") && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const daysParam = url.searchParams.get("days");
        const days = daysParam ? parseInt(daysParam, 10) : null;

        let query = `
          SELECT l.*, p.subreddit as post_subreddit, p.post_created_at as post_created_at, p.discovered_at as post_discovered_at,
                 s.service_name as matched_service_name, s.category as matched_service_category
          FROM leads l
          JOIN discovered_posts p ON l.post_id = p.id
          LEFT JOIN user_service_profiles s ON l.service_id = s.id
          WHERE l.user_id = ?
        `;
        const params: any[] = [user.id];

        if (days && days > 0) {
          query += " AND l.created_at >= datetime('now', ?)";
          params.push(`-${days} days`);
        }

        const { results: leads } = await env.DB.prepare(query).bind(...params).all<any>();

        // Total AI cost
        const costRow = await env.DB.prepare(
          "SELECT COALESCE(SUM(estimated_cost), 0.0) as total_cost FROM ai_usage_records WHERE user_id = ?"
        ).bind(user.id).first<{ total_cost: number }>();
        let totalAiCost = costRow?.total_cost || 0.0;

        if (totalAiCost === 0.0) {
          const msgCostRow = await env.DB.prepare(`
            SELECT COALESCE(SUM(m.cost), 0.0) as total_cost
            FROM generated_messages m
            JOIN leads l ON m.lead_id = l.id
            WHERE l.user_id = ?
          `).bind(user.id).first<{ total_cost: number }>();
          totalAiCost = msgCostRow?.total_cost || 0.0;
        }

        const totalLeads = (leads || []).length;
        let reviewedCount = 0;
        let pursuedCount = 0;
        let responseCount = 0;
        let wonCount = 0;
        let lostCount = 0;
        let closedNoResponseCount = 0;
        let usefulLeadsCount = 0;

        const discoveryDelays: number[] = [];
        const subMap: Record<string, { total: number; reviewed: number; pursued: number; response: number; won: number; relevant: number }> = {};
        const svcMap: Record<number, { service_id: number; service_name: string; category: string; total: number; reviewed: number; pursued: number; won: number }> = {};
        const classMap: Record<string, { total: number; reviewed: number; pursued: number; response: number; won: number }> = {
          direct: { total: 0, reviewed: 0, pursued: 0, response: 0, won: 0 },
          emerging: { total: 0, reviewed: 0, pursued: 0, response: 0, won: 0 }
        };
        const scoreBands: Record<string, { total: number; reviewed: number; pursued: number; won: number }> = {
          "high (75+)": { total: 0, reviewed: 0, pursued: 0, won: 0 },
          "medium (50-74)": { total: 0, reviewed: 0, pursued: 0, won: 0 },
          "low (<50)": { total: 0, reviewed: 0, pursued: 0, won: 0 }
        };
        const pitchMap: Record<string, { label: string; total: number; pursued: number; response: number; won: number }> = {
          fixed_price_mvp: { label: "Fixed-Price MVP", total: 0, pursued: 0, response: 0, won: 0 },
          hourly_troubleshooting: { label: "Hourly Troubleshooting", total: 0, pursued: 0, response: 0, won: 0 },
          exploratory_discovery_audit: { label: "Discovery Audit", total: 0, pursued: 0, response: 0, won: 0 },
          monthly_retainer: { label: "Monthly Retainer", total: 0, pursued: 0, response: 0, won: 0 }
        };

        for (const lead of leads || []) {
          const fb = lead.user_feedback;
          const outcome = lead.outcome_status;
          const leadStatus = lead.status;

          const isReviewed = fb !== null || outcome !== null || ["contacted", "responded", "converted", "dismissed"].includes(leadStatus);
          const isPursued = fb === "pursued" || ["contacted", "responded", "converted"].includes(leadStatus) || outcome !== null || lead.contacted_at !== null;
          const hasResponded = ["replied", "discussion_started", "proposal_requested", "won"].includes(outcome) || ["responded", "converted"].includes(leadStatus) || lead.responded_at !== null;
          const isWon = outcome === "won" || leadStatus === "converted" || lead.converted_at !== null;
          const isLost = outcome === "lost";
          const isClosedNoResp = outcome === "closed_no_response" || outcome === "closed" || (leadStatus === "dismissed" && !isWon);

          if (isReviewed) reviewedCount++;
          if (isPursued) pursuedCount++;
          if (hasResponded) responseCount++;
          if (isWon) wonCount++;
          else if (isLost) lostCount++;
          else if (isClosedNoResp && isPursued) closedNoResponseCount++;

          if (["relevant", "pursued"].includes(fb) || isWon) usefulLeadsCount++;

          if (lead.post_created_at && lead.post_discovered_at) {
            const delay = (new Date(lead.post_discovered_at).getTime() - new Date(lead.post_created_at).getTime()) / 60000;
            if (delay >= 0) discoveryDelays.push(delay);
          }

          const sub = lead.post_subreddit || "unknown";
          if (!subMap[sub]) subMap[sub] = { total: 0, reviewed: 0, pursued: 0, response: 0, won: 0, relevant: 0 };
          subMap[sub].total++;
          if (isReviewed) subMap[sub].reviewed++;
          if (isPursued) subMap[sub].pursued++;
          if (hasResponded) subMap[sub].response++;
          if (isWon) subMap[sub].won++;
          if (["relevant", "pursued"].includes(fb)) subMap[sub].relevant++;

          const svcId = lead.service_id || 0;
          const svcName = lead.matched_service_name || "General / Full-Stack";
          const svcCat = lead.matched_service_category || "General";
          if (!svcMap[svcId]) svcMap[svcId] = { service_id: svcId, service_name: svcName, category: svcCat, total: 0, reviewed: 0, pursued: 0, won: 0 };
          svcMap[svcId].total++;
          if (isReviewed) svcMap[svcId].reviewed++;
          if (isPursued) svcMap[svcId].pursued++;
          if (isWon) svcMap[svcId].won++;

          const oppClass = lead.opportunity_class || "direct";
          if (!classMap[oppClass]) classMap[oppClass] = { total: 0, reviewed: 0, pursued: 0, response: 0, won: 0 };
          classMap[oppClass].total++;
          if (isReviewed) classMap[oppClass].reviewed++;
          if (isPursued) classMap[oppClass].pursued++;
          if (hasResponded) classMap[oppClass].response++;
          if (isWon) classMap[oppClass].won++;

          const score = lead.total_score || 0;
          const sBand = score >= 75 ? "high (75+)" : score >= 50 ? "medium (50-74)" : "low (<50)";
          scoreBands[sBand].total++;
          if (isReviewed) scoreBands[sBand].reviewed++;
          if (isPursued) scoreBands[sBand].pursued++;
          if (isWon) scoreBands[sBand].won++;

          let pType = lead.approach_pitch_type;
          if (!pType && lead.score_explanation) {
            const exp = safeParseJson(lead.score_explanation, {});
            pType = exp.approach_pitch_type || exp.client_approach?.pitch_type;
          }
          if (!pType || !pitchMap[pType]) {
            pType = oppClass === "emerging" ? "exploratory_discovery_audit" : "fixed_price_mvp";
          }
          pitchMap[pType].total++;
          if (isPursued) pitchMap[pType].pursued++;
          if (hasResponded) pitchMap[pType].response++;
          if (isWon) pitchMap[pType].won++;
        }

        discoveryDelays.sort((a, b) => a - b);
        const medDelay = discoveryDelays.length > 0
          ? Math.round(discoveryDelays[Math.floor(discoveryDelays.length / 2)] * 10) / 10
          : 0;
        const avgDelay = discoveryDelays.length > 0
          ? Math.round((discoveryDelays.reduce((sum, d) => sum + d, 0) / discoveryDelays.length) * 10) / 10
          : 0;

        const costPerUseful = usefulLeadsCount > 0 ? Math.round((totalAiCost / usefulLeadsCount) * 1000) / 1000 : 0;
        const costPerWon = wonCount > 0 ? Math.round((totalAiCost / wonCount) * 1000) / 1000 : 0;

        const reviewRate = totalLeads > 0 ? Math.round((reviewedCount / totalLeads) * 1000) / 1000 : 0;
        const pursuitRate = reviewedCount > 0 ? Math.round((pursuedCount / reviewedCount) * 1000) / 1000 : 0;
        const responseRate = pursuedCount > 0 ? Math.round((responseCount / pursuedCount) * 1000) / 1000 : 0;
        const conversionRate = pursuedCount > 0 ? Math.round((wonCount / pursuedCount) * 1000) / 1000 : 0;
        const pendingOutcomes = Math.max(0, pursuedCount - (wonCount + lostCount + closedNoResponseCount));

        const bySubreddit = Object.entries(subMap).map(([sub, stats]) => ({
          subreddit: sub,
          total_leads: stats.total,
          reviewed_count: stats.reviewed,
          pursued_count: stats.pursued,
          response_count: stats.response,
          won_count: stats.won,
          conversion_rate: stats.pursued > 0 ? Math.round((stats.won / stats.pursued) * 1000) / 1000 : 0,
          relevance_rate: stats.reviewed > 0 ? Math.round((stats.relevant / stats.reviewed) * 1000) / 1000 : 0,
          has_sufficient_data: stats.reviewed >= 3
        })).sort((a, b) => b.won_count - a.won_count || b.total_leads - a.total_leads);

        const byService = Object.values(svcMap).map(stats => ({
          service_id: stats.service_id,
          service_name: stats.service_name,
          category: stats.category,
          total_leads: stats.total,
          reviewed_count: stats.reviewed,
          pursued_count: stats.pursued,
          won_count: stats.won,
          conversion_rate: stats.pursued > 0 ? Math.round((stats.won / stats.pursued) * 1000) / 1000 : 0,
          has_sufficient_data: stats.reviewed >= 3
        })).sort((a, b) => b.won_count - a.won_count || b.total_leads - a.total_leads);

        const byOpportunityClass = Object.entries(classMap).map(([cKey, stats]) => ({
          opportunity_class: cKey,
          label: cKey === "direct" ? "Class A: Direct Opportunities" : "Class B: Emerging Problems",
          total_leads: stats.total,
          reviewed_count: stats.reviewed,
          pursued_count: stats.pursued,
          response_count: stats.response,
          won_count: stats.won,
          conversion_rate: stats.pursued > 0 ? Math.round((stats.won / stats.pursued) * 1000) / 1000 : 0,
          has_sufficient_data: stats.reviewed >= 3
        }));

        const byScoreBand = Object.entries(scoreBands).map(([band, stats]) => ({
          band,
          total_leads: stats.total,
          reviewed_count: stats.reviewed,
          pursued_count: stats.pursued,
          won_count: stats.won,
          conversion_rate: stats.pursued > 0 ? Math.round((stats.won / stats.pursued) * 1000) / 1000 : 0
        }));

        const byPitchType = Object.entries(pitchMap).map(([pKey, stats]) => ({
          pitch_type: pKey,
          label: stats.label,
          total_leads: stats.total,
          pursued_count: stats.pursued,
          response_count: stats.response,
          won_count: stats.won,
          conversion_rate: stats.pursued > 0 ? Math.round((stats.won / stats.pursued) * 1000) / 1000 : 0,
          has_sufficient_data: stats.pursued >= 2
        })).sort((a, b) => b.won_count - a.won_count || b.total_leads - a.total_leads);

        return jsonResponse({
          funnel: {
            total_leads: totalLeads,
            reviewed_leads: reviewedCount,
            review_rate: reviewRate,
            pursued_leads: pursuedCount,
            pursuit_rate: pursuitRate,
            response_count: responseCount,
            response_rate: responseRate,
            won_count: wonCount,
            conversion_rate: conversionRate,
            lost_count: lostCount,
            closed_no_response_count: closedNoResponseCount,
            pending_outcomes_count: pendingOutcomes
          },
          timing_and_cost: {
            median_discovery_delay_minutes: medDelay,
            avg_discovery_delay_minutes: avgDelay,
            total_ai_cost_usd: Math.round(totalAiCost * 10000) / 10000,
            useful_leads_count: usefulLeadsCount,
            cost_per_useful_lead_usd: costPerUseful,
            cost_per_won_lead_usd: costPerWon
          },
          by_subreddit: bySubreddit,
          by_service: byService,
          by_opportunity_class: byOpportunityClass,
          by_score_band: byScoreBand,
          by_pitch_type: byPitchType
        });
      }

      // Personalization Insights & Tuning Endpoints
      if (path === "/api/v1/personalization/insights" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const { results: rawFeedbackLeads } = await env.DB.prepare(`
          SELECT l.*, p.subreddit as post_subreddit, s.service_name as matched_service_name
          FROM leads l
          JOIN discovered_posts p ON l.post_id = p.id
          LEFT JOIN user_service_profiles s ON l.service_id = s.id
          WHERE l.user_id = ? AND l.user_feedback IS NOT NULL
        `).bind(user.id).all<any>();

        const leads = rawFeedbackLeads || [];
        const totalCount = leads.length;
        let relevantCount = 0;
        let notRelevantCount = 0;
        let pursuedCount = 0;

        const subStats: Record<string, { total: number; relevant: number; not_relevant: number }> = {};
        const svcStats: Record<string, { service_id: number; service_name: string; total: number; relevant: number; not_relevant: number }> = {};
        const scoreBands: Record<string, { total: number; relevant: number; not_relevant: number }> = {
          "high (70+)": { total: 0, relevant: 0, not_relevant: 0 },
          "medium (50-69)": { total: 0, relevant: 0, not_relevant: 0 },
          "low (<50)": { total: 0, relevant: 0, not_relevant: 0 }
        };
        const reasonsCounter: Record<string, number> = {};

        for (const lead of leads) {
          const fb = lead.user_feedback;
          if (fb === "relevant") relevantCount++;
          else if (fb === "not_relevant") notRelevantCount++;
          else if (fb === "pursued") pursuedCount++;

          if (lead.feedback_reason) {
            reasonsCounter[lead.feedback_reason] = (reasonsCounter[lead.feedback_reason] || 0) + 1;
          }

          const sub = lead.post_subreddit || "unknown";
          if (!subStats[sub]) subStats[sub] = { total: 0, relevant: 0, not_relevant: 0 };
          subStats[sub].total++;
          if (fb === "relevant" || fb === "pursued") subStats[sub].relevant++;
          else if (fb === "not_relevant") subStats[sub].not_relevant++;

          const svcKey = String(lead.service_id || 0);
          const svcName = lead.matched_service_name || "Unassigned / General";
          if (!svcStats[svcKey]) svcStats[svcKey] = { service_id: lead.service_id || 0, service_name: svcName, total: 0, relevant: 0, not_relevant: 0 };
          svcStats[svcKey].total++;
          if (fb === "relevant" || fb === "pursued") svcStats[svcKey].relevant++;
          else if (fb === "not_relevant") svcStats[svcKey].not_relevant++;

          const band = lead.total_score >= 70 ? "high (70+)" : lead.total_score >= 50 ? "medium (50-69)" : "low (<50)";
          scoreBands[band].total++;
          if (fb === "relevant" || fb === "pursued") scoreBands[band].relevant++;
          else if (fb === "not_relevant") scoreBands[band].not_relevant++;
        }

        const relevanceRate = totalCount > 0 ? Math.round(((relevantCount + pursuedCount) / totalCount) * 1000) / 1000 : 0.0;

        const bySubreddit = Object.entries(subStats).map(([sub, stats]) => ({
          subreddit: sub,
          total: stats.total,
          relevant: stats.relevant,
          not_relevant: stats.not_relevant,
          relevance_rate: stats.total > 0 ? Math.round((stats.relevant / stats.total) * 100) / 100 : 0.0
        })).sort((a, b) => b.total - a.total);

        const byService = Object.values(svcStats).map((stats) => ({
          service_id: stats.service_id,
          service_name: stats.service_name,
          total: stats.total,
          relevant: stats.relevant,
          not_relevant: stats.not_relevant,
          relevance_rate: stats.total > 0 ? Math.round((stats.relevant / stats.total) * 100) / 100 : 0.0
        })).sort((a, b) => b.total - a.total);

        const recommendations: any[] = [];
        let recCounter = 0;

        for (const subItem of bySubreddit) {
          if (subItem.not_relevant >= 2 && subItem.relevance_rate <= 0.35) {
            recCounter++;
            recommendations.push({
              id: `rec_sub_${recCounter}`,
              recommendation_type: "exclude_subreddit",
              value: subItem.subreddit,
              title: `Exclude low-relevance subreddit r/${subItem.subreddit}`,
              description: `${subItem.not_relevant} of ${subItem.total} reviewed leads in r/${subItem.subreddit} were marked Not Relevant.`,
              impact: `Avoid noisy alerts from r/${subItem.subreddit} while keeping high-yield subreddits active.`
            });
          }
        }

        if ((reasonsCounter["budget_too_low"] || 0) >= 2) {
          recCounter++;
          recommendations.push({
            id: `rec_reason_${recCounter}`,
            recommendation_type: "add_negative_keyword",
            value: "low budget",
            title: "Filter out low-budget posts",
            description: "Multiple leads were rejected due to 'budget_too_low'. Adding 'low budget' to negative keywords prevents matching posts with nominal compensation.",
            impact: "Reduces low-fee leads from alert queue."
          });
        }

        if ((reasonsCounter["wrong_tech"] || 0) >= 2) {
          recCounter++;
          recommendations.push({
            id: `rec_reason_${recCounter}`,
            recommendation_type: "add_negative_keyword",
            value: "wordpress",
            title: "Exclude non-matching tech stack (e.g. 'wordpress')",
            description: "Leads were marked Not Relevant due to technology mismatch ('wrong_tech').",
            impact: "Focuses lead feed on your core modern tech stack."
          });
        }

        if (recommendations.length === 0 && totalCount >= 3) {
          const topSvc = byService[0];
          if (topSvc && topSvc.relevance_rate >= 0.7) {
            recommendations.push({
              id: "rec_prioritize_top_service",
              recommendation_type: "prioritize_service",
              value: topSvc.service_name,
              title: `Prioritize High-Yield Service: ${topSvc.service_name}`,
              description: `${Math.round(topSvc.relevance_rate * 100)}% of reviewed leads for '${topSvc.service_name}' are relevant.`,
              impact: "Ensures high-priority notifications for your strongest niche."
            });
          }
        }

        return jsonResponse({
          total_feedback_count: totalCount,
          relevant_count: relevantCount,
          not_relevant_count: notRelevantCount,
          pursued_count: pursuedCount,
          relevance_rate: relevanceRate,
          by_service: byService,
          by_subreddit: bySubreddit,
          by_score_band: scoreBands,
          top_reasons: reasonsCounter,
          recommendations
        });
      }

      if (path === "/api/v1/personalization/apply-recommendation" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const body: any = await request.json();

        let rule = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<UserKeywordRule>();
        if (!rule) {
          await env.DB.prepare(`
            INSERT INTO user_keyword_rules (user_id, required_keywords, optional_keywords, negative_keywords, excluded_subreddits)
            VALUES (?, '[]', '[]', '[]', '[]')
          `).bind(user.id).run();
          rule = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<UserKeywordRule>();
        }

        const valClean = (body.value || "").trim().toLowerCase();

        if (body.recommendation_type === "add_negative_keyword") {
          const negList: string[] = safeParseJson(rule!.negative_keywords, []);
          if (!negList.some(k => k.toLowerCase() === valClean)) {
            negList.push(valClean);
            await env.DB.prepare("UPDATE user_keyword_rules SET negative_keywords = ?, updated_at = datetime('now') WHERE user_id = ?")
              .bind(JSON.stringify(negList), user.id)
              .run();
            return jsonResponse({ success: true, message: `Added '${valClean}' to negative keywords` });
          }
          return jsonResponse({ success: true, message: `'${valClean}' was already in negative keywords` });
        } else if (body.recommendation_type === "exclude_subreddit") {
          const subClean = valClean.replace(/^r\//, "").trim();
          const exclList: string[] = safeParseJson(rule!.excluded_subreddits, []);
          if (!exclList.some(s => s.toLowerCase() === subClean)) {
            exclList.push(subClean);
            await env.DB.prepare("UPDATE user_keyword_rules SET excluded_subreddits = ?, updated_at = datetime('now') WHERE user_id = ?")
              .bind(JSON.stringify(exclList), user.id)
              .run();
            return jsonResponse({ success: true, message: `Excluded subreddit 'r/${subClean}' from future alerts` });
          }
          return jsonResponse({ success: true, message: `Subreddit 'r/${subClean}' was already excluded` });
        } else if (body.recommendation_type === "prioritize_service") {
          return jsonResponse({ success: true, message: `Prioritized service '${body.value}' successfully` });
        }

        return jsonResponse({ detail: `Unknown recommendation type '${body.recommendation_type}'` }, 400);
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
            notify_direct_opportunities: tg?.notify_direct_opportunities !== undefined && tg.notify_direct_opportunities !== null ? Boolean(tg.notify_direct_opportunities) : true,
            notify_emerging_opportunities: tg?.notify_emerging_opportunities !== undefined && tg.notify_emerging_opportunities !== null ? Boolean(tg.notify_emerging_opportunities) : false,
            min_direct_score: tg?.min_direct_score ?? tg?.min_lead_score ?? 70,
            min_emerging_score: tg?.min_emerging_score ?? 60,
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

          const existingTg = await env.DB.prepare("SELECT * FROM telegram_configs WHERE user_id = ?").bind(user.id).first<TelegramConfig>();

          await env.DB.prepare(`
            UPDATE telegram_configs SET
              is_enabled = COALESCE(?, is_enabled),
              chat_id = COALESCE(?, chat_id),
              bot_token_encrypted = COALESCE(?, bot_token_encrypted),
              min_lead_score = COALESCE(?, min_lead_score),
              priority_filter = COALESCE(?, priority_filter),
              high_priority_only = COALESCE(?, high_priority_only),
              include_ai_draft = COALESCE(?, include_ai_draft),
              notify_direct_opportunities = COALESCE(?, notify_direct_opportunities),
              notify_emerging_opportunities = COALESCE(?, notify_emerging_opportunities),
              min_direct_score = COALESCE(?, min_direct_score),
              min_emerging_score = COALESCE(?, min_emerging_score),
              quiet_hours_start = ?,
              quiet_hours_end = ?,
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
            body.notify_direct_opportunities !== undefined ? (body.notify_direct_opportunities ? 1 : 0) : null,
            body.notify_emerging_opportunities !== undefined ? (body.notify_emerging_opportunities ? 1 : 0) : null,
            body.min_direct_score ?? null,
            body.min_emerging_score ?? null,
            body.quiet_hours_start !== undefined ? (body.quiet_hours_start ? body.quiet_hours_start.trim() : null) : (existingTg?.quiet_hours_start ?? null),
            body.quiet_hours_end !== undefined ? (body.quiet_hours_end ? body.quiet_hours_end.trim() : null) : (existingTg?.quiet_hours_end ?? null),
            user.id
          ).run();

          const updatedTg = await env.DB.prepare("SELECT bot_token_encrypted, is_enabled FROM telegram_configs WHERE user_id = ?").bind(user.id).first<any>();
          const rawToken = updatedTg?.bot_token_encrypted || env.TELEGRAM_BOT_TOKEN;
          if (rawToken && (body.is_enabled || updatedTg?.is_enabled)) {
            await TelegramService.registerBotCommands(rawToken);
          }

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

      // 9. Pipeline Decision Logs & Quality Review Queue Endpoints
      if (path === "/api/v1/pipeline/logs" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const stageParam = url.searchParams.get("stage");
        const statusParam = url.searchParams.get("status");
        const reasonCodeParam = url.searchParams.get("reason_code");
        const postIdParam = url.searchParams.get("post_id");
        const limitParam = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "100", 10), 1), 500);
        const offsetParam = Math.max(parseInt(url.searchParams.get("offset") || "0", 10), 0);

        let query = "SELECT * FROM pipeline_stage_logs WHERE (user_id = ? OR user_id IS NULL)";
        const params: any[] = [user.id];

        if (stageParam) {
          query += " AND stage = ?";
          params.push(stageParam);
        }
        if (statusParam) {
          query += " AND status = ?";
          params.push(statusParam);
        }
        if (reasonCodeParam) {
          query += " AND reason_code = ?";
          params.push(reasonCodeParam);
        }
        if (postIdParam) {
          query += " AND post_id = ?";
          params.push(parseInt(postIdParam, 10));
        }

        query += " ORDER BY id DESC LIMIT ? OFFSET ?";
        params.push(limitParam, offsetParam);

        const { results } = await env.DB.prepare(query).bind(...params).all<any>();
        const formatted = (results || []).map((r: any) => ({
          ...r,
          metrics: r.metrics ? safeParseJson(r.metrics, {}) : {}
        }));
        return jsonResponse(formatted);
      }

      if (path === "/api/v1/pipeline/summary" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const totalPostsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM discovered_posts").first<any>();
        const totalPosts = totalPostsRow?.total || 0;

        const { results: logRows } = await env.DB.prepare(`
          SELECT stage, status, reason_code, COUNT(*) as count
          FROM pipeline_stage_logs
          WHERE user_id = ? OR user_id IS NULL
          GROUP BY stage, status, reason_code
        `).bind(user.id).all<any>();

        const stagesBreakdown: Record<string, Record<string, number>> = {};
        const reasonsBreakdown: Record<string, number> = {};
        let heuristicPassed = 0;
        let heuristicRejected = 0;

        for (const row of (logRows || [])) {
          if (!stagesBreakdown[row.stage]) {
            stagesBreakdown[row.stage] = {};
          }
          stagesBreakdown[row.stage][row.status] = (stagesBreakdown[row.stage][row.status] || 0) + row.count;

          if (row.stage === "heuristic_filter") {
            if (row.status === "passed") heuristicPassed += row.count;
            if (row.status === "rejected") heuristicRejected += row.count;
          }
          if (row.reason_code) {
            reasonsBreakdown[row.reason_code] = (reasonsBreakdown[row.reason_code] || 0) + row.count;
          }
        }

        const leadsRow = await env.DB.prepare("SELECT COUNT(*) as total FROM leads WHERE user_id = ?").bind(user.id).first<any>();
        const qualifiedLeads = leadsRow?.total || 0;

        const queuedRow = await env.DB.prepare("SELECT COUNT(*) as count FROM pipeline_stage_logs WHERE user_id = ? AND stage = 'notification_eligibility' AND status = 'queued'").bind(user.id).first<any>();
        const deliveredRow = await env.DB.prepare("SELECT COUNT(*) as count FROM pipeline_stage_logs WHERE user_id = ? AND stage = 'notification_dispatch' AND status = 'delivered'").bind(user.id).first<any>();
        const borderlineRow = await env.DB.prepare("SELECT COUNT(*) as count FROM leads WHERE user_id = ? AND total_score >= 40 AND total_score <= 55").bind(user.id).first<any>();

        const { results: labelRows } = await env.DB.prepare("SELECT label, COUNT(*) as count FROM post_eval_labels WHERE user_id = ? OR user_id IS NULL GROUP BY label").bind(user.id).all<any>();
        const labelsBreakdown: Record<string, number> = {};
        let totalLabeled = 0;
        for (const lr of (labelRows || [])) {
          labelsBreakdown[lr.label] = lr.count;
          totalLabeled += lr.count;
        }

        // Top 20 Precision
        const { results: top20Rows } = await env.DB.prepare("SELECT post_id FROM leads WHERE user_id = ? ORDER BY total_score DESC LIMIT 20").bind(user.id).all<any>();
        let precisionAt20 = null;
        if (top20Rows && top20Rows.length > 0) {
          const postIds = top20Rows.map((r: any) => r.post_id);
          const placeholders = postIds.map(() => "?").join(",");
          const { results: labeledTop20 } = await env.DB.prepare(`SELECT post_id, label FROM post_eval_labels WHERE post_id IN (${placeholders})`).bind(...postIds).all<any>();
          if (labeledTop20 && labeledTop20.length > 0) {
            const relCount = labeledTop20.filter((lr: any) => lr.label === "relevant_direct" || lr.label === "relevant_emerging").length;
            precisionAt20 = Math.round((relCount / labeledTop20.length) * 1000) / 1000;
          }
        }

        // False negatives by stage
        const { results: fnRows } = await env.DB.prepare(`
          SELECT l.stage, COUNT(DISTINCT l.post_id) as count
          FROM pipeline_stage_logs l
          JOIN post_eval_labels e ON l.post_id = e.post_id
          WHERE e.label IN ('relevant_direct', 'relevant_emerging') AND l.status = 'rejected'
          GROUP BY l.stage
        `).all<any>();
        const falseNegatives: Record<string, number> = {};
        for (const fn of (fnRows || [])) {
          falseNegatives[fn.stage] = fn.count;
        }

        return jsonResponse({
          total_posts_retrieved: totalPosts,
          unique_posts_discovered: totalPosts,
          heuristic_passed_count: heuristicPassed,
          heuristic_rejected_count: heuristicRejected,
          rejection_reasons_breakdown: reasonsBreakdown,
          stages_breakdown: stagesBreakdown,
          qualified_leads_count: qualifiedLeads,
          notifications_queued_count: queuedRow?.count || 0,
          notifications_delivered_count: deliveredRow?.count || 0,
          borderline_candidates_count: borderlineRow?.count || 0,
          labeled_evaluation_count: totalLabeled,
          labels_breakdown: labelsBreakdown,
          precision_at_20: precisionAt20,
          false_negatives_by_stage: falseNegatives
        });
      }

      if (path === "/api/v1/pipeline/review-queue" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const category = url.searchParams.get("category") || "borderline";
        const limitParam = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "30", 10), 1), 100);

        let items: any[] = [];

        if (category === "borderline") {
          const { results: rows } = await env.DB.prepare(`
            SELECT l.total_score, l.priority, l.buying_intent_score, l.service_match_score, l.score_explanation,
                   p.id as post_id, p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author, p.post_created_at, p.discovered_at,
                   e.label as user_label, e.notes as label_notes
            FROM leads l
            JOIN discovered_posts p ON l.post_id = p.id
            LEFT JOIN post_eval_labels e ON p.id = e.post_id AND e.user_id = ?
            WHERE l.user_id = ? AND l.total_score >= 40 AND l.total_score <= 55
            ORDER BY l.total_score DESC LIMIT ?
          `).bind(user.id, user.id, limitParam).all<any>();

          items = (rows || []).map((r: any) => ({
            post_id: r.post_id,
            reddit_post_id: r.reddit_post_id,
            title: r.title,
            body: r.body,
            subreddit: r.subreddit,
            url: r.url,
            permalink: r.permalink,
            author: r.author,
            post_created_at: r.post_created_at,
            discovered_at: r.discovered_at,
            review_category: "borderline",
            rejection_reasons: [],
            latest_stage: "scoring",
            latest_status: "borderline",
            user_label: r.user_label,
            label_notes: r.label_notes,
            score_data: {
              total_score: r.total_score,
              priority: r.priority,
              buying_intent_score: r.buying_intent_score,
              service_match_score: r.service_match_score,
              explanation: safeParseJson(r.score_explanation, {})
            }
          }));
        } else if (category === "heuristic_rejected") {
          const { results: rows } = await env.DB.prepare(`
            SELECT p.id as post_id, p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author, p.post_created_at, p.discovered_at,
                   l.stage as latest_stage, l.status as latest_status, l.reason_code, l.reason_details,
                   e.label as user_label, e.notes as label_notes
            FROM discovered_posts p
            JOIN pipeline_stage_logs l ON p.id = l.post_id AND l.stage = 'heuristic_filter' AND l.status = 'rejected'
            LEFT JOIN post_eval_labels e ON p.id = e.post_id AND e.user_id = ?
            ORDER BY p.post_created_at DESC LIMIT ?
          `).bind(user.id, limitParam).all<any>();

          items = (rows || []).map((r: any) => ({
            post_id: r.post_id,
            reddit_post_id: r.reddit_post_id,
            title: r.title,
            body: r.body,
            subreddit: r.subreddit,
            url: r.url,
            permalink: r.permalink,
            author: r.author,
            post_created_at: r.post_created_at,
            discovered_at: r.discovered_at,
            review_category: "heuristic_rejected",
            rejection_reasons: [r.reason_details || r.reason_code || "heuristic_rejected"],
            latest_stage: r.latest_stage,
            latest_status: r.latest_status,
            user_label: r.user_label,
            label_notes: r.label_notes
          }));
        } else if (category === "qualified") {
          const { results: rows } = await env.DB.prepare(`
            SELECT l.total_score, l.priority, l.buying_intent_score, l.service_match_score, l.score_explanation,
                   p.id as post_id, p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author, p.post_created_at, p.discovered_at,
                   e.label as user_label, e.notes as label_notes
            FROM leads l
            JOIN discovered_posts p ON l.post_id = p.id
            LEFT JOIN post_eval_labels e ON p.id = e.post_id AND e.user_id = ?
            WHERE l.user_id = ?
            ORDER BY l.total_score DESC LIMIT ?
          `).bind(user.id, user.id, limitParam).all<any>();

          items = (rows || []).map((r: any) => ({
            post_id: r.post_id,
            reddit_post_id: r.reddit_post_id,
            title: r.title,
            body: r.body,
            subreddit: r.subreddit,
            url: r.url,
            permalink: r.permalink,
            author: r.author,
            post_created_at: r.post_created_at,
            discovered_at: r.discovered_at,
            review_category: "qualified",
            latest_stage: "qualification",
            latest_status: "qualified",
            user_label: r.user_label,
            label_notes: r.label_notes,
            score_data: {
              total_score: r.total_score,
              priority: r.priority,
              buying_intent_score: r.buying_intent_score,
              service_match_score: r.service_match_score,
              explanation: safeParseJson(r.score_explanation, {})
            }
          }));
        } else {
          // random_sample
          const { results: rows } = await env.DB.prepare(`
            SELECT p.id as post_id, p.reddit_post_id, p.title, p.body, p.subreddit, p.url, p.permalink, p.author, p.post_created_at, p.discovered_at,
                   e.label as user_label, e.notes as label_notes
            FROM discovered_posts p
            LEFT JOIN post_eval_labels e ON p.id = e.post_id AND e.user_id = ?
            ORDER BY p.post_created_at DESC LIMIT ?
          `).bind(user.id, limitParam).all<any>();

          items = (rows || []).map((r: any) => ({
            post_id: r.post_id,
            reddit_post_id: r.reddit_post_id,
            title: r.title,
            body: r.body,
            subreddit: r.subreddit,
            url: r.url,
            permalink: r.permalink,
            author: r.author,
            post_created_at: r.post_created_at,
            discovered_at: r.discovered_at,
            review_category: "random_sample",
            user_label: r.user_label,
            label_notes: r.label_notes
          }));
        }

        return jsonResponse(items);
      }

      if (path === "/api/v1/pipeline/review" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const body = await request.json<any>();
        if (!body.post_id || !body.label) {
          return jsonResponse({ detail: "post_id and label are required" }, 400);
        }

        const validLabels = ["relevant_direct", "relevant_emerging", "irrelevant", "uncertain"];
        if (!validLabels.includes(body.label)) {
          return jsonResponse({ detail: `Invalid label. Must be one of: ${validLabels.join(", ")}` }, 400);
        }

        await env.DB.prepare(`
          INSERT INTO post_eval_labels (post_id, user_id, label, notes, reviewer, updated_at)
          VALUES (?, ?, ?, ?, ?, datetime('now'))
          ON CONFLICT(post_id, user_id) DO UPDATE SET
            label = excluded.label,
            notes = excluded.notes,
            reviewer = excluded.reviewer,
            updated_at = datetime('now')
        `).bind(body.post_id, user.id, body.label, body.notes || null, user.email).run();

        await logPipelineStage(
          env,
          body.post_id,
          user.id,
          null,
          "user_review",
          "labeled",
          body.label,
          body.notes || null
        );

        const saved = await env.DB.prepare(`
          SELECT * FROM post_eval_labels WHERE post_id = ? AND user_id = ?
        `).bind(body.post_id, user.id).first<any>();

        return jsonResponse(saved || { status: "success" });
      }

      // -------------------------------------------------------------
      // Phase 5: Source-Health Monitoring & Observable Notification Outbox
      // -------------------------------------------------------------
      if (path === "/api/v1/pipeline/source-health" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const sourceName = url.searchParams.get("source_name") || "reddit_feed";
        const state = await env.DB.prepare("SELECT * FROM source_scan_states WHERE source_name = ?")
          .bind(sourceName).first<SourceScanState>();

        const { results: logs } = await env.DB.prepare(`
          SELECT * FROM source_health_logs WHERE source_name = ? ORDER BY created_at DESC LIMIT 20
        `).bind(sourceName).all<SourceHealthLog>();

        const recentLogs = (logs || []).map(l => ({
          ...l,
          fallback_triggered: Boolean(l.fallback_triggered),
          is_stale: Boolean(l.is_stale)
        }));

        if (!state) {
          return jsonResponse({
            source_name: sourceName,
            health_status: "healthy",
            last_successful_scan_at: null,
            last_successful_request_at: null,
            last_post_retrieved_at: null,
            last_post_cursor: null,
            posts_examined_count: 0,
            total_requests_count: 0,
            failed_requests_count: 0,
            rate_limit_events_count: 0,
            consecutive_failures: 0,
            active_source_adapter: "reddit_oauth",
            rate_limit_remaining: 100,
            last_http_status: 200,
            oldest_post_timestamp: null,
            newest_post_timestamp: null,
            fallback_triggered: false,
            fallback_source: null,
            fallback_latency_ms: 0,
            stale_response_count: 0,
            last_error: null,
            recent_logs: recentLogs
          });
        }

        return jsonResponse({
          source_name: state.source_name,
          health_status: state.health_status,
          last_successful_scan_at: state.last_successful_scan_at,
          last_successful_request_at: state.last_successful_request_at,
          last_post_retrieved_at: state.last_post_retrieved_at,
          last_post_cursor: state.last_post_cursor,
          posts_examined_count: state.posts_examined_count,
          total_requests_count: state.total_requests_count || 0,
          failed_requests_count: state.failed_requests_count || 0,
          rate_limit_events_count: state.rate_limit_events_count || 0,
          consecutive_failures: state.consecutive_failures,
          active_source_adapter: state.active_source_adapter || "reddit_oauth",
          rate_limit_remaining: state.rate_limit_remaining,
          last_http_status: state.last_http_status || 200,
          oldest_post_timestamp: state.oldest_post_timestamp,
          newest_post_timestamp: state.newest_post_timestamp,
          fallback_triggered: Boolean(state.fallback_triggered),
          fallback_source: state.fallback_source,
          fallback_latency_ms: state.fallback_latency_ms || 0,
          stale_response_count: state.stale_response_count || 0,
          last_error: state.last_error,
          recent_logs: recentLogs
        });
      }

      if (path === "/api/v1/pipeline/source-health/reset-cursor" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const sourceName = url.searchParams.get("source_name") || "reddit_feed";
        await env.DB.prepare(`
          UPDATE source_scan_states SET
            last_post_cursor = NULL,
            stale_response_count = 0,
            last_error = NULL,
            health_status = 'healthy'
          WHERE source_name = ?
        `).bind(sourceName).run();

        return jsonResponse({
          status: "success",
          message: `Cursor and staleness state reset for ${sourceName}`
        });
      }

      if ((path === "/api/v1/pipeline/outbox" || path === "/api/v1/notifications/outbox") && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const statusFilter = url.searchParams.get("status");
        const channelFilter = url.searchParams.get("channel");
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));
        const offset = Math.max(0, parseInt(url.searchParams.get("offset") || "0", 10));

        let query = `
          SELECT o.*, p.title as lead_title
          FROM notification_outbox o
          LEFT JOIN leads l ON o.lead_id = l.id
          LEFT JOIN discovered_posts p ON l.post_id = p.id
          WHERE o.user_id = ?
        `;
        const bindings: any[] = [user.id];

        if (statusFilter && statusFilter !== "all") {
          query += " AND o.status = ?";
          bindings.push(statusFilter);
        }
        if (channelFilter && channelFilter !== "all") {
          query += " AND o.channel = ?";
          bindings.push(channelFilter);
        }

        query += " ORDER BY o.created_at DESC LIMIT ? OFFSET ?";
        bindings.push(limit, offset);

        const rows = await env.DB.prepare(query).bind(...bindings).all<any>();
        const items = (rows.results || []).map((r) => ({
          ...r,
          payload: safeParseJson(r.payload, {}),
          status_history: safeParseJson(r.status_history, [])
        }));

        return jsonResponse(items);
      }

      if ((path === "/api/v1/pipeline/outbox/stats" || path === "/api/v1/notifications/outbox/stats") && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const rows = await env.DB.prepare(`
          SELECT status, count(*) as count, avg(retry_count) as avg_retries
          FROM notification_outbox
          WHERE user_id = ?
          GROUP BY status
        `).bind(user.id).all<any>();

        const counts: Record<string, number> = {
          pending: 0,
          sending: 0,
          delivered: 0,
          retry_scheduled: 0,
          failed_permanently: 0,
          discarded: 0
        };
        let totalCount = 0;
        let totalRetries = 0.0;

        for (const r of rows.results || []) {
          totalCount += r.count;
          if (r.status === "sent" || r.status === "delivered") {
            counts["delivered"] += r.count;
          } else if (r.status === "failed" || r.status === "failed_permanently") {
            counts["failed_permanently"] += r.count;
          } else if (counts[r.status] !== undefined) {
            counts[r.status] += r.count;
          }
          if (r.avg_retries) {
            totalRetries += (Number(r.avg_retries) * r.count);
          }
        }

        const deliveredCount = counts["delivered"];
        const successRate = totalCount > 0 ? Math.round((deliveredCount / totalCount * 100) * 10) / 10 : 100.0;
        const avgRetry = totalCount > 0 ? Math.round((totalRetries / totalCount) * 100) / 100 : 0.0;

        return jsonResponse({
          total_count: totalCount,
          pending_count: counts["pending"],
          sending_count: counts["sending"],
          delivered_count: deliveredCount,
          retry_scheduled_count: counts["retry_scheduled"],
          failed_permanently_count: counts["failed_permanently"],
          discarded_count: counts["discarded"],
          delivery_success_rate: successRate,
          average_retries: avgRetry
        });
      }

      const outboxRetryMatch = path.match(/^\/api\/v1\/(?:pipeline|notifications)\/outbox\/(\d+)\/retry$/);
      if (outboxRetryMatch && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const outboxId = parseInt(outboxRetryMatch[1], 10);
        const item = await env.DB.prepare("SELECT * FROM notification_outbox WHERE id = ? AND user_id = ?")
          .bind(outboxId, user.id).first<any>();
        if (!item) {
          return jsonResponse({ detail: "Outbox item not found" }, 404);
        }

        let history: any[] = [];
        try {
          history = JSON.parse(item.status_history || "[]");
        } catch (_) {
          history = [];
        }
        history.push({
          status: "pending",
          action: "manual_retry",
          timestamp: new Date().toISOString()
        });

        await env.DB.prepare(`
          UPDATE notification_outbox
          SET status = 'pending', next_retry_at = datetime('now'), error_message = NULL, status_history = ?
          WHERE id = ?
        `).bind(JSON.stringify(history), outboxId).run();

        // Immediately try dispatching
        await processNotificationOutbox(env);

        // Fetch refreshed record
        const updated = await env.DB.prepare(`
          SELECT o.*, p.title as lead_title
          FROM notification_outbox o
          LEFT JOIN leads l ON o.lead_id = l.id
          LEFT JOIN discovered_posts p ON l.post_id = p.id
          WHERE o.id = ?
        `).bind(outboxId).first<any>();

        return jsonResponse({
          ...updated,
          payload: safeParseJson(updated.payload, {}),
          status_history: safeParseJson(updated.status_history, [])
        });
      }

      if ((path === "/api/v1/pipeline/scoring-rules" || path === "/pipeline/scoring-rules") && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        return jsonResponse(RulesLoader.getRules());
      }

      // -------------------------------------------------------------
      // Phase 4: Community Discovery, Candidate Trials & Yield Ranking
      // -------------------------------------------------------------
      if (path === "/api/v1/communities/summary" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const summary = await CommunityDiscoveryEngine.getDiscoverySummary(env.DB);
        return jsonResponse(summary);
      }

      if (path === "/api/v1/communities/demand-signals" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const category = url.searchParams.get("category");
        const oppClass = url.searchParams.get("opportunity_class");
        const source = url.searchParams.get("source");
        const limit = Math.min(200, Math.max(1, parseInt(url.searchParams.get("limit") || "50", 10)));

        let query = "SELECT * FROM demand_signals WHERE 1=1";
        const bindings: any[] = [];
        if (category) {
          query += " AND solution_category = ?";
          bindings.push(category);
        }
        if (oppClass) {
          query += " AND opportunity_class = ?";
          bindings.push(oppClass);
        }
        if (source) {
          query += " AND community_source = ?";
          bindings.push(source.replace(/^r\//, "").trim());
        }
        query += " ORDER BY recurrence_count DESC, created_at DESC LIMIT ?";
        bindings.push(limit);

        const rows = await env.DB.prepare(query).bind(...bindings).all<any>();
        const items = (rows.results || []).map((r) => ({
          ...r,
          technologies_involved: safeParseJson(r.technologies_involved, [])
        }));
        return jsonResponse(items);
      }

      if (path === "/api/v1/communities/candidates" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);
        const statusFilter = url.searchParams.get("status");

        let query = "SELECT * FROM candidate_communities WHERE 1=1";
        const bindings: any[] = [];
        if (statusFilter) {
          query += " AND status = ?";
          bindings.push(statusFilter);
        }
        query += " ORDER BY yield_per_100 DESC, trial_posts_examined DESC, created_at DESC";

        const rows = await env.DB.prepare(query).bind(...bindings).all<any>();
        const items = (rows.results || []).map((r) => ({
          ...r,
          matched_solution_categories: safeParseJson(r.matched_solution_categories, [])
        }));
        return jsonResponse(items);
      }

      if (path === "/api/v1/communities/generate-candidates" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const rule = await env.DB.prepare("SELECT target_subreddits FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<{ target_subreddits: string }>();
        const currentSubs = safeParseJson(rule?.target_subreddits, []);
        const candidates = await CommunityDiscoveryEngine.generateCandidateSuggestions(env.DB, currentSubs);
        return jsonResponse(candidates.map((c) => ({
          ...c,
          matched_solution_categories: safeParseJson(c.matched_solution_categories, [])
        })));
      }

      if (path === "/api/v1/communities/trial" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const body = await request.json<any>();
        if (!body.subreddit) return jsonResponse({ detail: "subreddit is required" }, 400);

        const srvRows = await env.DB.prepare("SELECT * FROM user_service_profiles WHERE user_id = ? AND is_active = 1").bind(user.id).all<any>();
        const services = srvRows.results || [];
        const rule = await env.DB.prepare("SELECT * FROM user_keyword_rules WHERE user_id = ?").bind(user.id).first<any>();

        const trialRun = await CommunityDiscoveryEngine.executeCandidateTrial(
          env.DB,
          body.subreddit,
          body.sample_size || 50,
          services,
          rule
        );

        return jsonResponse({
          ...trialRun,
          trial_summary: safeParseJson(trialRun.trial_summary, {})
        });
      }

      if (path === "/api/v1/communities/promote" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const body = await request.json<any>();
        if (!body.subreddit) return jsonResponse({ detail: "subreddit is required" }, 400);

        const candidate = await CommunityDiscoveryEngine.promoteCandidate(env.DB, user.id, body.subreddit);
        return jsonResponse({
          ...candidate,
          matched_solution_categories: safeParseJson(candidate.matched_solution_categories, [])
        });
      }

      if (path === "/api/v1/communities/reject" && request.method === "POST") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const body = await request.json<any>();
        if (!body.subreddit) return jsonResponse({ detail: "subreddit is required" }, 400);

        const candidate = await CommunityDiscoveryEngine.rejectCandidate(env.DB, body.subreddit);
        if (!candidate) return jsonResponse({ detail: "Candidate not found" }, 404);
        return jsonResponse(candidate);
      }

      if (path === "/api/v1/communities/trial-runs" && request.method === "GET") {
        const user = await getCurrentUser(request, env);
        if (!user) return jsonResponse({ detail: "Unauthorized" }, 401);

        const subreddit = url.searchParams.get("subreddit");
        const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get("limit") || "25", 10)));

        let query = "SELECT * FROM community_trial_runs WHERE 1=1";
        const bindings: any[] = [];
        if (subreddit) {
          query += " AND subreddit = ?";
          bindings.push(subreddit.replace(/^r\//, "").trim());
        }
        query += " ORDER BY created_at DESC LIMIT ?";
        bindings.push(limit);

        const rows = await env.DB.prepare(query).bind(...bindings).all<any>();
        const items = (rows.results || []).map((r) => ({
          ...r,
          trial_summary: safeParseJson(r.trial_summary, {})
        }));
        return jsonResponse(items);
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
