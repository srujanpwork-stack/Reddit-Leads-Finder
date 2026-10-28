from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel


class RedditSettingsUpdate(BaseModel):
    client_id: Optional[str] = None
    client_secret: Optional[str] = None
    user_agent: Optional[str] = None
    demo_mode: Optional[bool] = None
    scan_interval_minutes: Optional[int] = None


class RedditSettingsOut(BaseModel):
    client_id_configured: bool
    user_agent: str
    demo_mode: bool
    scan_interval_minutes: int
    health_status: str
    last_successful_scan_at: Optional[datetime]
    next_scheduled_scan_at: Optional[datetime]
    posts_examined_count: int
    rate_limit_remaining: int
    last_error: Optional[str]


class AIProviderSettingsUpdate(BaseModel):
    provider_type: Optional[str] = "openrouter"
    api_key: Optional[str] = None
    selected_model_classification: Optional[str] = None
    selected_model_proposal: Optional[str] = None
    daily_token_limit: Optional[int] = None
    daily_spend_limit: Optional[float] = None
    is_active: Optional[bool] = None
    # TypeSafe AI Jev Decision Model Configuration
    typesafe_api_key: Optional[str] = None
    use_jev_filtering: Optional[bool] = None
    jev_model: Optional[str] = None


class AIProviderSettingsOut(BaseModel):
    provider_type: str
    api_key_masked: str
    selected_model_classification: str
    selected_model_proposal: str
    daily_token_limit: int
    daily_spend_limit: float
    is_active: bool
    status: str
    antigravity_status: Dict[str, Any]
    # TypeSafe AI Jev Settings
    typesafe_api_key_masked: str
    use_jev_filtering: bool
    jev_model: str
    typesafe_status: str
    typesafe_live: bool


class SubredditEvaluationRequest(BaseModel):
    subreddit: str


class SubredditEvaluationResponse(BaseModel):
    subreddit: str
    tier: str
    recommended: bool
    confidence: float
    rationale: str


class TelegramSettingsUpdate(BaseModel):
    bot_token: Optional[str] = None
    chat_id: Optional[str] = None
    is_enabled: Optional[bool] = None
    min_lead_score: Optional[int] = None
    high_priority_only: Optional[bool] = None
    priority_filter: Optional[str] = None
    notify_direct_opportunities: Optional[bool] = None
    notify_emerging_opportunities: Optional[bool] = None
    min_direct_score: Optional[int] = None
    min_emerging_score: Optional[int] = None
    include_ai_draft: Optional[bool] = None
    send_daily_market_report: Optional[bool] = None
    quiet_hours_start: Optional[str] = None
    quiet_hours_end: Optional[str] = None
    cooldown_seconds: Optional[int] = None
    daily_limit: Optional[int] = None


class TelegramSettingsOut(BaseModel):
    is_enabled: bool
    bot_token_masked: str
    chat_id: Optional[str]
    min_lead_score: int
    high_priority_only: bool
    priority_filter: Optional[str] = "medium_high"
    notify_direct_opportunities: bool = True
    notify_emerging_opportunities: bool = True
    min_direct_score: int = 50
    min_emerging_score: int = 55
    include_ai_draft: bool
    send_daily_market_report: bool
    quiet_hours_start: Optional[str]
    quiet_hours_end: Optional[str]
    cooldown_seconds: int
    daily_limit: int
    last_sent_at: Optional[datetime]
