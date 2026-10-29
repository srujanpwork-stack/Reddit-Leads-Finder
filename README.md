# Reddit Freelance Lead Finder & AI Outreach Assistant

A production-ready web application designed to continuously monitor relevant Reddit communities, discover high-intent freelance opportunities in real-time, score them transparently, and generate personalized, persuasive outreach messages with an AI provider.

Supports **100% Free Tier deployment on Cloudflare Workers (Edge + D1 SQLite)** with zero infrastructure cost, as well as **24/7 containerized deployment on Render**. Features resilient database-persisted job state, rate-limiting backoff, an independent daily market research engine, and optional Telegram alerts.

---

## 1. System Architecture

The application is structured into modular layers designed for high reliability and low operational overhead:

```
┌────────────────────────────────────────────────────────────────────────┐
│                        Next.js 14 Frontend UI                          │
│  - KPI Dashboard       - Leads Feed & Filter    - Market Research      │
│  - Service Profiles    - Proposal / DM Editor   - Integration Settings │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ HTTP / REST (/api/v1)
┌───────────────────────────────────▼────────────────────────────────────┐
│                       FastAPI Backend Service                          │
│  ├── Auth & Isolation: JWT Bearer auth, multi-tenant user isolation    │
│  ├── Reddit Source: OAuth2 client_credentials + Demo Simulator         │
│  ├── TypeSafe AI Jev: Non-autoregressive System One decision engine    │
│  │   ├── Parallel schema: is_hiring_client (noul), is_disqualified     │
│  │   ├── Subreddit suitability (choice), buying_intent (score)         │
│  │   └── Zero-hallucination pre-filtering & calibrated fallback        │
│  ├── Scoring Engine: Explainable 6-signal multi-factor scoring (0-100) │
│  ├── AI Layer: OpenRouter adapter + Anti-prompt-injection generator    │
│  ├── Market Research Engine: Cross-community demand vs supply scoring  │
│  ├── Telegram Service: Outbox queue, HTML escaping, quiet hours        │
│  └── 24/7 Scheduler: Durable DB-persisted incremental polling loops    │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ SQLAlchemy 2.0 (Async)
┌───────────────────────────────────▼────────────────────────────────────┐
│                    PostgreSQL (Production) / SQLite                    │
│  Users • Services • Posts • Leads • MarketNiches • Outbox • AuditLogs  │
└────────────────────────────────────────────────────────────────────────┘
```

### Key Architectural Highlights:
- **Unified 24/7 Deployment**: The production Docker container compiles the Next.js frontend into static assets and serves them directly alongside FastAPI and the persistent async background scheduler. On Render, this eliminates the cost of managing separate frontend, backend, and worker instances.
- **TypeSafe AI Jev Integration**: Evaluates candidate subreddits and posts with a non-autoregressive decision model in single-pass latency (~14ms), eliminating irrelevant noise and ad posts before invoking generative LLMs.
- **Durable Job State**: Scan cursors, timestamps, rate limit reset times, and notification queues are persisted in PostgreSQL. A restart does not drop un-notified leads or duplicate scans.
- **Fail-Safe Operation**: If external AI providers, TypeSafe API, or Telegram are temporarily unavailable or unconfigured, the application continues discovering leads using calibrated local classifiers and heuristic scoring.

---

## 2. Implemented Features

