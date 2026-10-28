-- Migration: 0009_lead_intelligence_and_outcomes.sql
-- Phase 7: Lead intelligence experience, strategic client approach, and outcome conversion analytics

ALTER TABLE leads ADD COLUMN client_approach TEXT DEFAULT '{}';
ALTER TABLE leads ADD COLUMN extracted_problem TEXT;
ALTER TABLE leads ADD COLUMN potential_solution TEXT;
ALTER TABLE leads ADD COLUMN technologies_involved TEXT DEFAULT '[]';
ALTER TABLE leads ADD COLUMN approach_pitch_type TEXT;

CREATE INDEX IF NOT EXISTS idx_leads_approach_pitch_type ON leads(user_id, approach_pitch_type);
