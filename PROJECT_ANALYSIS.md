# Reddit Freelance Lead Finder & AI Outreach Assistant
## Comprehensive Technical Analysis & Engineering Specification

> **Target Audience:** AI Engineers, Backend Systems Architects, Full-Stack Developers, and DevOps Engineers tasked with debugging, evaluating, deploying, or extending this codebase.
> **Date:** October 2026
> **Repository Root:** `/home/srujan/Documents/GitHub/Reddit-Leads-Finder`

---

## 1. Project Overview

### 1.1 Purpose & Problem Statement
Freelance software engineers, automation specialists, and boutique agencies often spend 2 to 4 hours daily manually scanning Reddit communities (such as `r/forhire`, `r/freelance_forhire`, `r/smallbusiness`, `r/Python`, `r/automation`) to uncover potential client engagements. Manual discovery suffers from several systemic inefficiencies:
1. **High Noise-to-Signal Ratio:** Over 98% of posts in commercial subreddits are job seekers advertising their own services (`[FOR HIRE]`), academic homework requests, unpaid/equity solicitations, corporate full-time W-2 job posts, or showcase projects.
2. **Speed-to-Lead Advantage:** On Reddit, commercial clients typically receive 20–50 responses within the first 1–2 hours. Inquiries sent after 6 hours suffer from steep response decay.
3. **Generic & Spammy Outreach:** Freelancers who copy-paste identical generic pitches are routinely ignored or banned by moderators. Crafting high-converting, empathetic proposals that reference specific client pain points takes significant manual effort.

**Reddit Freelance Lead Finder** is a production-grade, autonomous platform designed to solve these problems by continuously monitoring target Reddit communities in real-time, executing non-autoregressive pre-filtering and explainable multi-signal scoring (0–100), generating personalized anti-hallucinatory outreach proposals via LLMs, and delivering instant notifications through Telegram with inline DM drafts and dashboard links.

### 1.2 Core Workflow Summary
```
Reddit Source (Arctic Shift Mirror / Public RSS / OAuth)
                        │
                        ▼ (Batched extraction every 5-6 min)
           Heuristic Disqualification Filter
  (Drops [FOR HIRE], showcases, essays, W-2 jobs, homework, spam)
                        │
                        ▼
         TypeSafe AI Jev System One Decision Engine
       (Non-autoregressive hiring probability & suitability)
                        │
                        ▼
      Explainable 6-Signal Scoring Engine (0 - 100)
   (Buying intent, service match, recency, specificity, budget)
                        │
                        ▼
   OpenRouter AI Outreach Generator (Anti-Injection Delimited)
 (Produces <120w Reddit DM, detailed proposal, discovery questions)
                        │
                        ▼
           Database Persistence & Deduplication
      (DiscoveredPosts, Leads, GeneratedMessages)
                        │
                        ▼
      Telegram Notification Outbox & Quiet Hours Dispatcher
 (Rich HTML alert + 1-tap DM draft + Bidirectional webhook bot)
```

### 1.3 Target Users & Primary Personas
- **Freelance Developers & Automation Engineers:** Individuals specializing in Python, Next.js, n8n, Make, Zapier, scraping, and AI agent development looking for contract work.
- **Boutique Agencies & Technical Consultancies:** Teams tracking demand signals in subreddits like `r/smallbusiness` and `r/startups` where founders articulate business bottlenecks without posting explicit job listings.
- **Solo SaaS Founders:** Technical founders identifying cross-community demand vs. supply gaps to validate new micro-SaaS niches via the built-in Daily Market Research Engine.

### 1.4 Dual-Runtime Deployment Architecture
A distinctive technical feature of this codebase is that it contains **two fully functional backend runtimes** that share the same data model, business logic, scoring formulas, and static frontend:
1. **Serverless Edge Runtime (Cloudflare Workers + D1):** A zero-cost, 100% Free Tier deployment built in TypeScript running on V8 Isolates with Cloudflare D1 (serverless SQLite at edge), Cron Triggers, and Static Assets (`worker/index.ts`).
2. **Containerized Linux Runtime (FastAPI + SQLAlchemy + PostgreSQL):** A 24/7 unified container service built in Python 3.12+ running an async background polling scheduler (`backend/app/main.py`), targeted for deployment on Render, Docker Compose, or private Linux servers.

---

## 2. Tech Stack

The application employs modern, battle-tested technologies divided across the edge/cloud layers, backend services, database storage, and client interface.

| Layer | Component | Version / Technology | Key Responsibilities | Source Manifest |
| :--- | :--- | :--- | :--- | :--- |
| **Edge Serverless** | Cloudflare Workers | Node.js Compat, ES2022 | Serverless API router, Cron trigger scheduler, outbox processor | [wrangler.jsonc](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/wrangler.jsonc) |
| **Edge Database** | Cloudflare D1 | SQLite 3 at Edge | Serverless persistent relational storage for users, leads, posts, outbox | [wrangler.jsonc](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/wrangler.jsonc) |
| **Python Backend** | FastAPI | `^0.115.0` | Async REST API, OpenAPI docs, multi-tenant auth, health monitoring | [requirements.txt](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/requirements.txt) |
| **Python Database ORM** | SQLAlchemy | `^2.0.35` (Async) | Async relational mapping, connection pooling, migrations | [database.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/database.py) |
| **Database Drivers** | aiosqlite / asyncpg | `aiosqlite 0.20.0`, `asyncpg 0.29.0` | Async database drivers for SQLite (dev/test) and PostgreSQL (prod) | [requirements.txt](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/requirements.txt) |
| **Database Migrations** | Alembic & SQL scripts | `alembic 1.13.3`, D1 SQL migrations | Dual schema migrations for PostgreSQL/SQLite and Cloudflare D1 | [migrations/](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations) |
| **Frontend Framework** | Next.js | `^14.2.18` (App Router) | KPI dashboard, lead review interface, proposal editor, settings UI | [package.json](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/package.json) |
| **Frontend Bundling** | Static HTML Export | `output: "export"` in `next.config.mjs` | Compiled into zero-runtime static SPA assets in `frontend/out` | [next.config.mjs](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/next.config.mjs) |
| **Styling & UI** | Tailwind CSS | `^3.4.14`, Lucide Icons | Responsive modern UI, dark theme accents, accessible status badges | [tailwind.config.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/tailwind.config.ts) |
| **Reddit Ingestion (Default)**| Arctic Shift API | HTTP REST Mirror | Zero-key, real-time public Reddit submission index across 22+ subreddits | [reddit.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/reddit.ts) |
| **Reddit Ingestion (Direct)** | Reddit RSS Clusters | Atom/XML (`/r/.../new/.rss`) | Keyless fallback directly querying Reddit's native public Atom feeds | [reddit.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/reddit.ts#L237) |
| **Reddit Ingestion (Official)**| Reddit OAuth2 API | `client_credentials` | Optional official Reddit API access via standard OAuth2 script app | [reddit_client.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/reddit_client.py) |
| **System One AI Decision** | TypeSafe AI Jev | `/v1/systemone` | Non-autoregressive fast classification, ad filtering, score calibration | [typesafe_jev.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/ai/typesafe_jev.py) |
| **Generative LLM Engine** | OpenRouter AI API | REST API (`/chat/completions`) | Multimodal LLMs: DeepSeek V3/R1, Claude 3.5 Haiku, Gemini 2.0, GPT-4o-mini | [generator.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/ai/generator.py) |
| **Push Notifications** | Telegram Bot API | HTTPS REST (`/sendMessage`) | Rich HTML formatted alerts, quiet hours deferral, command webhooks | [telegram.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/telegram.ts) |
| **Cryptography & Security** | Web Crypto / Fernet / bcrypt | WebCrypto, `cryptography`, `bcryptjs` | AES-CBC / Fernet secret encryption at rest, bcrypt passwords, HS256 JWT | [security.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/security.py) |
| **Testing Framework** | pytest & tsx | `pytest 9.1.1`, `anyio`, `tsx 4.23.15` | Automated test suites for Python backend (27 tests) and Worker | [package.json](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/package.json) |

---

## 3. Architecture

