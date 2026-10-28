-- Migration: 0010_multi_source_adapters.sql
-- Phase 8: Multi-Source Adapters & Modular Ingestion (Reddit, Hacker News, Public Job Feeds)

ALTER TABLE discovered_posts ADD COLUMN source_type TEXT DEFAULT 'reddit';
ALTER TABLE discovered_posts ADD COLUMN external_id TEXT DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_discovered_posts_source_type ON discovered_posts(source_type);
CREATE INDEX IF NOT EXISTS idx_discovered_posts_external_id ON discovered_posts(external_id);

ALTER TABLE leads ADD COLUMN source_type TEXT DEFAULT 'reddit';
CREATE INDEX IF NOT EXISTS idx_leads_source_type ON leads(user_id, source_type);

ALTER TABLE user_keyword_rules ADD COLUMN enabled_sources TEXT DEFAULT '["reddit","hacker_news","job_feed"]';
