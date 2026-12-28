import { UserServiceProfile, UserKeywordRule } from "./types";
import { RulesLoader } from "./rules_loader";
import { LeadIntelligenceEngine } from "./lead_intelligence";

// Load shared versioned scoring rules from shared/scoring_rules.json via RulesLoader
const BUYING_INTENT_PATTERNS = RulesLoader.getBuyingIntentPatterns();
const DISQUALIFYING_PATTERNS = RulesLoader.getDisqualifyingPatterns();
const DOMAIN_CAPABILITY_STEMS = RulesLoader.getDomainCapabilityStems();
const POSITIVE_PAYMENT_PATTERNS = RulesLoader.getPositivePaymentPatterns();
const BUDGET_PATTERNS = POSITIVE_PAYMENT_PATTERNS;
const EMERGING_OPPORTUNITY_PATTERNS = RulesLoader.getEmergingOpportunityPatterns();
const COMMERCIAL_CONTEXT_PATTERNS = RulesLoader.getCommercialContextPatterns();
const NEGATIVE_PAYMENT_PATTERNS = RulesLoader.getNegativePaymentPatterns();
const DEADLINE_PATTERNS = RulesLoader.getDeadlinePatterns();
const SHARED_THRESHOLDS = RulesLoader.getThresholds();
const SHARED_WEIGHTS = RulesLoader.getScoringWeights();
const SHARED_PERSONALIZATION = RulesLoader.getPersonalizationModifiers();

// Project, Engagement, and Remote Preferences patterns (Phase 3 Opportunity Profile)
const PROJECT_TYPE_PATTERNS: Record<string, RegExp> = {
  mvp: /\b(?:mvp|minimum viable product|prototype|proof of concept|v1 launch)\b/i,
  automation_script: /\b(?:automation|script|scraped?|scraping|sync|crawler|bot|cron)\b/i,
  api_integration: /\b(?:api|webhook|integrate|integration|endpoints?|rest api|graphql)\b/i,
  bug_fix: /\b(?:bug|fix|issue|broken|debug|patch|error|crashing)\b/i,
  fullstack_app: /\b(?:full[- ]?stack|web app|saas application|frontend and backend|dashboard)\b/i,
  wordpress: /\b(?:wordpress|elementor|woocommerce|wp-admin|wp plugin)\b/i,
  crypto: /\b(?:crypto|web3|blockchain|solana|ethereum|nft|token|smart contract)\b/i,
  mobile_native: /\b(?:ios app|android app|swift|kotlin|react native|flutter)\b/i,
  seo_marketing: /\b(?:seo|content writing|copywriting|backlinks|marketing campaign)\b/i
};

const ENGAGEMENT_TYPE_PATTERNS: Record<string, RegExp> = {
  fixed_price: /\b(?:fixed[- ]?price|flat fee|milestone|per project|\$\s*\d+\s*(?:total|flat|fixed))\b/i,
  hourly_contract: /\b(?:hourly|\/hr|\/hour|per hour|rate per hour)\b/i,
  monthly_retainer: /\b(?:monthly retainer|monthly basis|ongoing retainer|per month|\/mo)\b/i
};

const ONSITE_PATTERNS = /\b(?:on[- ]?site|in[- ]?person|hybrid role|must be (?:located|local) in|local to|relocate|in office)\b/i;
const REMOTE_PATTERNS = /\b(?:remote|anywhere|work from home|wfh|worldwide|distributed|timezone friendly)\b/i;

