from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.service import ServiceCategory, UserServiceProfile, UserKeywordRule
from app.models.user import User
from app.models.ai import AIProviderConfig
from app.models.notification import TelegramConfig
from app.models.audit import SourceScanState
from app.services.community_trial_service import CommunityTrialService
from app.security import get_password_hash

STARTER_CATEGORIES = [
    {
        "slug": "ai-agents-automation",
        "name": "AI Agents & Workflow Automation",
        "description": "Autonomous agents, LangChain/LlamaIndex agents, customer service agents, and automated task chains.",
        "icon": "Bot",
        "default_keywords": ["ai agent", "autonomous agent", "workflow automation", "automate process", "langchain", "llamaindex", "crewai"],
        "default_synonyms": ["task automation", "bot assistant", "ai pipeline", "automated workflows"],
        "default_problems": ["Manual repetitive operations taking up team hours", "Inconsistent customer handling", "Disconnected software systems"],
        "default_deliverables": ["Custom Python/Node agent system", "Webhook triggers & queue handling", "Testing suite and deployment docs"],
        "default_tech": ["Python", "FastAPI", "OpenAI/Claude API", "LangChain", "Docker", "PostgreSQL"],
        "default_prohibited_claims": ["Never claim to guarantee 100% autonomous zero-error execution without human in the loop."]
    },
    {
        "slug": "n8n-make-zapier",
        "name": "n8n, Make, Zapier & Integration Development",
        "description": "No-code / low-code workflow integration, webhook routing, data synchronizations, and CRM pipes.",
        "icon": "Workflow",
        "default_keywords": ["n8n", "make.com", "zapier", "integromat", "webhook integration", "sync data", "automate crm"],
        "default_synonyms": ["low-code automation", "api piping", "system integration", "workflow orchestration"],
        "default_problems": ["Data entered in Typeform not syncing to Airtable/HubSpot", "Slow lead response times", "Fragmented toolstack"],
        "default_deliverables": ["Documented workflow scenario", "Error alerting via Slack/Telegram", "Sandbox testing before production go-live"],
        "default_tech": ["n8n", "Make", "Zapier", "REST APIs", "Webhooks", "JSON"],
        "default_prohibited_claims": ["Do not claim unlimited free executions on third-party SaaS tiers."]
    },
    {
        "slug": "ai-llm-integrations",
        "name": "AI & LLM Integrations",
        "description": "Connecting proprietary applications with OpenAI, Anthropic, Gemini, or open-source local LLMs.",
        "icon": "Cpu",
        "default_keywords": ["llm integration", "openai api", "claude api", "gemini integration", "vector database", "rag", "embeddings"],
        "default_synonyms": ["semantic search", "rag pipeline", "ai feature development", "generative ai"],
        "default_problems": ["Need to query internal documents with AI", "Expensive or inaccurate off-the-shelf SaaS", "Privacy/retention concerns"],
        "default_deliverables": ["RAG pipeline with Pinecone/pgvector", "API wrapper with fallback models", "Prompt engineering & evaluations"],
        "default_tech": ["Python", "pgvector", "FastAPI", "OpenAI", "Anthropic", "ChromaDB"],
        "default_prohibited_claims": ["Never promise zero AI hallucinations; specify grounding techniques used instead."]
    },
    {
        "slug": "python-scripting-automation",
        "name": "Python Scripting & Task Automation",
        "description": "Custom scripts, scheduled scrapers, data processing, file manipulations, and internal tools.",
        "icon": "Terminal",
        "default_keywords": ["python script", "automate python", "cron job", "batch processing", "file conversion", "selenium", "playwright"],
        "default_synonyms": ["cli tool", "backend script", "data cleaning script", "scheduled job"],
        "default_problems": ["Manual CSV/Excel cleanup takes hours", "Need to extract public data reliably", "Legacy tool lacks export features"],
        "default_deliverables": ["Clean, commented Python 3 script", "requirements.txt and Docker setup", "Error handling and logging"],
        "default_tech": ["Python 3", "Pandas", "Requests", "Playwright", "SQLite"],
        "default_prohibited_claims": ["Do not promise scraping sites that explicitly ban bot traffic or require illegal bypasses."]
    },
    {
        "slug": "web-landing-development",
        "name": "Website & Landing-Page Development",
        "description": "High-converting modern landing pages, marketing sites, and full-stack web applications.",
        "icon": "Globe",
        "default_keywords": ["build website", "landing page developer", "nextjs developer", "react website", "redesign website", "web developer needed"],
        "default_synonyms": ["frontend developer", "portfolio site", "saas landing page", "responsive website"],
        "default_problems": ["Current website is slow, outdated, and fails to convert visitors", "Need a product launch page within 1 week"],
        "default_deliverables": ["Responsive Next.js/React website", "Lighthouse 95+ performance", "Analytics & contact form integration"],
        "default_tech": ["Next.js", "React", "TypeScript", "Tailwind CSS", "Vercel / Render"],
        "default_prohibited_claims": ["Never guarantee top #1 Google rank overnight; promise technical SEO fundamentals."]
    },
    {
        "slug": "bug-fixing-maintenance",
        "name": "Bug Fixing & Codebase Maintenance",
        "description": "Diagnosing backend/frontend bugs, resolving deployment failures, updating dependencies, and performance tuning.",
        "icon": "Wrench",
        "default_keywords": ["fix bug", "broken code", "error in code", "debug python", "debug react", "troubleshoot code", "website down"],
        "default_synonyms": ["code repair", "emergency developer", "hotfix", "issue resolution"],
        "default_problems": ["Production app throwing 500 errors", "Memory leak causing server crashes", "Dependency mismatch after upgrade"],
        "default_deliverables": ["Root cause analysis report", "Clean PR / patch fixing the bug", "Regression test preventing reoccurrence"],
        "default_tech": ["Python", "JavaScript", "TypeScript", "Docker", "Git", "Linux"],
        "default_prohibited_claims": ["Never claim a bug is trivial before seeing the source code and error traceback."]
    },
    {
        "slug": "data-dashboards-spreadsheets",
        "name": "Data Analysis, Dashboards & Spreadsheet Automation",
        "description": "Interactive analytics dashboards, Google Sheets / Excel formulas and macros, data visualization.",
        "icon": "BarChart3",
        "default_keywords": ["build dashboard", "data analysis", "google sheets automation", "excel macro", "looker studio", "metabase"],
        "default_synonyms": ["bi dashboard", "kpi reporting", "data visualization", "sales tracker"],
        "default_problems": ["Blind to key revenue metrics", "Spreadsheets breaking under large row counts", "Manual weekly reporting"],
        "default_deliverables": ["Interactive dashboard", "Automated weekly email report", "Clean consolidated data warehouse/DB"],
        "default_tech": ["Python", "SQL", "Streamlit", "PostgreSQL", "Google Sheets API"],
        "default_prohibited_claims": ["Do not claim insights from unverified or incomplete sample data."]
    },
    {
        "slug": "api-webhooks",
        "name": "API Integration & Webhook Development",
        "description": "Connecting third-party SaaS APIs, creating secure webhook receivers, and custom API proxies.",
        "icon": "Link",
        "default_keywords": ["api integration", "stripe webhook", "integrate api", "connect api", "rest api developer", "graphql"],
        "default_synonyms": ["api wrapper", "backend webhook", "payment gateway integration", "third-party api"],
        "default_problems": ["Stripe payments not updating customer status in database", "Third-party webhook dropping events"],
        "default_deliverables": ["Idempotent webhook handler", "Signature verification", "Retry queue with dead-letter logging"],
        "default_tech": ["FastAPI", "Node.js", "Redis", "Stripe API", "PostgreSQL"],
        "default_prohibited_claims": ["Do not claim third-party APIs have 100% uptime."]
    },
    {
        "slug": "crm-lead-management",
        "name": "CRM Implementation & Lead Management",
        "description": "HubSpot, Salesforce, Pipedrive, and custom CRM setup, automated follow-up funnels, and data hygiene.",
        "icon": "Users",
        "default_keywords": ["crm setup", "hubspot developer", "pipedrive automation", "lead tracking", "sales funnel automation"],
        "default_synonyms": ["crm consultant", "lead pipe", "sales automation", "inbound lead routing"],
        "default_problems": ["Sales team losing track of inbound leads", "No automatic follow-up sequence", "Duplicate contact records"],
        "default_deliverables": ["Custom pipeline stages", "Automated email sequences", "Real-time Slack notification on new deal"],
        "default_tech": ["HubSpot", "Pipedrive", "Airtable", "Webhooks", "Zapier/n8n"],
        "default_prohibited_claims": ["Never claim guaranteed closed sales; focus on response speed and lead retention."]
    },
    {
        "slug": "cloud-devops-database",
        "name": "Cloud Deployment, DevOps & Database Optimization",
        "description": "Dockerizing applications, Render/AWS/DigitalOcean deployments, Postgres tuning, index optimization, and CI/CD.",
        "icon": "Cloud",
        "default_keywords": ["deploy app", "dockerize app", "render deployment", "aws setup", "slow postgres query", "database optimization"],
        "default_synonyms": ["cloud engineer", "devops freelance", "infrastructure setup", "sql tuning"],
        "default_problems": ["App works locally but fails on cloud", "High monthly AWS bill", "Database queries timing out under load"],
        "default_deliverables": ["Dockerfile and CI/CD pipeline", "Optimized database indexes and EXPLAIN ANALYZE report", "Monitoring alerts"],
        "default_tech": ["Docker", "Render", "PostgreSQL", "GitHub Actions", "Linux", "Nginx"],
        "default_prohibited_claims": ["Do not claim zero-downtime without high-availability infrastructure."]
    }
]


