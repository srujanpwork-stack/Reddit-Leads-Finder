# Deploying Reddit Freelance Lead Finder on Cloudflare Workers (Free Tier)

This guide provides exact, step-by-step instructions to configure, run locally, and deploy the Reddit Freelance Lead Finder onto **Cloudflare Workers with Static Assets** and **Cloudflare D1** entirely within Cloudflare's **Free Tier**.

---

## 1. Cloudflare Architecture Overview

```
┌────────────────────────────────────────────────────────────────────────┐
│               Cloudflare Edge Network (Global CDN)                    │
├────────────────────────────────────────────────────────────────────────┤
│  Frontend (Static Assets)       │  Edge API & Cron Worker              │
│  - Next.js 14 Static Export     │  - Cloudflare Worker (V8 Isolate)    │
│  - Served via Worker Assets     │  - Sub-millisecond cold start        │
│  - Direct browser caching       │  - 6-Signal Lead Scoring Engine      │
│  - Route: /* (non-API)          │  - Anti-prompt-injection AI Gateway  │
│                                 │  - Routes: /api/v1/*, /health        │
├─────────────────────────────────┴──────────────────────────────────────┤
│  Cloudflare D1 Database (Serverless SQLite at the Edge)                │
│  - Users, Leads, Service Profiles, Outbox, Scan Checkpoints, Audit    │
├────────────────────────────────────────────────────────────────────────┤
│  Cloudflare Cron Triggers                                              │
│  - Frequent Scan: */10 * * * * (Reddit discovery & Telegram dispatch) │
│  - Daily Market Research: 0 2 * * * (02:00 UTC cross-community niches) │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 2. Free-Tier Cost Analysis & Plan Limits

This deployment is engineered strictly for the **Cloudflare Workers Free Tier**:

| Resource | Cloudflare Free Limit | Lead Finder Consumption | Cost |
| :--- | :--- | :--- | :--- |
| **Worker Requests** | 100,000 requests / day | ~1,000 – 5,000 req / day | **$0.00** |
| **Worker CPU Time** | 10 ms CPU execution / req | < 2 ms CPU time per request | **$0.00** |
| **D1 Database Reads** | 5,000,000 rows / day | ~50,000 – 150,000 rows / day | **$0.00** |
| **D1 Database Writes** | 100,000 rows / day | ~2,000 – 5,000 rows / day | **$0.00** |
| **D1 Storage** | 10 GB total | < 50 MB for tens of thousands of leads | **$0.00** |
| **Static Assets** | Unlimited bandwidth | Next.js export served at edge | **$0.00** |
| **Cron Triggers** | Up to 3 per account | Exactly 2 triggers (`*/10 * * * *`, `0 2 * * *`) | **$0.00** |

### External Dependencies & Costs:
- **Reddit API**: Free tier allows up to 100 queries/minute (our scanner uses at most ~6/hour). Operates automatically in realistic Demo Mode if keys are omitted.
- **OpenRouter AI**: Pay-as-you-go per token, or **$0.00** if using free models (e.g. `google/gemini-2.0-flash-exp:free`) or the built-in deterministic heuristic fallback.
- **Telegram Bot API**: **100% Free** from Telegram.
- **TypeSafe AI**: Optional; operates in zero-cost calibrated local simulation mode if no key is provided.
- **Google Antigravity OAuth**: Preserved and reports `unavailable` (Antigravity is a local CLI/IDE agent and does not provide an authorized public OAuth proxy for external web services).

---

## 3. Prerequisites

Ensure you have installed:
- **Node.js**: v18.0.0 or later (v20+ recommended)
- **npm**: v9.0.0 or later
- **Python**: 3.12+ (for running Python test suite if desired)
- A free account at [cloudflare.com](https://dash.cloudflare.com)

---

## 4. Step-by-Step Deployment Instructions

### Step 1: Install Project Dependencies
From the repository root, install the root dependencies and frontend dependencies:
```bash
npm install
cd frontend && npm install && cd ..
```

### Step 2: Build the Next.js Frontend Static Export
Generate the optimized static HTML/JS/CSS assets into `frontend/out`:
```bash
npm run build:frontend
```

### Step 3: Authenticate Wrangler with Cloudflare
Log in to your Cloudflare account from your terminal:
```bash
npx wrangler login
```
*(Your browser will open asking you to authorize Wrangler with your Cloudflare account).*

### Step 4: Create your Cloudflare D1 Database
Create the production D1 database instance:
```bash
npx wrangler d1 create reddit-leads-db
```

The output will display your unique `database_id`, for example:
```
[[d1_databases]]
binding = "DB"
database_name = "reddit-leads-db"
database_id = "a1b2c3d4-e5f6-7890-abcd-ef1234567890"
```

### Step 5: Update `wrangler.jsonc` with your Database ID
Open [wrangler.jsonc](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/wrangler.jsonc) and replace `REPLACE_WITH_YOUR_D1_DATABASE_ID` with the database ID returned in Step 4:
```jsonc
  "d1_databases": [
    {
      "binding": "DB",
      "database_name": "reddit-leads-db",
      "database_id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
      "migrations_dir": "migrations"
    }
  ],
