# Reddit Leads Finder — Implementation Updates & Roadmap Status

> **Document Purpose:** This document provides a complete, authoritative status report of all completed phases, system architecture, database migrations, testing procedures, and remaining roadmap tasks from [Improvements.md](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/Improvements.md). Any incoming agent can use this document to understand what has been implemented, verify existing test suites, and immediately begin working on the next planned phases.

---

## 1. Executive Summary & Progress Overview

| Phase | Priority | Scope | Status | Verification |
|---|---|---|---|---|
| **Phase 1: Establish a Quality Baseline** | P0 | Stage logs, reason codes, review queue, ground-truth dataset | **COMPLETE (100%)** | 4 Pytest unit tests, Review Queue UI |
| **Phase 2: Improve Lead Qualification** | P0 | Dual opportunity classes (A/B), unknown evidence, TypeSafe Jev calibration | **COMPLETE (100%)** | 9 Pytest unit tests, Worker tests |
| **Phase 3: User Feedback & Personalization** | P0/P1 | User relevance & outcome feedback, Opportunity Profile, 1-click tuning rules | **COMPLETE (100%)** | 5 Pytest unit tests, 8 Worker test suites, Next.js build |
| **Phase 4: Discover New Communities** | P1 | Demand signal extraction, candidate community trialing, yield ranking | **COMPLETE (100%)** | 7 Pytest unit tests, 9 Worker test suites, Communities UI |
| **Phase 5: Improve Ingestion Reliability** | P0/P1 | Source-health monitoring, decoupled stages, observable notification outbox | **COMPLETE (100%)** | 51 Pytest unit tests, 11 Worker test suites, Next.js build |
| **Phase 6: Reduce Architecture Drift** | P1 | Shared `scoring_rules.json`, decoupled loaders, golden posts dataset, cross-runtime parity | **COMPLETE (100%)** | 55 Pytest unit tests, 12 Worker test suites, Next.js build |
| **Phase 7: Lead Intelligence Experience** | P1/P2 | Outcome analytics, conversion reporting, client approach recommendations | **COMPLETE (100%)** | 59 Pytest unit tests, 13 Worker test suites, Analytics Dashboard (`/analytics`) |
| **Phase 8: Multi-Source Adapters** | P2 | Modular adapters for HN, public job feeds, and multi-source health telemetry | **COMPLETE (100%)** | 64 Pytest unit tests, 14 Worker test suites, Next.js build |

---

## 2. Completed Phases in Detail

### Phase 1 — Establish a Quality Baseline (Sprint 1)
*Goal: Track every pipeline decision and rejection reason; eliminate selection bias by providing a ground-truth review queue.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/40a1b2c3d4e5_add_pipeline_stage_logs.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/40a1b2c3d4e5_add_pipeline_stage_logs.py)
  - Cloudflare D1: [`migrations/0004_pipeline_stage_logs.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0004_pipeline_stage_logs.sql)
- **Data Models:**
  - [`PipelineStageLog`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/pipeline.py#L12-L35): Records each post evaluation across pipeline stages (`ingestion`, `normalization`, `pre_filter`, `qualification`, `scoring`, `notification`).
  - [`PostEvalLabel`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/pipeline.py#L38-L58): Ground-truth evaluation dataset (`relevant_direct`, `relevant_emerging`, `irrelevant`, `uncertain`).
- **Standardized Machine-Readable Reason Codes:**
  - `self_promotion`, `job_seeker`, `unpaid_or_free_work`, `homework_or_academic`, `full_time_employment`, `no_service_match`, `low_buying_intent`, `non_technical`, `flair_disqualified`, `stale_post`, `below_notification_threshold`, `duplicate`, `source_parse_error`, `classification_error`.
  - Implemented in [`LeadScoringEngine.evaluate_pre_filter_with_code`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py#L95-L215) and [`ScoringEngine.evaluatePreFilter`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts#L182-L300).
- **Backend API Endpoints:**
  - `GET /api/v1/pipeline/summary`: Stage-by-stage funnel, rejection reasons breakdown, and health metrics.
  - `GET /api/v1/pipeline/logs`: Queryable stage logs filtered by stage, status, or reason code.
  - `GET /api/v1/pipeline/review-queue`: Review queue returning `borderline`, `heuristic_rejected`, `emerging`, and `random_sample` posts.
  - `POST /api/v1/pipeline/review-queue/label`: Submits ground-truth evaluation labels with audit notes.
- **Frontend UI:**
  - Observability Dashboard & Review Queue Page: [`frontend/src/app/pipeline/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/pipeline/page.tsx).

---

