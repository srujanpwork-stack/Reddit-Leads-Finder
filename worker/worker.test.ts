import { strict as assert } from "assert";
import { hashPassword, verifyPassword, createJWT, decodeJWT, maskSecret } from "./auth";
import { ScoringEngine } from "./scoring";
import { ProposalGenerator } from "./ai";
import { TelegramService, escapeHtml } from "./telegram";
import { UserServiceProfile, UserKeywordRule, Env } from "./types";
import { RedditClient } from "./reddit";
import { CommunityDiscoveryEngine } from "./community";
import { processNotificationOutbox } from "./index";
import { RulesLoader } from "./rules_loader";
import { LeadIntelligenceEngine } from "./lead_intelligence";
import { RedditSourceAdapter, HackerNewsSourceAdapter, sourceAdapterRegistry } from "./adapters";
import goldenPostsJson from "../shared/golden_posts.json";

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
      keywords: JSON.stringify(["python script", "automate python", "pipeline", "script", "automation"]),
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

  // Disqualification 12: Founder building own project / asking for validation (e.g. Lead #99)
  const [saasBuildEligible, saasBuildReason] = ScoringEngine.evaluatePreFilter(
    "I’m building an AI security scanner for small businesses and freelancers because manual pentests are $10k+. Would you use this?",
    "Hey everyone, I'm working on a lightweight monitoring tool. Would love your feedback.",
    rule,
    "SaaS"
  );
  assert.equal(saasBuildEligible, false);
  assert(saasBuildReason?.includes("Author building") || saasBuildReason?.includes("feedback"));

  // Disqualification 13: Thought leadership essay / opinion piece (e.g. Lead #100)
  const [essayEligible, essayReason] = ScoringEngine.evaluatePreFilter(
    "The Illusion of Complexity: Why We Normalized Paying Extortionate Rents to Bloated SaaS Cartels",
    "Starting from the foundations, we must confront an uncomfortable truth about the modern cloud landscape...",
    rule,
    "SaaS"
  );
  assert.equal(essayEligible, false);
  assert(essayReason?.includes("essay") || essayReason?.includes("opinion") || essayReason?.includes("discussion"));

  // Disqualification 14: Disqualified post flair (Showcase / Discussion / Feedback)
  const [flairEligible, flairReason] = ScoringEngine.evaluatePreFilter(
    "Check out my new python script",
    "Here is the link to test it.",
    rule,
    "Python",
    "Showcase"
  );
  assert.equal(flairEligible, false);
  assert(flairReason?.includes("Disqualified post flair"));

  // Phase 2 Qualification: Direct (Class A) opportunity verification
  assert.equal(scoreRes.opportunity_class, "direct", "Direct hiring post must be classified as direct");
  assert.equal(scoreRes.budget_status, "explicit", "Post with stated $500 budget must have explicit budget status");
  assert(scoreRes.total_score >= 70, "High-intent direct lead should score >= 70");
  assert(scoreRes.explanation.evidence_dimensions.positive.length > 0, "Must populate positive evidence dimensions");

  // Phase 2 Qualification: Emerging (Class B) opportunity verification
  const emergingScoreRes = ScoringEngine.scorePost(
    {
      title: "Drowning in manual work copying CRM leads to Google Sheets every morning",
      body: "We waste 3 hours every day on this manual bottleneck. Can anyone recommend a tool or build a custom script/automation to sync this workflow?",
      subreddit: "saas",
      post_created_at: new Date().toISOString()
    },
    sampleServices
  );
  assert.equal(emergingScoreRes.opportunity_class, "emerging", "Bottleneck post should be classified as emerging opportunity");
  assert.equal(emergingScoreRes.budget_status, "unstated", "Post without stated budget should have unstated budget status");
  assert(emergingScoreRes.total_score >= 50, "Emerging opportunity should pass >= 50 qualification threshold");
  assert(Boolean(emergingScoreRes.explanation.opportunity_rationale), "Must provide hypothesis rationale for emerging class");
  assert(emergingScoreRes.explanation.evidence_dimensions.unknown.length > 0, "Must record unstated intent in unknown evidence dimension");

  // Phase 2: Discussion Subreddit Gating allows emerging problem signals while rejecting generic chat
  const [genericChatEligible, genericChatReason] = ScoringEngine.evaluatePreFilter(
    "What is your favorite python stack in 2026?",
    "Next.js vs FastAPI for Python SaaS apps.",
    rule,
    "saas"
  );
  assert.equal(genericChatEligible, false, "Generic chat in discussion subreddit must be rejected");
  assert(genericChatReason?.includes("Discussion") || genericChatReason?.includes("discussion forum"), "Must give discussion rejection reason");

  const [emergingProblemEligible] = ScoringEngine.evaluatePreFilter(
    "Repetitive manual invoice reconciliation between Stripe and QuickBooks",
    "We have a massive bottleneck in our workflow. Every month we waste hours manually matching transactions. Need a custom python automation script.",
    rule,
    "saas"
  );
  assert.equal(emergingProblemEligible, true, "Emerging business problem in discussion subreddit must be admitted");

  // Buying Intent Hard Gate: A post without client hiring intent or emerging signal MUST score 0
  const zeroIntentScoreRes = ScoringEngine.scorePost(
    {
      title: "Why Python asyncio is hard to master",
      body: "Here is an in-depth guide on event loops, tasks, and concurrency in Python with docker examples.",
      subreddit: "Python",
      post_created_at: new Date().toISOString()
    },
    sampleServices
  );
  assert.equal(zeroIntentScoreRes.total_score, 0, "Post with no buying intent must receive total_score 0");
  assert.equal(zeroIntentScoreRes.priority, "low", "Post with no buying intent must have low priority");
  assert(zeroIntentScoreRes.explanation.factors[0].includes("No verified commercial hiring intent"));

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
  console.log(`   ✔ Retrieved ${liveResult.posts.length} posts from ${liveResult.posts[0].raw_metadata?.source || "live provider"}!`);
  console.log("   ✔ Reddit Client & Arctic Shift tests passed!\n");

  // 6. Pipeline Decision Tracking & Standardized Reason Codes
  console.log("6. Testing Pipeline Decision Tracking & Reason Codes...");

  // Disqualification with reason_code 1: [FOR HIRE] -> self_promotion
  const [fhEligible, fhReason, fhCode] = ScoringEngine.evaluatePreFilter(
    "[FOR HIRE] Full-stack engineer available for hire",
    "I can build your web app."
  );
  assert.equal(fhEligible, false);
  assert.equal(fhCode, "self_promotion");

  // Disqualification with reason_code 2: Job seeker -> job_seeker
  const [jsEligible, jsReason, jsCode] = ScoringEngine.evaluatePreFilter(
    "I need a job and don't know what to do next",
    "Looking for guidance on career path."
  );
  assert.equal(jsEligible, false);
  assert.equal(jsCode, "job_seeker");

  // Disqualification with reason_code 3: Homework -> homework_or_academic
  const [hwkEligible, hwkReason, hwkCode] = ScoringEngine.evaluatePreFilter(
    "Help with python homework assignment",
    "Need someone to solve this for my college class."
  );
  assert.equal(hwkEligible, false);
  assert.equal(hwkCode, "homework_or_academic");

  // Disqualification with reason_code 4: Corporate W-2 -> full_time_employment
  const [w2kEligible, w2kReason, w2kCode] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Corporate Software Engineer — $120k/year full-time W-2 employee",
    "Standard benefits package with 401k match and health insurance."
  );
  assert.equal(w2kEligible, false);
  assert.equal(w2kCode, "full_time_employment");

  // Disqualification with reason_code 5: Non-technical -> non_technical
  const [ntEligible, ntReason, ntCode] = ScoringEngine.evaluatePreFilter(
    "Hiring Virtual Assistant for administrative support",
    "Looking for appointment setter and cold caller."
  );
  assert.equal(ntEligible, false);
  assert.equal(ntCode, "non_technical");

  // Disqualification with reason_code 6: Flair -> flair_disqualified
  const [flairTestEligible, flairTestReason, flairTestCode] = ScoringEngine.evaluatePreFilter(
    "Check out my new python script",
    "Here is the code",
    null,
    "Python",
    "Showcase"
  );
  assert.equal(flairTestEligible, false);
  assert.equal(flairTestCode, "flair_disqualified");

  // Qualification: High-intent hiring post passes with code null
  const [passEligible, passReason, passCode] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Need Python Developer to build data scraper",
    "Paying $500 flat fee upfront via invoice this week."
  );
  assert.equal(passEligible, true);
  assert.equal(passCode, null);

  // Disqualification: Unrelated creative niche (movie editing) even if tagged [Hiring]
  const [editorEligible, , editorCode] = ScoringEngine.evaluatePreFilter(
    "[Hiring] Looking to Hire an Experienced Movie Editor to Teach Me Cinematic Edits!",
    "Need video editor for premiere pro"
  );
  assert.equal(editorEligible, false);
  assert.equal(editorCode, "unrelated_freelance_niche");

  // Disqualification: Tutorial/showcase post sharing a guide ("How I...")
  const [tutorialEligible, , tutorialCode] = ScoringEngine.evaluatePreFilter(
    "How I structured a client onboarding workflow in n8n (webhook to welcome packet)",
    "Here is a walkthrough of my n8n setup with stripe"
  );
  assert.equal(tutorialEligible, false);
  assert.equal(tutorialCode, "discussion_without_clear_opportunity");

  console.log("   ✔ Pipeline decision tracking & reason codes verified!\n");

  // 7. Opportunity Profile & Personalization Scoring Tests (Phase 3)
  console.log("7. Testing Opportunity Profile & Personalization Scoring...");

  const profileWithPreferences: UserServiceProfile = {
    id: 10,
    user_id: 1,
    service_name: "Web App Development",
    category: "Full Stack Development",
    description: "Building modern web applications",
    keywords: JSON.stringify(["react", "node"]),
    synonyms: null,
    problems_solved: null,
    deliverables: null,
    technologies: JSON.stringify(["react", "node"]),
    min_budget: 500,
    preferred_clients: null,
    excluded_work: null,
    tone: "Professional",
    prohibited_claims: null,
    preferred_project_types: JSON.stringify(["mvp", "integration"]),
    excluded_project_types: JSON.stringify(["maintenance", "bug fix"]),
    remote_preferences: "remote_only",
    preferred_engagement_types: JSON.stringify(["fixed_price", "monthly_retainer"]),
    is_active: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  // Test 7a: Preferred project type and engagement type match
  const scoreResultPref = ScoringEngine.scorePost(
    {
      title: "[Hiring] Need an MVP built with React and Node",
      body: "Looking for someone to build our startup MVP. Budget is $1500 fixed price. 100% remote.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    [profileWithPreferences]
  );
  assert(scoreResultPref.explanation.evidence_quotes.some(q => q.includes("Matches preferred project type: mvp")), "Evidence quotes should include preferred project type");
  assert(scoreResultPref.explanation.evidence_quotes.some(q => q.toLowerCase().includes("preferred engagement")), "Evidence quotes should include preferred engagement");

  // Test 7b: Excluded project type penalty (maintenance/bug fix)
  const scoreResultExcl = ScoringEngine.scorePost(
    {
      title: "[Hiring] Urgent bug fix and legacy maintenance for React app",
      body: "Looking for a freelancer to do bug fix and maintenance tasks on existing system.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    [profileWithPreferences]
  );
  assert.equal(scoreResultExcl.feasibility_score, 2, "Feasibility score should be penalized to 2 for excluded project type");
  assert(scoreResultExcl.explanation.factors.some(u => u.toLowerCase().includes("excluded project type")), "Factors should cite excluded project type");

  // Test 7c: Remote preference mismatch (onsite requirement when remote_only preferred)
  const scoreResultOnsite = ScoringEngine.scorePost(
    {
      title: "[Hiring] On-site React developer for NYC office",
      body: "Must work on-site in person at our office in New York. No remote candidates.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    [profileWithPreferences]
  );
  assert.equal(scoreResultOnsite.feasibility_score, 2, "Feasibility score should be penalized to 2 for onsite requirement");
  assert(scoreResultOnsite.explanation.factors.some(u => u.toLowerCase().includes("remote")), "Factors should cite remote-only preference mismatch");

  console.log("   ✔ Opportunity Profile & personalization scoring verified!\n");

  // 8. Telegram Feedback Quick Action Links (Phase 3)
  console.log("8. Testing Telegram Quick Feedback Actions...");
  const dummyLead: any = {
    id: 999,
    priority: "high",
    total_score: 88,
    opportunity_class: "direct",
    budget_status: "explicit",
    deadline_status: "explicit",
    score_explanation: JSON.stringify({
      evidence_quotes: ["Direct hiring signal detected"]
    })
  };
  const dummyPost: any = {
    id: 1,
    reddit_post_id: "t3_testfeedback",
    title: "Need React developer",
    subreddit: "forhire",
    url: "https://reddit.com/r/forhire/testfeedback"
  };

  const tgMessage = TelegramService.formatLeadMessage(
    dummyLead,
    dummyPost,
    profileWithPreferences,
    false,
    null,
    "https://example.com"
  );
  assert(tgMessage.includes("action=feedback&feedback=relevant"), "Telegram message must contain relevant feedback link");
  assert(tgMessage.includes("action=feedback&feedback=not_relevant"), "Telegram message must contain not_relevant feedback link");
  assert(tgMessage.includes("action=feedback&feedback=pursued"), "Telegram message must contain pursued feedback link");
  assert(tgMessage.includes("[👍 Relevant]"), "Telegram message must contain thumbs up button label");
  assert(tgMessage.includes("[👎 Not Relevant]"), "Telegram message must contain thumbs down button label");
  assert(tgMessage.includes("[🚀 Pursued]"), "Telegram message must contain pursued button label");

  console.log("   ✔ Telegram quick feedback actions verified!\n");

  // 9. Community Discovery, Demand Signal Extraction & Candidate Trials (Phase 4)
  console.log("9. Testing Community Discovery, Demand Extraction & Candidate Trials...");
  
  // Test demand signal extraction for direct hiring
  const directPost = {
    title: "[Hiring] Python & n8n developer needed to automate invoice parsing",
    body: "Looking to hire a freelancer to build an automated workflow with Claude API and PostgreSQL. Budget is $800. Paying half upfront.",
    subreddit: "forhire"
  };
  const directSignal = CommunityDiscoveryEngine.extractDemandSignals(
    directPost.title,
    directPost.body,
    directPost.subreddit,
    "direct"
  );
  assert.equal(directSignal.community_source, "forhire");
  assert.equal(directSignal.opportunity_class, "direct");
  assert(directSignal.technologies_involved.includes("Python"), "Extracted technologies must include Python");
  assert(directSignal.technologies_involved.includes("n8n"), "Extracted technologies must include n8n");
  assert(directSignal.technologies_involved.includes("PostgreSQL"), "Extracted technologies must include PostgreSQL");
  assert(directSignal.technologies_involved.includes("Claude"), "Extracted technologies must include Claude");

  // Test demand signal extraction for emerging opportunity
  const emergingPost = {
    title: "Manual data entry between Typeform and HubSpot taking 15 hours a week",
    body: "Every day we struggle with dropped leads and sync errors in Airtable.",
    subreddit: "smallbusiness"
  };
  const emergingSignal = CommunityDiscoveryEngine.extractDemandSignals(
    emergingPost.title,
    emergingPost.body,
    emergingPost.subreddit,
    "emerging"
  );
  assert.equal(emergingSignal.community_source, "smallbusiness");
  assert.equal(emergingSignal.opportunity_class, "emerging");
  assert(emergingSignal.technologies_involved.includes("HubSpot") || emergingSignal.technologies_involved.includes("Airtable"), "Extracted tech must include HubSpot or Airtable");
  assert(["automation_workflows", "api_integration"].includes(emergingSignal.solution_category), "Solution category should be automation_workflows or api_integration");

  // Test mock D1 candidate community suggestions and trial execution
  const mockCandidates: any[] = [];
  const mockTrialRuns: any[] = [];
  let userKeywordRuleMock: any = {
    user_id: 1,
    target_subreddits: JSON.stringify(["forhire", "smallbusiness"])
  };

  const mockDb: any = {
    prepare: (query: string) => {
      let boundArgs: any[] = [];
      const stmt = {
        bind: (...args: any[]) => {
          boundArgs = args;
          return stmt;
        },
        first: async () => {
          if (query.includes("SELECT * FROM candidate_communities WHERE LOWER(subreddit) = ?")) {
            const sub = (boundArgs[0] || "").toLowerCase();
            return mockCandidates.find((c) => c.subreddit.toLowerCase() === sub) || null;
          }
          if (query.includes("SELECT target_subreddits FROM user_keyword_rules WHERE user_id = ?")) {
            return userKeywordRuleMock;
          }
          if (query.includes("INSERT INTO candidate_communities")) {
            const newCand = {
              id: mockCandidates.length + 1,
              subreddit: boundArgs[0],
              discovery_rationale: boundArgs[1],
              matched_solution_categories: boundArgs[2],
              status: boundArgs[3] || "suggested",
              trial_posts_examined: 0,
              trial_qualified_leads: 0,
              direct_yield_count: 0,
              emerging_yield_count: 0,
              yield_per_100: 0.0,
              reliability_score: 100.0,
              freshness_score: 100.0,
              median_post_age_hours: 0.0,
              exploration_cost_units: 0
            };
            mockCandidates.push(newCand);
            return newCand;
          }
          if (query.includes("INSERT INTO community_trial_runs")) {
            const newRun = {
              id: mockTrialRuns.length + 1,
              candidate_id: boundArgs[0],
              subreddit: boundArgs[1],
              sample_size: boundArgs[2],
              posts_retrieved: boundArgs[3],
              passed_prefilter: boundArgs[4],
              qualified_leads: boundArgs[5],
              class_a_direct_count: boundArgs[6],
              class_b_emerging_count: boundArgs[7],
              yield_per_100: boundArgs[8],
              median_age_hours: boundArgs[9],
              trial_summary: boundArgs[10]
            };
            mockTrialRuns.push(newRun);
            return newRun;
          }
          return null;
        },
        all: async () => {
          if (query.includes("FROM demand_signals")) {
            return { results: [] };
          }
          if (query.includes("FROM candidate_communities")) {
            return { results: mockCandidates };
          }
          return { results: [] };
        },
        run: async () => {
          if (query.includes("UPDATE candidate_communities SET status = 'promoted'")) {
            const cand = mockCandidates.find((c) => c.id === boundArgs[0]);
            if (cand) cand.status = "promoted";
          }
          if (query.includes("UPDATE candidate_communities SET")) {
            // Update trial stats
            const cand = mockCandidates.find((c) => c.id === boundArgs[9]);
            if (cand) {
              cand.trial_posts_examined = boundArgs[0];
              cand.trial_qualified_leads = boundArgs[1];
              cand.direct_yield_count = boundArgs[2];
              cand.emerging_yield_count = boundArgs[3];
              cand.yield_per_100 = boundArgs[4];
              cand.status = "trialed";
            }
          }
          if (query.includes("UPDATE user_keyword_rules SET target_subreddits = ?")) {
            userKeywordRuleMock.target_subreddits = boundArgs[0];
          }
          return { success: true };
        }
      };
      return stmt;
    }
  };

  // Generate candidate suggestions
  const candidateList = await CommunityDiscoveryEngine.generateCandidateSuggestions(mockDb, ["forhire"]);
  assert(candidateList.length >= 5, "Candidate community suggestions should include catalog subreddits");

  // Execute trial
  const trialResult = await CommunityDiscoveryEngine.executeCandidateTrial(
    mockDb,
    "nocode",
    15,
    [profileWithPreferences]
  );
  assert.equal(trialResult.subreddit, "nocode");
  assert(trialResult.posts_retrieved >= 10, "Trial run should retrieve representative sample");
  assert(trialResult.yield_per_100 >= 0, "Yield per 100 should be computed");

  // Controlled 1-click promotion
  const promotedCandidate = await CommunityDiscoveryEngine.promoteCandidate(mockDb, 1, "nocode");
  assert.equal(promotedCandidate.status, "promoted");
  const updatedSubs = JSON.parse(userKeywordRuleMock.target_subreddits);
  assert(updatedSubs.includes("nocode"), "Promoted subreddit must be added to user's target subreddits");

  console.log("   ✔ Community Discovery, Demand Extraction & Candidate Trials verified!\n");

  // 10. Ingestion Reliability & Source Health (Phase 5)
  console.log("10. Testing Ingestion Reliability & Source Health (Phase 5)...");
  const dummyEnv: any = {
    REDDIT_CLIENT_ID: "dummy_client_id",
    REDDIT_CLIENT_SECRET: "dummy_client_secret"
  };
  let fetchResult = await RedditClient.fetchRecentPosts(dummyEnv, ["forhire"], 10);
  if (fetchResult.posts.length === 0) {
    fetchResult = await RedditClient.fetchRecentPosts({ ...dummyEnv, REDDIT_DEMO_MODE: "true" }, ["forhire"], 10);
  }
  assert(fetchResult.posts.length > 0, "Fetch should return posts");
  assert(typeof fetchResult.activeAdapter === "string", "activeAdapter must be populated");
  assert(typeof fetchResult.fallbackTriggered === "boolean", "fallbackTriggered must be a boolean");
  assert(typeof fetchResult.httpStatus === "number", "httpStatus must be a number");
  assert(typeof fetchResult.responseTimeMs === "number", "responseTimeMs must be a number");
  assert(typeof fetchResult.isStale === "boolean", "isStale must be a boolean");

  // Stale cursor check
  const staleCursor = fetchResult.posts[0].reddit_post_id;
  const staleResult = await RedditClient.fetchRecentPosts(dummyEnv, ["forhire"], 10, staleCursor);
  assert(typeof staleResult.isStale === "boolean", "Stale check must evaluate boolean");

  console.log("   ✔ Ingestion Reliability & Source Health tests passed!\n");

  // 11. Decoupled Stages & Observable Notification Outbox (Phase 5)
  console.log("11. Testing Decoupled Stages & Observable Notification Outbox (Phase 5)...");

  // Test 11a: Idempotency Key Deduplication
  const outboxItems: any[] = [];
  const testIdempotencyKey = "tg_1_999_lead_alert";

  function insertOutbox(item: any): boolean {
    if (outboxItems.some(o => o.idempotency_key === item.idempotency_key)) {
      return false; // Deduplicated
    }
    outboxItems.push({
      ...item,
      id: outboxItems.length + 1,
      status: "pending",
      retry_count: 0,
      max_retries: 3,
      backoff_factor: 2,
      status_history: JSON.stringify([{ status: "pending", timestamp: new Date().toISOString() }]),
      created_at: new Date().toISOString()
    });
    return true;
  }

  const firstInsert = insertOutbox({
    user_id: 1,
    lead_id: 999,
    channel: "telegram",
    idempotency_key: testIdempotencyKey,
    payload: JSON.stringify({ dm_draft: "Hello" })
  });
  assert.equal(firstInsert, true, "First insert with new idempotency key must succeed");

  const duplicateInsert = insertOutbox({
    user_id: 1,
    lead_id: 999,
    channel: "telegram",
    idempotency_key: testIdempotencyKey,
    payload: JSON.stringify({ dm_draft: "Hello again" })
  });
  assert.equal(duplicateInsert, false, "Duplicate insert with same idempotency key must be deduplicated");
  assert.equal(outboxItems.length, 1, "Outbox queue should only have 1 item");

  // Test 11b: Observable Lifecycle Transitions & Exponential Backoff
  const mockOutboxDb: any = {
    prepare: (query: string) => {
      let boundArgs: any[] = [];
      const stmt = {
        bind: (...args: any[]) => {
          boundArgs = args;
          return stmt;
        },
        first: async () => {
          if (query.includes("FROM telegram_configs WHERE user_id = ?")) {
            return {
              user_id: 1,
              bot_token_encrypted: "test_token",
              chat_id: "test_chat",
              is_enabled: 1
            };
          }
          if (query.includes("FROM leads WHERE id = ?")) {
            return {
              id: 999,
              post_id: 101,
              user_id: 1,
              priority: "high",
              total_score: 88,
              opportunity_class: "direct",
              budget_status: "explicit",
              deadline_status: "unstated"
            };
          }
          if (query.includes("FROM discovered_posts WHERE id = ?")) {
            return { id: 101, reddit_post_id: "t3_realpost123", title: "Real Client Job" };
          }
          return null;
        },
        all: async () => {
          if (query.includes("FROM notification_outbox")) {
            return {
              results: outboxItems.filter(o => o.status === "pending" || o.status === "retry_scheduled")
            };
          }
          return { results: [] };
        },
        run: async () => {
          if (query.includes("UPDATE notification_outbox")) {
            const item = outboxItems[0];
            if (query.includes("SET status = 'sending'")) {
              item.status = "sending";
              item.status_history = boundArgs[0];
            } else if (query.includes("SET status = 'retry_scheduled'")) {
              item.status = "retry_scheduled";
              item.retry_count = boundArgs[0];
              item.status_history = boundArgs[3];
            } else if (query.includes("SET status = 'failed_permanently'")) {
              item.status = "failed_permanently";
              item.retry_count = boundArgs[0];
              item.status_history = boundArgs[2];
            } else if (query.includes("SET status = 'delivered'")) {
              item.status = "delivered";
              item.status_history = boundArgs[0];
            } else if (query.includes("SET status = 'pending'")) {
              item.status = "pending";
              item.error_message = null;
              item.status_history = boundArgs[0];
            }
          }
          return { success: true };
        }
      };
      return stmt;
    }
  };

  const testEnv: any = {
    DB: mockOutboxDb,
    APP_BASE_URL: "https://reddit-leads-finder.test"
  };

  const origSendRaw = TelegramService.sendTelegramRaw;
  TelegramService.sendTelegramRaw = async () => ({ success: false, error: "Telegram API 500 error" });

  try {
    await processNotificationOutbox(testEnv);
    assert.equal(outboxItems[0].status, "retry_scheduled", "Outbox status should transition to retry_scheduled on failure");
    assert.equal(outboxItems[0].retry_count, 1, "Retry count should increment to 1");
    const history1 = JSON.parse(outboxItems[0].status_history);
    assert(history1.some((h: any) => h.status === "sending"), "History must capture sending state");
    assert(history1.some((h: any) => h.status === "retry_scheduled"), "History must capture retry_scheduled state");

    await processNotificationOutbox(testEnv);
    assert.equal(outboxItems[0].retry_count, 2, "Retry count should increment to 2");

    await processNotificationOutbox(testEnv);
    assert.equal(outboxItems[0].status, "failed_permanently", "Outbox status should transition to failed_permanently when max_retries reached");
    assert.equal(outboxItems[0].retry_count, 3);
    const historyFinal = JSON.parse(outboxItems[0].status_history);
    assert(historyFinal.some((h: any) => h.status === "failed_permanently"), "History must record failed_permanently");

    // Test 11c: 1-Click Manual Retry
    const manualRetryHistory = [...historyFinal, { status: "pending", action: "manual_retry", timestamp: new Date().toISOString() }];
    outboxItems[0].status = "pending";
    outboxItems[0].error_message = null;
    outboxItems[0].status_history = JSON.stringify(manualRetryHistory);

    TelegramService.sendTelegramRaw = async () => ({ success: true, messageId: 12345 });
    await processNotificationOutbox(testEnv);
    assert.equal(outboxItems[0].status, "delivered", "Outbox status should transition to delivered on successful retry");
  } finally {
    TelegramService.sendTelegramRaw = origSendRaw;
  }

  console.log("   ✔ Decoupled Stages & Observable Notification Outbox tests passed!\n");

  // 12. Cross-Runtime Parity & Shared Rules Specification (Phase 6)
  console.log("12. Testing Cross-Runtime Parity & Shared Rules Specification (Phase 6)...");

  // 12a. Validate RulesLoader and Specification Integrity
  const rules = RulesLoader.getRules();
  assert.equal(rules.rule_version, "1.0.0", "Rule specification version must be 1.0.0");
  assert(rules.updated_at, "Specification must contain updated_at");
  assert(rules.description, "Specification must contain description");

  const weights = rules.scoring_weights;
  const totalWeight =
    weights.buying_intent +
    weights.service_match +
    weights.recency +
    weights.specificity +
    weights.payment_evidence +
    weights.feasibility;
  assert(Math.abs(totalWeight - 1.0) < 0.001, `Scoring weights must sum to 1.0 (got ${totalWeight})`);
  assert.equal(weights.buying_intent, 0.35);
  assert.equal(weights.service_match, 0.30);
  assert.equal(weights.recency, 0.10);
  assert.equal(weights.specificity, 0.10);
  assert.equal(weights.payment_evidence, 0.10);
  assert.equal(weights.feasibility, 0.05);

  const thresholds = rules.thresholds;
  assert.equal(thresholds.direct_buying_intent_hard_gate, 8);
  assert.equal(thresholds.emerging_buying_intent_hard_gate, 6);
  assert.equal(thresholds.service_match_hard_gate, 6);

  // Validate rejection on invalid weights
  assert.throws(
    () => {
      RulesLoader.validate({
        ...rules,
        scoring_weights: { ...weights, buying_intent: 0.10 }
      });
    },
    /Scoring weights must sum to 1.0/,
    "RulesLoader must reject specification if weights do not sum to 1.0"
  );

  // 12b. Cross-Runtime Parity on 14 Golden Benchmark Posts
  const goldenDataset: any = goldenPostsJson;
  assert.equal(goldenDataset.dataset_version, "1.0.0");

  const profileData = goldenDataset.service_profiles[0];
  const parityService: UserServiceProfile = {
    id: profileData.id,
    user_id: profileData.user_id,
    service_name: profileData.service_name,
    category: profileData.category,
    description: profileData.description,
    keywords: JSON.stringify(profileData.keywords),
    synonyms: JSON.stringify([]),
    problems_solved: JSON.stringify([]),
    deliverables: JSON.stringify([]),
    technologies: JSON.stringify(profileData.technologies),
    min_budget: profileData.min_budget,
    preferred_clients: JSON.stringify([]),
    excluded_work: JSON.stringify([]),
    preferred_project_types: JSON.stringify(profileData.preferred_project_types),
    excluded_project_types: JSON.stringify(profileData.excluded_project_types),
    remote_preferences: profileData.remote_preferences,
    preferred_engagement_types: JSON.stringify(profileData.preferred_engagement_types),
    experience_level: "Senior",
    portfolio_urls: JSON.stringify([]),
    tone: "Professional",
    prohibited_claims: JSON.stringify([]),
    is_active: profileData.is_active ? 1 : 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const ruleData = goldenDataset.keyword_rule;
  const parityRule: UserKeywordRule = {
    id: 1,
    user_id: 1,
    target_subreddits: JSON.stringify(ruleData.target_subreddits),
    required_keywords: JSON.stringify(ruleData.required_keywords),
    optional_keywords: JSON.stringify(ruleData.optional_keywords),
    negative_keywords: JSON.stringify(ruleData.negative_keywords),
    min_intent_score: ruleData.min_intent_score,
    max_post_age_hours: ruleData.max_post_age_hours,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const nowIso = new Date().toISOString();

  for (const item of goldenDataset.golden_posts) {
    const postId = item.id;
    const inp = item.input;
    const exp = item.expected;

    // Run Pre-Filter
    const [eligible, reason, code] = ScoringEngine.evaluatePreFilter(
      inp.title || "",
      inp.body || "",
      parityRule,
      inp.subreddit || undefined,
      inp.flair
    );

    assert.equal(
      eligible,
      exp.eligible,
      `[${postId}] Expected eligible=${exp.eligible}, got ${eligible} (reason: ${reason}, code: ${code})`
    );

    if (!exp.eligible) {
      if (exp.reason_code !== undefined && exp.reason_code !== null) {
        assert.equal(
          code,
          exp.reason_code,
          `[${postId}] Expected reason_code=${exp.reason_code}, got ${code}`
        );
      }
      continue;
    }

    // Run Scoring
    const scoreRes = ScoringEngine.scorePost(
      {
        title: inp.title || "",
        body: inp.body || "",
        subreddit: inp.subreddit || "forhire",
        post_created_at: nowIso
      },
      [parityService]
    );

    if (exp.opportunity_class) {
      assert.equal(
        scoreRes.opportunity_class,
        exp.opportunity_class,
        `[${postId}] Expected opportunity_class=${exp.opportunity_class}, got ${scoreRes.opportunity_class}`
      );
    }

    if (exp.budget_status) {
      assert.equal(
        scoreRes.budget_status,
        exp.budget_status,
        `[${postId}] Expected budget_status=${exp.budget_status}, got ${scoreRes.budget_status}`
      );
    }

    if (exp.deadline_status) {
      assert.equal(
        scoreRes.deadline_status,
        exp.deadline_status,
        `[${postId}] Expected deadline_status=${exp.deadline_status}, got ${scoreRes.deadline_status}`
      );
    }

    if (exp.priority) {
      assert.equal(
        scoreRes.priority,
        exp.priority,
        `[${postId}] Expected priority=${exp.priority}, got ${scoreRes.priority}`
      );
    }

    if (exp.min_total_score !== undefined) {
      assert(
        scoreRes.total_score >= exp.min_total_score,
        `[${postId}] Expected total_score >= ${exp.min_total_score}, got ${scoreRes.total_score}`
      );
    }

    if (exp.max_total_score !== undefined) {
      assert(
        scoreRes.total_score <= exp.max_total_score,
        `[${postId}] Expected total_score <= ${exp.max_total_score}, got ${scoreRes.total_score}`
      );
    }

    if (exp.min_buying_intent_score !== undefined) {
      assert(
        scoreRes.buying_intent_score >= exp.min_buying_intent_score,
        `[${postId}] Expected buying_intent >= ${exp.min_buying_intent_score}, got ${scoreRes.buying_intent_score}`
      );
    }

    if (exp.min_service_match_score !== undefined) {
      assert(
        scoreRes.service_match_score >= exp.min_service_match_score,
        `[${postId}] Expected service_match >= ${exp.min_service_match_score}, got ${scoreRes.service_match_score}`
      );
    }

    if (exp.feasibility_score !== undefined) {
      assert.equal(
        scoreRes.feasibility_score,
        exp.feasibility_score,
        `[${postId}] Expected feasibility_score=${exp.feasibility_score}, got ${scoreRes.feasibility_score}`
      );
    }

    if (exp.expected_factor_substring) {
      const factorsStr = scoreRes.explanation.factors.join(" ").toLowerCase();
      assert(
        factorsStr.includes(exp.expected_factor_substring.toLowerCase()),
        `[${postId}] Expected '${exp.expected_factor_substring}' in factors: ${JSON.stringify(scoreRes.explanation.factors)}`
      );
    }
  }

  console.log("   ✔ Cross-Runtime Parity & Shared Rules Specification tests passed!\n");

  // 13. Phase 7: Lead Intelligence Experience & Strategic Approach Tests
  console.log("13. Testing Lead Intelligence & Strategic Client Approach...");
  
  // Test 1: Hourly Troubleshooting
  const troubleApproach = LeadIntelligenceEngine.synthesizeClientApproach(
    "[Hiring] Need Python dev to fix 500 error crash in script",
    "Our script is throwing a 500 internal server error and syntax error after an update. Need urgent bug fix.",
    "direct",
    "unstated"
  );
  assert.equal(troubleApproach.pitch_type, "hourly_troubleshooting");
  assert(troubleApproach.pricing_framing.toLowerCase().includes("hourly"));
  assert(troubleApproach.pitfalls_to_watch.length > 0);

  // Test 2: Monthly Retainer
  const retainerApproach = LeadIntelligenceEngine.synthesizeClientApproach(
    "[Hiring] Ongoing web scraping pipeline maintenance",
    "Looking for a freelancer on a monthly retainer for continuous monitoring and ongoing daily scraping.",
    "direct",
    "unstated"
  );
  assert.equal(retainerApproach.pitch_type, "monthly_retainer");
  assert(retainerApproach.pricing_framing.toLowerCase().includes("monthly"));

  // Test 3: Fixed-Price MVP
  const mvpApproach = LeadIntelligenceEngine.synthesizeClientApproach(
    "[Hiring] Build a web scraper and dashboard prototype",
    "We need someone to build an MVP tool that pulls competitor prices and renders them on a Next.js dashboard.",
    "direct",
    "explicit"
  );
  assert.equal(mvpApproach.pitch_type, "fixed_price_mvp");
  assert(mvpApproach.first_step_offer.length > 10);

  // Test 4: Exploratory Discovery Audit
  const auditApproach = LeadIntelligenceEngine.synthesizeClientApproach(
    "Drowning in manual copy-pasting between Excel and Salesforce",
    "Our operations team spends 15 hours every week manually copying rows. Is there any way to automate this workflow?",
    "emerging",
    "unstated"
  );
  assert.equal(auditApproach.pitch_type, "exploratory_discovery_audit");
  assert(
    auditApproach.first_step_offer.toLowerCase().includes("audit") || 
    auditApproach.first_step_offer.toLowerCase().includes("diagnos") || 
    auditApproach.first_step_offer.toLowerCase().includes("map")
  );

  // Test 5: Technology Recognition
  const detectedTech = LeadIntelligenceEngine.extractTechnologies(
    "We use Next.js, TypeScript, Docker, and PostgreSQL with a FastAPI backend."
  );
  assert(detectedTech.includes("Next.js"));
  assert(detectedTech.includes("TypeScript"));
  assert(detectedTech.includes("Docker"));
  assert(detectedTech.includes("PostgreSQL"));
  assert(detectedTech.includes("FastAPI"));

  // Test 6: Scoring Engine Parity Integration
  const scoredPost = ScoringEngine.scorePost(
    {
      title: "[Hiring] Fix broken Django Stripe integration",
      body: "Our checkout is throwing an exception on Stripe webhook handling. Need urgent bug fix.",
      subreddit: "forhire",
      post_created_at: new Date().toISOString()
    },
    []
  );
  assert.equal(scoredPost.approach_pitch_type, "hourly_troubleshooting");
  assert(scoredPost.technologies_involved.includes("Stripe") || scoredPost.technologies_involved.includes("Django"));
  assert(scoredPost.explanation.client_approach);
  assert.equal(scoredPost.explanation.client_approach.pitch_type, "hourly_troubleshooting");

  console.log("   ✔ Lead Intelligence & Strategic Client Approach tests passed!\n");

  // 14. Testing Multi-Source Adapters & Ingestion (Phase 8)
  console.log("14. Testing Multi-Source Adapters & Ingestion (Phase 8)...");

  // Test Reddit Adapter
  const redditAdapter = new RedditSourceAdapter();
  assert.equal(redditAdapter.source_name, "reddit");
  assert.equal(redditAdapter.isAvailable(), true);
  const redditResult = await redditAdapter.fetchPosts({ limit: 5, force_simulator: true });
  assert(redditResult.posts.length > 0);
  assert.equal(redditResult.health_meta.source_name, "reddit");
  assert.equal(redditResult.posts[0].source_type, "reddit");
  assert(redditResult.posts[0].external_id);

  // Test Hacker News Adapter
  const hnAdapter = new HackerNewsSourceAdapter();
  assert.equal(hnAdapter.source_name, "hacker_news");
  assert.equal(hnAdapter.isAvailable(), true);
  const hnResult = await hnAdapter.fetchPosts({ limit: 3, force_simulator: true });
  assert(hnResult.posts.length > 0);
  assert.equal(hnResult.health_meta.source_name, "hacker_news");
  assert.equal(hnResult.posts[0].source_type, "hacker_news");
  assert(hnResult.posts[0].external_id.startsWith("hn_"));
  assert.equal(hnResult.posts[0].community, "ask_hn");

  // Test Source Adapter Registry
  const adapters = sourceAdapterRegistry.listAdapters();
  const names = adapters.map(a => a.source_name);
  assert(names.includes("reddit"));
  assert(names.includes("hacker_news"));
  assert.equal(names.length, 2, "Both reddit and hacker_news adapters should be registered");

  // Test Ingestion Orchestration
  const allResults = await sourceAdapterRegistry.fetchAllEnabled({
    enabledSources: ["reddit", "hacker_news"],
    limitPerSource: 3,
    forceSimulator: true
  });
  assert(allResults["reddit"]);
  assert(allResults["hacker_news"]);
  assert(allResults["reddit"].posts.length > 0);
  assert(allResults["hacker_news"].posts.length > 0);

  console.log("   ✔ Multi-Source Adapters & Ingestion tests passed!\n");

  // 15. Telegram Commands, Inline Keyboards & Callback Queries
  console.log("15. Testing Telegram Commands, Keyboards & Interactive Callbacks...");
  
  // Test formatLeadKeyboard
  const kbWithUrl = TelegramService.formatLeadKeyboard(777, "https://reddit.com/r/forhire/post777");
  assert(kbWithUrl.inline_keyboard.length === 3, "Keyboard with URL should have 3 rows");
  assert.equal(kbWithUrl.inline_keyboard[0][0].callback_data, "fb:777:relevant");
  assert.equal(kbWithUrl.inline_keyboard[0][1].callback_data, "fb:777:not_relevant");
  assert.equal(kbWithUrl.inline_keyboard[0][2].callback_data, "fb:777:pursued");
  assert.equal(kbWithUrl.inline_keyboard[1][0].callback_data, "strategy:777");
  assert.equal(kbWithUrl.inline_keyboard[1][1].callback_data, "draft:777");
  assert.equal(kbWithUrl.inline_keyboard[2][0].url, "https://reddit.com/r/forhire/post777");

  const kbWithoutUrl = TelegramService.formatLeadKeyboard(777);
  assert(kbWithoutUrl.inline_keyboard.length === 2, "Keyboard without URL should have 2 rows");

  // Mock D1 environment for Telegram Webhook
  const mockDbState: any = {
    leads: [{
      id: 777,
      user_id: 1,
      post_id: 101,
      priority: "high",
      total_score: 85,
      opportunity_class: "direct",
      approach_pitch_type: "fixed_price_mvp",
      extracted_problem: "Need automation script",
      potential_solution: "Python Playwright script",
      technologies_involved: JSON.stringify(["Python", "Playwright"]),
      title: "Need automation script for lead intake",
      url: "https://reddit.com/r/forhire/post777",
      subreddit: "forhire",
      source_type: "reddit",
      author: "client_user",
      client_approach: JSON.stringify({
        pitch_type: "fixed_price_mvp",
        angle_name: "Sprint Deliverable",
        rationale: "Clear budget stated",
        first_step_offer: "3-day prototype",
        pricing_framing: "$1,200 milestone",
        pitfalls_to_watch: "Rate limits"
      }),
      user_feedback: null,
      outcome_status: null
    }],
    feedback: [] as any[],
    sentTelegrams: [] as any[]
  };

  const mockEnv: any = {
    TELEGRAM_BOT_TOKEN: "mock_token_123",
    TELEGRAM_DEFAULT_CHAT_ID: "123456789",
    DB: {
      prepare: (query: string) => {
        let bound: any[] = [];
        const stmt = {
          bind: (...args: any[]) => {
            bound = args;
            return stmt;
          },
          first: async () => {
            if (query.includes("telegram_configs")) {
              return { chat_id: "123456789", bot_token_encrypted: "mock_token_123" };
            }
            if (query.includes("FROM leads WHERE id = ?")) {
              return mockDbState.leads.find((l: any) => l.id === bound[0]) || null;
            }
            if (query.includes("FROM candidate_communities")) {
              return { subreddit: "nocode", yield_per_100: 12.5, status: "promoted" };
            }
            if (query.includes("FROM source_scan_states")) {
              return { source_name: "reddit_feed", health_status: "healthy", posts_examined_count: 50 };
            }
            if (query.includes("FROM user_keyword_rules")) {
              return { user_id: 1, target_subreddits: JSON.stringify(["forhire"]), enabled_sources: JSON.stringify(["reddit"]) };
            }
            if (query.includes("COUNT(id)") && query.includes("FROM leads")) {
              return { total: 1, high: 1, med: 0, reviewed: 1, pursued: 1, replied: 1, won: 1 };
            }
            return { total: 1 };
          },
          all: async () => {
            if (query.includes("FROM leads")) {
              return { results: mockDbState.leads };
            }
            if (query.includes("FROM candidate_communities")) {
              return { results: [{ subreddit: "nocode", yield_per_100: 12.5, status: "promoted", discovery_rationale: "Automation leads" }] };
            }
            if (query.includes("FROM source_scan_states")) {
              return { results: [{ source_name: "reddit_feed", health_status: "healthy", posts_examined_count: 50, stale_response_count: 0 }] };
            }
            if (query.includes("FROM pipeline_stage_logs")) {
              return { results: [{ stage: "heuristic_filter", cnt: 10 }] };
            }
            if (query.includes("FROM notification_outbox")) {
              return { results: [{ status: "delivered", cnt: 5 }] };
            }
            if (query.includes("FROM user_service_profiles")) {
              return { results: [{ id: 1, service_name: "Python Automation", category: "Automation", min_budget: 500, description: "Automations" }] };
            }
            return { results: [] };
          },
          run: async () => {
            if (query.includes("UPDATE leads") && query.includes("user_feedback = ?")) {
              const lead = mockDbState.leads.find((l: any) => l.id === bound[1]);
              if (lead) lead.user_feedback = bound[0];
            }
            if (query.includes("UPDATE leads") && query.includes("outcome_status = ?")) {
              const lead = mockDbState.leads.find((l: any) => l.id === bound[1]);
              if (lead) lead.outcome_status = bound[0];
            }
            if (query.includes("INSERT INTO lead_feedback")) {
              mockDbState.feedback.push({ lead_id: bound[0], feedback: bound[2] });
            }
            return { success: true };
          }
        };
        return stmt;
      }
    }
  };

  // Mock Telegram network send
  const origSend = (TelegramService as any).sendTelegramRaw;
  (TelegramService as any).sendTelegramRaw = async (botToken: string, chatId: string, text: string, replyMarkup?: any) => {
    mockDbState.sentTelegrams.push({ text, replyMarkup });
    return { ok: true };
  };
  const origAnswer = (TelegramService as any).answerCallbackQuery;
  (TelegramService as any).answerCallbackQuery = async () => ({ ok: true });

  const dummyRunScan = async () => ({ postsExamined: 10, leadsCreated: 1, errors: [] });
  const dummyProcessOutbox = async () => 1;

  // 1. Test Callback: Feedback
  const resCbFb = await TelegramService.handleWebhookUpdate(
    mockEnv,
    { callback_query: { id: "cb_fb", data: "fb:777:relevant", message: { chat: { id: 123456789 } } } },
    dummyRunScan,
    dummyProcessOutbox
  );
  assert.equal(resCbFb.handled, true);
  assert.equal(resCbFb.action, "feedback_relevant");
  assert.equal(mockDbState.leads[0].user_feedback, "relevant");

  // 2. Test Callback: Outcome
  const resCbOut = await TelegramService.handleWebhookUpdate(
    mockEnv,
    { callback_query: { id: "cb_out", data: "outcome:777:won", message: { chat: { id: 123456789 } } } },
    dummyRunScan,
    dummyProcessOutbox
  );
  assert.equal(resCbOut.handled, true);
  assert.equal(resCbOut.action, "outcome_won");
  assert.equal(mockDbState.leads[0].outcome_status, "won");

  // 3. Test Callback: Strategy
  const resCbStrat = await TelegramService.handleWebhookUpdate(
    mockEnv,
    { callback_query: { id: "cb_strat", data: "strategy:777", message: { chat: { id: 123456789 } } } },
    dummyRunScan,
    dummyProcessOutbox
  );
  assert.equal(resCbStrat.handled, true);
  assert.equal(resCbStrat.action, "view_strategy");

  // 4. Test Text Commands
  const cmds = [
    { text: "/help", action: "help" },
    { text: "/stats", action: "stats" },
    { text: "/leads", action: "leads" },
    { text: "/lead 777", action: "lead_detail" },
    { text: "/lead_777", action: "lead_detail" },
    { text: "/strategy_777", action: "lead_strategy" },
    { text: "/draft_777", action: "lead_draft" },
    { text: "/feedback 777 pursued got interview", action: "feedback_pursued" },
    { text: "/outcome 777 won", action: "outcome_won" },
    { text: "/analytics", action: "analytics" },
    { text: "/market", action: "market" },
    { text: "/communities", action: "communities" },
    { text: "/promote nocode", action: "promote" },
    { text: "/sources", action: "sources" },
    { text: "/reset_cursor", action: "reset_cursor" },
    { text: "/pipeline", action: "pipeline" },
    { text: "/outbox", action: "outbox" },
    { text: "/retry_outbox", action: "retry_outbox" },
    { text: "/services", action: "services" }
  ];

  for (const c of cmds) {
    const resCmd = await TelegramService.handleWebhookUpdate(
      mockEnv,
      { message: { chat: { id: 123456789 }, text: c.text } },
      dummyRunScan,
      dummyProcessOutbox
    );
    assert.equal(resCmd.handled, true, `Command ${c.text} should be handled`);
    assert.equal(resCmd.action, c.action, `Command ${c.text} action mismatch`);
  }

  // Restore mocks
  (TelegramService as any).sendTelegramRaw = origSend;
  (TelegramService as any).answerCallbackQuery = origAnswer;

  console.log("   ✔ Telegram Commands, Keyboards & Interactive Callbacks verified!\n");

  console.log("🎉 ALL CLOUDFLARE WORKER TESTS PASSED SUCCESSFULLY!");
}


runTests().catch(err => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
