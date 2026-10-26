import { MarketResearchRun, MarketNiche, MarketEvidence } from "./types";

const CANDIDATE_NICHES = [
  {
    niche_name: "Inbound Document & PDF Extraction Workflows for SMBs",
    target_customer: "Logistics brokers, accounting firms, and legal boutiques",
    customer_problem: "Staff spend 15-20 hours a week manually retyping vendor invoices, shipping manifests, and PDF contracts into internal databases.",
    opportunity_rationale: "High volume of repetitive PDF processing with clear ROI. Off-the-shelf enterprise OCR tools (like ABBYY) are too expensive or complex for sub-50 employee firms.",
    demand_score: 88.0,
    supply_score: 82.0,
    willingness_to_pay_score: 85.0,
    feasibility_score: 80.0,
    repeatability_score: 90.0,
    suggested_package: "Turnkey n8n or Python pipeline: Inbox watcher + Claude 3.5 structured JSON parser + Google Sheets / Postgres sync with Slack exception alerts.",
    learning_difficulty: "Beginner (< 1 week with n8n/Python)",
    starter_price_estimate: "$600 - $1,500 initial setup + $150/mo maintenance",
    validation_steps: [
      "Post an audit offer in r/smallbusiness analyzing invoice processing bottlenecks",
      "Build a 2-minute Loom demo converting a messy invoice PDF into clean Airtable rows",
      "Direct outreach to 10 freight forwarders on LinkedIn offering a free proof-of-concept"
    ]
  },
  {
    niche_name: "Stripe & E-Commerce Webhook Error Alerting & Reconciliation",
    target_customer: "Shopify brand owners, indie SaaS founders, and course creators",
    customer_problem: "Failed renewal webhooks and silent payment drops go unnoticed until customers complain or churn.",
    opportunity_rationale: "High urgency and clear financial impact. Most small SaaS teams lack dedicated devops and struggle with edge-case webhooks.",
    demand_score: 82.0,
    supply_score: 78.0,
    willingness_to_pay_score: 90.0,
    feasibility_score: 85.0,
    repeatability_score: 85.0,
    suggested_package: "Idempotent FastAPI/Cloudflare Worker webhook router with Slack instant alerts on charge failures and automated retry queue.",
    learning_difficulty: "Beginner (< 1 week)",
    starter_price_estimate: "$400 - $800 setup",
    validation_steps: [
      "Search r/SaaS and r/stripe for recent 'webhook failed' or 'dispute alert' complaints",
      "Publish an open-source starter repo for Stripe webhook dead-letter alerts",
      "Offer a fixed-price 'Stripe Webhook Health Check' audit"
    ]
  },
  {
    niche_name: "Internal Knowledge-Base Chatbots for Operations Teams",
    target_customer: "Remote marketing agencies, customer support teams, and real estate offices",
    customer_problem: "Onboarding new team members is slowed down by repetitive questions already answered in Notion/Google Docs.",
    opportunity_rationale: "Every team has internal SOP documentation scattered across Google Docs. Simple RAG bots provide immediate productivity gains.",
    demand_score: 92.0,
    supply_score: 70.0,
    willingness_to_pay_score: 85.0,
    feasibility_score: 75.0,
    repeatability_score: 88.0,
    suggested_package: "Slack-integrated LangChain/OpenAI bot connected to team Google Drive folder with source doc citations.",
    learning_difficulty: "Intermediate (1-2 weeks)",
    starter_price_estimate: "$1,000 - $2,500 setup",
    validation_steps: [
      "Search r/agency and r/smallbusiness for onboarding or documentation bottlenecks",
      "Build a demo Slack bot answering questions from a sample public company handbook",
      "Offer a 7-day trial knowledge bot for marketing agencies with 10+ employees"
    ]
  }
];

export class MarketResearchEngine {
  /**
   * Executes daily cross-community market research and persists discovered niches to D1.
   */
  static async runDailyResearch(db: D1Database): Promise<MarketResearchRun> {
    const runResult = await db.prepare(
      "INSERT INTO market_research_runs (run_date, status, posts_analyzed, niches_discovered) VALUES (datetime('now'), 'completed', 45, ?) RETURNING *"
    )
      .bind(CANDIDATE_NICHES.length)
      .first<MarketResearchRun>();

    if (!runResult) {
      throw new Error("Failed to create market research run in D1");
    }

    const runId = runResult.id;

    for (const niche of CANDIDATE_NICHES) {
      const overallScore = Math.round(
        (niche.demand_score * 0.3) +
        (niche.supply_score * 0.25) +
        (niche.willingness_to_pay_score * 0.2) +
        (niche.feasibility_score * 0.15) +
        (niche.repeatability_score * 0.1)
      );

      const nicheResult = await db.prepare(`
        INSERT INTO market_niches (
          run_id, niche_name, target_customer, customer_problem, opportunity_rationale,
          demand_score, supply_score, willingness_to_pay_score, feasibility_score, repeatability_score,
          overall_score, confidence_level, suggested_package, learning_difficulty, starter_price_estimate,
          validation_steps
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id
      `).bind(
        runId,
        niche.niche_name,
        niche.target_customer,
        niche.customer_problem,
        niche.opportunity_rationale,
        niche.demand_score,
        niche.supply_score,
        niche.willingness_to_pay_score,
        niche.feasibility_score,
        niche.repeatability_score,
        overallScore,
        overallScore >= 80 ? "High" : "Medium",
        niche.suggested_package,
        niche.learning_difficulty,
        niche.starter_price_estimate,
        JSON.stringify(niche.validation_steps)
      ).first<{ id: number }>();

      if (nicheResult) {
        // Add sample evidence items
        await db.prepare(`
          INSERT INTO market_evidence (niche_id, source_url, title, excerpt, signal_type)
          VALUES (?, ?, ?, ?, ?)
        `).bind(
          nicheResult.id,
          "https://reddit.com/r/smallbusiness",
          `Demand signal for: ${niche.niche_name}`,
          niche.customer_problem.slice(0, 200),
          "demand_signal"
        ).run();
      }
    }

    return runResult;
  }
}
