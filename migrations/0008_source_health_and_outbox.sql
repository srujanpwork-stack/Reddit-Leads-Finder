-- Migration: 0008_source_health_and_outbox.sql
-- Phase 5: Source-health monitoring, decoupled stages, and observable notification outbox

-- 1. Add Source-Health metrics columns to source_scan_states
ALTER TABLE source_scan_states ADD COLUMN last_successful_request_at TEXT;
ALTER TABLE source_scan_states ADD COLUMN last_post_retrieved_at TEXT;
ALTER TABLE source_scan_states ADD COLUMN total_requests_count INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN failed_requests_count INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN rate_limit_events_count INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN last_http_status INTEGER DEFAULT 200;
ALTER TABLE source_scan_states ADD COLUMN oldest_post_timestamp TEXT;
ALTER TABLE source_scan_states ADD COLUMN newest_post_timestamp TEXT;
ALTER TABLE source_scan_states ADD COLUMN active_source_adapter TEXT DEFAULT 'reddit_oauth';
ALTER TABLE source_scan_states ADD COLUMN fallback_triggered INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN fallback_source TEXT;
ALTER TABLE source_scan_states ADD COLUMN fallback_latency_ms INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN stale_response_count INTEGER DEFAULT 0;
ALTER TABLE source_scan_states ADD COLUMN metrics TEXT DEFAULT '{}';

-- 2. Add Idempotency & Observability columns to notification_outbox
ALTER TABLE notification_outbox ADD COLUMN idempotency_key TEXT;
ALTER TABLE notification_outbox ADD COLUMN last_attempt_at TEXT;
ALTER TABLE notification_outbox ADD COLUMN backoff_factor INTEGER DEFAULT 2;
ALTER TABLE notification_outbox ADD COLUMN status_history TEXT DEFAULT '[]';

CREATE UNIQUE INDEX IF NOT EXISTS idx_notification_outbox_idempotency_key ON notification_outbox(idempotency_key);

-- 3. Create fine-grained source_health_logs table
CREATE TABLE IF NOT EXISTS source_health_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_name TEXT NOT NULL,
    adapter_used TEXT NOT NULL,
    http_status INTEGER NOT NULL DEFAULT 200,
    response_time_ms INTEGER NOT NULL DEFAULT 0,
    posts_returned INTEGER NOT NULL DEFAULT 0,
    new_posts_discovered INTEGER NOT NULL DEFAULT 0,
    oldest_timestamp TEXT,
    newest_timestamp TEXT,
    cursor_in TEXT,
    cursor_out TEXT,
    is_stale INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_source_health_logs_source ON source_health_logs(source_name, created_at);
