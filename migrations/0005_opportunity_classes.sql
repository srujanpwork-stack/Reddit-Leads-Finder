-- ====================================================================
-- Reddit Freelance Lead Finder - Cloudflare D1 Schema Update
-- Migration 0005: Add Opportunity Classes, Evidence Status, and Notification Preferences
-- ====================================================================

-- 1. Add opportunity_class, budget_status, and deadline_status to leads table
ALTER TABLE leads ADD COLUMN opportunity_class TEXT DEFAULT 'direct';
ALTER TABLE leads ADD COLUMN budget_status TEXT DEFAULT 'unstated';
ALTER TABLE leads ADD COLUMN deadline_status TEXT DEFAULT 'unstated';

CREATE INDEX IF NOT EXISTS idx_leads_opportunity_class ON leads(opportunity_class);
CREATE INDEX IF NOT EXISTS idx_leads_budget_status ON leads(budget_status);

-- 2. Add opportunity class notification preferences to telegram_configs
ALTER TABLE telegram_configs ADD COLUMN notify_direct_opportunities INTEGER DEFAULT 1;
ALTER TABLE telegram_configs ADD COLUMN notify_emerging_opportunities INTEGER DEFAULT 1;
ALTER TABLE telegram_configs ADD COLUMN min_direct_score INTEGER DEFAULT 50;
ALTER TABLE telegram_configs ADD COLUMN min_emerging_score INTEGER DEFAULT 55;