### Phase 2 — Improve Lead Qualification (Sprint 2)
*Goal: Prevent false negatives by separating direct hiring from emerging problem hypotheses; distinguish unknown from negative evidence.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/50b2c3d4e5f6_add_opportunity_classes.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/50b2c3d4e5f6_add_opportunity_classes.py)
  - Cloudflare D1: [`migrations/0005_opportunity_classes.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0005_opportunity_classes.sql)
- **Data Models & Schema Additions:**
  - Added `opportunity_class` (`direct` vs `emerging`) and `opportunity_rationale` to `leads`.
  - Added `budget_status` (`explicit`, `unstated`, `unpaid`) and `deadline_status` (`explicit`, `unstated`) to `leads`.
- **Dual Opportunity Class Architecture:**
  - **Class A (Direct Opportunities):** Explicit hiring intent (`hiring`, `contract`, `paying $X`, `job flair`). High buying-intent threshold (min intent score $\ge 8$).
  - **Class B (Emerging Opportunities):** Business process bottleneck, repetitive manual work, integration needs, workflow automation hypotheses. Evaluated with emerging patterns and commercial context patterns without requiring explicit hiring verbs (min intent score $\ge 6$).
- **Evidence Differentiation:**
  - Separate structured evidence lists: `evidence_dimensions: { positive: [], negative: [], unknown: [] }`.
  - Unstated budget is treated as `unknown` with neutral baseline score (4/10), NOT zeroed out as negative evidence.
- **TypeSafe AI Jev Calibration:**
  - Integrated `is_hiring_client` probability ($\ge 0.70$ validates Class A), `urgency` (`immediate` flags explicit deadline), and `subreddit_suitability` (`business_problem_signal` validates Class B).
- **Telegram & Frontend Presentations:**
  - Telegram messages clearly display Class A vs Class B, hypotheses, and budget badges.
  - Leads page includes Class filter tabs (`All`, `Direct`, `Emerging`), evidence badges, and multi-dimensional explanation drawers.

---

### Phase 3 — User Feedback and Personalization (Sprint 3)
*Goal: Collect human relevance and outcome feedback without overwriting AI predictions; expand user opportunity profiles; personalize ranking transparently.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/60c3d4e5f6a7_add_user_feedback_and_profiles.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/60c3d4e5f6a7_add_user_feedback_and_profiles.py)
  - Cloudflare D1: [`migrations/0006_user_feedback_and_profiles.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0006_user_feedback_and_profiles.sql)
