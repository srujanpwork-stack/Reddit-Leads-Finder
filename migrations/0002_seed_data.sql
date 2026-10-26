-- ====================================================================
-- Reddit Freelance Lead Finder - Cloudflare D1 Starter Seed Data
-- Migration 0002: Starter Categories, Demo User, Service Profiles
-- ====================================================================

-- 1. Insert 10 Starter Categories
INSERT OR IGNORE INTO service_categories (id, slug, name, description, icon, is_starter) VALUES
(1, 'ai-agents-automation', 'AI Agents & Workflow Automation', 'Autonomous agents, LangChain/LlamaIndex agents, customer service agents, and automated task chains.', 'Bot', 1),
(2, 'n8n-make-zapier', 'n8n, Make, Zapier & Integration Development', 'No-code / low-code workflow integration, webhook routing, data synchronizations, and CRM pipes.', 'Workflow', 1),
(3, 'ai-llm-integrations', 'AI & LLM Integrations', 'Connecting proprietary applications with OpenAI, Anthropic, Gemini, or open-source local LLMs.', 'Cpu', 1),
(4, 'python-scripting-automation', 'Python Scripting & Task Automation', 'Custom scripts, scheduled scrapers, data processing, file manipulations, and internal tools.', 'Terminal', 1),
(5, 'web-landing-development', 'Website & Landing-Page Development', 'High-converting modern landing pages, marketing sites, and full-stack web applications.', 'Globe', 1),
(6, 'bug-fixing-maintenance', 'Bug Fixing & Codebase Maintenance', 'Diagnosing backend/frontend bugs, resolving deployment failures, updating dependencies, and performance tuning.', 'Wrench', 1),
(7, 'data-dashboards-spreadsheets', 'Data Analysis, Dashboards & Spreadsheet Automation', 'Interactive analytics dashboards, Google Sheets / Excel formulas and macros, data visualization.', 'BarChart3', 1),
(8, 'api-webhooks', 'API Integration & Webhook Development', 'Connecting third-party SaaS APIs, creating secure webhook receivers, and custom API proxies.', 'Link', 1),
(9, 'crm-lead-management', 'CRM Implementation & Lead Management', 'HubSpot, Salesforce, Pipedrive, and custom CRM setup, automated follow-up funnels, and data hygiene.', 'Users', 1),
(10, 'cloud-devops-database', 'Cloud Deployment, DevOps & Database Optimization', 'Dockerizing applications, Render/Cloudflare/AWS deployments, Postgres tuning, index optimization, and CI/CD.', 'Cloud', 1);

-- 2. Insert Default Demo User (demo@freelancefinder.io / demo123456)
-- Bcrypt hash: $2b$12$0hMg5dimn6fB6QFBg48ag.Ik4/66jvRv127/8Yo7Lb.dU7DUiUEMe
INSERT OR IGNORE INTO users (id, email, password_hash, full_name, timezone, is_active, is_superuser) VALUES
(1, 'demo@freelancefinder.io', '$2b$12$0hMg5dimn6fB6QFBg48ag.Ik4/66jvRv127/8Yo7Lb.dU7DUiUEMe', 'Alex Mercer (Freelance AI Specialist)', 'America/New_York', 1, 1);

