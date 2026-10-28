-- Migration: 0006_user_feedback_and_profiles.sql
-- Phase 3: Add user feedback actions, outcome tracking, and expanded opportunity profile fields

-- 1. Add opportunity profile attributes to user_service_profiles
ALTER TABLE user_service_profiles ADD COLUMN preferred_project_types TEXT DEFAULT '[]';
ALTER TABLE user_service_profiles ADD COLUMN excluded_project_types TEXT DEFAULT '[]';
ALTER TABLE user_service_profiles ADD COLUMN remote_preferences TEXT DEFAULT 'remote_only';
ALTER TABLE user_service_profiles ADD COLUMN preferred_engagement_types TEXT DEFAULT '["fixed_price","hourly_contract"]';

-- 2. Add user feedback and outcome tracking columns to leads
ALTER TABLE leads ADD COLUMN user_feedback TEXT; -- 'relevant', 'not_relevant', 'pursued'
ALTER TABLE leads ADD COLUMN feedback_reason TEXT; -- 'wrong_tech', 'budget_too_low', 'location_mismatch', 'not_hiring', 'low_quality', 'great_fit'
ALTER TABLE leads ADD COLUMN feedback_notes TEXT;
ALTER TABLE leads ADD COLUMN outcome_status TEXT; -- 'replied', 'discussion_started', 'proposal_requested', 'won', 'lost', 'closed_no_response'
ALTER TABLE leads ADD COLUMN outcome_updated_at TEXT;

CREATE INDEX IF NOT EXISTS idx_leads_user_feedback ON leads(user_id, user_feedback);
CREATE INDEX IF NOT EXISTS idx_leads_outcome_status ON leads(user_id, outcome_status);

-- 3. Create lead_feedback audit table to keep user judgment distinct from model predictions
CREATE TABLE IF NOT EXISTS lead_feedback (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feedback TEXT NOT NULL, -- 'relevant', 'not_relevant', 'pursued'
    outcome_status TEXT,
    reason TEXT,
    notes TEXT,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_lead_feedback_lead ON lead_feedback(lead_id);
CREATE INDEX IF NOT EXISTS idx_lead_feedback_user ON lead_feedback(user_id, feedback);
CREATE INDEX IF NOT EXISTS idx_lead_feedback_created ON lead_feedback(created_at);