- **Data Models & Audit Trail:**
  - Added `user_feedback` (`relevant`, `not_relevant`, `pursued`), `feedback_reason`, `feedback_notes`, `outcome_status`, and `outcome_updated_at` to [`Lead`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/lead.py#L40-L55).
  - Created [`LeadFeedback`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/lead.py#L114-L130) audit table to preserve complete evaluation history while keeping human judgment strictly separate from AI confidence scores.
- **Expanded Opportunity Profile:**
  - `preferred_project_types`: JSON array of preferred categories (e.g., `mvp`, `automation_script`, `api_integration`). Matching yields `+3` service match bonus.
  - `excluded_project_types`: JSON array of excluded categories (e.g., `wordpress`, `crypto`). Matching penalizes feasibility score to `2` with uncertainty warnings.
  - `remote_preferences`: Enum (`remote_only`, `us_only`, `worldwide`, `any`). Onsite requirement triggers mismatch penalty if `remote_only`.
  - `preferred_engagement_types`: JSON array (`fixed_price`, `hourly_contract`, `monthly_retainer`). Matched types add `+2` to payment evidence.
  - Supported identically in Python [`LeadScoringEngine.score_post`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py#L373-L520) and Worker [`ScoringEngine.scorePost`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts#L524-L642).
- **Personalization Endpoints & 1-Click Tuning:**
  - `GET /api/v1/personalization/insights`: Computes user feedback counts, relevance rates by service/subreddit/score band, top rejection reasons, and actionable tuning recommendations.
  - `POST /api/v1/personalization/apply-recommendation`: 1-click adoption of recommendations (e.g. adding a negative keyword or excluding a noisy subreddit) directly into user keyword rules.
- **Telegram Quick Action Deep-Links:**
  - Outgoing Telegram alerts embed deep-links: `[👍 Relevant]`, `[👎 Not Relevant]`, and `[🚀 Pursued]`.
- **Frontend UI:**
  - Lead Card: User feedback badge, outcome status pill, quick action buttons (`👍`, `👎`, `🚀`).
  - Lead Detail Modal: Granular outcome selector (`Replied`, `Discussion started`, `Proposal requested`, `Won`, `Lost`, `Closed/no response`), and rejection reason selector modal (`wrong_tech`, `budget_too_low`, `location_mismatch`, `not_hiring`, `low_quality`, `great_fit`) with custom notes.
  - Personalization Banner on `/leads` with 1-click recommendation adoption.
  - Opportunity Profile preferences input fields and badge previews on `/services`.

---

### Phase 4 — Discover New Communities (Sprint 4)
*Goal: Evolve from a static subreddit list to an intelligent demand-driven community exploration agent.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/70d4e5f6a7b8_add_community_discovery_and_trials.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/70d4e5f6a7b8_add_community_discovery_and_trials.py)
  - Cloudflare D1: [`migrations/0007_community_discovery_and_trials.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0007_community_discovery_and_trials.sql)
- **Data Models:**
  - [`DemandSignal`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/community.py#L12-L42): Extracted client pain points, solution categories, tech stacks, and recurrence counts.
  - [`CandidateCommunity`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/community.py#L45-L78): Candidate subreddits suggested based on demand signals, with empirical yield metrics, freshness, and promotion tracking.
  - [`CommunityTrialRun`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/community.py#L81-L112): Sample evaluation batch history recording pre-filter pass rates, qualified leads, and Class A/B yields.
- **Demand Signal Extraction Engine:**
  - Extracts structured signals (`business_problem`, `solution_category`, `technologies_involved`, `buying_intent_evidence`, `community_source`, `opportunity_class`).
  - Increments recurrence counters when similar problems recur across client posts.
  - Implemented in Python [`DemandSignalEngine`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/demand_signal_engine.py) and Cloudflare Worker [`CommunityDiscoveryEngine`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/community.ts).
- **Candidate Community Suggestion Generator:**
  - Maps observed recurring demand patterns against high-potential candidate community catalogs (e.g. `r/nocode`, `r/ecommerce`, `r/realestateinvesting`, `r/SideProject`, `r/SaaS`, `r/agency`, `r/growthhacking`, `r/ChatGPTPromptGenius`).
  - Synthesizes dynamic discovery rationales backed by observed demand counts.
- **Candidate Community Trial System:**
  - Runs empirical trials evaluating 50-post samples through pre-filters and scoring engines.
  - Computes `yield_per_100` posts, Class A direct yield, Class B emerging yield, median post age, and freshness scores.
  - Enforces exploration budgets (capped at 500 trial posts/month) to prevent quota exhaustion.
- **Source Yield Ranking & Controlled Promotion:**
  - Ranks candidate communities by empirical qualified lead yield per 100 posts.
  - Provides a 1-click "Promote to Scanner" action that automatically appends the candidate subreddit to the user's `user_keyword_rules.target_subreddits`.
- **Frontend UI:**
  - Dedicated Community Discovery Dashboard: [`frontend/src/app/communities/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/communities/page.tsx).
  - Navigation tab added to [`Navbar.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/components/Navbar.tsx).
  - Stat cards: Candidate Communities, Trialed Sources, Average Qualified Yield Rate, Exploration Budget progress bar.
  - Tabbed interface: Ranked Candidate Communities, Recurring Demand Signals, and Trial Audit Logs.

---

### Phase 5 — Improve Ingestion Reliability (Sprint 5)
*Goal: Provide fine-grained source-health monitoring, decoupled idempotent stages, and an observable notification delivery outbox.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/80e5f6a7b8c9_add_source_health_and_outbox.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/80e5f6a7b8c9_add_source_health_and_outbox.py)
  - Cloudflare D1: [`migrations/0008_source_health_and_outbox.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0008_source_health_and_outbox.sql)
- **Data Models & Schema Enhancements:**
  - Expanded [`SourceScanState`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/audit.py#L14-L47): Added `last_successful_request_at`, `last_post_retrieved_at`, `total_requests_count`, `failed_requests_count`, `rate_limit_events_count`, `last_http_status`, `oldest_post_timestamp`, `newest_post_timestamp`, `active_source_adapter`, `fallback_triggered`, `fallback_source`, `fallback_latency_ms`, and `stale_response_count`.
  - Created [`SourceHealthLog`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/audit.py#L49-L71): Fine-grained per-fetch audit table tracking adapter used, HTTP status, response time ms, posts returned, new posts discovered, cursors in/out, and stale flags.
  - Enhanced [`NotificationOutbox`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/notification.py#L12-L35): Added `idempotency_key`, `last_attempt_at`, `backoff_factor`, and `status_history`.
- **Multi-Tier Source Ingestion & Telemetry:**
  - Standardized telemetry extraction across `reddit_oauth`, `arctic_shift`, `atom_rss`, and `demo_simulator`.
  - Added latency timing, HTTP status code tracking, upstream rate-limit throttle detection, and stale cursor detection.
  - Recovery endpoint: `POST /api/v1/pipeline/source-health/reset-cursor` clears stuck cursors and resets stale counters to unblock ingestion.
- **Decoupled Idempotent Pipeline Stages:**
  - Refactored scanner into modular, isolated steps:
    1. `ingest_posts`: Fetches posts, deduplicates against `discovered_posts`, logs `source_health_logs`, and updates `source_scan_states`.
    2. `qualify_and_score_posts`: Evaluates heuristics, scoring dimensions, and AI gates; creates leads idempotently.
    3. `generate_lead_outreach`: Generates contextual AI outreach proposals without re-generating duplicates.
    4. `enqueue_notifications`: Enqueues notification outbox items using unique `idempotency_key` (`tg_{user_id}_{lead_id}_lead_alert`).
    5. `process_notification_outbox`: Dispatches pending notifications with quiet hours deferral and exponential backoff.
- **Observable Notification Outbox & Exponential Backoff:**
  - Lifecycle state tracking: `pending` → `sending` → `delivered`, `retry_scheduled`, `failed_permanently`, or `discarded`.
  - Exponential backoff: `Math.min(60, Math.pow(backoff_factor, retry_count))` minutes.
  - Quiet hours window deferral: automatically reschedules delivery for `+15 minutes` without counting against retry quotas.
  - 1-Click manual retry endpoint: `POST /api/v1/pipeline/outbox/{id}/retry` and `POST /api/v1/notifications/outbox/{id}/retry`.
- **Frontend Observability Enhancements:**
  - **Source-Health Tab:** Real-time health badge, active adapter indicator, fallback trigger & latency meter, request success rate, stale response counter, cursor reset action, and recent batch logs table.
  - **Outbox Queue Tab:** Delivery stats (total, delivered %, pending, retrying, failed permanently), status filter pills, notification queue table with status badges, retry counts, timing countdowns, 1-Click "Retry Now" action, and interactive lifecycle history breadcrumb modal.

---

### Phase 6 — Reduce Architecture Drift & Cross-Runtime Parity (Sprint 6)
*Goal: Eliminate divergence between the Python backend and Cloudflare Worker runtime by establishing an authoritative shared scoring specification, decoupled specification loaders, a cross-runtime golden dataset, and continuous parity test suites.*

- **Shared Scoring Rules Specification:**
  - File: [`shared/scoring_rules.json`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/shared/scoring_rules.json) (`v1.0.0`)
  - Authoritative single source of truth defining:
    - **Composite Weights (1.00 Normalized):** `buying_intent` (0.35), `service_match` (0.30), `recency` (0.10), `specificity` (0.10), `payment_evidence` (0.10), `feasibility` (0.05).
    - **Hard Thresholds:** `default_min_intent_score` (50), `direct_buying_intent_hard_gate` (8), `emerging_buying_intent_hard_gate` (6), `service_match_hard_gate` (6), `priority_high_min_score` (75), `priority_medium_min_score` (50).
    - **Pre-Filter Disqualifications:** 30+ compiled regex rules for self-promotion, job seekers, full-time W-2 corporate jobs, academic homework, unpaid solicitations, non-technical/physical tasks, and discussion forum megathreads.
    - **Buying Intent & Emerging Bottleneck Patterns:** Explicit hiring signals and repetitive workflow bottlenecks.
    - **Evidence Patterns:** Monetary compensation regex (supporting commas and currencies), deadline keywords, domain capability stems (`python`, `automation`, `ai`, `dev`), and personalization modifiers.
    - **Reason Codes Taxonomy:** 13 standardized codes with human labels, descriptions, and categorized taxonomy tags.
- **Decoupled Rules Loaders & Startup Validation:**
  - Python Loader: [`backend/app/services/rules_loader.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/rules_loader.py) with schema validation, version enforcement (`1.x.x`), and exact weight sum checks (`sum == 1.0`).
  - TypeScript Loader: [`worker/rules_loader.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/rules_loader.ts) with static regex compilation, memoized getters, and weight sum validation.
  - Refactored Engines: Both [`backend/app/services/scoring_engine.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py) and [`worker/scoring.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts) now import pattern sets, weights, and thresholds dynamically from the loaders.
- **Cross-Runtime Golden Dataset:**
  - File: [`shared/golden_posts.json`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/shared/golden_posts.json) (`v1.0.0`)
  - Contains 14 comprehensive evaluation scenarios:
    1. Direct freelance hiring with high intent ($1,500 fixed price, urgent deadline).
    2. Emerging business bottleneck (manual CRM-to-Sheets copying, unstated budget).
    3. Self-promotional contractor advertisement (`[FOR HIRE]`).
    4. Job seeker seeking employment / career advice.
    5. Academic homework assignment / college class request.
    6. Corporate salaried W-2 employment with 401(k) and health benefits.
    7. Discussion forum post without commercial problem or hiring intent.
    8. Disqualified post flair (`Showcase`).
    9. Unpaid, volunteer, or equity-only solicitation.
    10. Personalization preference match (`mvp` project type bonus).
    11. Personalization excluded project penalty (`maintenance`/`bug fix` penalizes feasibility to 2).
    12. Personalization remote mismatch (`on-site` requirement with `remote_only` preference).
    13. Malformed and missing input fields (empty title/body handled safely).
    14. Non-technical physical or telemarketing task.
- **Cross-Runtime Parity Test Suites:**
  - Python Suite: [`backend/tests/test_cross_runtime_parity.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_cross_runtime_parity.py) (4 tests: specification integrity, invalid weight rejection, 14 golden post evaluations, and router endpoint verification).
  - Worker Suite: Suite 12 in [`worker/worker.test.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/worker.test.ts) (specification integrity, schema rejection, and 14 golden post evaluations).
- **API Endpoints:**
  - `GET /api/v1/pipeline/scoring-rules` & `GET /pipeline/scoring-rules`: Returns active versioned specification, weights, thresholds, and taxonomy.
- **Frontend UI Integration:**
  - Observability Page Header: Active spec version badge (`v1.0.0`) and runtime parity verification indicator.
  - Tab 6 ("Scoring Rules Spec"): 6-dimension normalized weight distribution cards with percentage bars, hard qualification gates, priority banding thresholds, and reason codes taxonomy explorer.

---

### Phase 7 — Build a Better Lead Intelligence Experience (Sprint 7)
*Goal: Provide actionable intelligence and strategic client approach recommendations; compute full-funnel conversion telemetry distinguishing missing outcomes from failures.*

- **Database Migrations:**
  - Alembic: [`backend/alembic/versions/90f6a7b8c9d0_add_lead_intelligence_and_outcomes.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/90f6a7b8c9d0_add_lead_intelligence_and_outcomes.py)
  - Cloudflare D1: [`migrations/0009_lead_intelligence_and_outcomes.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0009_lead_intelligence_and_outcomes.sql)
- **Data Models & Schema Additions:**
  - Added `client_approach` (JSON dictionary), `extracted_problem` (VARCHAR 500), `potential_solution` (TEXT), `technologies_involved` (JSON array), `approach_pitch_type` (VARCHAR 64), and index `idx_leads_approach_pitch_type` to [`Lead`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/models/lead.py).
- **Strategic Client Approach Recommendations (7.2):**
  - Standardized taxonomy in [`shared/scoring_rules.json`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/shared/scoring_rules.json):
    1. `fixed_price_mvp`: For Class A direct opportunities with explicit budget or prototype scope. Focuses on milestone-delivered MVP prototypes with 50/50 payment split.
    2. `hourly_troubleshooting`: For acute debugging, crashes, broken scripts, or 500 errors. Recommends a capped 2-4 hour diagnostic spike with spend cap to de-risk engagement.
    3. `exploratory_discovery_audit`: For Class B emerging operational bottlenecks and workflow friction. Recommends diagnosing root causes before quoting.
    4. `monthly_retainer`: For recurring scraping maintenance, monitoring, or ongoing support. Proposes 30-day trial sprint with priority SLA.
  - Dual-runtime engines in Python [`LeadIntelligenceEngine`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/lead_intelligence_engine.py) and TypeScript [`worker/lead_intelligence.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/lead_intelligence.ts) synthesizing:
    - Tactical pitch rationale
    - Low-risk first-step entry offer
    - Pricing strategy and framing advice
    - Scope-creep red flags & boundaries
    - Business problem statement & architectural solution
    - Technology stack recognition catalog (Python, FastAPI, Next.js, Docker, PostgreSQL, Web Scraping, etc.)
- **Outcome & Conversion Analytics (7.1):**
  - **Section 9.1 Data Integrity Mandate:** Unreviewed or pending outcomes are explicitly tracked as `pending_outcomes_count` rather than misattributed as lost deals. Conversion rates are verified with sample sufficiency flags (`has_sufficient_data: boolean`) to avoid false zero-rates on low volume.
  - Telemetry across 5 dimensions:
    - By Strategic Pitch Angle (`by_pitch_type`)
    - By Source Community (`by_subreddit`) with relevance and conversion rates
    - By Opportunity Class (`by_opportunity_class`) comparing Direct (Class A) vs Emerging (Class B)
    - By Service Match (`by_service`)
    - By Quality Score Band (`by_score_band`)
  - End-to-end conversion funnel: Discovered → Reviewed → Pursued → Responded → Won 🎉.
  - Latency & AI unit economics: Median and average discovery delay latency from post publication to discovery; AI cost per useful lead and cost per won lead.
  - Endpoints:
    - `GET /api/v1/analytics/outcomes` supporting `days` timeframe filtering.
    - `GET /api/v1/leads?pitch_type=...` supporting filtering by pitch strategy.
- **Frontend UI & Dashboards:**
  - Dedicated Analytics Dashboard ([`frontend/src/app/analytics/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/analytics/page.tsx)):
    - Timeframe filters (All Time, 30 Days, 7 Days)
    - 6 Top KPI cards (Review Rate, Pursuit Rate, Response Rate, Win Rate, Latency, AI Unit Cost)
    - Section 9.1 data integrity notice
    - Visual step-by-step conversion funnel progress bar
    - 4 Segmented breakdown tabs (Pitch Angle, Subreddits, Class A vs B, Services & Score Bands)
  - Lead Card ([`frontend/src/components/LeadCard.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/components/LeadCard.tsx)): Pitch angle badge and technology tags.
  - Lead Detail Modal ([`frontend/src/components/LeadDetailModal.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/components/LeadDetailModal.tsx)): Pitch badge, left-column Intelligence Synthesis card, and "Strategic Approach" tab with one-click copyable first-step offer, pricing advice, and scope creep warnings.
  - Leads Feed Filter ([`frontend/src/app/leads/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/leads/page.tsx)): Strategic pitch angle dropdown selector.
  - Navbar ([`frontend/src/components/Navbar.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/components/Navbar.tsx)): Dedicated Analytics tab with `BarChart3` icon.

---

### Phase 8 — Multi-Source Adapters & Modular Ingestion (Section 10)
*Goal: Decouple post ingestion from Reddit-specific assumptions into modular, pluggable source adapters for Hacker News (Ask HN "Who is Hiring?", "Seeking Freelancer?"), Public Job Feeds (Remote developer feeds), and Reddit, with unified health telemetry and dual-runtime parity.*

- **Database Migrations:**
  - Cloudflare D1: [`migrations/0010_multi_source_adapters.sql`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/0010_multi_source_adapters.sql)
  - Alembic: [`backend/alembic/versions/a1b2c3d4e5f6_add_multi_source_adapters.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/a1b2c3d4e5f6_add_multi_source_adapters.py)
  - Adds `source_type` (`reddit`, `hacker_news`, `job_feed`) and `external_id` columns to `discovered_posts`, `source_type` to `leads`, and `enabled_sources` JSON column to `user_keyword_rules`.
- **Unified Ingestion Adapter Contract (`SourceAdapter`):**
  - Defines contract: `name`, `source_type`, `fetch_posts(cursor, limit) -> SourceFetchResult`, and `check_health() -> SourceHealthMeta`.
  - Normalized schema [`NormalizedPost`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/adapters/base.py): `external_id`, `source_type`, `title`, `body`, `author`, `url`, `community`, `created_at`, `raw_payload`.
  - Full operational telemetry [`SourceHealthMeta`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/adapters/base.py): status (`healthy`, `degraded`, `failing`), latency, error codes, HTTP status, and rate limit status.
- **Implemented Source Adapters:**
  1. **Reddit Source Adapter:** Integrates standard Reddit client / Arctic Shift mirror with cursor tracking and rate limiting.
  2. **Hacker News Source Adapter:** Connects to HN Algolia Search API (`storyText:hiring OR title:Ask HN: Who is hiring? OR Seeking Freelancer?`) with offline deterministic simulation fallback for test/demo environments.
  3. **Job Feed Source Adapter:** Ingests public remote developer feeds with automatic community mapping (`job_feed`, `remote_job_feed`) and offline fallback.
- **Ingestion Orchestration & SourceAdapterRegistry:**
  - Parallel multi-source ingestion in [`SourceAdapterRegistry.fetch_all_enabled`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/adapters/registry.py).
  - Multi-source state tracking in `source_scan_states` (`reddit_feed`, `hacker_news`, `job_feed`) and persistent audit logs in `source_health_logs`.
  - Ingestion pipeline in [`backend/app/services/scheduler.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scheduler.py) seamlessly maps posts across sources into qualification, scoring, and lead creation without schema friction.
- **Dual-Runtime Parity in Cloudflare Worker:**
  - Implemented identical adapter interfaces and registry in [`worker/adapters/`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/adapters/):
    - `worker/adapters/base.ts`: `SourceAdapter`, `NormalizedPost`, `SourceHealthMeta`, `SourceFetchResult`.
    - `worker/adapters/reddit.ts`: `RedditSourceAdapter`.
    - `worker/adapters/hacker_news.ts`: `HackerNewsSourceAdapter`.
    - `worker/adapters/job_feed.ts`: `JobFeedSourceAdapter`.
    - `worker/adapters/registry.ts`: `SourceAdapterRegistry`.
  - Integrated into `runScheduledScan` in [`worker/index.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/index.ts) with multi-source logging and `source_type` query filtering.
- **Frontend Presentation & Filtering:**
  - **Dynamic Source Badges:**
    - Reddit: Orange badge (`r/{community}`)
    - Hacker News: Amber badge with `HN` tag (`HN: {community}`)
    - Job Feed: Cyan badge with `Briefcase` icon (`Job: {community}`)
  - **Lead Card & Lead Detail Modal:**
    - Dynamic author formatting (`u/{author}` for Reddit, `@{author}` for HN/Jobs).
    - Source-aware external action button ("Open Reddit Post", "Open Hacker News Post", "Open Job Listing").
    - Direct Outreach Draft label generalizing Reddit DMs for email/message outreach.
  - **Leads Feed Filter (`/leads`):**
    - Source dropdown filter (`All Sources`, `Reddit`, `Hacker News`, `Job Feeds`) passing `source_type` query param to backend and worker APIs.
  - **Dashboard (`/`):**
    - Hero banner celebrating active Multi-Source Ingestion across Reddit, Hacker News, and Job Feeds.

---

## 3. Test Suites & Verification Commands

All test suites are configured and passing 100%. Before making any changes or submitting a phase, run all three commands:

### 1. Python Backend Tests (Pytest)
```bash
PYTHONPATH=backend .venv/bin/pytest
```
*Current Status:* **66 passed, 1 warning** in ~8.2s.  
*Key test files:*
- [`backend/tests/test_pipeline_observability.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_pipeline_observability.py) (Phase 1)
- [`backend/tests/test_lead_qualification_and_scoring.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_lead_qualification_and_scoring.py) (Phase 2)
- [`backend/tests/test_user_feedback_and_personalization.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_user_feedback_and_personalization.py) (Phase 3)
- [`backend/tests/test_community_discovery_and_trials.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_community_discovery_and_trials.py) (Phase 4)
- [`backend/tests/test_ingestion_reliability_and_outbox.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_ingestion_reliability_and_outbox.py) (Phase 5)
- [`backend/tests/test_cross_runtime_parity.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_cross_runtime_parity.py) (Phase 6)
- [`backend/tests/test_lead_intelligence_and_analytics.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_lead_intelligence_and_analytics.py) (Phase 7)
- [`backend/tests/test_multi_source_adapters.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_multi_source_adapters.py) (Phase 8)
- [`backend/tests/test_notifications_and_telegram.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/tests/test_notifications_and_telegram.py) (Phase 9)

### 2. Cloudflare Worker Tests (TSX)
```bash
npx tsx worker/worker.test.ts
```
*Current Status:* **All 15 test suites passed** in ~4.2s.  
*Suites covered:* Auth/Security (1), Scoring Engine & Pre-Filter (2), AI Anti-Injection (3), Telegram Service (4), Arctic Shift Reddit Client (5), Pipeline Reason Codes (6), Opportunity Profile Scoring (7), Telegram Quick Feedback Links (8), Community Discovery & Candidate Trials (9), Ingestion Reliability & Source Health (10), Decoupled Stages & Observable Outbox (11), Cross-Runtime Parity & Shared Rules Specification (12), Lead Intelligence & Strategic Client Approach (13), Multi-Source Adapters & Modular Ingestion (14), Telegram Commands, Keyboards & Interactive Callbacks (15).

### 3. Frontend Next.js Build
```bash
npm --prefix frontend run build
```
*Current Status:* **Compiled successfully** (0 errors, 11 static pages optimized: `/`, `/leads`, `/pipeline`, `/analytics`, `/communities`, `/services`, `/settings`, `/market`, `/_not-found`).

---

## 4. Phase 9: Universal Telegram Accessibility & Interactive Command Center

All features across [updates.md](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/updates.md) and [README.md](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/README.md) are now **100% accessible via Telegram commands and interactive inline keyboards** across both the **Cloudflare Worker** and **Python FastAPI** runtimes.

### 4.1 Interactive Inline Keyboards & Callback Queries
Every lead alert pushed to Telegram now attaches interactive inline keyboard buttons:
- `[👍 Relevant]`: Immediately records positive feedback in the audit trail without navigating to the browser (`fb:<lead_id>:relevant`).
- `[👎 Not Relevant]`: Records false positive signal for negative keyword optimization (`fb:<lead_id>:not_relevant`).
- `[🚀 Pursued]`: Logs user outreach activity in conversion tracking (`fb:<lead_id>:pursued`).
- `[🎯 View Strategy]`: Dynamically fetches and renders the tactical pitch approach, pricing framing, low-risk first-step offer, and scope creep red flags (`strategy:<lead_id>`).
- `[📝 Outreach Draft]`: Loads the AI outreach proposal and conversational Reddit DM pitch draft (`draft:<lead_id>`).
- `[🔗 Open Post]`: Direct link to original Reddit, Hacker News, or Job Feed submission.

### 4.2 Comprehensive Telegram Bot Command Suite
Registered via Telegram API `setMyCommands` and available via text:
| Category | Command | Description |
| :--- | :--- | :--- |
| **⚡ Discovery & Ops** | `/scan` | Triggers immediate multi-source live scan across Reddit, Hacker News, and Job Feeds |
| | `/health` | Live diagnostic report of external APIs, adapter status, cron run history, and failure telemetry |
| | `/sources` | Multi-source adapter ingestion stats, examined post counts, and stale response counters |
| | `/reset_cursor [source]` | Clears pagination cursor and resets staleness counter to unblock stuck ingestion windows |
| **📋 Leads & Strategy**| `/leads [n]` | Lists the latest qualified opportunities with scores, pitch strategies, and quick links |
| | `/lead <id>` (or `/lead_<id>`) | Comprehensive lead card with score explanation, problem/solution, and quick buttons |
| | `/strategy <id>` (or `/strategy_<id>`) | Tactical client approach, pricing strategy, low-risk offer, and scope creep warnings |
| | `/draft <id>` (or `/draft_<id>`) | Ready-to-copy client outreach message and conversational Reddit DM |
| **🏷️ Feedback & Tracking**| `/feedback <id> <status> [reason]` | Records user relevance judgment (`relevant`, `not_relevant`, `pursued`) with reason audit log |
| | `/outcome <id> <status>` | Updates outreach deal status (`replied`, `discussion_started`, `proposal_requested`, `won`, `lost`, `closed_no_response`) |
| **📊 Market & Discovery**| `/analytics` | Conversion funnel rates (reviewed, pursued, replied, win rate %) and top strategic pitch |
| | `/market` (or `/niches`) | Top ranked freelance market niches, demand vs supply gap scores, and starter pricing |
| | `/communities` (or `/candidates`) | Candidate subreddits, empirical qualification yields, and exploration budget usage |
| | `/promote <subpack>` (or `/promote_<subpack>`) | 1-click promotes a candidate subreddit directly into active scanner targets |
| **⚙️ Observability & Config**| `/stats` | Platform overview: leads count by priority, alerts delivered, and total posts examined |
| | `/pipeline` | Stage funnel evaluation counts and top disqualification reason codes (`self_promotion`, `job_seeker`, etc.) |
| | `/outbox` | Delivery status breakdown of queued notifications and delivery success rate percentage |
| | `/retry_outbox` | Immediately re-queues failed or retry-scheduled notification outbox items for dispatch |
| | `/services` | Active user service profiles, hourly rates/budgets, and global source preferences |
| | `/help` (or `/start`) | Interactive command index with 1-tap links |

### 4.3 Clickable Shorthand Syntax
Telegram automatically parses underscore prefixes as clickable links in blue text. Users can tap:
- `/lead_42` to inspect lead #42
- `/strategy_42` to inspect the pitch strategy for lead #42
- `/draft_42` to view the outreach proposal for lead #42
- `/promote_nocode` to promote `r/nocode` to monitored communities

### 4.4 Dual-Runtime Webhook & Polling Support
- **Cloudflare Worker**: Built-in webhook handling in [`worker/telegram.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/telegram.ts) and [`worker/index.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/index.ts) at `POST /api/v1/telegram/webhook`.
- **Python FastAPI**: [`backend/app/routers/telegram.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/routers/telegram.py) mounted at `/api/v1/telegram` exposing `POST /webhook`, `POST /setup-webhook`, `POST /sync-commands`, and `GET /status`.
- **Local Development Polling Runner**: Python scheduler worker automatically polls Telegram (`poll_telegram_updates`) when running locally on localhost without requiring a public tunnel or webhook domain.
- Both runtimes implement the Telegram `answerCallbackQuery` protocol to immediately dismiss user button spinners.

### 4.5 Bot Autocomplete Menu Auto-Registration (`setMyCommands`)
- **Root Cause & Fix**: Telegram client apps (iOS, Android, Desktop) only display the "/" command autocomplete menu once `setMyCommands` is called against Telegram's Bot API.
- The system now automatically executes `register_bot_commands(bot_token)`:
  1. On saving Telegram settings in Settings page.
  2. On sending a test message ping.
  3. Via 1-click **"Sync Commands to Telegram"** button in UI Dashboard and Settings.
  4. On webhook configuration.

### 4.6 Frontend UI Dashboard & Settings Command Center
- **Main Dashboard Widget**: Added **Telegram Mobile Bot Command Center** card in the right column of [`frontend/src/app/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/page.tsx), featuring real-time connection status pill, active command pills (`/scan`, `/leads`, `/health`, `/stats`, `/analytics`, `/market`, `/communities`), and 1-click sync.
- **Settings Page Command Reference**: Interactive commands catalog and inline keyboard guide table in [`frontend/src/app/settings/page.tsx`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/frontend/src/app/settings/page.tsx) with custom webhook tunnel input.

---

## 5. Roadmap Status & Architectural Evolution

All 9 major roadmap phases are now **100% COMPLETE**:
1. **Phase 1: Pipeline Observability & Decision Auditing** (Reason codes, stage logs, review queue)
2. **Phase 2: Dual-Class Lead Qualification** (Class A Direct, Class B Emerging, TypeSafe Jev calibration)
3. **Phase 3: User Feedback & Personalization** (Audit history, Opportunity Profile, 1-click recommendations)
4. **Phase 4: Demand-Driven Community Discovery** (Niche signal extraction, trial pipeline, yield ranking)
5. **Phase 5: Ingestion Reliability & Observable Outbox** (Source health telemetry, decoupled ingestion, outbox)
6. **Phase 6: Shared Architecture & Anti-Drift Specification** (`scoring_rules.json`, golden test dataset, cross-runtime parity)
7. **Phase 7: Lead Intelligence Experience & Outcome Analytics** (Conversion funnels, strategic approach, proposal synthesis)
8. **Phase 8: Multi-Source Adapters & Modular Ingestion** (Hacker News, public job feeds, unified adapter registry)
9. **Phase 9: Universal Telegram Accessibility & Interactive Command Center** (Complete command coverage, inline keyboards, callback query routing, dual-runtime parity)

---

## 6. Architectural Invariants for Future Agents

1. **Dual-Runtime Parity:**
   - Any logic added to the Python scoring engine ([`backend/app/services/scoring_engine.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py)) or Telegram service ([`backend/app/services/telegram_service.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/telegram_service.py)) MUST be matched in the Cloudflare Worker engine ([`worker/scoring.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/scoring.ts) and [`worker/telegram.ts`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/worker/telegram.ts)).
   - Always run both test suites: `pytest` and `worker.test.ts`.
2. **Dual Database Migrations:**
   - PostgreSQL/SQLite schema migrations are managed with Alembic in [`backend/alembic/versions/`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/alembic/versions/).
   - Cloudflare D1 schema migrations are managed with raw SQL in [`migrations/`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/migrations/).
   - Both must always be created in tandem.
3. **Separation of Human Judgment and Model Predictions:**
   - Never allow user feedback (relevant, not_relevant, pursued) to mutate or overwrite the model's computed scores (`total_score`, `buying_intent_score`, `dimension_scores`).
   - Store user feedback in `leads.user_feedback` and the `lead_feedback` audit table.
4. **Transparent Personalization:**
   - Avoid black-box weight shifts. Personalization recommendations should be transparent (e.g. proposed negative keywords or subreddit exclusions) that the user approves with 1-click adoption.
5. **Quality Over Quantity:**
   - Do not optimize for raw volume of scraped posts. Measure precision, signal quality, and useful leads discovered.