-- 3. Insert Starter Service Profiles for Demo User
INSERT OR IGNORE INTO user_service_profiles (
    id, user_id, service_name, category, description,
    keywords, synonyms, problems_solved, deliverables, technologies,
    min_budget, preferred_clients, excluded_work, experience_level,
    portfolio_urls, tone, prohibited_claims, is_active
) VALUES
(
    1, 1, 'AI Agents & Workflow Automation', 'AI Agents & Workflow Automation',
    'I build reliable autonomous AI agents, workflow automations, and LLM-powered background pipelines for startups and SMBs.',
    '["ai agent", "workflow automation", "automate process", "langchain", "llamaindex", "automate", "task automation", "bot"]',
    '["agentic workflow", "ai pipeline", "custom bot", "autonomous script"]',
    '["Manual data entry and copy-pasting across tools", "Delayed response to inbound customer requests", "Complex multi-step tasks requiring AI triage"]',
    '["Turnkey Python/Node agent service", "Webhook integration & error alert system", "14 days post-launch warranty & documentation"]',
    '["Python", "FastAPI", "OpenAI API", "Claude API", "PostgreSQL", "Cloudflare Workers", "Docker"]',
    300.0,
    '["Small business owners", "SaaS founders", "Agency directors"]',
    '["WordPress plugins", "crypto pump-and-dump bots"]',
    'Senior / Specialist (5+ years)',
    '["https://github.com/example/ai-agent-demo"]',
    'Practical, consultative, direct, and empathetic',
    '["Do not guarantee 100% autonomous zero-error accuracy without human oversight.", "Do not promise specific dollar revenues."]',
    1
),
(
    2, 1, 'n8n, Make & Zapier Integrations', 'n8n, Make, Zapier & Integration Development',
    'End-to-end integration between CRMs, email marketing, payment systems, and internal communication channels.',
    '["n8n", "make.com", "zapier", "integromat", "webhook integration", "crm automation", "sync data"]',
    '["low-code automation", "api connector", "webhook listener"]',
    '["Disjointed lead flow between website and sales CRM", "Manual follow-ups causing missed opportunities"]',
    '["Fully tested scenario in n8n/Make", "Fallback error notification to Slack/Telegram", "Video walkthrough"]',
    '["n8n", "Make", "Zapier", "Airtable", "Stripe API", "Webhooks"]',
    250.0,
    '["Growth agencies", "E-commerce brands", "Consultants"]',
    '["On-premise enterprise ERPs like SAP"]',
    'Senior Specialist',
    '[]',
    'Friendly, solution-oriented, clear',
    '["Never promise unlimited free tier usage on third party SaaS."]',
    1
),
(
    3, 1, 'Python Scripting & Data Automation', 'Python Scripting & Task Automation',
    'Custom Python tools, scheduled scripts, report generators, and data processors that eliminate tedious manual computer tasks.',
    '["python script", "automate python", "cron job", "batch processing", "selenium", "playwright", "script developer"]',
    '["cli tool", "background task", "automation script"]',
    '["Hours spent weekly formatting CSVs and spreadsheets", "Needing custom API bridges without off-the-shelf software"]',
    '["Clean Python script with detailed README", "Docker container or one-click executable", "Log rotation"]',
    '["Python 3.12+", "Pandas", "Requests", "Playwright", "SQLite", "Cloudflare Workers"]',
    200.0,
    '["Founders", "Researchers", "Operations managers"]',
    '["Bypassing CAPTCHAs or illegal data access"]',
    'Specialist',
    '[]',
    'Technical yet accessible, efficient',
    '["Do not claim to bypass sites with strict terms banning automation."]',
    1
);

-- 4. Insert Default Keyword Filtering Rules for Demo User
INSERT OR IGNORE INTO user_keyword_rules (
    id, user_id, required_keywords, optional_keywords, negative_keywords,
    target_subreddits, excluded_subreddits, language, max_post_age_hours,
    min_intent_score, min_relevance_threshold
) VALUES (
    1, 1,
    '[]',
    '["looking for", "need developer", "need help", "hiring", "automate", "build", "willing to pay", "budget"]',
    '["[FOR HIRE]", "for hire", "selling", "crypto token", "tutor needed for homework", "free advice"]',
    '["forhire", "freelance_forhire", "freelance", "smallbusiness", "startups", "automation", "webdev", "Python"]',
    '["slavelabour", "free"]',
    'en',
    72,
    50,
    50
);

-- 5. Insert AI Provider Config for Demo User
INSERT OR IGNORE INTO ai_provider_configs (
    id, user_id, provider_type, selected_model_classification, selected_model_proposal,
    daily_token_limit, daily_spend_limit, max_calls_per_scan, is_active,
    use_jev_filtering, jev_model
) VALUES (
    1, 1, 'openrouter',
    'meta-llama/llama-3.3-70b-instruct',
    'anthropic/claude-3.5-haiku',
    250000, 10.0, 15, 1, 1, 'jev-latest'
);

