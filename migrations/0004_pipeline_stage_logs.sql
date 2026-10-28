-- ====================================================================
-- Reddit Freelance Lead Finder - Cloudflare D1 Migration
-- Migration 0004: Pipeline Stage Decision Logs & Post Evaluation Labels
-- ====================================================================

-- 1. Pipeline Stage Logs (Audit Trail for Ingestion, Filtering, Classification, Scoring, and Delivery)
CREATE TABLE IF NOT EXISTS pipeline_stage_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER REFERENCES discovered_posts(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
    stage TEXT NOT NULL,           -- retrieval, normalization, deduplication, heuristic_filter, jev_classification, scoring, qualification, notification_eligibility, notification_dispatch, user_review
    status TEXT NOT NULL,          -- passed, rejected, qualified, queued, delivered, retried, failed, error
    reason_code TEXT,              -- duplicate, self_promotion, low_buying_intent, no_service_match, below_scoring_threshold, below_notification_threshold, etc.
    reason_details TEXT,           -- Human-readable rule trigger explanation
    metrics TEXT,                  -- JSON string with score snapshot or execution metadata
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_pipeline_stage_logs_post ON pipeline_stage_logs(post_id);
CREATE INDEX IF NOT EXISTS idx_pipeline_stage_logs_user_stage ON pipeline_stage_logs(user_id, stage, status);
CREATE INDEX IF NOT EXISTS idx_pipeline_stage_logs_reason ON pipeline_stage_logs(reason_code);
CREATE INDEX IF NOT EXISTS idx_pipeline_stage_logs_created ON pipeline_stage_logs(created_at);

-- 2. Post Evaluation Dataset Labels (Ground-Truth Labels for Quality Measurement & False Negative Audits)
CREATE TABLE IF NOT EXISTS post_eval_labels (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES discovered_posts(id) ON DELETE CASCADE,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    label TEXT NOT NULL,           -- relevant_direct, relevant_emerging, irrelevant, uncertain
    notes TEXT,
    reviewer TEXT DEFAULT 'user',
    created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now')),
    UNIQUE(post_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_post_eval_labels_post ON post_eval_labels(post_id);
CREATE INDEX IF NOT EXISTS idx_post_eval_labels_label ON post_eval_labels(label);
