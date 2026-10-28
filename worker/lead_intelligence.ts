import { UserServiceProfile } from "./types";

export interface ClientApproachResult {
  pitch_type: "fixed_price_mvp" | "hourly_troubleshooting" | "exploratory_discovery_audit" | "monthly_retainer";
  pitch_badge: string;
  angle_name: string;
  rationale: string;
  first_step_offer: string;
  pricing_framing: string;
  pitfalls_to_watch: string[];
  extracted_problem: string;
  potential_solution: string;
  technologies_involved: string[];
}

const KNOWN_TECH_CATALOG: Array<[string, RegExp]> = [
  ["Python", /\bpython(?:3)?\b/i],
  ["FastAPI", /\bfastapi\b/i],
  ["Django", /\bdjango\b/i],
  ["Flask", /\bflask\b/i],
  ["TypeScript", /\btypescript|ts\b/i],
  ["JavaScript", /\bjavascript|js\b/i],
  ["React", /\breact(?:\.js)?\b/i],
  ["Next.js", /\bnext(?:\.js|js)?\b/i],
  ["Node.js", /\bnode(?:\.js|js)?\b/i],
  ["Vue.js", /\bvue(?:\.js)?\b/i],
  ["PostgreSQL", /\bpostgres(?:ql)?\b/i],
  ["MySQL", /\bmysql\b/i],
  ["MongoDB", /\bmongodb|mongo\b/i],
  ["Redis", /\bredis\b/i],
  ["Docker", /\bdocker\b/i],
  ["AWS", /\baws|amazon web services\b/i],
  ["GCP", /\bgcp|google cloud\b/i],
  ["OpenAI / LLM", /\bopenai|chatgpt|gpt[- ]?4|llm|anthropic|claude\b/i],
  ["Web Scraping", /\bscraping|scraper|scraped|beautifulsoup|scrapy|selenium|playwright|puppeteer\b/i],
  ["Automation", /\bzapier|make\.com|integromat|n8n|workflow automation\b/i],
  ["Airtable", /\bairtable\b/i],
  ["Stripe", /\bstripe\b/i],
  ["Shopify", /\bshopify\b/i],
  ["WordPress", /\bwordpress|woocommerce|elementor\b/i],
  ["REST API", /\brest(?:ful)? api|endpoints?|api integration\b/i],
  ["GraphQL", /\bgraphql\b/i],
  ["Tailwind CSS", /\btailwind(?:css)?\b/i],
  ["Supabase", /\bsupabase\b/i],
  ["Firebase", /\bfirebase\b/i]
];

const TROUBLESHOOTING_PATTERNS = /\b(?:bug|broken|error|fix|debug|troubleshoot|crash|crashing|failing|urgent fix|broken script|issue with my|not working|syntax error|500 error|exception|failing test)\b/i;
const RETAINER_PATTERNS = /\b(?:monthly|retainer|ongoing|part[- ]?time|weekly maintenance|support contract|daily scraping|continuous monitoring|long[- ]?term|recurring basis|maintenance contract)\b/i;
const BUILD_MVP_PATTERNS = /\b(?:build|develop|create|prototype|mvp|bot|script|app|tool|pipeline|saas|dashboard|extension|plugin|full application|web application)\b/i;

export class LeadIntelligenceEngine {
  /**
   * Extracts recognized technologies from post text or falls back to service profile.
   */
  static extractTechnologies(text: string, service?: UserServiceProfile | null): string[] {
    const detected: string[] = [];
    const lower = (text || "").toLowerCase();

    for (const [name, regex] of KNOWN_TECH_CATALOG) {
      if (regex.test(lower)) {
        detected.push(name);
      }
    }

    if (detected.length === 0 && service && service.technologies) {
      const parsedTech = typeof service.technologies === "string"
        ? JSON.parse(service.technologies || "[]")
        : service.technologies;
      if (Array.isArray(parsedTech)) {
        detected.push(...parsedTech.slice(0, 4));
      }
    }

    if (detected.length === 0) {
      detected.push("Modern APIs", "Automated Scripting");
    }

    return Array.from(new Set(detected));
  }

  /**
   * Extracts clean business problem statement from post title and body.
   */
  static extractBusinessProblem(title: string, body: string): string {
    const cleanTitle = (title || "").replace(/^\[(?:hiring|looking for|for hire|job|seeking)\]\s*/i, "").trim();
    if (cleanTitle) {
      return cleanTitle.slice(0, 140);
    }

    if (body) {
      const sentences = body.split(/[.!?\n]/).map(s => s.trim()).filter(s => s.length > 15);
      if (sentences.length > 0) {
        return sentences[0].slice(0, 140);
      }
    }

    return "Client requires custom technical assistance or automated workflow support.";
  }

  /**
   * Synthesizes architectural solution proposal.
   */
  static synthesizePotentialSolution(
    problem: string,
    technologies: string[],
    service?: UserServiceProfile | null
  ): string {
    const techSummary = technologies.slice(0, 3).join(", ") || "modern APIs";
    if (service && service.service_name) {
      return `Implement a modular ${service.service_name.toLowerCase()} leveraging ${techSummary} with automated logging and error handling.`;
    }
    return `Build a resilient, idempotent software pipeline using ${techSummary} with clear environment configuration and automated retries.`;
  }

