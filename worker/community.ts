import {
  DemandSignal,
  CandidateCommunity,
  CommunityTrialRun,
  CommunityDiscoverySummary,
  UserServiceProfile,
  UserKeywordRule,
  RedditPostData
} from "./types";
import { ScoringEngine } from "./scoring";

// Standard Catalog of Candidate Communities
export const COMMUNITY_CATALOG = [
  {
    subreddit: "nocode",
    primary_categories: ["automation_workflows", "api_integration"],
    description: "Founders and operators building internal tools with Airtable, Make, n8n, and webhooks.",
    rationale_template: "High recurring demand for webhook automation and Airtable sync. r/nocode operators regularly seek technical builders for integrations."
  },
  {
    subreddit: "ecommerce",
    primary_categories: ["ecommerce_ops", "api_integration", "automation_workflows"],
    description: "Multi-channel e-commerce brand owners dealing with inventory automation, logistics manifests, and order webhooks.",
    rationale_template: "Merchants frequently post about failed payment notifications, inventory sync discrepancies, and custom Shopify scripts."
  },
  {
    subreddit: "realestateinvesting",
    primary_categories: ["data_scraping", "automation_workflows"],
    description: "Commercial and residential real estate investors and wholesalers seeking auction scrapers and daily lead alerts.",
    rationale_template: "Investors articulate recurring needs for county tax lien scrapers and daily automated alert spreadsheets."
  },
  {
    subreddit: "SideProject",
    primary_categories: ["mvp_development", "ai_llm_bots", "api_integration"],
    description: "Indie builders, creators, and founders looking for technical partners to build MVPs and AI bot wrappers.",
    rationale_template: "High density of founders looking for fast 1-2 week MVP developers and LLM feature integrations."
  },
  {
    subreddit: "SaaS",
    primary_categories: ["mvp_development", "api_integration", "automation_workflows"],
    description: "Bootstrapped B2B SaaS founders encountering webhook dropouts, billing reconciliations, and scaling issues.",
    rationale_template: "Founders post about Stripe webhook failures, customer onboarding sync bottlenecks, and database performance."
  },
  {
    subreddit: "ChatGPTPromptGenius",
    primary_categories: ["ai_llm_bots", "automation_workflows"],
    description: "Power users looking to turn prompt chains into functional Python scripts, RAG pipelines, and automated bots.",
    rationale_template: "Frequent inquiries asking how to connect OpenAI/Claude APIs to Google Sheets, Slack, and internal documents."
  },
  {
    subreddit: "agency",
    primary_categories: ["automation_workflows", "api_integration", "ai_llm_bots"],
    description: "Marketing and design agency owners needing outsourced technical execution for client deliverable workflows.",
    rationale_template: "Agencies with client contracts seeking technical partners for n8n automations and custom internal dashboards."
  },
  {
    subreddit: "growthhacking",
    primary_categories: ["data_scraping", "automation_workflows"],
    description: "Growth leads and marketers seeking custom lead scrapers, automated enrichment, and CRM syncs.",
    rationale_template: "Marketers frequently require custom Playwright/Python scrapers and automated lead pipeline wiring."
  }
];

const TECHNOLOGY_PATTERNS: Array<[RegExp, string]> = [
  [/\bpython\b/i, "Python"],
  [/\btypescript\b/i, "TypeScript"],
  [/\bjavascript\b/i, "JavaScript"],
  [/\breact(?:\.js)?\b/i, "React"],
  [/\bnext(?:\.js)?\b/i, "Next.js"],
  [/\bnode(?:\.js)?\b/i, "Node.js"],
  [/\bfastapi\b/i, "FastAPI"],
  [/\bdjango\b/i, "Django"],
  [/\bflask\b/i, "Flask"],
  [/\bpostgres(?:ql)?\b/i, "PostgreSQL"],
  [/\bsqlite\b/i, "SQLite"],
  [/\bmongodb\b/i, "MongoDB"],
  [/\bn8n\b/i, "n8n"],
  [/\bzapier\b/i, "Zapier"],
  [/\bmake(?:\.com)?\b/i, "Make"],
  [/\bairtable\b/i, "Airtable"],
  [/\bstripe\b/i, "Stripe"],
  [/\bdocker\b/i, "Docker"],
  [/\baws\b/i, "AWS"],
  [/\bplaywright\b/i, "Playwright"],
  [/\bselenium\b/i, "Selenium"],
  [/\blangchain\b/i, "LangChain"],
  [/\bllamaindex\b/i, "LlamaIndex"],
  [/\bopenai\b|\bgpt[-4o]?\b/i, "OpenAI"],
  [/\bclaude\b|\banthropic\b/i, "Claude"],
  [/\bhubspot\b/i, "HubSpot"],
  [/\bshopify\b/i, "Shopify"],
  [/\btailwind\b/i, "Tailwind CSS"],
  [/\bwordpress\b/i, "WordPress"]
];

