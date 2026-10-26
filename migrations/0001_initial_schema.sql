-- ====================================================================
-- Reddit Freelance Lead Finder - Cloudflare D1 Initial Schema
-- Migration 0001: Tables and Indexes
-- ====================================================================

-- 1. Users Table
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    full_name TEXT,
    timezone TEXT DEFAULT 'UTC',
    is_active INTEGER DEFAULT 1,
    is_superuser INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email ON users(email);

-- 2. Starter & Custom Service Categories
CREATE TABLE IF NOT EXISTS service_categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT,
    icon TEXT,
    is_starter INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_service_categories_slug ON service_categories(slug);

-- 3. User Service Profiles
CREATE TABLE IF NOT EXISTS user_service_profiles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    service_name TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL,
    keywords TEXT, -- JSON Array
    synonyms TEXT, -- JSON Array
    problems_solved TEXT, -- JSON Array
    deliverables TEXT, -- JSON Array
    technologies TEXT, -- JSON Array
    min_budget REAL,
    preferred_clients TEXT, -- JSON Array
    excluded_work TEXT, -- JSON Array
    experience_level TEXT,
    portfolio_urls TEXT, -- JSON Array
    tone TEXT,
    prohibited_claims TEXT, -- JSON Array
    is_active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_user_service_profiles_user_id ON user_service_profiles(user_id);
CREATE INDEX IF NOT EXISTS ix_user_service_profiles_is_active ON user_service_profiles(is_active);

-- 4. User Keyword and Subreddit Rules
CREATE TABLE IF NOT EXISTS user_keyword_rules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    required_keywords TEXT, -- JSON Array
    optional_keywords TEXT, -- JSON Array
    negative_keywords TEXT, -- JSON Array
    target_subreddits TEXT, -- JSON Array
    excluded_subreddits TEXT, -- JSON Array
    language TEXT DEFAULT 'en',
    max_post_age_hours INTEGER DEFAULT 48,
    min_intent_score INTEGER DEFAULT 50,
    min_relevance_threshold INTEGER DEFAULT 50,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 5. Discovered Reddit Posts
CREATE TABLE IF NOT EXISTS discovered_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reddit_post_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    body TEXT,
    subreddit TEXT NOT NULL,
    url TEXT NOT NULL,
    permalink TEXT NOT NULL,
    author TEXT,
    post_created_at TEXT NOT NULL,
    discovered_at TEXT DEFAULT (datetime('now')),
    score INTEGER DEFAULT 1,
    num_comments INTEGER DEFAULT 0,
    is_deleted INTEGER DEFAULT 0,
    last_checked_at TEXT,
    raw_metadata TEXT -- JSON Object
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_discovered_posts_reddit_post_id ON discovered_posts(reddit_post_id);
CREATE INDEX IF NOT EXISTS idx_discovered_posts_sub_created ON discovered_posts(subreddit, post_created_at);
CREATE INDEX IF NOT EXISTS ix_discovered_posts_discovered_at ON discovered_posts(discovered_at);

-- 6. Leads (Qualified Opportunities per User)
CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id INTEGER NOT NULL REFERENCES discovered_posts(id) ON DELETE CASCADE,
    service_id INTEGER REFERENCES user_service_profiles(id) ON DELETE SET NULL,
    status TEXT DEFAULT 'new', -- new, saved, contacted, responded, converted, dismissed
    priority TEXT DEFAULT 'medium', -- high, medium, low
    total_score INTEGER DEFAULT 0,
    buying_intent_score INTEGER DEFAULT 0,
    service_match_score INTEGER DEFAULT 0,
    recency_score INTEGER DEFAULT 0,
    specificity_score INTEGER DEFAULT 0,
    payment_evidence_score INTEGER DEFAULT 0,
    feasibility_score INTEGER DEFAULT 0,
    score_explanation TEXT, -- JSON Object
    notes TEXT,
    contacted_at TEXT,
    responded_at TEXT,
    converted_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, post_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_leads_user_post ON leads(user_id, post_id);
CREATE INDEX IF NOT EXISTS idx_leads_user_status_priority ON leads(user_id, status, priority);
CREATE INDEX IF NOT EXISTS ix_leads_post_id ON leads(post_id);
CREATE INDEX IF NOT EXISTS ix_leads_total_score ON leads(total_score);

-- 7. AI Outreach Drafts & Proposals
CREATE TABLE IF NOT EXISTS generated_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    version INTEGER DEFAULT 1,
    reddit_dm_draft TEXT NOT NULL,
    detailed_proposal TEXT,
    why_relevant TEXT,
    suggested_deliverables TEXT, -- JSON Array
    clarification_questions TEXT, -- JSON Array
    confidence_note TEXT,
    model_used TEXT,
    tokens_used INTEGER DEFAULT 0,
    cost REAL DEFAULT 0.0,
    is_edited INTEGER DEFAULT 0,
    user_edited_dm TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_generated_messages_lead_id ON generated_messages(lead_id);

-- 8. Lead Status Audit History
CREATE TABLE IF NOT EXISTS lead_status_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    old_status TEXT,
    new_status TEXT NOT NULL,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_lead_status_history_lead_id ON lead_status_history(lead_id);

-- 9. Market Research Runs
CREATE TABLE IF NOT EXISTS market_research_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_date TEXT DEFAULT (datetime('now')),
    status TEXT DEFAULT 'completed',
    posts_analyzed INTEGER DEFAULT 0,
    niches_discovered INTEGER DEFAULT 0,
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_market_research_runs_run_date ON market_research_runs(run_date);