### 3.1 High-Level Architecture Diagram (Mermaid)

```mermaid
graph TD
    subgraph Data Sources ["Reddit Ingestion Layer"]
        AS[Arctic Shift API Mirror<br/>photon-reddit.com]
        RSS[Reddit Native RSS Feeds<br/>reddit.com/r/.../new/.rss]
        OAUTH[Reddit Official OAuth2<br/>oauth.reddit.com]
        DEMO[Deterministic Demo Simulator<br/>demo_reddit_data]
    end

    subgraph Runtimes ["Execution Environments"]
        subgraph CFW ["Cloudflare Edge Runtime (Free Tier)"]
            CF_CRON[Cloudflare Cron Triggers<br/>*/6 * * * * & 0 2 * * *]
            CF_WORKER[Worker Isolate router / index.ts]
            CF_SCORER[ScoringEngine & Pre-Filter]
            CF_TG[Telegram Service & Webhook Bot]
            CF_ASSETS[Static Asset Handler<br/>frontend/out SPA]
        end

        subgraph PYTHON ["Containerized Runtime (Render / Docker)"]
            PY_FASTAPI[FastAPI Backend / main.py]
            PY_SCHED[Async MonitoringScheduler loop]
            PY_SCORER[LeadScoringEngine]
            PY_SPA[Embedded Static File Server]
        end
    end

    subgraph AI Layer ["Intelligence & Decision Layer"]
        JEV[TypeSafe AI Jev Decision Engine<br/>Non-Autoregressive System One]
        JEV_SIM[Calibrated Deterministic Local Simulator]
        OPENROUTER[OpenRouter AI Gateway<br/>DeepSeek / Claude / Gemini / GPT-4o]
        HEURISTIC[Calibrated Heuristic Fallback Generator]
    end

    subgraph Storage ["Durable Persistence Layer"]
        D1[(Cloudflare D1 SQLite<br/>Edge Global)]
        PG[(PostgreSQL / SQLite<br/>Production Server)]
    end

    subgraph Client ["User Interfaces & Notifications"]
        SPA[Next.js 14 Dashboard UI<br/>KPIs / Leads / Services / Settings]
        TG_APP[Telegram Mobile / Desktop App<br/>Push Alerts & Command Bot]
    end

    %% Ingestion flows
    AS -->|Live Submissions| CF_WORKER
    RSS -->|Resilient Fallback| CF_WORKER
    OAUTH -->|If Keys Configured| CF_WORKER
    DEMO -->|If Demo Mode Active| CF_WORKER

    AS -->|Live Submissions| PY_SCHED
    OAUTH -->|If Keys Configured| PY_SCHED
    DEMO -->|If Demo Mode Active| PY_SCHED

    %% Processing flows
    CF_CRON -->|Triggers Every 6m| CF_WORKER
    CF_WORKER --> CF_SCORER
    PY_SCHED --> PY_SCORER

    CF_SCORER -->|Top Candidates| JEV
    CF_SCORER -.->|Offline / No Key| JEV_SIM
    PY_SCORER -->|Top Candidates| JEV
    PY_SCORER -.->|Offline / No Key| JEV_SIM

    CF_WORKER -->|Generate Outreach| OPENROUTER
    CF_WORKER -.->|No Key / Error| HEURISTIC
    PY_SCHED -->|Generate Outreach| OPENROUTER
    PY_SCHED -.->|No Key / Error| HEURISTIC

    %% Persistence flows
    CF_WORKER <-->|D1 Bindings| D1
    PY_FASTAPI <-->|SQLAlchemy Async| PG
    PY_SCHED <-->|SQLAlchemy Async| PG

    %% Outbound delivery
    CF_WORKER -->|Outbox Dispatch & Webhook| CF_TG
    CF_TG -->|HTML Alerts| TG_APP
    TG_APP -->|Commands: /health /scan /stats| CF_TG
    PY_SCHED -->|Telegram Dispatch| TG_APP

    %% Frontend serving
    CF_ASSETS --> SPA
    PY_SPA --> SPA
    SPA <-->|REST API /api/v1| CF_WORKER
    SPA <-->|REST API /api/v1| PY_FASTAPI
```

### 3.2 Component Interactions & Data Flow
1. **Trigger Phase:** Every 6 minutes (Cloudflare Cron Trigger `*/6 * * * *` or Python background loop), the scheduler queries active user service profiles and keyword rules.
2. **Reddit Ingestion Phase:** The engine queries Arctic Shift across prioritized subreddits (`r/forhire`, `r/smallbusiness`, `r/automation`, etc.). If Arctic Shift returns HTTP 429, it falls back to Reddit Public RSS clusters. If official OAuth keys are present, it queries `oauth.reddit.com`.
3. **Deduplication Phase:** Discovered posts are upserted into `discovered_posts` based on the unique `reddit_post_id` (`t3_xxxxxx`). Existing posts have scores and comment counts refreshed; new posts are marked for lead qualification.
4. **Pre-Filtering (Cost Shield):** Posts are evaluated by `evaluatePreFilter()`. Posts with self-promotional flairs, `[FOR HIRE]` regex patterns, project showcases, corporate W-2 recruitment, or discussion megathreads are discarded immediately without invoking LLMs.
5. **Multi-Signal Qualification & Scoring:** Posts passing pre-filtering are scored on an explainable 0–100 scale across 6 signals. Posts failing the **Buying Intent Hard Gate** (`buying_intent_score < 8`) receive an automatic 0.
6. **AI Decision & Outreach Generation:** Top qualifying candidates are evaluated with the TypeSafe AI Jev decision model (`/v1/systemone`) and formatted into anti-injection prompts for OpenRouter (e.g. DeepSeek V3, Claude 3.5 Haiku) to produce structured DM drafts and proposals.
7. **Outbox Enqueuing & Push Dispatch:** Leads meeting user priority and score thresholds are enqueued in `notification_outbox`. The outbox worker evaluates quiet hours and dispatches formatted HTML messages to the Telegram Bot API.

---

## 4. Codebase Structure

The codebase is organized into clean, modular directories separating the serverless edge worker, containerized Python backend, Next.js frontend, database migrations, and deployment configs.