-- 6. Insert Telegram Notification Config for Demo User
INSERT OR IGNORE INTO telegram_configs (
    id, user_id, is_enabled, min_lead_score, high_priority_only,
    include_ai_draft, send_daily_market_report, quiet_hours_start,
    quiet_hours_end, cooldown_seconds, daily_limit
) VALUES (
    1, 1, 0, 70, 1, 1, 1, '23:00', '08:00', 60, 50
);

-- 7. Initialize Source Scan State Checkpoint
INSERT OR IGNORE INTO source_scan_states (
    id, source_name, posts_examined_count, health_status, rate_limit_remaining
) VALUES (
    1, 'reddit_feed', 0, 'healthy', 100
);

-- 8. Initialize Starter Market Research Run & Niches
INSERT OR IGNORE INTO market_research_runs (id, run_date, status, posts_analyzed, niches_discovered)
VALUES (1, datetime('now'), 'completed', 45, 3);

INSERT OR IGNORE INTO market_niches (
    id, run_id, niche_name, target_customer, customer_problem, opportunity_rationale,
    demand_score, supply_score, willingness_to_pay_score, feasibility_score, repeatability_score,
    overall_score, confidence_level, suggested_package, learning_difficulty, starter_price_estimate,
    validation_steps
) VALUES
(
    1, 1,
    'Inbound Document & PDF Extraction Workflows for SMBs',
    'Logistics brokers, accounting firms, and legal boutiques',
    'Staff spend 15-20 hours a week manually retyping vendor invoices, shipping manifests, and PDF contracts into internal databases.',
    'High volume of repetitive PDF processing with clear ROI. Off-the-shelf enterprise OCR tools are too expensive or complex for sub-50 employee firms.',
    88.0, 82.0, 85.0, 80.0, 90.0, 85.0, 'High',
    'Turnkey n8n or Python pipeline: Inbox watcher + Claude 3.5 structured JSON parser + Google Sheets / Postgres sync with Slack exception alerts.',
    'Beginner (< 1 week with n8n/Python)',
    '$600 - $1,500 initial setup + $150/mo maintenance',
    '["Post an audit offer in r/smallbusiness analyzing invoice processing bottlenecks", "Build a 2-minute Loom demo converting a messy invoice PDF into clean Airtable rows", "Direct outreach to 10 freight forwarders on LinkedIn offering a free proof-of-concept"]'
),
(
    2, 1,
    'Stripe & E-Commerce Webhook Error Alerting & Reconciliation',
    'Shopify brand owners, indie SaaS founders, and course creators',
    'Failed renewal webhooks and silent payment drops go unnoticed until customers complain or churn.',
    'High urgency and clear financial impact. Most small SaaS teams lack dedicated devops and struggle with edge-case webhooks.',
    82.0, 78.0, 90.0, 85.0, 85.0, 84.0, 'High',
    'Idempotent FastAPI/Cloudflare Worker webhook router with Slack instant alerts on charge failures and automated retry queue.',
    'Beginner (< 1 week)',
    '$400 - $800 setup',
    '["Search r/SaaS and r/stripe for recent webhook failed or dispute alert complaints", "Publish an open-source starter repo for Stripe webhook dead-letter alerts", "Offer a fixed-price Stripe Webhook Health Check audit"]'
),
(
    3, 1,
    'Internal Knowledge-Base Chatbots for Operations Teams',
    'Remote marketing agencies, customer support teams, and real estate offices',
    'Onboarding new team members is slowed down by repetitive questions already answered in Notion/Google Docs.',
    'Every team has internal SOP documentation scattered across Google Docs. Simple RAG bots provide immediate productivity gains.',
    92.0, 70.0, 85.0, 75.0, 88.0, 82.0, 'High',
    'Slack-integrated LangChain/OpenAI bot connected to team Google Drive folder with source doc citations.',
    'Intermediate (1-2 weeks)',
    '$1,000 - $2,500 setup',
    '["Search r/agency and r/smallbusiness for onboarding or documentation bottlenecks", "Build a demo Slack bot answering questions from a sample public company handbook", "Offer a 7-day trial knowledge bot for marketing agencies with 10+ employees"]'
);
