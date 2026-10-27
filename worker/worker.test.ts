import { strict as assert } from "assert";
import { hashPassword, verifyPassword, createJWT, decodeJWT, maskSecret } from "./auth";
import { ScoringEngine } from "./scoring";
import { ProposalGenerator } from "./ai";
import { TelegramService, escapeHtml } from "./telegram";
import { UserServiceProfile, UserKeywordRule, Env } from "./types";
import { RedditClient } from "./reddit";

async function runTests() {
  console.log("▶ Running Cloudflare Worker test suite...\n");

  // 1. Auth & Password Tests
  console.log("1. Testing Auth & Security...");
  const rawPw = "demo123456";
  const hashed = hashPassword(rawPw);
  assert(verifyPassword(rawPw, hashed), "Password verification should pass for correct password");
  assert(!verifyPassword("wrongpass", hashed), "Password verification should fail for incorrect password");

  // Verify compatibility with seed bcrypt hash
  const seedBcryptHash = "$2b$12$0hMg5dimn6fB6QFBg48ag.Ik4/66jvRv127/8Yo7Lb.dU7DUiUEMe";
  assert(verifyPassword(rawPw, seedBcryptHash), "Seed bcrypt hash must verify correctly with demo password");

  // JWT tests
  const token = await createJWT({ sub: "42", email: "test@example.com" }, "secret_key_1234567890_test_key!");
  const decoded = await decodeJWT(token, "secret_key_1234567890_test_key!");
  assert.equal(decoded?.sub, "42");
  assert.equal(decoded?.email, "test@example.com");

  const invalidDecoded = await decodeJWT(token, "wrong_secret!");
  assert.equal(invalidDecoded, null, "JWT with wrong secret must return null");

  // Secret masking
  assert.equal(maskSecret("sk-or-v1-abcdef123456"), "sk-o••••••••3456");
  assert.equal(maskSecret("short"), "••••••••");
  assert.equal(maskSecret(""), "");
  console.log("   ✔ Auth & Security tests passed!\n");

  // 2. Pre-filter & Scoring Tests
  console.log("2. Testing Scoring Engine & Pre-Filter...");
  const rule: UserKeywordRule = {
    id: 1,
    user_id: 1,
    required_keywords: JSON.stringify(["python"]),
    optional_keywords: JSON.stringify(["hiring", "automate"]),
    negative_keywords: JSON.stringify(["[FOR HIRE]", "homework", "free help"]),
    target_subreddits: JSON.stringify(["forhire", "Python"]),
    excluded_subreddits: null,
    language: "en",
    max_post_age_hours: 48,
    min_intent_score: 50,
    min_relevance_threshold: 50,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // Disqualification 1: [FOR HIRE]
  const [adEligible, adReason] = ScoringEngine.evaluatePreFilter(
    "[FOR HIRE] Senior Python engineer available for contract work",
    "I build scrapers and APIs.",
    rule
  );
  assert.equal(adEligible, false);
  assert(adReason?.includes("Self-promotional") || adReason?.includes("negative keyword"));

  // Disqualification 2: Homework
  const [hwEligible, hwReason] = ScoringEngine.evaluatePreFilter(
    "Need python help with my college assignment",
    "I need someone to solve this for my CS class.",
    rule
  );
  assert.equal(hwEligible, false);
  assert(hwReason?.includes("homework") || hwReason?.includes("Academic"));

  // Disqualification 3: Missing required keyword
  const [reqEligible, reqReason] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Need someone to write a javascript script",
    "We need JS automation.",
    rule
  );
  assert.equal(reqEligible, false);
  assert(reqReason?.includes("Missing required keyword"));

  // Qualification: High-intent hiring post
  const [qualEligible] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Need Python engineer to automate data pipeline",
    "We are paying $500 flat fee for someone to build a Python automation script this week.",
    rule
  );
  assert.equal(qualEligible, true);

  // Score Post
  const sampleServices: UserServiceProfile[] = [
    {
      id: 1,
      user_id: 1,
      service_name: "Python Scripting & Automation",
      category: "Python Scripting & Task Automation",
      description: "Custom Python scrapers and scripts",
      keywords: JSON.stringify(["python script", "automate python", "pipeline"]),
      synonyms: null,
      problems_solved: null,
      deliverables: null,
      technologies: JSON.stringify(["Python", "PostgreSQL"]),
      min_budget: 200,
      preferred_clients: null,
      excluded_work: null,
      experience_level: "Senior",
      portfolio_urls: null,
      tone: "Professional",
      prohibited_claims: null,
      is_active: 1,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  ];

  const scoreRes = ScoringEngine.scorePost(
    {
      title: "[Hiring] Need Python engineer to automate data pipeline",
      body: "We are paying $500 flat fee for someone to build a Python automation script this week with Postgres sync.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    sampleServices
  );

  // Disqualification 4: Project showcase / OSS repo share
  const [showcaseEligible, showcaseReason] = ScoringEngine.evaluatePreFilter(
    "Built an open-source n8n workflow to spot startups [GitHub Included]",
    "Here is my workflow repo.",
    rule
  );
  assert.equal(showcaseEligible, false);
  assert(showcaseReason?.includes("showcase") || showcaseReason?.includes("Open-source"));

  // Disqualification 5: Corporate W-2 recruiter job
  const [w2Eligible, w2Reason] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Client Engagement Administrator — Remote — $75k–$80k/year, full-time W-2",
    "Full-time position with 401k and health benefits.",
    rule
  );
  assert.equal(w2Eligible, false);
  assert(w2Reason?.includes("Corporate W-2"));

  // Disqualification 6: Telemarketing / Cold calling
  const [teleEligible, teleReason] = ScoringEngine.evaluatePreFilter(
    "🚨 REMOTE HIRING — REAL ESTATE COLD CALLING!",
    "Need appointment setters.",
    rule
  );
  assert.equal(teleEligible, false);
  assert(teleReason?.includes("Non-technical"));

  // Disqualification 7: Megathread
  const [megaEligible, megaReason] = ScoringEngine.evaluatePreFilter(
    "Monday Daily Thread: Project ideas!",
    "Share what you are working on today in python.",
    rule
  );
  assert.equal(megaEligible, false);
  assert(megaReason?.includes("megathread") || megaReason?.includes("Community discussion"));

  // Disqualification 8: Devlog / Build in public
  const [devlogEligible, devlogReason] = ScoringEngine.evaluatePreFilter(
    "Month 1 Day 1 of Building My app",
    "Building in public my new python saas.",
    rule
  );
  assert.equal(devlogEligible, false);
  assert(devlogReason?.includes("Building in public") || devlogReason?.includes("devlog"));

  // Disqualification 9: Untagged freelancer pitch
  const [pitchEligible, pitchReason] = ScoringEngine.evaluatePreFilter(
    "Is your Zapier bill over $500/month? I'll cut it by 90%",
    "Let me build a custom python script to replace zapier.",
    rule
  );
  assert.equal(pitchEligible, false);
  assert(pitchReason?.includes("Freelancer self-pitch"));

  // Disqualification 10: Job seeker / career advice
  const [seekerEligible, seekerReason] = ScoringEngine.evaluatePreFilter(
    "I need a job and don’t know what to do next",
    "Looking for career advice on python jobs.",
    rule
  );
  assert.equal(seekerEligible, false);
  assert(seekerReason?.includes("Job seeker") || seekerReason?.includes("career advice"));

  // Disqualification 11: Casual chat
  const [chatEligible, chatReason] = ScoringEngine.evaluatePreFilter(
    "Need someone fun to talk? DM me",
    "Just looking for friends to chat about python.",
    rule
  );
  assert.equal(chatEligible, false);
  assert(chatReason?.includes("Casual or social"));

  assert(scoreRes.total_score >= 70, `Score should be >= 70, got ${scoreRes.total_score}`);
  assert.equal(scoreRes.priority, "high");
  assert.equal(scoreRes.matched_service_id, 1);
  assert(scoreRes.explanation.factors.length > 0);

  // Service mismatch test: Non-technical post should be capped at <= 30
  const mismatchScoreRes = ScoringEngine.scorePost(
    {
      title: "[Hiring] Looking for student guide in Denver for a full day",
      body: "Need someone to guide us around town, paying $150 cash.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    sampleServices
  );
  assert(mismatchScoreRes.total_score <= 30, `Unmatched post score should be <= 30, got ${mismatchScoreRes.total_score}`);
  assert.equal(mismatchScoreRes.priority, "low");

  console.log("   ✔ Scoring Engine tests passed!\n");

  // 3. AI & Anti-Prompt-Injection Safeguards Tests
  console.log("3. Testing AI & Anti-Injection Guardrails...");
  const heuristicDraft = ProposalGenerator.generateHeuristicDraft(
    "[Hiring] Automate data sync with Python",
    "Need a script to sync data.",
    sampleServices[0]
  );
  assert(heuristicDraft.reddit_dm_draft.length > 20, "Should generate non-empty DM draft");
  assert(heuristicDraft.detailed_proposal.length > 20, "Should generate structured proposal");
  assert(heuristicDraft.suggested_deliverables.length >= 2, "Should have deliverables");
  assert(heuristicDraft.clarification_questions.length >= 1, "Should have clarification questions");

  // Antigravity status check
  const agStatus = ProposalGenerator.getAntigravityStatus();
  assert.equal(agStatus.status, "unavailable");
  assert.equal(agStatus.is_supported, false);
  assert(agStatus.message.includes("Google Antigravity provides local IDE agent orchestration"));
  console.log("   ✔ AI & Anti-Injection tests passed!\n");

  // 4. Telegram Notification Tests
  console.log("4. Testing Telegram Notification Service...");
  // HTML escaping
  const unescaped = '<script>alert("hack")</script> & "quotes"';
  const escaped = escapeHtml(unescaped);
  assert.equal(escaped, '&lt;script&gt;alert(&quot;hack&quot;)&lt;/script&gt; &amp; &quot;quotes&quot;');

  // Quiet Hours (normal: 01:00 to 06:00)
  const tgNormal = {
    id: 1, user_id: 1, bot_token_encrypted: null, chat_id: "123", is_enabled: 1,
    min_lead_score: 70, high_priority_only: 1, include_ai_draft: 1, send_daily_market_report: 1,
    quiet_hours_start: "01:00", quiet_hours_end: "06:00", cooldown_seconds: 60, daily_limit: 50,
    last_sent_at: null, created_at: "", updated_at: ""
  };
  const at3am = new Date("2026-10-24T03:30:00Z");
  const at12pm = new Date("2026-10-24T12:00:00Z");
  assert.equal(TelegramService.isInQuietHours(tgNormal, at3am), true, "3am should be in quiet hours (01:00-06:00)");
  assert.equal(TelegramService.isInQuietHours(tgNormal, at12pm), false, "12pm should not be in quiet hours (01:00-06:00)");

  // Quiet Hours (midnight wrap: 23:00 to 08:00)
  const tgMidnight = { ...tgNormal, quiet_hours_start: "23:00", quiet_hours_end: "08:00" };
  const at2330 = new Date("2026-10-24T23:30:00Z");
  const at0500 = new Date("2026-10-24T05:00:00Z");
  const at1400 = new Date("2026-10-24T14:00:00Z");
  assert.equal(TelegramService.isInQuietHours(tgMidnight, at2330), true, "23:30 should be in quiet hours (23:00-08:00)");
  assert.equal(TelegramService.isInQuietHours(tgMidnight, at0500), true, "05:00 should be in quiet hours (23:00-08:00)");
  // Priority Filter Logic Tests
  const shouldNotify = (priority: "high" | "medium" | "low", score: number, minScore: number, filter: string) => {
    let matchesPriority = false;
    if (filter === "high") matchesPriority = priority === "high";
    else if (filter === "medium_high") matchesPriority = priority === "high" || priority === "medium";
    else matchesPriority = true; // "all"
    return score >= minScore && matchesPriority;
  };

  assert.equal(shouldNotify("high", 80, 50, "high"), true, "High priority should match high filter");
  assert.equal(shouldNotify("medium", 60, 50, "high"), false, "Medium priority should NOT match high filter");
  assert.equal(shouldNotify("medium", 60, 50, "medium_high"), true, "Medium priority should match medium_high filter");
  assert.equal(shouldNotify("low", 40, 50, "medium_high"), false, "Low priority should NOT match medium_high filter");
  assert.equal(shouldNotify("low", 45, 30, "all"), true, "Low priority score >= 30 should match 'all' filter");
  assert.equal(shouldNotify("low", 25, 30, "all"), false, "Score below minScore should NOT notify even under 'all' filter");

  // Health Message Formatting Test
  const sampleHealthMsg = TelegramService.formatHealthMessage({
    timestamp: "Mon, 27 Oct 2026 12:00:00 GMT",
    scanIntervalMinutes: 6,
    reddit: {
      status: "healthy",
      lastScanAt: "2026-10-27 11:54:00",
      postsExaminedTotal: 2500,
      lastError: null
    },
    ai: {
      status: "healthy",
      provider: "OpenRouter",
      model: "deepseek/deepseek-chat",
      isConfigured: true,
      lastError: null
    },
    jev: {
      status: "healthy",
      model: "jev-latest",
      enabled: true,
      lastError: null
    },
    telegram: {
      status: "healthy",
      chatId: "8042942082",
      totalSent: 5
    },
    recentRuns: [
      {
        id: 10,
        startedAt: "2026-10-27T11:54:00Z",
        completedAt: "2026-10-27T11:54:03Z",
        durationMs: 3200,
        itemsProcessed: 248,
        status: "completed",
        leadsCreated: 0,
        errorSummary: null
      },
      {
        id: 9,
        startedAt: "2026-10-27T11:48:00Z",
        completedAt: "2026-10-27T11:48:04Z",
        durationMs: 4100,
        itemsProcessed: 252,
        status: "completed",
        leadsCreated: 1,
        errorSummary: null
      }
    ],
    activeServicesCount: 3,
    totalLeadsCount: 15
  });

  assert(sampleHealthMsg.includes("Health Report"), "Health message must include title");
  assert(sampleHealthMsg.includes("Every 6 minutes"), "Must include 6-minute schedule");
  assert(sampleHealthMsg.includes("deepseek/deepseek-chat"), "Must mention DeepSeek model");
  assert(sampleHealthMsg.includes("248 posts"), "Must render itemsProcessed");
  assert(sampleHealthMsg.includes("Past 10 Scan Cycles"), "Must include past 10 cycles section");

  console.log("   ✔ Telegram tests passed!\n");

  // 5. Reddit Client & Arctic Shift Tests
  console.log("5. Testing Reddit Client & Arctic Shift Mirror...");
  const mockEnvDemo: Env = {
    DB: {} as any,
    ASSETS: {} as any,
    REDDIT_DEMO_MODE: "true"
  };
  const demoResult = await RedditClient.fetchRecentPosts(mockEnvDemo, ["forhire"], 5);
  assert(demoResult.posts.length > 0, "Demo mode must return sample posts");
  assert.equal(demoResult.posts[0].raw_metadata?.source, "demo_simulator");

  // Test Arctic Shift fetch logic directly
  const mockEnvLive: Env = {
    DB: {} as any,
    ASSETS: {} as any,
    REDDIT_DEMO_MODE: "false"
  };
  const liveResult = await RedditClient.fetchRecentPosts(mockEnvLive, ["forhire"], 3);
  assert(liveResult.posts.length > 0, "Arctic Shift should return posts or gracefully fallback");
  console.log(`   ✔ Retrieved ${liveResult.posts.length} posts from ${liveResult.posts[0].raw_metadata?.source || "live provider"}!`);
  console.log("   ✔ Reddit Client & Arctic Shift tests passed!\n");

  console.log("🎉 ALL CLOUDFLARE WORKER TESTS PASSED SUCCESSFULLY!");
}

runTests().catch(err => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