-- 10. Discovered Market Niches
CREATE TABLE IF NOT EXISTS market_niches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id INTEGER NOT NULL REFERENCES market_research_runs(id) ON DELETE CASCADE,
    niche_name TEXT NOT NULL,
    target_customer TEXT NOT NULL,
    customer_problem TEXT NOT NULL,
    opportunity_rationale TEXT NOT NULL,
    demand_score REAL DEFAULT 0.0,
    supply_score REAL DEFAULT 0.0,
    willingness_to_pay_score REAL DEFAULT 0.0,
    feasibility_score REAL DEFAULT 0.0,
    repeatability_score REAL DEFAULT 0.0,
    overall_score REAL DEFAULT 0.0,
    confidence_level TEXT DEFAULT 'Medium',
    demand_evidence TEXT, -- JSON Object
    supply_evidence TEXT, -- JSON Object
    suggested_package TEXT NOT NULL,
    learning_difficulty TEXT,
    starter_price_estimate TEXT,
    validation_steps TEXT, -- JSON Array
    is_saved INTEGER DEFAULT 0,
    is_dismissed INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_market_niches_run_id ON market_niches(run_id);
CREATE INDEX IF NOT EXISTS ix_market_niches_overall_score ON market_niches(overall_score);

-- 11. Market Evidence Items
CREATE TABLE IF NOT EXISTS market_evidence (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    niche_id INTEGER NOT NULL REFERENCES market_niches(id) ON DELETE CASCADE,
    post_id INTEGER REFERENCES discovered_posts(id) ON DELETE SET NULL,
    source_url TEXT NOT NULL,
    title TEXT NOT NULL,
    excerpt TEXT,
    post_date TEXT,
    signal_type TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_market_evidence_niche_id ON market_evidence(niche_id);

-- 12. AI Provider Settings & Preferences
CREATE TABLE IF NOT EXISTS ai_provider_configs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    provider_type TEXT DEFAULT 'openrouter',
    api_key_encrypted TEXT,
    selected_model_classification TEXT DEFAULT 'meta-llama/llama-3.3-70b-instruct',
    selected_model_proposal TEXT DEFAULT 'anthropic/claude-3.5-haiku',
    daily_token_limit INTEGER DEFAULT 250000,
    daily_spend_limit REAL DEFAULT 10.0,
    max_calls_per_scan INTEGER DEFAULT 15,
    is_active INTEGER DEFAULT 1,
    typesafe_api_key_encrypted TEXT,
    use_jev_filtering INTEGER DEFAULT 1,
    jev_model TEXT DEFAULT 'jev-latest',
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 13. AI Usage Audit Records
CREATE TABLE IF NOT EXISTS ai_usage_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    provider_type TEXT,
    model TEXT NOT NULL,
    call_type TEXT,
    prompt_tokens INTEGER DEFAULT 0,
    completion_tokens INTEGER DEFAULT 0,
    total_tokens INTEGER DEFAULT 0,
    estimated_cost REAL DEFAULT 0.0,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ai_usage_user_date ON ai_usage_records(user_id, created_at);

-- 14. Telegram Notifications Configuration
CREATE TABLE IF NOT EXISTS telegram_configs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    bot_token_encrypted TEXT,
    chat_id TEXT,
    is_enabled INTEGER DEFAULT 0,
    min_lead_score INTEGER DEFAULT 70,
    high_priority_only INTEGER DEFAULT 1,
    include_ai_draft INTEGER DEFAULT 1,
    send_daily_market_report INTEGER DEFAULT 1,
    quiet_hours_start TEXT DEFAULT '23:00',
    quiet_hours_end TEXT DEFAULT '08:00',
    cooldown_seconds INTEGER DEFAULT 60,
    daily_limit INTEGER DEFAULT 50,
    last_sent_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

-- 15. Notification Outbox Queue (for Retry & Quiet Hours Deferral)
CREATE TABLE IF NOT EXISTS notification_outbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    channel TEXT DEFAULT 'telegram',
    message_type TEXT DEFAULT 'lead_alert',
    payload TEXT, -- JSON Object
    status TEXT DEFAULT 'pending', -- pending, sent, failed, discarded
    retry_count INTEGER DEFAULT 0,
    max_retries INTEGER DEFAULT 3,
    next_retry_at TEXT,
    sent_at TEXT,
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_outbox_status_next_retry ON notification_outbox(status, next_retry_at);

-- 16. Reddit Scanner Checkpoint & Rate Limit State
CREATE TABLE IF NOT EXISTS source_scan_states (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_name TEXT NOT NULL UNIQUE,
    last_successful_scan_at TEXT,
    next_scheduled_scan_at TEXT,
    last_post_cursor TEXT,
    posts_examined_count INTEGER DEFAULT 0,
    last_error TEXT,
    consecutive_failures INTEGER DEFAULT 0,
    rate_limit_remaining INTEGER DEFAULT 100,
    rate_limit_reset_at TEXT,
    health_status TEXT DEFAULT 'healthy',
    updated_at TEXT DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_source_scan_states_source_name ON source_scan_states(source_name);

-- 17. Scheduled Job Execution History
CREATE TABLE IF NOT EXISTS scheduled_job_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_name TEXT NOT NULL,
    status TEXT, -- completed, failed, running
    started_at TEXT,
    completed_at TEXT,
    duration_ms INTEGER,
    items_processed INTEGER DEFAULT 0,
    error_details TEXT
);
CREATE INDEX IF NOT EXISTS idx_scheduled_job_runs_job ON scheduled_job_runs(job_name, started_at);

-- 18. Application Security & Privacy Audit Events
CREATE TABLE IF NOT EXISTS application_audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    details TEXT, -- JSON Object
    ip_address TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS ix_application_audit_events_created_at ON application_audit_events(created_at);