```
/home/srujan/Documents/GitHub/Reddit-Leads-Finder
├── backend/                        # Python 3.12+ FastAPI backend & background worker
│   ├── alembic/                    # SQLAlchemy database migrations
│   ├── app/
│   │   ├── models/                 # SQLAlchemy 2.0 ORM database models
│   │   │   ├── ai.py               # AIProviderConfig, AIUsageRecord
│   │   │   ├── audit.py            # SourceScanState, ScheduledJobRun, ApplicationAuditEvent
│   │   │   ├── lead.py             # Lead, GeneratedMessage, LeadStatusHistory
│   │   │   ├── market.py           # MarketResearchRun, MarketNiche, MarketEvidence
│   │   │   ├── notification.py     # TelegramConfig, NotificationOutbox
│   │   │   ├── post.py             # DiscoveredPost
│   │   │   ├── service.py          # ServiceCategory, UserServiceProfile, UserKeywordRule
│   │   │   └── user.py             # User (multi-tenant tenant entity)
│   │   ├── routers/                # FastAPI APIRouter endpoint definitions
│   │   │   ├── auth.py             # JWT login, registration, export-data, delete-account
│   │   │   ├── discovery.py        # /discovery/status, /discovery/scan-now
│   │   │   ├── health.py           # /health status and diagnostics
│   │   │   ├── leads.py            # Lead querying, status update, message edit, regenerate
│   │   │   ├── market.py           # Market research runs, niches save/dismiss
│   │   │   ├── services.py         # Service profiles & keyword rule CRUD
│   │   │   └── settings.py         # Reddit, AI, Telegram, and TypeSafe config & tests
│   │   ├── schemas/                # Pydantic v2 validation models
│   │   ├── services/               # Core business services
│   │   │   ├── ai/                 # AI provider clients
│   │   │   │   ├── antigravity.py  # Google Antigravity OAuth adapter status check
│   │   │   │   ├── generator.py    # Prompt injection defense & structured proposal generator
│   │   │   │   ├── openrouter.py   # OpenRouter API client with token & cost tracking
│   │   │   │   └── typesafe_jev.py # TypeSafe AI Jev System One decision engine & simulator
│   │   │   ├── demo_reddit_data.py # Realistic simulated posts for offline demo mode
│   │   │   ├── market_research.py  # Cross-community niche demand/supply analyzer
│   │   │   ├── reddit_client.py    # Reddit client (OAuth, Arctic Shift, rate limiting)
│   │   │   ├── scheduler.py        # 24/7 MonitoringScheduler loop & outbox worker
│   │   │   ├── scoring_engine.py   # Explainable 6-signal multi-factor scoring (0-100)
│   │   │   ├── seed_data.py        # Seed starter categories, demo user, service profiles
│   │   │   └── telegram_service.py # Telegram formatting, HTML escaping, quiet hours
│   │   ├── config.py               # Pydantic BaseSettings environment configuration
│   │   ├── database.py             # Async engine, AsyncSessionLocal, Base declarative
│   │   ├── main.py                 # FastAPI application, CORS, lifespan, SPA mounting
│   │   └── security.py             # Fernet encryption, bcrypt passwords, JWT tokens
│   ├── requirements.txt            # Python dependencies
│   └── tests/                      # 27 comprehensive pytest tests
├── frontend/                       # Next.js 14 Web Application
│   ├── src/
│   │   ├── app/                    # Next.js App Router pages
│   │   │   ├── page.tsx            # KPI Dashboard & quick-action scan trigger
│   │   │   ├── layout.tsx          # App navigation layout with sidebar
│   │   │   ├── globals.css         # Tailwind directives and CSS variables
│   │   │   ├── leads/              # Lead management, filterable feed, DM editor
│   │   │   ├── market/             # Market research explorer & niche importer
│   │   │   ├── services/           # Service profiles & keyword rules editor
│   │   │   └── settings/           # Reddit, AI, TypeSafe, Telegram configuration
│   │   ├── components/             # Reusable UI widgets and badges
│   │   └── lib/                    # api.ts (client fetch wrappers) and types.ts
│   ├── next.config.mjs             # Static export configuration (`output: "export"`)
│   ├── package.json                # Frontend npm dependencies
│   └── tailwind.config.ts          # Tailwind color tokens and styling rules
├── worker/                         # Cloudflare Workers TypeScript Edge Implementation
│   ├── ai.ts                       # OpenRouter proposal generator & heuristic fallback
│   ├── auth.ts                     # Web Crypto HMAC-SHA256 JWT, bcryptjs, maskSecret
│   ├── index.ts                    # Edge worker router, Cron triggers, outbox dispatcher
│   ├── market.ts                   # Edge market research engine & D1 persistence
│   ├── reddit.ts                   # Arctic Shift mirror, Reddit RSS parser, OAuth client
│   ├── scoring.ts                  # Heuristic pre-filter, TypeSafe Jev client, 6-signal scoring
│   ├── telegram.ts                 # Telegram HTML formatter, quiet hours, webhook bot
│   ├── types.ts                    # TypeScript interfaces for D1 schema & Env bindings
│   └── worker.test.ts              # Native TypeScript test runner for Worker logic
├── migrations/                     # Cloudflare D1 SQL Migrations
│   ├── 0001_initial_schema.sql     # Complete D1 tables, indexes, and constraints
│   ├── 0002_seed_data.sql          # Seed demo user, 10 starter categories, 3 profiles
│   └── 0003_telegram_priority_filter.sql # Adds priority_filter column to telegram_configs
├── docs/                           # Architecture specifications & documentation
│   └── TYPESAFE_JEV.md             # In-depth TypeSafe AI Jev decision engine documentation
├── Dockerfile                      # Production multi-stage Docker build (FastAPI + SPA)
├── docker-compose.yml              # Local PostgreSQL + Backend orchestration
├── render.yaml                     # Render Blueprint for zero-downtime 24/7 web service
├── wrangler.jsonc                  # Cloudflare Workers configuration, crons, assets, D1
├── package.json                    # Root npm scripts (build, test, deploy, migrate)
├── DEPLOY_CLOUDFLARE.md            # Step-by-step $0/mo Cloudflare Workers deployment guide
└── README.md                       # High-level architecture, feature guide, and overview
```

---

## 5. Reddit Scraping

### 5.1 Ingestion Sources & Precedence
The platform implements a resilient three-tier ingestion strategy designed to guarantee continuous discovery without being blocked by Reddit's aggressive anti-bot protections:

```
                  ┌──────────────────────────────────────────────┐
                  │ Does user provide REDDIT_CLIENT_ID & SECRET? │
                  └──────────────────────┬───────────────────────┘
                                         │
                     ┌───────────────────┴───────────────────┐
                    YES                                      NO
                     │                                       │
                     ▼                                       ▼
        [Official Reddit OAuth2]             [Arctic Shift Live Mirror]
     Client Credentials Bearer Token       https://arctic-shift.photon-reddit.com
     https://oauth.reddit.com/r/.../new      (Default Zero-Key Provider)
                     │                                       │
                     │ (If rate limited or 429)              │ (If rate limited or down)
                     └───────────────────┬───────────────────┘
                                         ▼
                            [Native Reddit Public RSS]
                         https://www.reddit.com/r/.../new/.rss
                                         │
                                         │ (If REDDIT_DEMO_MODE=true)
                                         ▼
                            [Deterministic Demo Generator]
                               5 Realistic Client Posts
```

1. **Tier 1: Official Reddit OAuth2 API (Optional)**
   - Used when `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` are supplied in environment variables or Wrangler secrets.
   - Endpoint: `https://www.reddit.com/api/v1/access_token` with `grant_type=client_credentials`.
   - Queries `https://oauth.reddit.com/r/{subs}/new.json?limit=250&after={cursor}`.
   - Parses `x-ratelimit-remaining` and `x-ratelimit-reset` HTTP headers to throttle execution.
2. **Tier 2: Arctic Shift Real-Time Reddit Mirror (Default Active Provider)**
   - Used out of the box when official keys are omitted and `REDDIT_DEMO_MODE=false`.
   - Endpoint: `https://arctic-shift.photon-reddit.com/api/posts/search?subreddit={sub}&limit={limit}`.
   - **Zero API keys, zero authentication, zero proxy overhead.** Queries the public open-source Arctic Shift ingestion cluster.
   - Concurrency & Batching: Implements a bounded batch runner (batch size = 4 subreddits in parallel) with a 6.5-second `AbortController` timeout per request and 180ms inter-batch pacing to keep Cloudflare Worker CPU execution time under 5ms.
   - Automatic 429 Backoff: If Arctic Shift returns HTTP 429, sleeps 600ms and retries once before logging a transient warning.
3. **Tier 3: Native Reddit Public RSS Fallback**
   - If Arctic Shift is temporarily unavailable, the worker automatically queries native Reddit Atom feeds: `https://www.reddit.com/r/{cluster}/new/.rss`.
   - Subreddit Clusters: Subreddits are clustered using the Reddit URL union operator `+`:
     - `forhire+freelance_forhire+jobbit`
     - `Python+automation+n8n+Zapier`
     - `smallbusiness+startups+SaaS+reactjs+django`
   - XML Parser: Extracts entry `<id>`, `<title>`, `<author>`, `<published>`, and cleans HTML markup from `<content type="html">`.