async def seed_database(db: AsyncSession) -> None:
    """Seeds initial categories, default demo user, and system scanner state if empty."""
    # 1. Seed Categories
    for cat_data in STARTER_CATEGORIES:
        stmt = select(ServiceCategory).where(ServiceCategory.slug == cat_data["slug"])
        existing = (await db.execute(stmt)).scalar_one_or_none()
        if not existing:
            cat = ServiceCategory(
                slug=cat_data["slug"],
                name=cat_data["name"],
                description=cat_data["description"],
                icon=cat_data["icon"],
                is_starter=True
            )
            db.add(cat)
    
    # 2. Seed Default Demo User
    demo_email = "demo@freelancefinder.io"
    user_stmt = select(User).where(User.email == demo_email)
    user = (await db.execute(user_stmt)).scalar_one_or_none()
    
    if not user:
        user = User(
            email=demo_email,
            password_hash=get_password_hash("demo123456"),
            full_name="Alex Mercer (Freelance AI Specialist)",
            timezone="America/New_York",
            is_active=True,
            is_superuser=True
        )
        db.add(user)
        await db.flush()

        # Seed initial service profiles for the demo user
        demo_profiles = [
            UserServiceProfile(
                user_id=user.id,
                service_name="AI Agents & Workflow Automation",
                category="AI Agents & Workflow Automation",
                description="I build reliable autonomous AI agents, workflow automations, and LLM-powered background pipelines for startups and SMBs.",
                keywords=["ai agent", "workflow automation", "automate process", "langchain", "llamaindex", "automate", "task automation", "bot"],
                synonyms=["agentic workflow", "ai pipeline", "custom bot", "autonomous script"],
                problems_solved=["Manual data entry and copy-pasting across tools", "Delayed response to inbound customer requests", "Complex multi-step tasks requiring AI triage"],
                deliverables=["Turnkey Python agent service", "Webhook integration & error alert system", "14 days post-launch warranty & documentation"],
                technologies=["Python", "FastAPI", "OpenAI API", "Claude API", "PostgreSQL", "Docker"],
                min_budget=300.0,
                preferred_clients=["Small business owners", "SaaS founders", "Agency directors"],
                excluded_work=["WordPress plugins", "crypto pump-and-dump bots"],
                experience_level="Senior / Specialist (5+ years)",
                portfolio_urls=["https://github.com/example/ai-agent-demo"],
                tone="Practical, consultative, direct, and empathetic",
                prohibited_claims=["Do not guarantee 100% autonomous zero-error accuracy without human oversight.", "Do not promise specific dollar revenues."],
                is_active=True
            ),
            UserServiceProfile(
                user_id=user.id,
                service_name="n8n, Make & Zapier Integrations",
                category="n8n, Make, Zapier & Integration Development",
                description="End-to-end integration between CRMs, email marketing, payment systems, and internal communication channels.",
                keywords=["n8n", "make.com", "zapier", "integromat", "webhook integration", "crm automation", "sync data"],
                synonyms=["low-code automation", "api connector", "webhook listener"],
                problems_solved=["Disjointed lead flow between website and sales CRM", "Manual follow-ups causing missed opportunities"],
                deliverables=["Fully tested scenario in n8n/Make", "Fallback error notification to Slack/Telegram", "Video walkthrough"],
                technologies=["n8n", "Make", "Zapier", "Airtable", "Stripe API", "Webhooks"],
                min_budget=250.0,
                preferred_clients=["Growth agencies", "E-commerce brands", "Consultants"],
                excluded_work=["On-premise enterprise ERPs like SAP"],
                experience_level="Senior Specialist",
                portfolio_urls=[],
                tone="Friendly, solution-oriented, clear",
                prohibited_claims=["Never promise unlimited free tier usage on third party SaaS."],
                is_active=True
            ),
            UserServiceProfile(
                user_id=user.id,
                service_name="Python Scripting & Data Automation",
                category="Python Scripting & Task Automation",
                description="Custom Python tools, scheduled scripts, report generators, and data processors that eliminate tedious manual computer tasks.",
                keywords=["python script", "automate python", "cron job", "batch processing", "selenium", "playwright", "script developer"],
                synonyms=["cli tool", "background task", "automation script"],
                problems_solved=["Hours spent weekly formatting CSVs and spreadsheets", "Needing custom API bridges without off-the-shelf software"],
                deliverables=["Clean Python script with detailed README", "Docker container or one-click executable", "Log rotation"],
                technologies=["Python 3.12+", "Pandas", "Requests", "Playwright", "SQLite"],
                min_budget=200.0,
                preferred_clients=["Founders", "Researchers", "Operations managers"],
                excluded_work=["Bypassing CAPTCHAs or illegal data access"],
                experience_level="Specialist",
                portfolio_urls=[],
                tone="Technical yet accessible, efficient",
                prohibited_claims=["Do not claim to bypass sites with strict terms banning automation."],
                is_active=True
            )
        ]
        for p in demo_profiles:
            db.add(p)

        # Seed keyword rules
        rule = UserKeywordRule(
            user_id=user.id,
            required_keywords=[],
            optional_keywords=["looking for", "need developer", "need help", "hiring", "automate", "build", "willing to pay", "budget"],
            negative_keywords=["[FOR HIRE]", "for hire", "selling", "crypto token", "tutor needed for homework", "free advice"],
            target_subreddits=["forhire", "freelance_forhire", "freelance", "smallbusiness", "startups", "automation", "webdev", "Python"],
            excluded_subreddits=["slavelabour", "free"],
            language="en",
            max_post_age_hours=72,
            min_intent_score=50,
            min_relevance_threshold=50
        )
        db.add(rule)

        # Seed AI Provider Config (OpenRouter default)
        ai_cfg = AIProviderConfig(
            user_id=user.id,
            provider_type="openrouter",
            selected_model_classification="meta-llama/llama-3.3-70b-instruct",
            selected_model_proposal="anthropic/claude-3.5-haiku",
            daily_token_limit=250000,
            daily_spend_limit=10.0,
            max_calls_per_scan=15,
            is_active=True
        )
        db.add(ai_cfg)

        # Seed Telegram Config (disabled initially, ready to connect)
        tg_cfg = TelegramConfig(
            user_id=user.id,
            is_enabled=False,
            min_lead_score=70,
            high_priority_only=True,
            include_ai_draft=True,
            send_daily_market_report=True,
            quiet_hours_start="23:00",
            quiet_hours_end="08:00",
            cooldown_seconds=60,
            daily_limit=50
        )
        db.add(tg_cfg)

    # 3. Seed Source Scan State
    state_stmt = select(SourceScanState).where(SourceScanState.source_name == "reddit_feed")
    scan_state = (await db.execute(state_stmt)).scalar_one_or_none()
    if not scan_state:
        scan_state = SourceScanState(
            source_name="reddit_feed",
            posts_examined_count=0,
            health_status="healthy"
        )
    # 4. Seed Starter Candidate Communities
    try:
        user_stmt = select(User).where(User.username == "demo_agency").limit(1)
        demo_u = (await db.execute(user_stmt)).scalar_one_or_none()
        u_id = demo_u.id if demo_u else None
        await CommunityTrialService.generate_candidate_suggestions(db, u_id)
    except Exception as c_err:
        pass

    await db.commit()