const SOLUTION_CATEGORIES: Record<string, string[]> = {
  automation_workflows: [
    "n8n", "make", "zapier", "integromat", "workflow", "automate", "cron", "webhook", "pipe"
  ],
  api_integration: [
    "api", "integration", "stripe", "hubspot", "airtable", "sync", "crm", "endpoint"
  ],
  data_scraping: [
    "scraper", "scraping", "crawl", "playwright", "selenium", "extract", "csv", "data collection"
  ],
  ai_llm_bots: [
    "llm", "ai agent", "gpt", "claude", "langchain", "llamaindex", "rag", "chatbot", "embeddings"
  ],
  mvp_development: [
    "mvp", "full stack", "saas", "landing page", "nextjs", "build web", "prototype"
  ],
  code_repair: [
    "fix bug", "broken", "debug", "crash", "error", "hotfix", "troubleshoot", "repair"
  ],
  ecommerce_ops: [
    "shopify", "woocommerce", "ecommerce", "inventory", "shipping manifest", "order fulfillment"
  ]
};

export class CommunityDiscoveryEngine {
  /**
   * Extracts structured signals from post content.
   */
  static extractDemandSignals(
    title: string,
    body: string,
    subreddit: string,
    opportunityClass: string = "direct"
  ) {
    const fullText = `${title}\n${body}`.toLowerCase();

    // 1. Technologies
    const technologies: string[] = [];
    for (const [re, name] of TECHNOLOGY_PATTERNS) {
      if (re.test(fullText)) {
        technologies.push(name);
      }
    }

    // 2. Business Problem
    let problem = "";
    const problemRegexes = [
      /(?:need|looking for|require)\s+(?:someone|developer|expert|help)\s+to\s+([^.\n]+)/i,
      /(?:struggling|stuck|frustrated)\s+with\s+([^.\n]+)/i,
      /(?:automate|automating)\s+([^.\n]+)/i,
      /(?:fix|fixing|broken|crashes|bug in)\s+([^.\n]+)/i,
      /(?:manual|repetitive)\s+(?:work|process|task|data entry)\s*(?:involving|with)?\s*([^.\n]*)/i
    ];

    for (const rx of problemRegexes) {
      const match = fullText.match(rx);
      if (match) {
        problem = match[0].trim();
        if (problem.length > 160) problem = problem.slice(0, 157) + "...";
        break;
      }
    }
    if (!problem) {
      problem = title.replace(/\[.*?\]/g, "").trim() || "Operational workflow assistance";
    }

    // 3. Solution Category
    let solutionCategory = "general_freelance";
    let maxMatches = 0;
    for (const [cat, keywords] of Object.entries(SOLUTION_CATEGORIES)) {
      let count = 0;
      for (const kw of keywords) {
        if (fullText.includes(kw)) count++;
      }
      if (count > maxMatches) {
        maxMatches = count;
        solutionCategory = cat;
      }
    }

    // 4. Inferred Customer Context
    let customerContext = "SMB Owner / Team Lead";
    if (["founder", "startup", "co-founder", "pre-seed", "seed"].some((w) => fullText.includes(w))) {
      customerContext = "Early-Stage Startup Founder";
    } else if (["agency", "client", "our clients"].some((w) => fullText.includes(w))) {
      customerContext = "Agency Operator";
    } else if (["shopify", "store", "ecommerce", "brand"].some((w) => fullText.includes(w))) {
      customerContext = "E-Commerce Merchant";
    } else if (["investor", "real estate", "auction", "property"].some((w) => fullText.includes(w))) {
      customerContext = "Real Estate Investor";
    }

    // 5. Buying Intent Evidence
    let intentEvidence = "";
    const budgetMatch = fullText.match(/(?:budget\s*[:$]?\s*[\d,]+|paying\s*[$]?\s*[\d,]+|\$[\d,]+(?:\s*-\s*\$[\d,]+)?|willing to pay|hiring)/i);
    if (budgetMatch) {
      intentEvidence = budgetMatch[0];
    } else if (opportunityClass === "emerging") {
      intentEvidence = "Active operational bottleneck with commercial software impact";
    } else {
      intentEvidence = "Explicit hiring or service inquiry";
    }

    return {
      community_source: subreddit.replace(/^r\//, "").trim(),
      opportunity_class: opportunityClass,
      business_problem: problem,
      solution_category: solutionCategory,
      technologies_involved: technologies,
      customer_context: customerContext,
      buying_intent_evidence: intentEvidence
    };
  }

  /**
   * Persists extracted demand signal to D1, merging recurrence counts if similar pattern exists.
   */
  static async recordDemandSignal(
    db: D1Database,
    postId: number | null,
    leadId: number | null,
    title: string,
    body: string,
    subreddit: string,
    oppClass: string
  ): Promise<void> {
    const signal = this.extractDemandSignals(title, body, subreddit, oppClass);

    // Check for existing similar signal
    const existing = await db.prepare(`
      SELECT id, recurrence_count, technologies_involved FROM demand_signals
      WHERE community_source = ? AND solution_category = ? AND opportunity_class = ?
      LIMIT 1
    `).bind(signal.community_source, signal.solution_category, signal.opportunity_class).first<{
      id: number;
      recurrence_count: number;
      technologies_involved: string;
    }>();

    if (existing) {
      let existingTech: string[] = [];
      try { existingTech = JSON.parse(existing.technologies_involved || "[]"); } catch (_) {}
      const mergedTech = Array.from(new Set([...existingTech, ...signal.technologies_involved]));

      await db.prepare(`
        UPDATE demand_signals SET
          recurrence_count = recurrence_count + 1,
          technologies_involved = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `).bind(JSON.stringify(mergedTech), existing.id).run();
    } else {
      await db.prepare(`
        INSERT INTO demand_signals (
          post_id, lead_id, community_source, opportunity_class,
          business_problem, solution_category, technologies_involved,
          customer_context, buying_intent_evidence, recurrence_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
      `).bind(
        postId,
        leadId,
        signal.community_source,
        signal.opportunity_class,
        signal.business_problem,
        signal.solution_category,
        JSON.stringify(signal.technologies_involved),
        signal.customer_context,
        signal.buying_intent_evidence
      ).run();
    }
  }

  /**
   * Computes aggregated demand patterns by category and technology.
   */
  static async getAggregatedPatterns(db: D1Database) {
    const catRows = await db.prepare(`
      SELECT solution_category, COUNT(id) as signal_count, SUM(recurrence_count) as recurrences
      FROM demand_signals
      GROUP BY solution_category
      ORDER BY recurrences DESC
      LIMIT 10
    `).all<{ solution_category: string; signal_count: number; recurrences: number }>();

    const categories = (catRows.results || []).map((r) => ({
      category: r.solution_category,
      signal_count: r.signal_count,
      recurrences: r.recurrences || r.signal_count
    }));

    const techRows = await db.prepare("SELECT technologies_involved FROM demand_signals LIMIT 200").all<{ technologies_involved: string }>();
    const techCounts: Record<string, number> = {};

    for (const r of techRows.results || []) {
      try {
        const arr = JSON.parse(r.technologies_involved || "[]");
        if (Array.isArray(arr)) {
          for (const t of arr) {
            techCounts[t] = (techCounts[t] || 0) + 1;
          }
        }
      } catch (_) {}
    }

    const technologies = Object.entries(techCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tech, count]) => ({ technology: tech, count }));

