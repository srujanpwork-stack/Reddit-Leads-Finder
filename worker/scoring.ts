import { UserServiceProfile, UserKeywordRule } from "./types";

// Buying intent keywords & patterns
const BUYING_INTENT_PATTERNS: Array<{ regex: RegExp; weight: number; reason: string }> = [
  { regex: /^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b/i, weight: 12, reason: "Hiring/Task tag identified" },
  { regex: /\b(?:we are hiring|i am hiring|currently hiring|looking to hire|need to hire|actively hiring|hiring for|hiring a|hiring an|seeking a|seeking an)\b/i, weight: 10, reason: "Explicit hiring language" },
  { regex: /\b(?:looking for (?:a |someone to |an? )?(?:developer|freelancer|consultant|specialist|expert|engineer|programmer|contractor|builder|coder|scripter))\b/i, weight: 10, reason: "Seeking dedicated professional" },
  { regex: /\b(?:need someone to (?:build|code|script|automate|scrape|fix|create|develop|integrate|sync|set up|write))\b/i, weight: 10, reason: "Direct development request" },
  { regex: /\b(?:looking for a (?:python|react|fullstack|backend|frontend|ai|n8n|zapier|web|software) dev(?:eloper)?)\b/i, weight: 10, reason: "Seeking specific tech developer" },
  { regex: /\b(?:(?:i am |we are )?willing to pay (?:upfront|half|\$|well|hourly|fixed|for quality|for someone|rates|for this)|\b(?:paid gig|paid job|paid work)\b|(?:i |we )?can pay (?:via|\$|upfront|hourly|fixed|upon|invoice)|flat fee|fixed price|fixed compensation)\b/i, weight: 8, reason: "Explicit confirmation of payment" },
  { regex: /\b(?:bounty|paid task|paying \$?\d+|willing to compensate|fixed compensation)\b/i, weight: 8, reason: "Bounty or paid task stated" },
  { regex: /\b(?:budget|rate|hourly rate)\s*[:\$]?\s*\$?\d+/i, weight: 8, reason: "Concrete budget or compensation figure stated" },
  { regex: /\b(?:need help (?:automating|building|fixing|implementing|creating|setting up|scraping))\b/i, weight: 7, reason: "Direct implementation assistance request" },
  { regex: /\b(?:can anyone (?:build|develop|automate|fix|recommend a dev|code a script))\b/i, weight: 6, reason: "Request for service builder" },
  { regex: /\b(?:dm me|send (?:a )?dm|send me your portfolio|send your github|pm me|drop your portfolio|quote me)\b/i, weight: 5, reason: "Direct invitation for outreach" }
];