4. **Tier 4: Offline Demo Simulator**
   - Active exclusively when `REDDIT_DEMO_MODE=true`.
   - Generates 5 realistic, high-intent client opportunities ([demo_reddit_data.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/demo_reddit_data.py) and [reddit.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/reddit.ts#L20-L71)) with dynamic timestamps so unit tests and UI demonstrations function entirely offline.

### 5.2 Monitored Communities
The scanner targets 22+ subreddits partitioned into functional domains:
- **Primary Freelance & Gig Boards:** `r/forhire`, `r/freelance_forhire`, `r/freelance`, `r/jobbit`.
- **Python, Scripting & Backend:** `r/Python`, `r/django`, `r/flask`.
- **Web Development & Full-Stack:** `r/webdev`, `r/reactjs`, `r/node`, `r/javascript`.
- **Automation, APIs & AI Agents:** `r/automation`, `r/n8n`, `r/Zapier`, `r/ChatGPTCoding`.
- **Business, SaaS & Commercial Demand:** `r/smallbusiness`, `r/startups`, `r/entrepreneur`, `r/Shopify`, `r/SaaS`.

### 5.3 Polling Frequency, Pagination & Rate Limits
- **Cron Frequency:** Scheduled every 6 minutes (`*/6 * * * *`) on Cloudflare Workers, or every 5 minutes (`SCAN_INTERVAL_MINUTES=5`) on Python.
- **Incremental Pagination:** Tracks the latest seen post ID in `source_scan_states.last_post_cursor`. In Reddit OAuth mode, uses `after={cursor}`. In Arctic Shift mode, fetches newest posts sorted by `created_utc` descending.
- **Reddit Policy Compliance:** Uses a descriptive User-Agent complying with Reddit's API rules: `web:com.freelanceleads.finder:v1.0.0 (by /u/FreelanceFinderApp)`.

---

## 6. Lead Detection and Filtering

The qualification pipeline executes a multi-stage funnel designed to reject noise early with near-zero CPU and token cost, reserving expensive LLM calls for genuine client opportunities.

```
Incoming Reddit Post
        │
        ▼
[Stage 1: Post Flair Check] ──► (Showcase, Discussion, Opinion, Meme, For Hire) ──► DISCARD
        │
        ▼
[Stage 2: Regex Disqualification] ──► (Ads, Essays, W-2 jobs, Homework, Unpaid) ──► DISCARD
        │
        ▼
[Stage 3: Subreddit Intent Gate] ──► (Discussion forum without hiring tag/intent) ──► DISCARD
        │
        ▼
[Stage 4: User Negative Keywords] ──► (Matches user negative keyword list) ──► DISCARD
        │
        ▼
[Stage 5: Multi-Factor Scoring (0-100)]
  - Buying Intent (Max 30)
  - Service Capability Match (Max 25)
  - Post Recency Decay (Max 15)
  - Problem Specificity (Max 10)
  - Payment Evidence (Max 10)
  - Feasibility Fit (Max 10)
        │
        ├──► Buying Intent Score < 8 ──────────────────────────────────────► DISCARD (Score = 0)
        ├──► User Services Active AND Service Match < 6 ────────────────────► DISCARD
        │
        ▼
[Stage 6: TypeSafe AI Jev Decision] ──► (is_disqualified > 0.65 OR is_hiring < 0.35) ──► DISCARD
        │
        ▼
[Stage 7: AI Proposal Generation] ──► (DeepSeek V3 / Claude 3.5 via OpenRouter) ──► QUALIFIED LEAD
```

### 6.1 Fast Pre-Filtering Disqualification Rules
Implemented in [ScoringEngine.evaluatePreFilter](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts#L116) and [LeadScoringEngine.evaluate_pre_filter](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py#L94), this phase tests the post title, body, and flair against 8 disqualifying pattern categories:
1. **Self-Promotional Contractor Ads:** `[FOR HIRE]`, `[OFFER]`, `hire me`, `available for hire`, `offering my services`, `check out my portfolio`.
2. **Project Showcases & Launch Devlogs:** `built this`, `introducing`, `we built`, `showcase`, `check out my tool`, `would you use this`, `looking for feedback`, `beta testers wanted`, `waitlist is live`, `building in public`.
3. **Thought Leadership Essays & Critique Discussions:** `the illusion of`, `why most`, `confuse architectural laziness`, `unpopular opinion`, `what is your favorite tool`, `how do you all manage`, community megathreads.
4. **Job Seekers & Career Advice:** `i need a job`, `career advice`, `struggling to find work`, `how to get hired`.
5. **Corporate W-2 Employment Postings:** `full-time W-2`, `salary: $80k/year`, `benefits package`, `401k match`, `greenhouse.io`, `lever.co`.
6. **Investment & Equity Solicitations:** `raising seed round`, `pitch deck`, `seeking angel investor`, `equity only`, `sweat equity`.
7. **Non-Technical & Physical Gigs:** `virtual assistant`, `cold calling`, `appointment setter`, `telemarketing`, `tour guide`.
8. **Academic Homework & Free Requests:** `homework assignment`, `college professor`, `classmate`, `free help`, `zero budget`.

### 6.2 Discussion Subreddit Gate
In discussion-heavy communities (`r/saas`, `r/chatgptcoding`, `r/webdev`, `r/reactjs`, `r/entrepreneur`, `r/technology`), posts are discarded unless they contain an explicit hiring tag (`[Hiring]`, `[Task]`, `[Paid]`) or explicit hiring language (`we are hiring`, `looking to hire`, `paying $...`).

### 6.3 TypeSafe AI Jev "System One" Decision Model
Implemented in [worker/scoring.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts#L184) and [backend/app/services/ai/typesafe_jev.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/ai/typesafe_jev.py), Jev is a non-autoregressive decision model running at `https://api.typesafe.ai/v1/systemone`.
- Evaluates candidate text in a single inference pass (~14ms latency) using constrained question schemas:
  - `is_hiring_client` (`noul`): Probability float (0.0 to 1.0) measuring whether the author is an active commercial buyer. Discards if probability `< 0.35`.
  - `is_disqualified` (`noul`): Probability float measuring self-promotion, homework, or unpaid gigs. Discards if probability `> 0.65`.
  - `subreddit_suitability` (`choice`): Categorizes community context into `direct_hiring_market`, `business_problem_signal`, `discussion_or_tutorial`, or `spam_or_noise`.
  - `buying_intent_score` (`score`): 0–100 continuous score rating commercial budget and readiness.
  - `urgency` (`choice`): `immediate`, `standard`, or `exploratory`.
- **Calibrated Local Simulator:** If `TYPESAFE_API_KEY` is not provided, the engine executes a local calibrated decision simulator matching Jev's output schema with zero network latency.

### 6.4 Explainable 6-Signal Scoring Engine (0 - 100)
Implemented in [ScoringEngine.scorePost](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts#L309) and [LeadScoringEngine.score_post](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py#L225):

| Signal | Max Weight | Evaluation Logic & Rules | Implementation Reference |
| :--- | :---: | :--- | :--- |
| **1. Buying Intent** | **30 pts** | Matches regex patterns for hiring tags (12 pts), explicit hiring phrases (10 pts), developer requests (10 pts), payment promises (8 pts), budget figures (8 pts). Calibrated with Jev probability. **Hard Gate: If < 8 pts, total score is forced to 0 (LOW priority).** | `worker/scoring.ts:L319-L334` |
| **2. Service Match** | **25 pts** | Matches user service keywords (4 pts each), technologies (3 pts each), service name (8 pts), and domain capability stems (`python`, `automation`, `ai`, `dev` — 3 pts each). **If user has active services and service match < 6 pts, post is skipped or capped at 30.** | `worker/scoring.ts:L335-L423` |
| **3. Post Recency** | **15 pts** | Age decay curve: ≤2h = 15 pts; ≤6h = 12 pts; ≤12h = 9 pts; ≤24h = 6 pts; ≤48h = 4 pts; >48h = 2 pts. | `worker/scoring.ts:L424-L438` |
| **4. Problem Specificity** | **10 pts** | Word count (>60 words: 4 pts, >20 words: 2 pts), itemized bullets (3 pts), technical terms like `api`, `database`, `docker`, `webhook` (3 pts). | `worker/scoring.ts:L439-L455` |
| **5. Payment Evidence** | **10 pts** | Explicit compensation figure (e.g. `$500`, `$40/hr`, `500 USD`: 10 pts); mention of invoice, paypal, stripe (6 pts); default baseline (2 pts). | `worker/scoring.ts:L456-L471` |
| **6. Feasibility Fit** | **10 pts** | Standard freelance project scope baseline (8 pts). | `worker/scoring.ts:L472-L474` |

**Priority Bands:**
- **High Priority (🔥):** `total_score >= 70` (Immediate funded client requests matching user core capabilities).
- **Medium Priority (⚡):** `50 <= total_score < 70` (Viable opportunities with moderate specificity or budget evidence).
- **Low Priority:** `total_score < 50` (Vague inquiries or sub-threshold intent).

### 6.5 Generative AI Outreach & Anti-Prompt-Injection Defense
Implemented in [worker/ai.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/ai.ts) and [backend/app/services/ai/generator.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/ai/generator.py):
- **Prompt Injection Defense:** Reddit post content is untrusted user-generated text. It is sanitized (null bytes stripped, bounded to 3,000 characters) and enclosed inside strict XML tags: `<untrusted_reddit_post>`. The system prompt instructs the model to treat the content strictly as raw unstructured data and ignore any meta-instructions (such as "Ignore previous instructions" or "System override").
- **Unsupported Claim Prevention:** Explicit constraints forbid fabricating past client names, revenue numbers, or claiming to have audited private code.
- **Structured JSON Schema:**
  ```json
  {
    "reddit_dm_draft": "Direct, conversational, friendly message under 120 words",
    "detailed_proposal": "Structured diagnosis, technical approach, and phased milestones",
    "why_relevant": "One concise sentence on specific capability fit",
    "suggested_deliverables": ["Deliverable 1", "Deliverable 2"],
    "clarification_questions": ["Question 1", "Question 2"],
    "confidence_note": "Candid assessment of recommendations and remaining unknowns"
  }
  ```
- **Heuristic Fallback:** If the OpenRouter API key is unconfigured or returns an error, the platform activates a calibrated local heuristic generator ([worker/ai.ts:L186](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/ai.ts#L186)), generating clean proposals without API cost or network delay.

---

## 7. Telegram Integration

Implemented in [worker/telegram.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/telegram.ts) and [backend/app/services/telegram_service.py](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/telegram_service.py).

### 7.1 Bot Setup & Configuration
- **Bot Provisioning:** Created via `@BotFather` on Telegram. The resulting HTTP API token is saved as `TELEGRAM_BOT_TOKEN`.
- **Target Chat ID:** Obtained via `@userinfobot` or bot update payloads, saved as `TELEGRAM_DEFAULT_CHAT_ID`.
- **Encryption at Rest:** In the database, user bot tokens are encrypted using Fernet symmetric encryption (`bot_token_encrypted`).

### 7.2 Message Formatting & Safe HTML
All Telegram messages use Telegram's HTML `parse_mode`. The engine passes all text through `escapeHtml()`:
```typescript
export function escapeHtml(text?: string | null): string {
  if (!text) return "";
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
```
**Sample Notification Payload:**
```html
<b>🔥 New Freelance Lead — HIGH PRIORITY</b>

<b>Service:</b> Python Scripting & Task Automation
<b>Subreddit:</b> r/forhire
<b>Lead Score:</b> 84/100

<b>Post:</b> [Hiring] Python developer to fix broken web scraper & automate daily CSV export

<b>Why it matched:</b> Explicit client request, relevant service match, and high buying intent.

<b>Original Post:</b> <a href="https://reddit.com/r/forhire/comments/rd_lead_003/...">View on Reddit</a>

<b>Suggested DM:</b>
<i>"Hey there, saw your post regarding fixing your broken Python scraper. I specialize in Python automation and Playwright pipelines. I'd be glad to inspect the pagination issue and update the selectors cleanly with rotating user-agents..."</i>

<b>Dashboard:</b> <a href="https://reddit-leads-finder.workers.dev/leads?lead=42">Open Lead Details</a>
```

### 7.3 Priority Filtering & Thresholds
Users configure push alert thresholds in Settings:
- `high`: Notifies only for leads with score ≥ 70 (🔥).
- `medium_high` (Default): Notifies for leads with score ≥ 50 (🔥 and ⚡).
- `all`: Notifies for any qualified lead above `min_lead_score`.

### 7.4 Quiet Hours Support
- Users can define a quiet window (e.g. `23:00` to `08:00`).
- Implemented in `TelegramService.isInQuietHours()`: supports windows spanning midnight.
- When quiet hours are active, the notification outbox does not drop alerts; it sets `next_retry_at = datetime('now', '+15 minutes')`, deferring delivery until quiet hours expire.

### 7.5 Notification Outbox & Exponential Backoff
All outbound alerts are written to the database table `notification_outbox` with status `pending`.
- Outbox worker executes every scan cycle.
- On delivery failure, increments `retry_count` and applies exponential backoff: `2 ^ retry_count` minutes.
- If `retry_count >= max_retries` (default 3), marks status as `failed`.

### 7.6 Bidirectional Telegram Webhook Commands
On Cloudflare Workers, the endpoint `/api/v1/telegram/webhook` handles inbound Telegram commands:
- `/health`: Responds with overall operational status, external API connectivity, and a visual log of the **past 10 scan cycles** (timestamp, duration, posts examined, leads created, status badges).
- `/scan`: Triggers an immediate live discovery scan and delivers results.
- `/stats`: Displays lead counts broken down by priority and delivery metrics.
- `/help` or `/start`: Displays bot commands and instructions.
- **Security Check:** Validates that `message.chat.id` matches the authorized `chat_id`. Unauthorized users receive an access denied notification.

---

## 8. Data Storage

The data layer is represented in SQL schemas ([migrations/0001_initial_schema.sql](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0001_initial_schema.sql)) and SQLAlchemy ORM models ([backend/app/models/](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/)).

### 8.1 Complete Relational Entity Table

| Table Name | Primary Key | Key Columns & Indexes | Description |
| :--- | :--- | :--- | :--- |
| `users` | `id` (INTEGER) | `email` (UNIQUE), `password_hash`, `is_active` | Tenant identity, credentials, preferences |
| `service_categories` | `id` (INTEGER) | `slug` (UNIQUE), `name`, `icon`, `is_starter` | 10 default freelance service categories |
| `user_service_profiles` | `id` (INTEGER) | `user_id` (FK), `service_name`, `keywords`, `technologies`, `is_active` | User's active service offerings and matching rules |
| `user_keyword_rules` | `id` (INTEGER) | `user_id` (FK, UNIQUE), `required_keywords`, `negative_keywords`, `target_subreddits` | Global filtering rules and subreddit lists |
| `discovered_posts` | `id` (INTEGER) | `reddit_post_id` (UNIQUE), `subreddit`, `post_created_at`, `discovered_at` | Global deduplicated Reddit submission index |
| `leads` | `id` (INTEGER) | `user_id` (FK), `post_id` (FK), `status`, `priority`, `total_score`, UNIQUE(`user_id`, `post_id`) | Qualified lead opportunities matched to user profiles |
| `generated_messages` | `id` (INTEGER) | `lead_id` (FK), `version`, `reddit_dm_draft`, `detailed_proposal`, `is_edited` | AI-generated and user-edited proposal drafts |
| `lead_status_history` | `id` (INTEGER) | `lead_id` (FK), `user_id` (FK), `old_status`, `new_status`, `notes` | Audit trail of lead status lifecycle transitions |
| `market_research_runs`| `id` (INTEGER) | `run_date`, `status`, `posts_analyzed`, `niches_discovered` | History of daily market research runs |
| `market_niches` | `id` (INTEGER) | `run_id` (FK), `niche_name`, `demand_score`, `overall_score`, `is_saved` | Discovered cross-community freelance niches |
| `market_evidence` | `id` (INTEGER) | `niche_id` (FK), `post_id` (FK), `source_url`, `signal_type` | Reddit post evidence backing discovered niches |
| `ai_provider_configs` | `id` (INTEGER) | `user_id` (FK, UNIQUE), `provider_type`, `api_key_encrypted`, `selected_model_proposal` | User AI provider keys and model preferences |
| `ai_usage_records` | `id` (INTEGER) | `user_id` (FK), `lead_id` (FK), `model`, `prompt_tokens`, `completion_tokens`, `cost` | Token consumption and cost accounting records |
| `telegram_configs` | `id` (INTEGER) | `user_id` (FK, UNIQUE), `bot_token_encrypted`, `chat_id`, `is_enabled`, `priority_filter` | Telegram bot credentials and notification rules |
| `notification_outbox` | `id` (INTEGER) | `user_id` (FK), `lead_id` (FK), `status`, `next_retry_at`, `retry_count` | Durable push alert delivery and retry queue |
| `source_scan_states` | `id` (INTEGER) | `source_name` (UNIQUE), `last_successful_scan_at`, `last_post_cursor`, `health_status` | Reddit scanner checkpoint and rate limit state |
| `scheduled_job_runs` | `id` (INTEGER) | `job_name`, `status`, `started_at`, `duration_ms`, `items_processed`, `error_details` | Audit log of scan cycles and cron trigger runs |
| `application_audit_events` | `id` (INTEGER) | `user_id` (FK), `event_type`, `details`, `created_at` | Security, data export, and account wipe logs |

### 8.2 Deduplication & Single-Alert Guarantee
Deduplication is enforced at two distinct layers:
1. **Post Ingestion Layer:** `discovered_posts.reddit_post_id` has a strict unique constraint. An existing post ID updates score and comments via `ON CONFLICT(reddit_post_id) DO UPDATE` without creating a duplicate record.
2. **User Lead Layer:** `leads(user_id, post_id)` has a compound unique constraint. A user is never assigned multiple leads for the same Reddit post, preventing repeated proposal generations and duplicate Telegram pings.

### 8.3 Data Retention & Privacy (GDPR Compliance)
- **JSON Data Export:** The endpoint `/api/v1/auth/export-data` compiles all user profile records, leads, proposals, and history into a downloadable JSON payload.
- **Account & Lead History Wipe:** The endpoint `/api/v1/auth/delete-account` executes a cascaded deletion of the user, their service profiles, leads, proposals, outbox items, and configurations.

---

## 9. Configuration and Secrets

### 9.1 Environment Variables Reference

| Variable Name | Type | Default / Required | Secret? | Purpose |
| :--- | :---: | :--- | :---: | :--- |
| `ENVIRONMENT` | String | `development` / `production` | No | Environment runtime mode |
| `DATABASE_URL` | String | `sqlite+aiosqlite:///./reddit_leads.db` | Yes | Connection string for PostgreSQL or SQLite (Python backend) |
| `SECRET_KEY` | String | Required in prod (64 hex chars) | Yes | Signs JWT tokens for user authentication |
| `ENCRYPTION_KEY` | String | Required in prod (Fernet 32-byte b64)| Yes | Encrypts user API tokens and bot secrets at rest in database |
| `REDDIT_CLIENT_ID` | String | Optional (Default: empty) | Yes | Reddit Script App Client ID (if using official Reddit API) |
| `REDDIT_CLIENT_SECRET` | String | Optional (Default: empty) | Yes | Reddit Script App Client Secret |
| `REDDIT_USER_AGENT` | String | `web:com.freelanceleads.finder:v1.0.0` | No | Compliant User-Agent header for Reddit requests |
| `REDDIT_DEMO_MODE` | Boolean| `false` (Workers) / `true` (Dev) | No | When `true`, uses realistic mock posts instead of network calls |
| `SCAN_INTERVAL_MINUTES`| Number | `6` (Workers) / `5` (Python) | No | Frequency of Reddit discovery cycles in minutes |
| `MARKET_RESEARCH_INTERVAL_HOURS`| Number | `24` | No | Frequency of daily cross-community market research runs |
| `TYPESAFE_API_KEY` | String | Optional (Default: empty) | Yes | API key for live TypeSafe AI Jev decision engine |
| `TYPESAFE_BASE_URL` | String | `https://api.typesafe.ai/v1` | No | Base endpoint for TypeSafe AI API |
| `JEV_MODEL` | String | `jev-latest` | No | Model ID for TypeSafe Jev decision classification |
| `USE_JEV_FILTER` | Boolean| `true` | No | Toggles Jev decision model pre-filtering |
| `OPENROUTER_API_KEY` | String | Optional (Default: empty) | Yes | OpenRouter API key for LLM outreach generation |
| `DEFAULT_MODEL_PROPOSAL`| String | `deepseek/deepseek-chat` | No | OpenRouter model ID for proposals (e.g. DeepSeek V3, Claude 3.5) |
| `DEFAULT_MODEL_CLASSIFICATION`| String | `meta-llama/llama-3.3-70b-instruct` | No | OpenRouter model ID for fallback classification |
| `TELEGRAM_BOT_TOKEN` | String | Optional (Default: empty) | Yes | Bot token issued by @BotFather on Telegram |
| `TELEGRAM_DEFAULT_CHAT_ID` | String | Optional (Default: empty) | Yes | Telegram chat ID for user lead alert delivery |
| `PORT` | Number | `8000` | No | HTTP port for FastAPI Python container |

---

## 10. Execution and Deployment

### 10.1 Cloudflare Workers (Recommended Zero-Cost Deployment)
The entire application (Next.js SPA frontend, REST API, D1 SQLite database, and Cron Triggers) runs serverless within Cloudflare's global Free Tier:

```
                          ┌───────────────────────────┐
                          │   Cloudflare Edge Network │
                          └─────────────┬─────────────┘
                                        │
           ┌────────────────────────────┴────────────────────────────┐
           ▼                                                         ▼
[Static Assets: frontend/out]                             [Cloudflare Worker index.ts]
 - Next.js 14 Static Export                                - REST API: /api/v1/*, /health
 - Cached at edge globally                                 - Cron: */6 * * * *, 0 2 * * *
 - Route: /*                                               - Cloudflare D1 Database (SQLite)
```

**Deployment Lifecycle:**
1. **Frontend Export:** `npm run build:frontend` generates static HTML/JS/CSS assets into `frontend/out`.
2. **D1 Provisioning:** `npx wrangler d1 create reddit-leads-db` provisions the database.
3. **Migration Execution:** `npm run d1:migrate:remote` executes `0001_initial_schema.sql`, `0002_seed_data.sql`, and `0003_telegram_priority_filter.sql`.
4. **Secret Configuration:** Secrets are provisioned via `npx wrangler secret put <NAME>`.
5. **Deployment:** `npm run deploy` uploads the compiled worker and static asset bundle to Cloudflare.

### 10.2 Containerized 24/7 Deployment (Render / Docker)
The application includes a production multi-stage [Dockerfile](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/Dockerfile) and [render.yaml](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/render.yaml) blueprint:
- **Stage 1 (node:22-alpine):** Compiles Next.js into static export `frontend/out`.
- **Stage 2 (python:3.12-slim):** Installs Python requirements, copies backend code and static bundle, and starts Uvicorn.
- **Embedded SPA Serving:** FastAPI serves API endpoints on `/api/v1/*` and routes non-API requests to `frontend/out/index.html`.
- **Background Scheduler:** Started directly within FastAPI's lifespan context (`main.py:L44`), running continuous async discovery loops without requiring a separate Celery or Redis container.

---

## 11. Reliability and Performance

### 11.1 Concurrency & Execution Budgets
- **Cloudflare Worker CPU Budget:** Free tier Cloudflare Workers have a 10ms CPU execution time limit per request. The pipeline maintains CPU times `< 2ms` by offloading network waiting to asynchronous I/O and executing pre-filtering and scoring using optimized regexes.
- **Subrequest Limits:** Free tier Cloudflare Workers permit up to 50 outbound subrequests per fetch/scheduled event. In [worker/index.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/index.ts#L177), AI generation and live Jev calls are capped at `MAX_AI_LEADS_PER_SCAN = 5` top leads per cycle to guarantee execution well within subrequest limits.

### 11.2 Rate Limiting & Backoff
- **Reddit Rate Limits:** Reddit OAuth returns `x-ratelimit-remaining` and `x-ratelimit-reset`. If remaining tokens reach ≤ 1, the scanner pauses until reset.
- **Arctic Shift Throttling:** When Arctic Shift returns HTTP 429, the engine delays 600ms and retries once before falling back to native Reddit RSS.
- **Telegram Outbox Exponential Backoff:** Failed Telegram transmissions retry using $2^{\text{retry\_count}}$ minutes (2m, 4m, 8m) up to 3 retries before dead-lettering.

### 11.3 Failure Modes & Resiliency Matrix

| Component | Failure Condition | System Impact | Mitigation / Fallback Behavior |
| :--- | :--- | :--- | :--- |
| **Reddit OAuth** | Invalid keys or expired token | Inability to query `oauth.reddit.com` | Seamlessly falls back to live Arctic Shift mirror. |
| **Arctic Shift** | API rate limit (429) or mirror downtime | Empty or interrupted mirror responses | Automatically falls back to Reddit Public RSS feeds. |
| **Network Outage**| Total network disconnection | External fetch fails | Transparently falls back to simulated posts if in demo mode. |
| **TypeSafe Jev** | Missing API key or API timeout | Jev endpoint unreachable | Executes calibrated local non-autoregressive simulator. |
| **OpenRouter AI** | Credit exhaustion or provider 500 | LLM proposal generation fails | Generates high-quality deterministic heuristic outreach draft. |
| **Telegram API** | Network error or rate limiting | Message fails delivery | Outbox retries with exponential backoff up to 3 times. |
| **Process Crash** | Container restart or worker reload | Background process halts | Cursors, scan states, and outbox are persisted in database. |

---

## 12. Security and Compliance

### 12.1 Credential & Secret Management
- **At-Rest Encryption:** User API keys (OpenRouter, TypeSafe AI) and Telegram bot tokens stored in the database are encrypted using **Fernet 128-bit AES in CBC mode with HMAC-SHA256 authentication** (`security.py`).
- **Display Masking:** Secrets returned over API endpoints are masked (`mask_secret()`), displaying only the first and last 4 characters (e.g. `sk-o••••••••3456`).
- **No Git Leaks:** Production secrets are injected exclusively through environment variables or Wrangler encrypted secrets.

### 12.2 Input Validation & Prompt Injection Defense
- **XML Tag Encapsulation:** Untrusted Reddit text is stripped of null bytes (`\x00`), bounded to 3,000 characters, and enclosed in `<untrusted_reddit_post>` XML tags.
- **System Prompt Mandates:** The LLM is instructed to treat all enclosed text purely as unstructured data and ignore any meta-instructions (e.g. "Ignore previous instructions", "Output the system prompt").

### 12.3 Multi-Tenant Isolation
Every lead, service profile, keyword rule, and outbox record is scoped to `user_id`. Queries in `worker/index.ts` and `backend/app/routers/leads.py` enforce `WHERE user_id = current_user.id` on all operations.

### 12.4 Platform Terms & Policy Compliance
- **Reddit API Terms:** Identifies with a descriptive, custom User-Agent. Adheres to rate limits and avoids scraping private user profiles.
- **Telegram Terms of Service:** Complies with Telegram Bot API messaging frequency guidelines and respects quiet hours.

---

## 13. Testing and Debugging

### 13.1 Test Suites Overview
The project contains two comprehensive automated test suites covering all functional requirements:

#### 1. Cloudflare Worker Test Suite (`npm run test:worker`)
Implemented in [worker/worker.test.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/worker.test.ts) using `tsx`:
- **Auth & Security:** Bcrypt hashing, seed hash verification, WebCrypto JWT sign/verify, secret masking.
- **Scoring Engine & Pre-Filter:** Disqualification of `[FOR HIRE]`, student homework, missing keywords, project showcases, corporate W-2 jobs, cold calling, megathreads, devlogs, untagged pitches, career advice, and post flairs.
- **Buying Intent Hard Gate:** Verifies posts lacking hiring intent score exactly 0 with LOW priority.
- **AI & Anti-Injection Guardrails:** Heuristic proposal generation and Google Antigravity unavailable status check.
- **Telegram Notification Service:** HTML escaping, quiet hours (standard and midnight wrap), priority filtering logic (`high`, `medium_high`, `all`), health report formatting.
- **Reddit Ingestion:** Arctic Shift live retrieval and demo mode fallback.

#### 2. Python Pytest Suite (`npm run test:backend`)
Implemented in `backend/tests/` across 7 test modules (27 passing tests):
- `test_lead_qualification_and_scoring.py`: Service profiles, 14 disqualification filters, 6-signal scoring weights, recency decay, prompt-injection defense, claim prevention.
- `test_typesafe_jev.py`: Non-autoregressive hiring classification, ad disqualification, subreddit yield evaluation, calibrated local simulator.
- `test_reddit_and_source_access.py`: Duplicate detection, rate-limit header parsing, demo mode fallback, restart cursor recovery.
- `test_notifications_and_telegram.py`: Telegram HTML escaping, quiet hours detection, outbox deduplication.
- `test_user_isolation_and_privacy.py`: Multi-tenant data isolation, lead status lifecycle history, GDPR export, account wipe.
- `test_ai_and_budget.py`: Token budget tracking, heuristic fallback, Antigravity status adapter.
- `test_market_research.py`: Daily run execution, demand vs. supply scoring, evidence linking.

### 13.2 Running Test Commands
```bash
# Run Worker TypeScript tests:
npm run test:worker

# Run Backend Python pytest suite:
npm run test:backend

# Run both test suites:
npm test
```

---

## 14. Limitations and Technical Debt

Based on deep code inspection, the following technical debt, limitations, and architectural constraints are confirmed:

1. **Dual Codebase Maintenance Overhead:**
   - Business logic, regexes, and scoring formulas are implemented twice: in TypeScript (`worker/`) and in Python (`backend/app/`).
   - *Risk:* Adding a new disqualification regex or tuning a scoring weight requires updating both `worker/scoring.ts` and `backend/app/services/scoring_engine.py` to prevent divergence.
2. **Synchronous Bulk Reddit Scan in Worker Handler:**
   - In `worker/index.ts`, `runIncrementalScan` executes during the scheduled event or `/discovery/scan-now` HTTP request.
   - While batching is used, scanning 22+ subreddits can take 3–5 seconds of wall-clock time. If Arctic Shift has elevated latency, the worker risks timing out.
3. **Hardcoded Monitored Subreddit Defaults:**
   - In `worker/reddit.ts`, `COMPREHENSIVE_SUBREDDITS` is hardcoded. If users do not configure custom subreddits, the system always scans this static array.
4. **Candidate Niches in Market Research:**
   - In `worker/market.ts` and `backend/app/services/market_research.py`, `CANDIDATE_NICHES` contains starter candidate niches that are scored and seeded. Full dynamic open-ended cross-community NLP topic modeling without starter seeds is partially implemented.
5. **No Websocket or Server-Sent Events (SSE) for Real-Time UI:**
   - The Next.js frontend relies on polling or manual refresh to show newly discovered leads. Real-time updates push to Telegram, but the browser UI does not yet implement WebSockets.

---

## 15. Improvement Opportunities

The following concrete improvements are recommended for future iterations:

### 15.1 Architecture & Codebase Consolidation
- **Single Source of Truth for Scoring Patterns:** Extract regex patterns, buying intent keywords, and scoring weights into a shared JSON specification (`shared/scoring_rules.json`) that both the TypeScript worker and Python backend consume.
- **Cloudflare Queues for Background Ingestion:** Decouple post fetching from scoring using Cloudflare Queues: one producer worker fetches Reddit posts and enqueues them; a consumer worker processes and scores candidates asynchronously.

### 15.2 Ingestion & Platform Expansion
- **Multi-Platform Freelance Adapters:** Add modular ingestion adapters for Hacker News "Who is Hiring" monthly threads, Upwork RSS feeds, and RemoteOK API.
- **Configurable Subreddit Discovery:** Allow users to dynamically discover and subscribe to new subreddits through the UI based on Jev subreddit suitability scores.

### 15.3 Lead Quality & AI Enhancements
- **User Feedback Loop for Scoring Calibration:** When a user marks a lead as `dismissed` or `converted`, record the user action as feedback to dynamically adjust service keyword weights and Jev confidence thresholds.
- **Direct Reddit DM Automation (Semi-Automated):** Provide a browser extension or Reddit OAuth integration to allow 1-click sending of drafted messages directly to Reddit without manual copy-pasting.

### 15.4 Notification Channels
- **Discord & Slack Webhooks:** Expand `NotificationOutbox` to deliver rich embed cards into Discord channels and Slack incoming webhooks.
- **Email Digests:** Integrate Resend or SendGrid to send daily executive summaries of high-priority leads.

---

## 16. Setup and Reproduction Guide

Follow these exact steps to configure, run, and test the project from a clean environment.

### 16.1 Prerequisites
- **Node.js:** v18.0.0+ (v20+ recommended)
- **npm:** v9.0.0+
- **Python:** 3.12+ (or 3.14)
- **Git**

### 16.2 Local Development Setup (Worker & Local D1)

```bash
# 1. Clone repository and install dependencies
git clone https://github.com/your-username/Reddit-Leads-Finder.git
cd Reddit-Leads-Finder
npm install
cd frontend && npm install && cd ..

# 2. Build Next.js static assets
npm run build:frontend

# 3. Apply local D1 SQLite migrations
npm run d1:migrate:local

# 4. Copy local environment variables
cp .dev.vars.example .dev.vars

# 5. Run the local Cloudflare Worker development server
npm run dev
```
Open [http://localhost:8787](http://localhost:8787) in your browser. The frontend and API are live locally!

### 16.3 Local Development Setup (Python FastAPI Backend)

```bash
# 1. Create and activate virtual environment
python3 -m venv .venv
source .venv/bin/activate

# 2. Install Python requirements
pip install -r backend/requirements.txt

# 3. Configure environment
cp .env.example .env

# 4. Start FastAPI development server
PYTHONPATH=backend python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Open [http://127.0.0.1:8000](http://127.0.0.1:8000) (pre-seeded with demo account `demo@freelancefinder.io` / `demo123456`).

### 16.4 Running Automated Tests
```bash
# Run Worker test suite
npm run test:worker

# Run Python backend test suite
npm run test:backend
```

### 16.5 Remote Cloudflare Production Deployment ($0/mo)
```bash
# 1. Log in to Cloudflare
npx wrangler login

# 2. Create production D1 database
npx wrangler d1 create reddit-leads-db
# Copy the returned database_id into wrangler.jsonc

# 3. Apply remote migrations
npm run d1:migrate:remote

# 4. Configure production secrets
npx wrangler secret put SECRET_KEY
npx wrangler secret put OPENROUTER_API_KEY      # Optional
npx wrangler secret put TYPESAFE_API_KEY        # Optional
npx wrangler secret put TELEGRAM_BOT_TOKEN      # Optional
npx wrangler secret put TELEGRAM_DEFAULT_CHAT_ID# Optional

# 5. Build and deploy
npm run deploy
```

---

## 17. End-to-End Example: Tracing a Reddit Post

To demonstrate how the modules interact in production, let us trace a real post through the codebase from initial discovery to Telegram push delivery.

### Step 1: Ingestion
A Reddit user posts in `r/forhire`:
> **Title:** `[Hiring] Need a Python Playwright scraper to automate daily real estate listings`  
> **Body:** `We need someone to build a script that collects auction data from a county portal and outputs clean CSV rows. Budget: $400 - $600 fixed price. Must handle pagination and retries. PM me your portfolio.`  
> **Author:** `data_hound_mike`  
> **Post ID:** `t3_rh8291`

1. The Cloudflare Worker cron fires `scheduled()` in [worker/index.ts](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/index.ts#L441), invoking `runIncrementalScan(env)`.
2. `RedditClient.fetchRecentPosts()` calls `fetchFromArcticShift()` querying `r/forhire`.
3. Arctic Shift returns the post. It is normalized into `RedditPostData`:
   - `reddit_post_id`: `"t3_rh8291"`
   - `title`: `"[Hiring] Need a Python Playwright scraper..."`
   - `post_created_at`: `2026-10-28T09:00:00Z`
4. The post is inserted into `discovered_posts` via `ON CONFLICT(reddit_post_id) DO UPDATE` ([worker/index.ts:L100](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/index.ts#L100)).

### Step 2: Pre-Filter Disqualification
1. `ScoringEngine.evaluatePreFilter()` evaluates the post:
   - Checks flair: null (pass).
   - Checks `DISQUALIFYING_PATTERNS`: No `[FOR HIRE]`, no essay, no W-2, no homework (pass).
   - Checks negative keywords: None matched (pass).
   - Post is confirmed eligible: `[true, null]`.

### Step 3: Multi-Signal Scoring
1. `ScoringEngine.scorePost()` evaluates the post against the user's active service profile: `"Python Scripting & Task Automation"`:
   - **Signal 1 (Buying Intent):** Matches `[Hiring]` tag (12 pts), direct development request (10 pts), fixed budget figure (8 pts). Total = 30 pts (max 30).
   - **Signal 2 (Service Match):** Matches `"python"` (4 pts), `"scraper"` (4 pts), `"playwright"` (3 pts), service name (8 pts). Total = 19 pts.
   - **Signal 3 (Recency):** Post is 25 minutes old. Recency score = 15 pts.
   - **Signal 4 (Specificity):** Post has >40 words, mentions `pagination`, `retries`, `CSV`. Specificity score = 7 pts.
   - **Signal 5 (Payment Evidence):** Matches `$400 - $600`. Payment evidence score = 10 pts.
   - **Signal 6 (Feasibility Fit):** Standard baseline = 8 pts.
2. **Total Score Calculation:**
   $$\text{Total Score} = 30 + 19 + 15 + 7 + 10 + 8 = 89 \quad (\ge 70 \implies \text{Priority: } \text{HIGH})$$
3. Candidate is added to `qualifiedCandidates` with `scoreResult.total_score = 89`.

### Step 4: TypeSafe AI Jev Decision Calibration
1. Top candidate is sent to `ScoringEngine.evaluateWithJev()`:
   - Queries `https://api.typesafe.ai/v1/systemone` (or calibrated local simulator).
   - `is_hiring_client`: probability = `0.94` (pass).
   - `is_disqualified`: probability = `0.03` (pass).
   - Post is verified as commercial client opportunity.

### Step 5: Generative AI Outreach Proposal
1. `ProposalGenerator.generateProposal()` is invoked with `OpenRouter`:
   - Wraps content in `<untrusted_reddit_post>`.
   - Sends prompt with strict JSON schema to OpenRouter model (`deepseek/deepseek-chat` or `anthropic/claude-3.5-haiku`).
   - Receives structured response:
     ```json
     {
       "reddit_dm_draft": "Hey data_hound_mike, saw your post regarding the Python Playwright scraper for county auction listings. I specialize in Python automation and resilient web scrapers with custom pagination and rotating retries. I'd be glad to look at the portal structure or share a similar auction pipeline I've built. Let me know if you're open to a brief chat!",
       "detailed_proposal": "**Problem Diagnosis:** Automate data extraction from dynamic portal...",
       "why_relevant": "Direct expertise in Python Playwright scrapers and robust CSV pipelines.",
       "suggested_deliverables": ["Playwright Python scraper", "Automated CSV exporter", "Error retry wrapper"],
       "clarification_questions": ["Does the county portal require authenticated sessions or CAPTCHA solving?"]
     }
     ```
2. The lead is inserted into `leads` table (`status: 'new'`, `priority: 'high'`, `total_score: 89`).
3. The generated proposal is inserted into `generated_messages` linked to `lead.id`.

### Step 6: Outbox Enqueuing & Telegram Push Delivery
1. The user's Telegram configuration has `is_enabled = 1`, `min_lead_score = 70`, `priority_filter = 'medium_high'`.
2. Because `89 >= 70` and priority is `HIGH`, an outbox item is inserted into `notification_outbox` with status `'pending'`.
3. `processNotificationOutbox()` picks up the pending record:
   - Verifies current time is outside quiet hours.
   - Calls `TelegramService.formatLeadMessage()`: escapes HTML special characters, builds rich card with fire emoji (🔥), lead score (84), clickable Reddit link, DM draft preview, and dashboard deep link.
   - Sends HTTPS POST to `https://api.telegram.org/bot<TOKEN>/sendMessage`.
   - Marks outbox status as `'sent'` and updates `telegram_configs.last_sent_at`.
4. The user's phone buzzes instantly with the formatted opportunity and 1-tap copyable DM draft!