```

### Step 6: Apply Database Migrations (Schema & Seed Data)
Execute the initial schema and seed migrations to provision your D1 database:

**For Remote (Production) Cloudflare D1:**
```bash
npx wrangler d1 migrations apply reddit-leads-db --remote
```
*(Type `y` to confirm applying `0001_initial_schema.sql` and `0002_seed_data.sql`).*

**For Local Development (`.wrangler/state`):**
```bash
npx wrangler d1 migrations apply reddit-leads-db --local
```

### Step 7: Configure Secrets in Cloudflare
Set the required and optional credentials securely using Wrangler secrets. Secrets are encrypted and never stored in git:

```bash
# 1. JWT secret key (Required for user authentication)
npx wrangler secret put SECRET_KEY
# Enter a 32+ character random string when prompted

# 2. OpenRouter API Key (Optional - for AI proposal generation)
npx wrangler secret put OPENROUTER_API_KEY
# Enter your OpenRouter API key (sk-or-v1-...)

# 3. TypeSafe AI Key (Optional - local calibrated model used if omitted)
npx wrangler secret put TYPESAFE_API_KEY

# 4. Telegram Bot Token & Chat ID (Optional - for instant phone alerts)
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_DEFAULT_CHAT_ID

# 5. Reddit API Credentials (Completely Optional!)
# NOTE: The application now automatically uses Arctic Shift to fetch real-time
# Reddit posts without any Reddit account, API key, or OAuth registration!
# If you already have official Reddit script credentials, you can optionally set them:
# npx wrangler secret put REDDIT_CLIENT_ID
# npx wrangler secret put REDDIT_CLIENT_SECRET
```

For local development, copy `.dev.vars.example` to `.dev.vars` and add your keys:
```bash
cp .dev.vars.example .dev.vars
```

### Step 8: Test Locally
Verify the full application (frontend SPA, API routes, and D1 database) locally:
```bash
npm run dev
```
Open [http://localhost:8787](http://localhost:8787) in your browser. You can log in with the default demo account:
- **Email:** `demo@freelancefinder.io`
- **Password:** `demo123456`

### Step 9: Deploy to Cloudflare Workers
Deploy the complete application to Cloudflare's global edge network:
```bash
npm run deploy
```

Wrangler will output your live URL:
```
Total Upload: 158.56 KiB / gzip: 41.31 KiB
Uploaded reddit-leads-finder (X.XX sec)
Deployed reddit-leads-finder triggers
  https://reddit-leads-finder.<your-subdomain>.workers.dev
Current Version ID: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx
```

---

## 5. Verification & Live Health Checks

Once deployed, run these commands to verify that your live Cloudflare Worker is functioning properly:

### 1. Service Liveness Check
```bash
curl https://reddit-leads-finder.<your-subdomain>.workers.dev/health
```
**Expected Response:**
```json
{
  "status": "healthy",
  "service": "Reddit Freelance Lead Finder (Cloudflare Worker)",
  "demo_mode": true
}
```

### 2. Verify Database Connection
```bash
curl https://reddit-leads-finder.<your-subdomain>.workers.dev/api/v1/services/categories
```
**Expected Response:** Array of 10 starter freelance service categories.

### 3. Trigger an On-Demand Reddit Discovery Scan
```bash
curl -X POST https://reddit-leads-finder.<your-subdomain>.workers.dev/api/v1/discovery/scan-now
```
**Expected Response:**
```json
{
  "status": "success",
  "posts_examined": 5,
  "leads_created": 4,
  "notifications_delivered": 0
}
```

### 4. Check Updated Leads & KPI Stats
```bash
curl https://reddit-leads-finder.<your-subdomain>.workers.dev/stats
```
**Expected Response:** Displays total leads, high priority leads, and scanner timestamps.

### 5. Access the Next.js Web Application
Open `https://reddit-leads-finder.<your-subdomain>.workers.dev` in your browser. You can browse qualified leads, view 6-signal explanations, customize service profiles, and copy AI-generated proposals.

---

## 6. Cloudflare Cron Triggers Verification

The application configures two Cron Triggers in `wrangler.jsonc`:
1. `*/10 * * * *` (Every 10 minutes): Runs resumable Reddit discovery scans, qualifies posts, scores buying intent, and dispatches pending Telegram notifications.
2. `0 2 * * *` (Daily at 02:00 UTC): Runs the independent cross-community market research engine and updates emerging freelance niches.

### To verify cron execution in the Cloudflare Dashboard:
1. Log in to [Cloudflare Dashboard](https://dash.cloudflare.com).
2. Go to **Workers & Pages** > **reddit-leads-finder** > **Settings** > **Triggers**.
3. Under **Cron Triggers**, you will see both schedules active.
4. Go to the **Logs** tab to view real-time execution events for each cron cycle.

---

## 7. Running the Automated Test Suite

Both backend and worker tests can be executed with a single command:
```bash
npm test
```
This runs:
1. **Python test suite** (`backend/tests/`): 27 tests covering scoring models, rate limiting, and prompt injection defense.
2. **Cloudflare Worker test suite** (`worker/worker.test.ts`): Tests for Web Crypto JWT, password hashing, D1 data structures, quiet hours, and Telegram HTML escaping.