// Disqualifying patterns
const DISQUALIFYING_PATTERNS: Array<{ regex: RegExp; reason: string }> = [
  // 1. Self-promotional contractor advertisement
  { regex: /^\[(?:offer|for hire|forhire|selling|service|freelancer|available)\]|\b\[(?:offer|for hire|forhire|selling|service|freelancer|available)\]|\bfor hire\b/i, reason: "Self-promotional contractor advertisement" },
  { regex: /\b(?:hire me|open to work|looking for a job|seeking a role|open to opportunities|available for work|available for hire)\b/i, reason: "Job seeker looking for employment" },
  { regex: /\b(?:i am a freelancer|i am offering|offering my services|hire us|my portfolio|check out my portfolio|resume)\b/i, reason: "Self-promotional contractor advertisement" },
  { regex: /\b(?:i will (?:build|cut|help|do|create|fix|audit|automate)|i'll (?:build|cut|help|do|create|fix|audit|automate)|let me (?:build|help|audit|automate)|hire my|my services include|dm me if you need|offering my services)\b/i, reason: "Freelancer self-pitch without tag" },

  // 2. Project showcases, OSS releases, portfolio demos (NOT clients hiring)
  { regex: /^(?:built|i built|we built|i made|we made|i created|we created|introducing|announcing|showcase|show hn|my new)\b/i, reason: "Self-promotional project showcase" },
  { regex: /\b(?:check out my project|feedback on my saas|i made this|showcase|built an? (?:open[- ]source|tool|app|workflow|saas|dashboard|bot|script|library)|we built|we launched)\b/i, reason: "Self-promotional showcase without hiring intent" },
  { regex: /\b(?:\[(?:showcase|project|discussion|tutorial|guide|open source|oss|free tool)\]|github included|repo in comments|github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+)\b/i, reason: "Open-source project or repository share" },
  { regex: /\b(?:building in public|build in public|day \d+ of|month \d+ (?:day \d+ )?of|my journey|devlog|progress update|milestone reached)\b/i, reason: "Building in public devlog or progress update" },

  // 3. Community megathreads & discussions & questions
  { regex: /\b(?:daily thread|weekly thread|monthly thread|what are you working on|discussion thread|megathread|pinned thread|community spotlight)\b/i, reason: "Community discussion megathread" },
  { regex: /\b(?:what'?s the (?:most|best)|how do you (?:handle|deal|solve)|what are your thoughts on|an update from|my story|story of how|ama\b|ask me anything)\b/i, reason: "Community question, AMA, or personal story" },

  // 4. Job seekers & career advice
  { regex: /\b(?:i need a job|looking for guidance|what to do next|career advice|how to get hired|can't find a job|job hunt|struggling to find|burnt out|venting|need advice on my career)\b/i, reason: "Job seeker or career advice inquiry" },

  // 5. Corporate W-2 employment / Recruiter job postings (NOT freelance contracts)
  { regex: /\b(?:full-time\s+w-?2|w-?2\s+position|w-?2\s+employee|w-?2\s+only|full-time\s+employee|corporate\s+role)\b/i, reason: "Corporate W-2 employment, not freelance contract" },
  { regex: /\b(?:salary\s*:\s*\$?\d{2,3}k|\$?\d{2,3}k\s*-\s*\$?\d{2,3}k\s*\/?(?:year|yr|annually)?|\$\d{2,3},\d{3}\s*\/?(?:year|yr|annually))\b/i, reason: "Corporate salaried employee position" },
  { regex: /\b(?:benefits\s+package|401\s*k\s+match|health\s+insurance|dental\s+and\s+vision|paid\s+time\s+off|pto\s+days)\b/i, reason: "Employee benefits description (corporate job)" },
  { regex: /\b(?:join\s+our\s+team\s+full-time|apply\s+at\s+greenhouse\.io|apply\s+via\s+lever\.co|workdayjobs\.com)\b/i, reason: "Corporate ATS recruitment posting" },

  // 6. Investment / Fundraising / Capital solicitations
  { regex: /\b(?:raising (?:pre-seed|seed|round|\$|₹|funding|capital)|seeking (?:investors|angel|funding|capital)|pitch deck|pre-seed|seed round|series [a-c]|equity only|sweat equity)\b/i, reason: "Investment solicitation or capital raising" },

  // 7. Non-developer / administrative / telemarketing / physical tasks & casual chat
  { regex: /\b(?:virtual assistant|executive assistant|administrative support|admin assistant|administrative assistant|personal assistant|office assistant|customer support rep|data entry clerk)\b/i, reason: "Administrative or general office support" },
  { regex: /\b(?:cold\s+calling|appointment\s+setter|telemarketing|call\s+center|door\s+to\s+door|tour\s+guide|storage\s+host|maths?\s+tutor|mock\s+interview)\b/i, reason: "Non-technical physical or telemarketing task" },
  { regex: /\b(?:someone fun to talk|looking for friends|friendship|chatting|lonely|dating|someone to chat)\b/i, reason: "Casual or social conversation inquiry" },

  // 8. Academic homework & unpaid free help
  { regex: /\b(?:homework|assignment|classmate|professor|college class)\b/i, reason: "Academic/homework request" },
  { regex: /\b(?:free help|for free|zero budget|no budget|cannot pay|equity only|unpaid)\b/i, reason: "Unpaid or free-help solicitation" }
];

// Capability stems for semantic matching against user services
const DOMAIN_CAPABILITY_STEMS: Record<string, string[]> = {
  python: ["python", "script", "scripting", "scrape", "scraper", "scraping", "crawler", "playwright", "selenium", "beautifulsoup", "csv", "data export", "cron"],
  automation: ["automate", "automation", "automated", "workflow", "n8n", "make.com", "zapier", "integromat", "webhook", "crm", "hubspot", "airtable", "sync", "pipeline"],
  ai: ["ai agent", "ai agents", "llm", "gpt", "claude", "chatbot", "langchain", "crewai", "rag", "openai", "fine-tune"],
  dev: ["developer", "programmer", "software", "backend", "frontend", "fullstack", "react", "nextjs", "fastapi", "node", "api", "website", "mvp", "bug fix"]
};

// Budget patterns
const BUDGET_PATTERNS: RegExp[] = [
  /\$\s*([1-9]\d{1,4})(?:\s*-\s*\$?\s*([1-9]\d{1,4}))?(?!\s*(?:k\s*)?(?:mrr|arr|valuation|revenue|annual\s+revenue))\b/i,
  /\b([1-9]\d{1,4})\s*(?:usd|eur|gbp)\b/i,
  /\b(?:budget|rate)\s*[:=]\s*\$?\s*([1-9]\d{0,4})/i,
  /\b(?:\$[1-9]\d*\/hr|\$[1-9]\d*\s*per hour|\d+\$\/hour)\b/i
];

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
  buying_intent_score: number;
  service_match_score: number;
  recency_score: number;
  specificity_score: number;
  payment_evidence_score: number;
  feasibility_score: number;
  matched_service_id: number | null;
  explanation: {
    factors: string[];
    evidence_quotes: string[];
    priority_band: string;
    jev_decision?: JevDecision | null;
  };
}

export class ScoringEngine {
  /**
   * Fast heuristic pre-filter. Returns [isEligible, reasonIfDisqualified].
   */
  static evaluatePreFilter(
    title: string,
    body: string,
    rule?: UserKeywordRule | null
  ): [boolean, string | null] {
    const fullText = `${title} ${body}`.toLowerCase();

    for (const item of DISQUALIFYING_PATTERNS) {
      if (item.regex.test(fullText)) {
        return [false, item.reason];
      }
    }

    if (rule && rule.negative_keywords) {
      try {
        const negatives: string[] = JSON.parse(rule.negative_keywords);
        for (const kw of negatives) {
          const cleanKw = kw.trim().toLowerCase();
          if (cleanKw && fullText.includes(cleanKw)) {
            return [false, `Matched negative keyword: '${cleanKw}'`];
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
            return [false, `Missing required keyword: '${cleanKw}'`];
          }
        }
      } catch {}
    }

    return [true, null];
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
          const isHiringVal = results?.is_hiring_client?.value ?? true;
          const isHiringProb = results?.is_hiring_client?.probability ?? 0.8;
          const isDisqualVal = results?.is_disqualified?.value ?? false;
          const isDisqualProb = results?.is_disqualified?.probability ?? 0.1;

          const decision: JevDecision = {
            is_hiring_client: isHiringProb,
            is_disqualified: isDisqualProb,
            disqualification_reason: results?.is_disqualified?.reason || null,
            subreddit_suitability: results?.subreddit_suitability?.value || "direct_hiring_market",
            buying_intent_score: results?.buying_intent_score?.value ?? 75,
            urgency: results?.urgency?.value || "standard",
            confidence: results?.is_hiring_client?.confidence ?? 0.9,
            key_phrases: []
          };

          if (isDisqualVal || decision.is_disqualified > 0.65) {
            return { eligible: false, reason: decision.disqualification_reason || "Disqualified by TypeSafe Jev", decision, error: null };
          }
          if (!isHiringVal || decision.is_hiring_client < 0.35) {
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
    const fullText = `${post.title} \n ${post.body || ""}`.toLowerCase();
    const factors: string[] = [];
    const evidenceQuotes: string[] = [];

    // 1. Buying Intent Score (Max 30)
    let buyingIntentScore = 0;
    for (const pat of BUYING_INTENT_PATTERNS) {
      const match = fullText.match(pat.regex);
      if (match) {
        buyingIntentScore += pat.weight;
        factors.push(pat.reason);
        evidenceQuotes.push(`Intent signal: '${match[0]}' (${pat.reason})`);
      }
    }
    buyingIntentScore = Math.min(30, Math.max(0, buyingIntentScore));

    if (jevDecision && jevDecision.is_hiring_client >= 0.7) {
      buyingIntentScore = Math.max(buyingIntentScore, Math.min(30, Math.round(jevDecision.is_hiring_client * 30)));
      evidenceQuotes.push(`TypeSafe Jev: ${Math.round(jevDecision.is_hiring_client * 100)}% validated hiring probability`);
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

      if (serviceScore > bestServiceMatch) {
        bestServiceMatch = serviceScore;
        matchedServiceId = service.id;
        bestServiceName = service.service_name;
      }

      if (matchedTerms.length > 0) {
        evidenceQuotes.push(`Matched service capabilities: ${matchedTerms.slice(0, 4).join(", ")}`);
      }
    }

    const serviceMatchScore = Math.min(25, bestServiceMatch > 0 ? bestServiceMatch : (services.length === 0 ? 15 : 0));
    if (bestServiceName) {
      factors.push(`Aligned with service profile: "${bestServiceName}"`);
    }

    // 3. Recency Score (Max 15)
    const postTime = new Date(post.post_created_at).getTime();
    const nowTime = Date.now();
    const ageHours = Math.max(0, (nowTime - postTime) / (1000 * 60 * 60));

    let recencyScore = 15;
    if (ageHours <= 2.0) recencyScore = 15;
    else if (ageHours <= 6.0) recencyScore = 12;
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
    }
    if (hasTechnicalTerms) specificityScore += 3;

    specificityScore = Math.min(10, Math.max(0, specificityScore));
    factors.push("Technical scope and requirements described");

    // 5. Payment Evidence (Max 10)
    let paymentEvidenceScore = 2;
    for (const bPat of BUDGET_PATTERNS) {
      const match = fullText.match(bPat);
      if (match) {
        paymentEvidenceScore = 10;
        evidenceQuotes.push(`Stated budget/payment evidence found: '${match[0]}'`);
        factors.push("Explicit monetary compensation or hourly rate stated");
        break;
      }
    }
    if (paymentEvidenceScore < 10 && /\b(?:paid|pay|compensation|invoice|paypal|stripe|hourly)\b/i.test(fullText)) {
      paymentEvidenceScore = 6;
      evidenceQuotes.push("Mentions paid engagement or payment mechanism");
    }

    // 6. Feasibility & User Capability Fit (Max 10)
    const feasibilityScore = 8; // Standard freelance scope baseline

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
    }

    // Priority Banding
    let priority: "high" | "medium" | "low" = "low";
    if (totalScore >= 70) priority = "high";
    else if (totalScore >= 50) priority = "medium";

    return {
      total_score: totalScore,
      priority,
      buying_intent_score: buyingIntentScore,
      service_match_score: serviceMatchScore,
      recency_score: recencyScore,
      specificity_score: specificityScore,
      payment_evidence_score: paymentEvidenceScore,
      feasibility_score: feasibilityScore,
      matched_service_id: matchedServiceId,
      explanation: {
        factors,
        evidence_quotes: Array.from(new Set(evidenceQuotes)).slice(0, 4),
        priority_band: priority.toUpperCase(),
        jev_decision: jevDecision || null
      }
    };
  }
}
