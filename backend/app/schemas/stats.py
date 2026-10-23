from datetime import datetime
from typing import Optional, Dict, Any
from pydantic import BaseModel


class DashboardStatsOut(BaseModel):
    total_leads: int
    high_priority_leads: int
    new_leads: int
    saved_leads: int
    contacted_leads: int
    responded_leads: int
    converted_leads: int
    dismissed_leads: int
    
    # Discovery & Scan health
    last_successful_scan_at: Optional[datetime]
    next_scheduled_scan_at: Optional[datetime]
    scan_health_status: str
    demo_mode: bool
    posts_examined_today: int
    
    # AI & Notification counters
    ai_calls_today: int
    ai_cost_today_usd: float
    notifications_sent_today: int
    telegram_enabled: bool


class ScanHealthOut(BaseModel):
    source_name: str
    health_status: str
    last_successful_scan_at: Optional[datetime]
    next_scheduled_scan_at: Optional[datetime]
    posts_examined_count: int
    rate_limit_remaining: int
    last_error: Optional[str]
    demo_mode: bool
