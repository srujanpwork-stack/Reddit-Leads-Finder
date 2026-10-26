-- Migration 0003: Add priority_filter to telegram_configs
ALTER TABLE telegram_configs ADD COLUMN priority_filter TEXT DEFAULT 'medium_high';