function parseJsonArray(val: string | string[] | null | undefined): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  try {
    const parsed = JSON.parse(val);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export interface JevDecision {
  is_hiring_client: number;
  is_disqualified: number;
  disqualification_reason: string | null;
  subreddit_suitability: "direct_hiring_market" | "business_problem_signal" | "discussion_or_tutorial" | "spam_or_noise";
  buying_intent_score: number;
  urgency: "immediate" | "standard" | "exploratory";
  confidence: number;
  key_phrases: string[];
}

export interface ScoreResult {
  total_score: number;
  priority: "high" | "medium" | "low";
  opportunity_class: "direct" | "emerging";
  opportunity_rationale: string;
  budget_status: "explicit" | "unstated" | "unpaid";
  deadline_status: "explicit" | "unstated";
  buying_intent_score: number;
  service_match_score: number;
  recency_score: number;
  specificity_score: number;
  payment_evidence_score: number;
  feasibility_score: number;
  matched_service_id: number | null;
  explanation: {
    total_score?: number;
    priority?: string;
    opportunity_class: "direct" | "emerging";
    opportunity_rationale: string;
    budget_status: "explicit" | "unstated" | "unpaid";
    deadline_status: "explicit" | "unstated";
    factors: string[];
    evidence_dimensions: {
      positive: string[];
      negative: string[];
      unknown: string[];
    };
    evidence_quotes: string[];
    priority_band: string;
    jev_decision?: JevDecision | null;
  };
}

export class ScoringEngine {
  /**
   * Fast heuristic pre-filter. Returns [isEligible, reasonIfDisqualified, reasonCode].
   */
  static evaluatePreFilter(
    title: string,
    body: string,
    rule?: UserKeywordRule | null,
    subreddit?: string,
    flair?: string | null
  ): [boolean, string | null, string | null] {
    // 0. Check post flair if available
    if (flair) {
      const cleanFlair = flair.toLowerCase();
      if (/(?:showcase|discussion|feedback|opinion|question|article|blog|guide|tutorial|meme|rant|for\s*hire|offer)/i.test(cleanFlair)) {
        return [false, `Disqualified post flair: '${flair}'`, "flair_disqualified"];
      }
    }

    const cleanTitle = (title || "").trim();
    const cleanBody = (body || "").trim();
    if (!cleanTitle && !cleanBody) {
      return [false, "Empty or malformed post content", "empty_content"];
    }

    const fullText = `${cleanTitle} \n ${cleanBody}`.toLowerCase();
    const hasExplicitHiring = /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i.test(cleanTitle) ||
      /\b(?:looking to hire|need to hire|actively hiring|paying \$?\d+|paid gig|bounty)\b/i.test(cleanTitle);

    // 1. Fast regex disqualification
    for (const item of DISQUALIFYING_PATTERNS) {
      if (item.regex.test(fullText)) {
        if (hasExplicitHiring) {
          const isAlwaysDisqualified = item.reason_code === "full_time_employment" ||
            item.reason_code === "homework_or_academic" ||
            item.reason_code === "unpaid_or_free_work" ||
            item.reason_code === "unrelated_freelance_niche" ||
            item.reason_code === "non_technical";
          const isContractorAd = /\b(?:\[for hire\]|for hire|hire me|offering my services|available for hire|open to work|my portfolio)\b/i.test(fullText);
          if (!isAlwaysDisqualified && !isContractorAd) {
            if (item.reason_code === "self_promotion" || item.reason_code === "discussion_without_clear_opportunity") {
              continue;
            }
          }
        }
        return [false, item.reason, item.reason_code];
      }
    }

    // 2. Non-hiring subreddit gate (Re-evaluated for Phase 2)
    // In discussion subreddits, permit either explicit hiring intent OR strong emerging business problem signals
    if (subreddit) {
      const subClean = subreddit.toLowerCase().replace(/^r\//, "").trim();
      const discussionSubreddits = ["saas", "chatgptcoding", "webdev", "reactjs", "entrepreneur", "technology", "programming"];
      if (discussionSubreddits.includes(subClean)) {
        const hasHiringTag = /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i.test(title);
        const hasDirectHiringLanguage = /\b(?:we are hiring|i am hiring|looking to hire|need to hire|actively hiring|paying \$?\d+|bounty|paid gig)\b/i.test(fullText);
        const hasEmergingProblem = EMERGING_OPPORTUNITY_PATTERNS.some((pat) => pat.regex.test(fullText));
        if (!hasHiringTag && !hasDirectHiringLanguage && !hasEmergingProblem) {
          return [false, `Subreddit r/${subClean} is a discussion forum; post lacks hiring intent or business problem signals`, "discussion_without_clear_opportunity"];
        }
      }
    }

    if (rule && rule.negative_keywords) {
      try {
        const negatives: string[] = JSON.parse(rule.negative_keywords);
        for (const kw of negatives) {
          const cleanKw = kw.trim().toLowerCase();
          if (cleanKw && fullText.includes(cleanKw)) {
            return [false, `Matched negative keyword: '${cleanKw}'`, "negative_keyword_matched"];
          }
        }
      } catch {}
    }

    if (rule && rule.required_keywords) {
      try {
        const required: string[] = JSON.parse(rule.required_keywords);
        for (const kw of required) {
          const cleanKw = kw.trim().toLowerCase();
          if (cleanKw && !fullText.includes(cleanKw)) {
            return [false, `Missing required keyword: '${cleanKw}'`, "missing_required_keyword"];
          }
        }
      } catch {}
    }

    return [true, null, null];
  }


  /**
   * TypeSafe Jev Decision Model Evaluation.
   */
  static async evaluateWithJev(
    title: string,
    body: string,
    subreddit: string,
    typesafeApiKey?: string,
    typesafeBaseUrl: string = "https://api.typesafe.ai/v1"
  ): Promise<{ eligible: boolean; reason: string | null; decision: JevDecision; error?: string | null }> {
    const fullText = `${title} ${body}`.toLowerCase();
    let apiError: string | null = null;

    // Check if live TypeSafe API key is configured
    if (typesafeApiKey && typesafeApiKey.trim()) {
      try {
        const resp = await fetch(`${typesafeBaseUrl}/systemone`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${typesafeApiKey.trim()}`
          },
          body: JSON.stringify({
            model: "jev-latest",
            state: {
              title: title.slice(0, 500),
              body: (body || "").slice(0, 2000),
              subreddit
            },
            questions: {
              is_hiring_client: {
                type: "noul",
                instructions: "Is the author an individual or business seeking to hire, contract, or pay for freelance development, automation, or technical help?"
              },
              is_disqualified: {
                type: "noul",
                instructions: "Is this post self-promotional (e.g. [FOR HIRE]), student homework, or unpaid?"
              }
            }
          })
        });

        if (resp.ok) {
          const data: any = await resp.json();
          const results = data?.results || {};
          const isHiringVal = results?.is_hiring_client?.value === true;
          const isHiringProb = typeof results?.is_hiring_client?.probability === "number"
            ? results.is_hiring_client.probability
            : (isHiringVal ? 0.85 : 0.05);
          const isDisqualVal = results?.is_disqualified?.value === true;
          const isDisqualProb = typeof results?.is_disqualified?.probability === "number"
            ? results.is_disqualified.probability
            : (isDisqualVal ? 0.95 : 0.05);

          const decision: JevDecision = {
            is_hiring_client: isHiringProb,
            is_disqualified: isDisqualProb,
            disqualification_reason: results?.is_disqualified?.reason || null,
            subreddit_suitability: results?.subreddit_suitability?.value || "direct_hiring_market",
            buying_intent_score: results?.buying_intent_score?.value ?? (isHiringVal ? 75 : 10),
            urgency: results?.urgency?.value || "standard",
            confidence: results?.is_hiring_client?.confidence ?? 0.9,
            key_phrases: []
          };

          if (isDisqualVal || decision.is_disqualified > 0.65) {
            return { eligible: false, reason: decision.disqualification_reason || "Disqualified by TypeSafe Jev", decision, error: null };
          }
          if (!isHiringVal || decision.is_hiring_client < 0.60) {
            return { eligible: false, reason: "Low hiring intent probability from TypeSafe Jev", decision, error: null };
          }
          return { eligible: true, reason: null, decision, error: null };
        } else {
          const errText = await resp.text();
          apiError = `TypeSafe Jev HTTP ${resp.status}: ${errText.slice(0, 100)}`;
          console.warn(apiError);
        }
      } catch (err: any) {
        apiError = `TypeSafe Jev network error: ${err.message || String(err)}`;
        console.warn("TypeSafe live API request failed, using calibrated simulation:", err);
      }
    }

    // Calibrated deterministic simulation matching Jev schema
    const isAd = DISQUALIFYING_PATTERNS.some(p => p.regex.test(fullText));
    const isHiring = BUYING_INTENT_PATTERNS.some(p => p.regex.test(fullText));
    const hasBudget = BUDGET_PATTERNS.some(p => p.test(fullText));

    const hiringClientProb = isAd ? 0.05 : isHiring ? 0.92 : 0.10;
    const disqualifiedProb = isAd ? 0.95 : isHiring ? 0.05 : 0.85;

    let subSuitability: JevDecision["subreddit_suitability"] = "discussion_or_tutorial";
    const directSubs = ["forhire", "freelance_forhire", "freelance", "jobbit", "dondirtcheap"];
    const businessSubs = ["smallbusiness", "startups", "entrepreneur", "saas"];
    if (directSubs.includes(subreddit.toLowerCase())) {
      subSuitability = "direct_hiring_market";
    } else if (businessSubs.includes(subreddit.toLowerCase())) {
      subSuitability = "business_problem_signal";
    }

    let intentScore = isHiring ? 40 : 10;
    if (isHiring) intentScore += 35;
    if (hasBudget) intentScore += 20;

    const decision: JevDecision = {
      is_hiring_client: hiringClientProb,
      is_disqualified: disqualifiedProb,
      disqualification_reason: isAd ? "Ad or self-promotional content" : !isHiring ? "No commercial hiring intent or buying signals detected" : null,
      subreddit_suitability: subSuitability,
      buying_intent_score: Math.min(100, intentScore),
      urgency: fullText.includes("urgent") || fullText.includes("asap") || fullText.includes("today") ? "immediate" : "standard",
      confidence: 0.88,
      key_phrases: title.split(/\s+/).slice(0, 5)
    };

    if (decision.is_disqualified > 0.65) {
      return { eligible: false, reason: decision.disqualification_reason, decision, error: apiError };
    }
    if (decision.is_hiring_client < 0.35) {
      return { eligible: false, reason: "Insufficient client hiring intent", decision, error: apiError };
    }

    return { eligible: true, reason: null, decision, error: apiError };
  }

  /**
   * Explainable 6-Signal Multi-Factor Scoring (0 - 100) mirroring Python backend.
   */
  static scorePost(
    post: { title: string; body: string | null; subreddit: string; post_created_at: string },
    services: UserServiceProfile[],
    jevDecision?: JevDecision | null
  ): ScoreResult {
    const fullText = `${post.title || ""} \n ${post.body || ""}`.toLowerCase();
    const factors: string[] = [];
    const evidenceQuotes: string[] = [];
    const evidenceDimensions: { positive: string[]; negative: string[]; unknown: string[] } = {
      positive: [],
      negative: [],
      unknown: []
    };

    // 1. Dual Opportunity Class Analysis (Direct Class A vs Emerging Class B)
    let directIntentScore = 0;
    const directIntentQuotes: string[] = [];
    for (const pat of BUYING_INTENT_PATTERNS) {
      const match = fullText.match(pat.regex);
      if (match) {
        directIntentScore += pat.weight;
        directIntentQuotes.push(`Direct hiring signal: '${match[0]}' (${pat.reason})`);
      }
    }

    let emergingIntentScore = 0;
    const emergingIntentQuotes: string[] = [];
    for (const pat of EMERGING_OPPORTUNITY_PATTERNS) {
      const match = fullText.match(pat.regex);
      if (match) {
        emergingIntentScore += pat.weight;
        emergingIntentQuotes.push(`Emerging problem: '${match[0]}' (${pat.reason})`);
      }
    }

    const hasCommercialContext = COMMERCIAL_CONTEXT_PATTERNS.some((pat) => pat.test(fullText));
    if (hasCommercialContext) {
      emergingIntentScore += 4;
      evidenceDimensions.positive.push("Commercial/business operational context identified");
    }

    let opportunityClass: "direct" | "emerging" = "direct";
    let opportunityRationale = "";
    let buyingIntentScore = 0;

    const hasHiringTag = /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i.test(post.title);
    if (directIntentScore >= 8 || hasHiringTag) {
      opportunityClass = "direct";
      opportunityRationale = "Direct client hiring opportunity with explicit contract signals (Class A)";
      buyingIntentScore = Math.min(30, Math.max(0, directIntentScore));
      evidenceQuotes.push(...directIntentQuotes);
      evidenceDimensions.positive.push(...directIntentQuotes);
    } else if (emergingIntentScore >= 6 || (hasCommercialContext && emergingIntentScore >= 4)) {
      opportunityClass = "emerging";
      opportunityRationale = "Business process bottleneck or workflow automation hypothesis (Class B)";
      buyingIntentScore = Math.min(25, Math.max(8, emergingIntentScore + directIntentScore));
      evidenceQuotes.push(...emergingIntentQuotes);
      evidenceDimensions.positive.push(...emergingIntentQuotes);
      evidenceDimensions.unknown.push("Author has not explicitly stated ready-to-hire status (exploratory hypothesis)");
    } else {
      opportunityClass = "direct";
      opportunityRationale = "Potential freelance lead; hiring intent is exploratory or unconfirmed";
      buyingIntentScore = Math.min(30, Math.max(0, directIntentScore));
      if (directIntentQuotes.length > 0) {
        evidenceQuotes.push(...directIntentQuotes);
        evidenceDimensions.positive.push(...directIntentQuotes);
      }
      evidenceDimensions.unknown.push("Commercial buying intent is ambiguous");
    }

    // 2. Service Match Score (Max 25)
    let bestServiceMatch = 0;
    let matchedServiceId: number | null = null;
    let bestServiceName = "";

    for (const service of services) {
      if (!service.is_active) continue;
      let serviceScore = 0;
      const matchedTerms: string[] = [];

      if (fullText.includes(service.service_name.toLowerCase()) || fullText.includes(service.category.toLowerCase())) {
        serviceScore += 8;
        matchedTerms.push(service.service_name);
      }

      let keywords: string[] = [];
      try {
        keywords = JSON.parse(service.keywords || "[]");
      } catch {}

      for (const kw of keywords) {
        const cleanKw = kw.toLowerCase().trim();
        if (cleanKw && fullText.includes(cleanKw)) {
          serviceScore += 4;
          matchedTerms.push(cleanKw);
        }
      }

      let technologies: string[] = [];
      try {
        technologies = JSON.parse(service.technologies || "[]");
      } catch {}

      for (const tech of technologies) {
        const cleanTech = tech.toLowerCase().trim();
        if (!cleanTech) continue;
        const techPattern = cleanTech === "make"
          ? "\\b(?:make\\.com|integromat)\\b"
          : cleanTech === "node"
          ? "\\b(?:node\\.js|nodejs)\\b"
          : cleanTech === "next"
          ? "\\b(?:next\\.js|nextjs)\\b"
          : `\\b${cleanTech}\\b`;
        const techRegex = new RegExp(techPattern, "i");
        if (techRegex.test(fullText)) {
          serviceScore += 3;
          matchedTerms.push(cleanTech);
        }
      }

      // Semantic domain capability matching based on service specialization
      const svcLower = `${service.service_name} ${service.category}`.toLowerCase();
      let domainKey = "";
      if (svcLower.includes("python") || svcLower.includes("script") || svcLower.includes("scrape")) {
        domainKey = "python";
      } else if (svcLower.includes("automation") || svcLower.includes("n8n") || svcLower.includes("zapier")) {
        domainKey = "automation";
      } else if (svcLower.includes("ai") || svcLower.includes("agent") || svcLower.includes("llm")) {
        domainKey = "ai";
      } else if (svcLower.includes("web") || svcLower.includes("developer") || svcLower.includes("software")) {
        domainKey = "dev";
      }

      if (domainKey && DOMAIN_CAPABILITY_STEMS[domainKey]) {
        for (const stem of DOMAIN_CAPABILITY_STEMS[domainKey]) {
          const stemRegex = new RegExp(`\\b${stem}\\b`, "i");
          if (stemRegex.test(fullText) && !matchedTerms.includes(stem)) {
            serviceScore += 3;
            matchedTerms.push(stem);
          }
        }
      }

      // Check preferred project types
      const preferredProjectTypes = parseJsonArray(service.preferred_project_types);
      for (const pt of preferredProjectTypes) {
        const cleanPt = pt.toLowerCase().trim();
        const pat = PROJECT_TYPE_PATTERNS[cleanPt] || new RegExp(`\\b${cleanPt}\\b`, "i");
        if (pat.test(fullText)) {
          serviceScore += 3;
          matchedTerms.push(`preferred:${cleanPt}`);
          evidenceQuotes.push(`Matches preferred project type: ${cleanPt}`);
          evidenceDimensions.positive.push(`Matches preferred project type: ${cleanPt}`);
          factors.push(`Matches preferred project type: ${cleanPt}`);
          break;
        }
      }

      if (serviceScore > bestServiceMatch) {
        bestServiceMatch = serviceScore;
        matchedServiceId = service.id;
        bestServiceName = service.service_name;
      }

      if (matchedTerms.length > 0) {
        evidenceQuotes.push(`Matched service capabilities: ${matchedTerms.slice(0, 4).join(", ")}`);
        evidenceDimensions.positive.push(`Matched capabilities: ${matchedTerms.slice(0, 4).join(", ")}`);
      }
    }

    const serviceMatchScore = Math.min(25, bestServiceMatch > 0 ? bestServiceMatch : (services.length === 0 ? 15 : 0));
    if (bestServiceName) {
      factors.push(`Aligned with service profile: "${bestServiceName}"`);
    } else {
      evidenceDimensions.unknown.push("No direct service capability keywords matched");
    }

    // 3. Recency Score (Max 15)
    const postTime = new Date(post.post_created_at).getTime();
    const nowTime = Date.now();
    const ageHours = Math.max(0, (nowTime - postTime) / (1000 * 60 * 60));

    let recencyScore = 15;
    if (ageHours <= 2.0) {
      recencyScore = 15;
      evidenceQuotes.push(`Posted very recently (~${Math.round(ageHours * 60)} minutes ago) — prime outreach window`);
      evidenceDimensions.positive.push(`Very recent (~${Math.round(ageHours * 60)}m ago)`);
    } else if (ageHours <= 6.0) recencyScore = 12;
    else if (ageHours <= 12.0) recencyScore = 9;
    else if (ageHours <= 24.0) recencyScore = 6;
    else if (ageHours <= 48.0) recencyScore = 4;
    else recencyScore = 2;

    factors.push(`Post recency: ~${Math.round(ageHours)} hours old`);

    // 4. Problem Specificity (Max 10)
    let specificityScore = 0;
    const bodyWords = (post.body || "").split(/\s+/).filter(Boolean).length;
    const hasBullets = /^\s*[-*•\d]\.?\s+/m.test(post.body || "");
    const hasTechnicalTerms = /\b(?:api|database|postgres|docker|webhook|sql|react|python|script|n8n|zapier|crm|figma)\b/i.test(fullText);

    if (bodyWords > 60) specificityScore += 4;
    else if (bodyWords > 20) specificityScore += 2;
    if (hasBullets) {
      specificityScore += 3;
      evidenceQuotes.push("Itemized requirements or deliverables provided");
      evidenceDimensions.positive.push("Structured requirements or bullet deliverables");
    }
    if (hasTechnicalTerms) specificityScore += 3;

    specificityScore = Math.min(10, Math.max(0, specificityScore));
    factors.push("Technical scope and requirements described");

    // 5. Payment Evidence & Budget Status (Section 4.3)
    let paymentEvidenceScore = 4;
    let budgetStatus: "explicit" | "unstated" | "unpaid" = "unstated";

    const hasNegativePayment = NEGATIVE_PAYMENT_PATTERNS.some((pat) => pat.test(fullText));
    if (hasNegativePayment) {
      budgetStatus = "unpaid";
      paymentEvidenceScore = 0;
      evidenceDimensions.negative.push("Explicit request for unpaid / volunteer / equity-only work");
      factors.push("Unpaid or free engagement");
    } else {
      let foundBudgetStr = "";
      for (const bPat of BUDGET_PATTERNS) {
        const match = fullText.match(bPat);
        if (match) {
          foundBudgetStr = match[0];
          break;
        }
      }

      if (foundBudgetStr) {
        budgetStatus = "explicit";
        paymentEvidenceScore = 10;
        evidenceQuotes.push(`Stated budget/payment evidence found: '${foundBudgetStr}'`);
        evidenceDimensions.positive.push(`Explicit monetary compensation stated: '${foundBudgetStr}'`);
        factors.push("Explicit monetary compensation or hourly rate stated");
      } else if (/\b(?:paid|pay|compensation|invoice|paypal|stripe|hourly)\b/i.test(fullText)) {
        budgetStatus = "explicit";
        paymentEvidenceScore = 6;
        evidenceQuotes.push("Mentions paid engagement or payment mechanism");
        evidenceDimensions.positive.push("Mentions paid engagement or payment mechanism");
      } else {
        budgetStatus = "unstated";
        paymentEvidenceScore = 4;
        evidenceDimensions.unknown.push("Budget unstated: fee expectations to be qualified during discovery");
      }
    }

    const matchedService = services.find((s) => s.id === matchedServiceId) || services[0];
    if (matchedService) {
      const preferredEngagements = parseJsonArray(matchedService.preferred_engagement_types);
      for (const eng of preferredEngagements) {
        const cleanEng = eng.toLowerCase().trim();
        const engPat = ENGAGEMENT_TYPE_PATTERNS[cleanEng] || new RegExp(`\\b${cleanEng}\\b`, "i");
        if (engPat.test(fullText)) {
          paymentEvidenceScore = Math.min(10, paymentEvidenceScore + 2);
          evidenceQuotes.push(`Matches preferred engagement: ${cleanEng.replace(/_/g, " ")}`);
          evidenceDimensions.positive.push(`Matches preferred engagement: ${cleanEng.replace(/_/g, " ")}`);
          break;
        }
      }
    }

    // 6. Deadline Evidence & Status
    let deadlineStatus: "explicit" | "unstated" = "unstated";
    const hasDeadline = DEADLINE_PATTERNS.some((pat) => pat.test(fullText));
    if (hasDeadline) {
      deadlineStatus = "explicit";
      evidenceQuotes.push("Urgent timeline or explicit deadline indicated");
      evidenceDimensions.positive.push("Urgent timeline or explicit deadline indicated");
    } else {
      deadlineStatus = "unstated";
      evidenceDimensions.unknown.push("Timeline unstated: project schedule to be confirmed");
    }

    // 7. Feasibility & User Capability Fit (Max 10)
    let feasibilityScore = 8; // Standard freelance scope baseline
    if (matchedService) {
      const excludedWork = parseJsonArray(matchedService.excluded_work);
      for (const excl of excludedWork) {
        const cleanExcl = excl.toLowerCase().trim();
        if (cleanExcl && fullText.includes(cleanExcl)) {
          feasibilityScore = 2;
          evidenceDimensions.negative.push(`Mentions excluded work preference: '${cleanExcl}'`);
          factors.push(`Mentions excluded work preference: '${cleanExcl}'`);
          break;
        }
      }

      const excludedProjectTypes = parseJsonArray(matchedService.excluded_project_types);
      for (const exclPt of excludedProjectTypes) {
        const cleanExcl = exclPt.toLowerCase().trim();
        const exclPat = PROJECT_TYPE_PATTERNS[cleanExcl] || new RegExp(`\\b${cleanExcl}\\b`, "i");
        if (exclPat.test(fullText)) {
          feasibilityScore = 2;
          evidenceDimensions.negative.push(`Matches excluded project type: ${cleanExcl}`);
          factors.push(`Matches excluded project type: ${cleanExcl}`);
          break;
        }
      }

      if (matchedService.remote_preferences) {
        const pref = matchedService.remote_preferences.toLowerCase().trim();
        if (pref === "remote_only") {
          if (ONSITE_PATTERNS.test(fullText)) {
            feasibilityScore = 2;
            evidenceDimensions.negative.push("Requires onsite presence (mismatch with remote-only preference)");
            factors.push("Requires onsite presence (mismatch with remote-only preference)");
          } else if (REMOTE_PATTERNS.test(fullText)) {
            evidenceDimensions.positive.push("Remote work explicitly confirmed");
          }
        } else if (pref === "us_only") {
          if (/\b(?:eu only|uk only|canada only|asia only|india only|australia only|must be in europe)\b/i.test(fullText)) {
            feasibilityScore = 3;
            evidenceDimensions.negative.push("Regional mismatch: Non-US requirement (profile is US-only)");
            factors.push("Regional mismatch: Non-US requirement (profile is US-only)");
          }
        }
      }
    }

    // 8. JEV Recalibration (if available)
    if (jevDecision) {
      if (jevDecision.is_hiring_client >= 0.7) {
        opportunityClass = "direct";
        opportunityRationale = "Direct hiring probability validated by TypeSafe Jev (Class A)";
        buyingIntentScore = Math.max(buyingIntentScore, Math.min(30, Math.round(jevDecision.is_hiring_client * 30)));
        evidenceQuotes.push(`TypeSafe Jev: ${Math.round(jevDecision.is_hiring_client * 100)}% validated hiring probability`);
        evidenceDimensions.positive.push(`TypeSafe Jev: ${Math.round(jevDecision.is_hiring_client * 100)}% hiring probability`);
      } else if (jevDecision.subreddit_suitability === "business_problem_signal" && opportunityClass !== "direct") {
        opportunityClass = "emerging";
        opportunityRationale = "Business problem signal validated by TypeSafe Jev (Class B)";
        evidenceDimensions.positive.push("TypeSafe Jev: Subreddit context flagged as business problem signal");
      }

      if (jevDecision.urgency === "immediate") {
        deadlineStatus = "explicit";
        evidenceQuotes.push("TypeSafe Jev: Immediate timeline / high client urgency detected");
        evidenceDimensions.positive.push("TypeSafe Jev: Immediate urgency");
      }
    }

    // Opportunity Class Hard Gate:
    // Loosened: Direct requires intent >= 6 (or explicit hiring tag), Emerging requires intent/pain >= 5
    const minIntentReq = opportunityClass === "direct" ? 6 : 5;
    if (buyingIntentScore < minIntentReq && !hasHiringTag) {
      return {
        total_score: 0,
        priority: "low",
        opportunity_class: opportunityClass,
        opportunity_rationale: opportunityRationale,
        budget_status: budgetStatus,
        deadline_status: deadlineStatus,
        buying_intent_score: buyingIntentScore,
        service_match_score: serviceMatchScore,
        recency_score: recencyScore,
        specificity_score: specificityScore,
        payment_evidence_score: paymentEvidenceScore,
        feasibility_score: feasibilityScore,
        matched_service_id: matchedServiceId,
        explanation: {
          total_score: 0,
          priority: "low",
          opportunity_class: opportunityClass,
          opportunity_rationale: opportunityRationale,
          budget_status: budgetStatus,
          deadline_status: deadlineStatus,
          factors: [`Disqualified: No verified commercial hiring intent or business problem signal (score ${buyingIntentScore} < ${minIntentReq})`],
          evidence_dimensions: evidenceDimensions,
          evidence_quotes: [],
          priority_band: "LOW",
          jev_decision: jevDecision || null
        }
      };
    }

    // Total Score Calculation (0 - 100)
    let totalScore = Math.min(
      100,
      buyingIntentScore +
      serviceMatchScore +
      recencyScore +
      specificityScore +
      paymentEvidenceScore +
      feasibilityScore
    );

    // If user has defined services and this post does not sufficiently match service capabilities, cap score
    if (services.length > 0 && bestServiceMatch < 6) {
      totalScore = Math.min(30, totalScore);
      factors.push("Insufficient alignment with user's specific services (capped at 30)");
      evidenceDimensions.unknown.push("Low service alignment");
    }

    // Priority Banding
    let priority: "high" | "medium" | "low" = "low";
    if (totalScore >= 70) priority = "high";
    else if (totalScore >= 50) priority = "medium";

    // Synthesize Strategic Client Approach (Phase 7)
    const matchedServiceObj = matchedServiceId && services.length > 0
      ? services.find(s => s.id === matchedServiceId) || null
      : null;

    const approachData = LeadIntelligenceEngine.synthesizeClientApproach(
      post.title,
      post.body || "",
      opportunityClass,
      budgetStatus,
      deadlineStatus,
      totalScore,
      matchedServiceObj,
      evidenceQuotes
    );

    return {
      total_score: totalScore,
      priority,
      opportunity_class: opportunityClass,
      opportunity_rationale: opportunityRationale,
      budget_status: budgetStatus,
      deadline_status: deadlineStatus,
      buying_intent_score: buyingIntentScore,
      service_match_score: serviceMatchScore,
      recency_score: recencyScore,
      specificity_score: specificityScore,
      payment_evidence_score: paymentEvidenceScore,
      feasibility_score: feasibilityScore,
      matched_service_id: matchedServiceId,
      client_approach: approachData,
      extracted_problem: approachData.extracted_problem,
      potential_solution: approachData.potential_solution,
      technologies_involved: approachData.technologies_involved,
      approach_pitch_type: approachData.pitch_type,
      explanation: {
        total_score: totalScore,
        priority,
        opportunity_class: opportunityClass,
        opportunity_rationale: opportunityRationale,
        budget_status: budgetStatus,
        factors: Array.from(new Set([...factors, ...evidenceQuotes, ...evidenceDimensions.negative, ...evidenceDimensions.unknown])),
        evidence_dimensions: evidenceDimensions,
        evidence_quotes: Array.from(new Set(evidenceQuotes)).slice(0, 8),
        priority_band: priority.toUpperCase(),
        jev_decision: jevDecision || null,
        client_approach: approachData,
        extracted_problem: approachData.extracted_problem,
        potential_solution: approachData.potential_solution,
        technologies_involved: approachData.technologies_involved,
        approach_pitch_type: approachData.pitch_type
      }
    };
  }
}