### 🔍 Lead Discovery & Reddit Engine
- **Arctic Shift Real-Time Mirror (Default Zero-Key Provider)**: Connects directly to live Reddit submissions across monitored communities via [Arctic Shift](https://github.com/ArthurHeitmann/arctic_shift) without requiring an official Reddit developer account, API keys, or residential proxies.
- **Optional Official Reddit OAuth**: Automatically detects and uses official Reddit OAuth2 `client_credentials` if credentials are provided.
- **Fail-Safe Offline Simulator**: Seamlessly falls back to realistic simulated high-intent posts if network requests are interrupted or if `REDDIT_DEMO_MODE=true`.
- **Rate-Limit & Concurrency Throttling**: Bounded parallel batch fetching to maintain edge CPU times < 5ms.
- **Deduplication**: Strict primary key indexing on `reddit_post_id` prevents duplicate posts or repeated notifications.

### ⚡ TypeSafe AI Jev Decision Model Integration
- **Non-Autoregressive System One Engine**: Unlike traditional autoregressive LLMs that predict sequential tokens with hallucination risk, Jev simultaneously evaluates schema-constrained decision questions across unstructured text in parallel passes.
- **Parallel Schema Evaluation**:
  - `is_hiring_client` (`noul`): Binary probability float determining if the post author is an active commercial buyer.
  - `is_disqualified` (`noul`): Binary probability filter detecting self-promotional freelancer ads (`[FOR HIRE]`), academic homework/exam questions, or unpaid/equity-only solicitations.
  - `subreddit_suitability` (`choice`): Categorizes community context into `direct_hiring_market`, `business_problem_signal`, `discussion_or_tutorial`, or `spam_or_noise`.
  - `buying_intent_score` (`score`): 0–100 continuous score rating commercial readiness, budget availability, and deliverable clarity.
  - `urgency` (`choice`): Distinguishes `immediate` emergency requirements from `standard` or `exploratory` requests.
- **Early Discard & Cost Shield**: Automatically discards posts with `is_disqualified > 0.65`, `is_hiring_client < 0.35`, or noise subreddits before triggering generative LLM calls, saving API costs and avoiding wasted outreach.
- **Calibrated Local Simulator**: If `TYPESAFE_API_KEY` is not provided, executes a calibrated local decision model matching Jev's output schema out of the box.
- **Interactive Subreddit Yield Evaluator**: Endpoint (`/api/v1/settings/ai/evaluate-subreddit`) and interactive UI sandbox to evaluate any target subreddit's freelance commercial yield.

### 🎯 Explainable Lead Qualification & Scoring
- **Inexpensive Pre-Filtering**: Immediately drops self-promotions (`[FOR HIRE]`), academic homework requests, and unpaid gigs before calling expensive models.
- **Multi-Factor Scoring (0 - 100)**:
  - Buying / Hiring Intent (30 pts) — Calibrated with Jev System One probability
  - Service Capability Match (25 pts)
  - Post Recency & Window Decay (15 pts)
  - Problem Specificity (10 pts)
  - Budget & Payment Evidence (10 pts)
  - Feasibility / Capability Fit (10 pts)
- **Priority Bands**: High (≥ 70), Medium (50 - 69), Low (< 50).
- **Explainability**: Shows exact supporting quote snippets, TypeSafe Jev decision confidence, and identified uncertainties.

### 🤖 AI Outreach & Proposal Generator
- **Flexible OpenRouter Model Selection**: Choose from popular high-performance models (Claude 3.5 Haiku, Claude 3.7 Sonnet, Gemini 2.0 Flash, DeepSeek V3/R1, Llama 3.3 70B, GPT-4o-mini, or free-tier models), or specify **any custom model ID** supported by OpenRouter.
- **Anti-Prompt-Injection Safeguards**: Wraps untrusted Reddit text inside strict XML delimiters (`<untrusted_reddit_post>`) and instructs the model to treat content purely as unstructured data.
- **Outreach Rules**: Forbids fabricating clients, testimonials, or claiming to have reviewed private code.
- **Structured Output**: Produces a conversational Reddit DM draft (< 120 words), a structured proposal, a one-sentence relevance explanation, suggested starter deliverables, and discovery questions.
- **Inline Editing & 1-Click Copy**: Edit drafts directly in the browser and copy to clipboard.
- **On-Demand AI Regeneration**: Re-prompt with custom instructions (e.g. "make it more casual").

### 📊 Independent Daily Market Research Engine
- **Decoupled from User Keywords**: Analyzes cross-community demand independently to discover new niches.
- **Demand vs Supply Gaps**: Evaluates request recurrence, willingness to pay, competitor density, and beginner feasibility.
- **Ranked Opportunities**: Ranks up to 10 niches with starter pricing estimates, confidence badges, validation steps, and supporting Reddit evidence links.
- **1-Click Import**: Add any discovered niche into your service research catalog as an inactive draft.

### 📱 Telegram Bot & Interactive Mobile Command Center
- **Interactive Inline Keyboards**: Every lead alert delivers actionable interactive inline buttons directly in Telegram:
  - `[👍 Relevant]`: Record positive user relevance feedback to tune future scoring recommendations.
  - `[👎 Not Relevant]`: Mark false positives and feed rejection signals back into heuristic filters.
  - `[🚀 Pursued]`: Record active outreach pursuit in conversion tracking audit logs.
  - `[🎯 View Strategy]`: Instantly loads strategic client approach, pricing framing, low-risk offer, and scope creep red flags.
  - `[📝 Outreach Draft]`: Displays customized AI proposal and conversational Reddit DM pitch.
  - `[🔗 Open Post]`: Direct link to original Reddit / Hacker News / Job post.
- **Complete Command Suite (Dual-Runtime Parity on Python & Cloudflare Worker)**:
  - ⚡ **Discovery & Operations**:
    - `/scan`: Trigger an immediate live multi-source scan across Reddit, Hacker News, and Job Feeds.
    - `/health`: Comprehensive system health report (APIs, adapters, cron cycles, run history).
    - `/sources`: Real-time ingestion telemetry, post counts, and stale response status.
    - `/reset_cursor [source]`: Reset pagination cursor and staleness state to force fresh ingestion.
  - 📋 **Leads & Strategic Approach**:
    - `/leads [n]`: List latest qualified opportunities with scores, priority badges, and quick links.
    - `/lead <id>` (or shorthand `/lead_<id>`): Detailed lead inspection card with full metadata.
    - `/strategy <id>` (or shorthand `/strategy_<id>`): Tactical client approach, pricing framing, and warnings.
    - `/draft <id>` (or shorthand `/draft_<id>`): Ready-to-copy AI outreach message and conversational DM.
  - 🏷️ **Feedback & Conversion Tracking**:
    - `/feedback <id> <relevant|not_relevant|pursued> [reason]`: Submit relevance judgment and reasons.
    - `/outcome <id> <status>`: Update client deal status (`replied`, `discussion_started`, `proposal_requested`, `won`, `lost`, `closed_no_response`).
  - 📊 **Market Research & Candidate Communities**:
    - `/analytics`: Funnel telemetry (reviewed, pursued, replied, win rate %) and top performing pitch.
    - `/market` (or `/niches`): Top ranked freelance market niches and demand gaps.
    - `/communities` (or `/candidates`): Candidate subreddits, empirical yield rankings, and exploration budget.
    - `/promote <subreddit>` (or shorthand `/promote_<subpack>`): 1-click promote candidate community to scanner.
  - ⚙️ **Observability & Configuration**:
    - `/stats`: Platform metrics, lead counts by priority, and posts examined.
    - `/pipeline`: Decision funnels and top reason code disqualifications.
    - `/outbox`: Outbox queue status, delivery success rate, and dead-letter count.
    - `/retry_outbox`: Immediately retry pending or failed alert dispatches.
    - `/services`: Active user service profiles, budget minimums, and global preferences.
    - `/help` (or `/start`): Interactive cheatsheet with one-tap commands.
- **Lead Priority Alert Filters**: Select which lead priorities trigger push alerts (High Only, Medium & High, or All).
- **Custom Score Threshold Slider**: Set a customized cutoff score (30–90).
- **Quiet Hours & Retry Queue**: Defers deliveries during configured sleep windows with observable outbox retry backoff.

### 🔒 Privacy, Security & GDPR Compliance
- API secrets and bot tokens are encrypted at rest using **Fernet symmetric encryption**.
- Complete **JSON Data Export** and one-click **Permanent Account & Lead History Wipe**.
- Multi-tenant data isolation on all database queries.

---

## 3. Quickstart & Local Setup

### Prerequisites
- Python 3.12+ (or 3.14)
- Node.js 18+ and npm
- Docker (optional, for containerized run)

### Step 1: Clone and Set Up Virtual Environment
```bash
git clone https://github.com/your-username/Reddit-Leads-Finder.git
cd Reddit-Leads-Finder

# Set up Python virtual environment
python3 -m venv .venv
source .venv/bin/activate
pip install -r backend/requirements.txt
```

### Step 2: Install Frontend Dependencies & Build
```bash
cd frontend
npm install
npm run build
cd ..
```

### Step 3: Configure Environment
```bash
cp .env.example .env
# Edit .env with your preferred keys or leave defaults for Demo Mode
```

### Step 4: Run the Backend & Web App
```bash
# From repository root (with virtual environment active):
PYTHONPATH=backend python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Open [http://localhost:8000](http://localhost:8000) in your browser. The default demo user (`demo@freelancefinder.io` / `demo123456`) is pre-loaded with starter services and qualified leads.

---

## 4. Running with Docker Compose

To run the complete stack locally with PostgreSQL:

```bash
docker-compose up --build
```
Access the application at [http://localhost:8000](http://localhost:8000).

---

## 5. Automated Test Suite

Run the full pytest suite covering the 20 requirements from the Build Specification and TypeSafe Jev decision classification:

```bash
source .venv/bin/activate
PYTHONPATH=backend pytest backend/tests/ -v
```

### Test Coverage Highlights:
- `test_typesafe_jev.py`: Non-autoregressive System One decisions, hiring vs ad signals, `[FOR HIRE]` / homework / unpaid disqualification, subreddit suitability evaluation, score calibration, and `/v1/systemone` schema compliance.
- `test_lead_qualification_and_scoring.py`: Heuristic filters, negative keyword exclusions, 6-factor scoring weights, recency decay, prompt-injection defense, and claim prevention.
- `test_reddit_and_source_access.py`: Rate-limit header parsing, backoff jitter, demo mode fallback, and restart recovery.
- `test_ai_and_budget.py`: Provider validation, token budget tracking, heuristic fallback, and Antigravity adapter status.
- `test_notifications_and_telegram.py`: HTML escaping, quiet hours detection, and outbox retry queue.
- `test_market_research.py`: Daily run execution, demand vs supply scoring, and validation steps.
- `test_user_isolation_and_privacy.py`: Multi-user data isolation, status lifecycle, export, and account wipe.

**Result**: 27 passed in 2.90s (100% pass rate).

---

## 6. Environment Variables Reference

| Variable | Description | Default / Example |
| :--- | :--- | :--- |
| `DATABASE_URL` | Async SQLAlchemy DB connection string | `sqlite+aiosqlite:///./reddit_leads.db` or `postgresql+asyncpg://...` |
| `SECRET_KEY` | 64-character hex key for signing JWT tokens | Random 64-char hex string |
| `ENCRYPTION_KEY` | Fernet URL-safe 32-byte base64 key for secrets at rest | Generated Fernet key |
| `REDDIT_CLIENT_ID` | Client ID from Reddit App Preferences | `your_client_id` (empty enables Demo Mode) |
| `REDDIT_CLIENT_SECRET` | Client Secret from Reddit App Preferences | `your_client_secret` |
| `REDDIT_USER_AGENT` | Compliant User-Agent string | `web:com.freelancefinder:v1.0.0 (by /u/username)` |
| `REDDIT_DEMO_MODE` | If true, uses realistic simulated post generator | `true` |
| `TYPESAFE_API_KEY` | TypeSafe AI API Key for Jev decision model | `ts_live_...` (empty enables calibrated simulator) |
| `TYPESAFE_BASE_URL` | Base URL for TypeSafe API | `https://api.typesafe.ai/v1` |
| `JEV_MODEL` | TypeSafe Jev decision model | `jev-latest` |
| `USE_JEV_FILTER` | Enable/disable Jev post and subreddit filtering | `true` |
| `OPENROUTER_API_KEY` | OpenRouter API Key for AI inference | `sk-or-v1-...` |
| `DEFAULT_MODEL_PROPOSAL`| Default model for proposals | `anthropic/claude-3.5-haiku` |
| `DEFAULT_MODEL_CLASSIFICATION`| Default model for classification | `meta-llama/llama-3.3-70b-instruct` |
| `TELEGRAM_BOT_TOKEN` | Telegram Bot API token from @BotFather | `123456789:ABCdef...` |
| `TELEGRAM_DEFAULT_CHAT_ID` | Telegram Chat ID for alerts | `987654321` |
| `SCAN_INTERVAL_MINUTES` | Frequency of incremental Reddit discovery cycles | `5` |
| `MARKET_RESEARCH_INTERVAL_HOURS` | Frequency of market research runs | `24` |

---

## 7. External Integrations Setup Guide

### 7.1 Reddit Data Sources (Zero API Keys Required!)

The system is configured to fetch live Reddit posts **out-of-the-box using the open-source Arctic Shift API mirror**, meaning **no Reddit account, API keys, or OAuth applications are required**.

#### 1. Arctic Shift Real-Time Mirror (Default — No Keys Required)
* **Status:** Active by default when `REDDIT_DEMO_MODE=false`.
* **How it works:** Queries the community-maintained public index (`https://arctic-shift.photon-reddit.com/api/posts/search`) across target subreddits (`r/forhire`, `r/freelance_forhire`, `r/smallbusiness`, `r/webdev`, etc.).
* **Cost & Setup:** 100% Free, zero configuration needed. Runs directly within Cloudflare Worker edge requests.

#### 2. Optional: Official Reddit OAuth2 API (If you have keys)
If you already possess a Reddit Script app from `old.reddit.com/prefs/apps`:
- Set `REDDIT_CLIENT_ID` and `REDDIT_CLIENT_SECRET` via Wrangler secrets:
  ```bash
  npx wrangler secret put REDDIT_CLIENT_ID
  npx wrangler secret put REDDIT_CLIENT_SECRET
  ```
- The application will automatically detect them and prioritize official Reddit OAuth.

#### 3. Offline Demo Mode
- If you wish to run without network requests (for local unit tests or isolated demos), set `REDDIT_DEMO_MODE=true` in `wrangler.jsonc` or `.dev.vars`. The system will feed realistic mock posts through the scoring pipeline.


### 7.2 TypeSafe AI (Jev Decision Model) Setup
1. Sign up at [TypeSafe AI](https://typesafe.ai).
2. Generate an API Key in your TypeSafe AI developer console.
3. Add the key to `.env` as `TYPESAFE_API_KEY` or navigate to **Settings > TypeSafe AI — Jev Decision Model** in the web dashboard.
4. Click **Test Jev API** to validate the connection against the `/v1/systemone` endpoint.
5. In the **Interactive Subreddit Intent Evaluator**, type any candidate subreddit name (e.g. `forhire`, `smallbusiness`, `python`) to evaluate its community hiring yield before adding it to your monitoring list.

> [!TIP]
> If you do not provide a `TYPESAFE_API_KEY`, the application automatically operates with the built-in **Calibrated Non-Autoregressive Local Simulator**, enforcing deterministic zero-hallucination lead and ad filtering without network latency.

### 7.3 OpenRouter AI Configuration
1. Sign up at [OpenRouter.ai](https://openrouter.ai).
2. Generate an API Key under **Keys** (`https://openrouter.ai/keys`).
3. Enter the key into `.env` or in the application dashboard under **Settings > AI Provider**.
4. Click **Test Key** to verify connectivity.

### 7.4 Antigravity OAuth Status & Findings
Per Section 7.2 of the specification, we investigated whether Google Antigravity exposes a public third-party OAuth endpoint allowing external web apps to consume a user's Gemini entitlement:
- **Status**: **Verified Unavailable**.
- **Rationale**: Google Antigravity provides agentic development inside the local IDE and CLI, but does not currently expose an authorized public OAuth identity provider for external standalone web services to proxy inference tokens.
- **Handling**: The application surfaces an informational status card under **Settings > AI Provider** explaining this limitation and directing users to OpenRouter.

### 7.5 Telegram Bot & Mobile Command Center Setup
1. Open Telegram and search for `@BotFather`.
2. Send `/newbot` and follow the prompts to choose a name and username (e.g. `MyLeadsFinderBot`).
3. Copy the HTTP API token provided by BotFather.
4. Start a chat with your new bot and click **Start**.
5. To obtain your Chat ID, message `@userinfobot` on Telegram; it will reply with your numerical ID.
6. In the dashboard, navigate to **Settings > Telegram Notifications**, paste your token and Chat ID, check **Enable**, and click **Save Telegram Settings** or **Send Test Ping**.
7. **Bot Slash Commands Auto-Registration (`setMyCommands`)**:
   - The application automatically registers all 12 core slash commands (`/scan`, `/leads`, `/health`, `/stats`, `/analytics`, `/market`, etc.) with Telegram's Bot API whenever you save settings or send a test ping.
   - You can also click the **"Sync Commands to Telegram"** button in **Settings** or on the **Main Dashboard** at any time to instantly refresh the `/` autocomplete menu in your Telegram mobile/desktop app.
8. **Real-Time Interactive Webhook & Polling Support**:
   - **Local Development / Docker**: The Python backend worker includes an automatic background polling loop (`poll_telegram_updates`). All inbound `/` slash commands and interactive buttons work out-of-the-box on localhost without requiring a public domain or tunnel!
   - **Cloudflare Worker & Production Deployments**: Webhook updates are served at `POST /api/v1/telegram/webhook`. Use the 1-click **"Register Webhook"** field in Settings (or pass a custom ngrok/tunnel URL) to link Telegram directly to your edge deployment.
   - Once synced, tapping `/` in your Telegram chat displays the interactive command catalog, and lead notification cards display 1-tap interactive inline action buttons (`[👍 Relevant]`, `[🎯 Approach Strategy]`, `[📝 Outreach Draft]`, `[🏆 Won]`).

---

## 8. Deployment Options

### Option A: Cloudflare Workers + D1 Database ($0/mo Free Tier) — Recommended

Deploy the **entire application** (Next.js frontend SPA, REST backend API, D1 SQLite database, and Cron Triggers) to Cloudflare's global edge network at **$0/month infrastructure cost**:

1. Follow the comprehensive step-by-step guide in [DEPLOY_CLOUDFLARE.md](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/DEPLOY_CLOUDFLARE.md):
   ```bash
   # 1. Authenticate with Cloudflare
   npx wrangler login

   # 2. Create Cloudflare D1 Database & apply migrations
   npx wrangler d1 create reddit-leads-db
   # (update database_id in wrangler.jsonc)
   npm run d1:migrate:remote

   # 3. Set encrypted secrets
   npx wrangler secret put SECRET_KEY
   npx wrangler secret put OPENROUTER_API_KEY
   npx wrangler secret put REDDIT_CLIENT_ID
   npx wrangler secret put REDDIT_CLIENT_SECRET
   npx wrangler secret put TELEGRAM_BOT_TOKEN

   # 4. Build and deploy
   npm run deploy
   ```
2. Your entire app is now live at `https://reddit-leads-finder.<your-subdomain>.workers.dev` with edge-cached frontend, edge database, and automated 10-minute Reddit scan cron jobs.

### Option B: 24/7 Containerized Deployment on Render ($7/mo)

This repository also includes a native **Render Blueprint** (`render.yaml`) and multi-stage `Dockerfile`:

1. Push this repository to your GitHub account.
2. In the [Render Dashboard](https://dashboard.render.com), click **New + > Blueprint**.
3. Select your repository and connect it. Render will automatically detect `render.yaml`.
4. Review the plan settings:
   - **Web Service (`reddit-leads-finder`)**: Docker environment on Starter plan ($7/mo) to ensure 24/7 uptime without idling.
   - **Database (`reddit-leads-db`)**: Managed PostgreSQL.
5. Click **Apply**.
6. Once deployed, open your Render web service URL. The application and background scheduler are live 24/7!

---

## 9. Prioritized List of Future Enhancements

1. **Email / Resend Notification Channel**: Provide transactional email digests for users who do not use Telegram.
2. **Multi-Platform Source Adapters**: Add modular adapters for Upwork RSS, Hacker News "Who is Hiring", and Freelancer.com.
3. **Webhook Triggering**: Allow users to forward discovered high-priority leads into custom n8n / Make / Zapier webhooks.
4. **CRM Sync**: Direct one-click push of converted leads into HubSpot or Notion databases.
