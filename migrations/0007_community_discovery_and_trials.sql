-- Migration: 0007_community_discovery_and_trials.sql
-- Phase 4: Demand signal extraction, candidate community suggestion, and trial runner system

-- 1. Create demand_signals table
CREATE TABLE IF NOT EXISTS demand_signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER REFERENCES discovered_posts(id) ON DELETE CASCADE,
    lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    community_source TEXT NOT NULL,
    opportunity_class TEXT NOT NULL, -- 'direct' or 'emerging'
    business_problem TEXT NOT NULL,
    solution_category TEXT NOT NULL,
    technologies_involved TEXT NOT NULL DEFAULT '[]', -- JSON array
    customer_context TEXT,
    buying_intent_evidence TEXT,
    recurrence_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_demand_signals_source ON demand_signals(community_source);
CREATE INDEX IF NOT EXISTS idx_demand_signals_category ON demand_signals(solution_category);
CREATE INDEX IF NOT EXISTS idx_demand_signals_class ON demand_signals(opportunity_class);

-- 2. Create candidate_communities table
CREATE TABLE IF NOT EXISTS candidate_communities (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subreddit TEXT UNIQUE NOT NULL,
    discovery_rationale TEXT NOT NULL,
    matched_solution_categories TEXT NOT NULL DEFAULT '[]', -- JSON array
    status TEXT NOT NULL DEFAULT 'suggested', -- 'suggested', 'trialing', 'trialed', 'promoted', 'rejected'
    trial_posts_examined INTEGER NOT NULL DEFAULT 0,
    trial_qualified_leads INTEGER NOT NULL DEFAULT 0,
    direct_yield_count INTEGER NOT NULL DEFAULT 0,
    emerging_yield_count INTEGER NOT NULL DEFAULT 0,
    yield_per_100 REAL NOT NULL DEFAULT 0.0,
    reliability_score REAL NOT NULL DEFAULT 100.0,
    freshness_score REAL NOT NULL DEFAULT 100.0,
    median_post_age_hours REAL NOT NULL DEFAULT 0.0,
    exploration_cost_units INTEGER NOT NULL DEFAULT 0,
    last_trialed_at TEXT,
    promoted_at TEXT,
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_candidate_communities_status ON candidate_communities(status);
CREATE INDEX IF NOT EXISTS idx_candidate_communities_yield ON candidate_communities(yield_per_100);

-- 3. Create community_trial_runs table
CREATE TABLE IF NOT EXISTS community_trial_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    candidate_id INTEGER REFERENCES candidate_communities(id) ON DELETE SET NULL,
    subreddit TEXT NOT NULL,
    sample_size INTEGER NOT NULL DEFAULT 50,
    posts_retrieved INTEGER NOT NULL DEFAULT 0,
    passed_prefilter INTEGER NOT NULL DEFAULT 0,
    qualified_leads INTEGER NOT NULL DEFAULT 0,
    class_a_direct_count INTEGER NOT NULL DEFAULT 0,
    class_b_emerging_count INTEGER NOT NULL DEFAULT 0,
    yield_per_100 REAL NOT NULL DEFAULT 0.0,
    median_age_hours REAL NOT NULL DEFAULT 0.0,
    status TEXT NOT NULL DEFAULT 'completed', -- 'running', 'completed', 'failed'
    error_message TEXT,
    trial_summary TEXT DEFAULT '{}', -- JSON object
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_trial_runs_sub ON community_trial_runs(subreddit);
CREATE INDEX IF NOT EXISTS idx_trial_runs_created ON community_trial_runs(created_at);