  /**
   * Generates actionable client approach recommendation and pitch strategy.
   */
  static synthesizeClientApproach(
    title: string,
    body: string,
    opportunityClass: string = "direct",
    budgetStatus: string = "unstated",
    deadlineStatus: string = "unstated",
    totalScore: number = 50,
    service?: UserServiceProfile | null,
    evidenceQuotes: string[] = []
  ): ClientApproachResult {
    const fullText = `${title}\n${body}`;
    const extractedProblem = this.extractBusinessProblem(title, body);
    const technologies = this.extractTechnologies(fullText, service);
    const potentialSolution = this.synthesizePotentialSolution(extractedProblem, technologies, service);

    let pitchType: "fixed_price_mvp" | "hourly_troubleshooting" | "exploratory_discovery_audit" | "monthly_retainer";
    let pitchBadge: string;
    let angleName: string;
    let rationale: string;
    let firstStepOffer: string;
    let pricingFraming: string;
    let pitfallsToWatch: string[];

    // Priority A: Troubleshooting / Bug fix
    if (TROUBLESHOOTING_PATTERNS.test(fullText) && !(opportunityClass === "emerging" && /build/i.test(fullText))) {
      pitchType = "hourly_troubleshooting";
      pitchBadge = "Hourly Troubleshooting";
      angleName = "Targeted Diagnostic Troubleshooting Sprint";
      rationale =
        "The client faces an active bug, broken script, or crash in an existing setup. " +
        "An open-ended project quote introduces risk; leading with a capped hourly diagnostic " +
        "resolves their acute pain immediately while de-risking the engagement.";
      firstStepOffer = "Offer a capped 2-4 hour diagnostic spike to reproduce the error, inspect logs, and ship an immediate hotfix.";
      pricingFraming = "Propose an hourly rate ($60-$120/hr) with a hard initial spend cap (e.g. max 4 hours) so the client feels in complete financial control.";
      pitfallsToWatch = [
        "Unvetted legacy codebases frequently harbor hidden technical debt.",
        "Ensure client provides access to staging/sandbox rather than debugging directly in live production.",
        "Avoid scope creep from 'one quick fix' into unpaid full refactoring."
      ];
    }
    // Priority B: Monthly recurring / continuous operations
    else if (RETAINER_PATTERNS.test(fullText)) {
      pitchType = "monthly_retainer";
      pitchBadge = "Monthly Retainer";
      angleName = "Monthly Retainer & System Reliability SLA";
      rationale =
        "The post describes recurring maintenance, ongoing data extraction, or regular monitoring. " +
        "Positioning as an ongoing technical partner provides reliable predictable revenue for you and peace of mind for the client.";
      firstStepOffer = "Propose an initial 30-day trial sprint with weekly milestone check-ins and agreed response times.";
      pricingFraming = "Quote a monthly retainer tier ($600-$2,000/mo) covering up to X hours/month with priority Slack or email response.";
      pitfallsToWatch = [
        "Clearly specify unused hours policy (hours do not roll over indefinitely).",
        "Define business hours response SLA vs weekend emergency callouts.",
        "Set clear boundaries between maintenance and net-new feature additions."
      ];
    }
    // Priority C: Class A Direct with build scope or explicit budget
    else if (opportunityClass === "direct" && (budgetStatus === "explicit" || BUILD_MVP_PATTERNS.test(fullText))) {
      pitchType = "fixed_price_mvp";
      pitchBadge = "Fixed-Price MVP";
      angleName = "Milestone-Delivered MVP Prototype";
      rationale =
        "The client has a concrete deliverable requirement with clear commercial intent. " +
        "A fixed-price MVP with defined milestones minimizes client risk and prevents protracted hourly haggling.";
      firstStepOffer = "Deliver a functional proof-of-concept prototype or sandbox demo within 3-5 days to validate the core architecture.";
      pricingFraming = "Anchor to a 2-phase milestone contract (50% deposit upon kickoff, 50% upon acceptance test verification and deployment).";
      pitfallsToWatch = [
        "Clarify acceptance criteria in writing before commencing implementation.",
        "Confirm all necessary API keys, accounts, and webhook permissions are accessible.",
        "Define whether cloud hosting setup and post-deployment maintenance are included."
      ];
    }
    // Priority D: Class B Emerging Opportunity or Unstated Scope/Budget
    else {
      pitchType = "exploratory_discovery_audit";
      pitchBadge = "Discovery Audit";
      angleName = "Exploratory Architecture & Workflow Audit";
      rationale =
        "The client is experiencing a manual workflow bottleneck or integration friction, but lacks a technical roadmap or stated budget. " +
        "Leading with a discovery audit positions you as a trusted technical advisor rather than a commodity freelancer.";
      firstStepOffer = "Offer an async workflow mapping session or 15-minute architecture review resulting in a system diagram and feasibility spec.";
      pricingFraming = "Offer an entry discovery audit ($150-$300) that is credited directly toward full implementation if they choose to proceed.";
      pitfallsToWatch = [
        "Clients with unstated budgets may be early-stage or exploring without allocated capital.",
        "Do not give away custom architectural blueprints for free in initial DMs.",
        "Verify whether the client has administrative authority over the SaaS tools involved."
      ];
    }

    return {
      pitch_type: pitchType,
      pitch_badge: pitchBadge,
      angle_name: angleName,
      rationale,
      first_step_offer: firstStepOffer,
      pricing_framing: pricingFraming,
      pitfalls_to_watch: pitfallsToWatch,
      extracted_problem: extractedProblem,
      potential_solution: potentialSolution,
      technologies_involved: technologies
    };
  }
}