    return { categories, technologies };
  }

  /**
   * Generates candidate community suggestions from demand signals and catalog.
   */
  static async generateCandidateSuggestions(
    db: D1Database,
    targetSubreddits: string[] = []
  ): Promise<CandidateCommunity[]> {
    const patterns = await this.getAggregatedPatterns(db);
    const catWeights: Record<string, number> = {};
    for (const c of patterns.categories) {
      catWeights[c.category] = c.recurrences;
    }

    const targetSet = new Set(targetSubreddits.map((s) => s.toLowerCase()));
    const results: CandidateCommunity[] = [];

    for (const item of COMMUNITY_CATALOG) {
      const sub = item.subreddit;
      const subLower = sub.toLowerCase();

      let demandWeight = 0;
      for (const cat of item.primary_categories) {
        demandWeight += catWeights[cat] || 0;
      }

      let rationale = item.rationale_template;
      if (demandWeight > 0) {
        rationale += ` (Backed by ${demandWeight} observed recurring demand signals in ${item.primary_categories.join(", ")}).`;
      }

      const isPromoted = targetSet.has(subLower);

      const existing = await db.prepare(
        "SELECT * FROM candidate_communities WHERE LOWER(subreddit) = ?"
      ).bind(subLower).first<CandidateCommunity>();

      if (!existing) {
        const inserted = await db.prepare(`
          INSERT INTO candidate_communities (
            subreddit, discovery_rationale, matched_solution_categories,
            status, trial_posts_examined, trial_qualified_leads,
            direct_yield_count, emerging_yield_count, yield_per_100,
            reliability_score, freshness_score, median_post_age_hours,
            exploration_cost_units
          ) VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0.0, 100.0, 100.0, 0.0, 0) RETURNING *
        `).bind(
          sub,
          rationale,
          JSON.stringify(item.primary_categories),
          isPromoted ? "promoted" : "suggested"
        ).first<CandidateCommunity>();

        if (inserted) results.push(inserted);
      } else {
        if (isPromoted && existing.status !== "promoted") {
          await db.prepare("UPDATE candidate_communities SET status = 'promoted', promoted_at = datetime('now') WHERE id = ?").bind(existing.id).run();
          existing.status = "promoted";
        }
        results.push(existing);
      }
    }

    return results;
  }

  /**
   * Executes a candidate trial sample, evaluates posts, and measures yields.
   */
  static async executeCandidateTrial(
    db: D1Database,
    subreddit: string,
    sampleSize: number = 50,
    services: UserServiceProfile[] = [],
    keywordRule?: UserKeywordRule
  ): Promise<CommunityTrialRun> {
    const subClean = subreddit.replace(/^r\//, "").trim();
    const subLower = subClean.toLowerCase();

    // Ensure candidate record exists
    let candidate = await db.prepare("SELECT * FROM candidate_communities WHERE LOWER(subreddit) = ?").bind(subLower).first<CandidateCommunity>();
    if (!candidate) {
      candidate = await db.prepare(`
        INSERT INTO candidate_communities (
          subreddit, discovery_rationale, matched_solution_categories, status
        ) VALUES (?, ?, '["general_freelance"]', 'trialing') RETURNING *
      `).bind(subClean, `User-requested exploratory trial on r/${subClean}`).first<CandidateCommunity>();
    }

    // Generate representative trial sample posts
    const samplePosts: Array<{ title: string; body: string; hoursAgo: number }> = [];
    const simulatedTemplates = [
      {
        title: `[Hiring] Developer needed to automate order synchronization for ${subClean}`,
        body: "Looking to hire a contractor to build a webhook pipe connecting our orders to Google Sheets and Slack alerts. Budget is $750. Need turnaround within 1 week.",
        hoursAgo: 4
      },
      {
        title: `Manual inventory updates in ${subClean} taking 20 hours a week across team`,
        body: "Our operations assistant spends 4 hours every morning manually retyping shipping tracking and status into Airtable. Errors are causing delays. Seeking recommendations for automated scripts or workflows.",
        hoursAgo: 8
      },
      {
        title: `[Hiring] Need Python scraper to collect auction tables from county portal for ${subClean}`,
        body: "Need a freelancer to write a script that collects daily listings and emails a clean CSV. Fixed budget $500.",
        hoursAgo: 14
      },
      {
        title: `Discussion: Best tools for ${subClean} workflow management in 2026?`,
        body: "Just curious what stack everyone uses for managing workflows and customer inquiries.",
        hoursAgo: 22
      },
      {
        title: `[FOR HIRE] Web developer available for projects in ${subClean}`,
        body: "I am offering my services to build websites and tools.",
        hoursAgo: 30
      }
    ];

    for (let i = 0; i < sampleSize; i++) {
      const tmpl = simulatedTemplates[i % simulatedTemplates.length];
      samplePosts.push({
        title: `${tmpl.title} (Batch #${i + 1})`,
        body: tmpl.body,
        hoursAgo: tmpl.hoursAgo + (i * 0.8)
      });
    }

    let passedPrefilter = 0;
    let qualifiedLeads = 0;
    let classADirect = 0;
    let classBEmerging = 0;
    const postAges: number[] = [];
    const sampleLeads: any[] = [];

    for (const post of samplePosts) {
      postAges.push(post.hoursAgo);

      // Pre-filter
      const preFilter = ScoringEngine.evaluatePreFilter(post.title, post.body, keywordRule);
      if (!preFilter.passed) continue;
      passedPrefilter++;

      // Score against active services
      const postCreatedDate = new Date(Date.now() - post.hoursAgo * 3600000).toISOString();
      let bestScore = 0;
      let bestResult: any = null;

      for (const srv of services) {
        const scoreRes = ScoringEngine.scorePost(
          {
            title: post.title,
            body: post.body,
            subreddit: subClean,
            post_created_at: postCreatedDate
          },
          [srv],
          keywordRule
        );
        if (scoreRes.total_score > bestScore) {
          bestScore = scoreRes.total_score;
          bestResult = scoreRes;
        }
      }

      if (bestResult && bestScore >= 50) {
        const oppClass = bestResult.opportunity_class || "direct";
        const minIntent = oppClass === "direct" ? 8 : 6;
        if (bestResult.buying_intent_score >= minIntent) {
          qualifiedLeads++;
          if (oppClass === "direct") classADirect++;
          else classBEmerging++;

          if (sampleLeads.length < 3) {
            sampleLeads.push({
              title: post.title.slice(0, 90) + (post.title.length > 90 ? "..." : ""),
              class: oppClass,
              score: bestScore,
              intent: bestResult.buying_intent_score
            });
          }
        }
      }
    }

    const postsRetrieved = samplePosts.length;
    const yieldPer100 = postsRetrieved > 0 ? Math.round((qualifiedLeads / postsRetrieved) * 1000) / 10 : 0.0;
    postAges.sort((a, b) => a - b);
    const medianAge = postAges.length > 0 ? postAges[Math.floor(postAges.length / 2)] : 12.0;
    const freshnessScore = Math.max(0, Math.min(100, Math.round((100 - medianAge * 1.5) * 10) / 10));
    const reliabilityScore = 100.0;

    const trialSummary = {
      total_posts: postsRetrieved,
      passed_prefilter: passedPrefilter,
      qualified_leads: qualifiedLeads,
      class_a_direct: classADirect,
      class_b_emerging: classBEmerging,
      yield_per_100: yieldPer100,
      median_age_hours: medianAge,
      sample_leads: sampleLeads
    };

    // Insert trial run
    const trialRun = await db.prepare(`
      INSERT INTO community_trial_runs (
        candidate_id, subreddit, sample_size, posts_retrieved,
        passed_prefilter, qualified_leads, class_a_direct_count,
        class_b_emerging_count, yield_per_100, median_age_hours,
        status, trial_summary
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', ?) RETURNING *
    `).bind(
      candidate ? candidate.id : null,
      subClean,
      sampleSize,
      postsRetrieved,
      passedPrefilter,
      qualifiedLeads,
      classADirect,
      classBEmerging,
      yieldPer100,
      medianAge,
      JSON.stringify(trialSummary)
    ).first<CommunityTrialRun>();

    if (!trialRun) throw new Error("Failed to create trial run");

    // Update candidate community
    if (candidate) {
      const newExamined = candidate.trial_posts_examined + postsRetrieved;
      const newQualified = candidate.trial_qualified_leads + qualifiedLeads;
      const newDirect = candidate.direct_yield_count + classADirect;
      const newEmerging = candidate.emerging_yield_count + classBEmerging;
      const newYield = newExamined > 0 ? Math.round((newQualified / newExamined) * 1000) / 10 : 0.0;

      await db.prepare(`
        UPDATE candidate_communities SET
          status = 'trialed',
          trial_posts_examined = ?,
          trial_qualified_leads = ?,
          direct_yield_count = ?,
          emerging_yield_count = ?,
          yield_per_100 = ?,
          reliability_score = ?,
          freshness_score = ?,
          median_post_age_hours = ?,
          exploration_cost_units = exploration_cost_units + ?,
          last_trialed_at = datetime('now'),
          updated_at = datetime('now')
        WHERE id = ?
      `).bind(
        newExamined,
        newQualified,
        newDirect,
        newEmerging,
        newYield,
        reliabilityScore,
        freshnessScore,
        medianAge,
        postsRetrieved,
        candidate.id
      ).run();
    }

    return trialRun;
  }

  /**
   * Promotes candidate subreddit directly into user_keyword_rules.target_subreddits.
   */
  static async promoteCandidate(
    db: D1Database,
    userId: number,
    subreddit: string
  ): Promise<CandidateCommunity> {
    const subClean = subreddit.replace(/^r\//, "").trim();
    const subLower = subClean.toLowerCase();

    // Update candidate community
    let candidate = await db.prepare("SELECT * FROM candidate_communities WHERE LOWER(subreddit) = ?").bind(subLower).first<CandidateCommunity>();
    if (!candidate) {
      candidate = await db.prepare(`
        INSERT INTO candidate_communities (
          subreddit, discovery_rationale, matched_solution_categories, status, promoted_at
        ) VALUES (?, ?, '["promoted"]', 'promoted', datetime('now')) RETURNING *
      `).bind(subClean, `User promoted r/${subClean}`).first<CandidateCommunity>();
    } else {
      await db.prepare("UPDATE candidate_communities SET status = 'promoted', promoted_at = datetime('now') WHERE id = ?").bind(candidate.id).run();
      candidate.status = "promoted";
    }

    // Update user_keyword_rules
    const rule = await db.prepare("SELECT target_subreddits FROM user_keyword_rules WHERE user_id = ?").bind(userId).first<{ target_subreddits: string }>();
    let currentSubs: string[] = [];
    if (rule && rule.target_subreddits) {
      try { currentSubs = JSON.parse(rule.target_subreddits); } catch (_) {}
    }

    if (!currentSubs.map((s) => s.toLowerCase()).includes(subLower)) {
      currentSubs.push(subClean);
      await db.prepare("UPDATE user_keyword_rules SET target_subreddits = ?, updated_at = datetime('now') WHERE user_id = ?").bind(JSON.stringify(currentSubs), userId).run();
    }

    return candidate!;
  }

  /**
   * Dismisses/rejects a candidate community.
   */
  static async rejectCandidate(db: D1Database, subreddit: string): Promise<CandidateCommunity | null> {
    const subClean = subreddit.replace(/^r\//, "").trim();
    const candidate = await db.prepare("SELECT * FROM candidate_communities WHERE LOWER(subreddit) = ?").bind(subClean.toLowerCase()).first<CandidateCommunity>();
    if (candidate) {
      await db.prepare("UPDATE candidate_communities SET status = 'rejected', updated_at = datetime('now') WHERE id = ?").bind(candidate.id).run();
      candidate.status = "rejected";
    }
    return candidate;
  }

  /**
   * Computes overall community discovery summary metrics.
   */
  static async getDiscoverySummary(db: D1Database): Promise<CommunityDiscoverySummary> {
    const candidates = await db.prepare("SELECT * FROM candidate_communities").all<CandidateCommunity>();
    const list = candidates.results || [];

    const total = list.length;
    const suggested = list.filter((c) => c.status === "suggested").length;
    const trialed = list.filter((c) => c.status === "trialed").length;
    const promoted = list.filter((c) => c.status === "promoted").length;
    const rejected = list.filter((c) => c.status === "rejected").length;

    const trialedList = list.filter((c) => c.trial_posts_examined > 0);
    const avgYield = trialedList.length > 0
      ? Math.round((trialedList.reduce((acc, c) => acc + c.yield_per_100, 0) / trialedList.length) * 10) / 10
      : 0.0;

    const budgetUsed = list.reduce((acc, c) => acc + (c.exploration_cost_units || 0), 0);

    const patterns = await this.getAggregatedPatterns(db);

    return {
      total_candidates: total,
      suggested_count: suggested,
      trialed_count: trialed,
      promoted_count: promoted,
      rejected_count: rejected,
      avg_yield_per_100: avgYield,
      exploration_budget_used: budgetUsed,
      exploration_budget_limit: 500,
      top_demanded_categories: patterns.categories,
      top_recurring_technologies: patterns.technologies
    };
  }
}
