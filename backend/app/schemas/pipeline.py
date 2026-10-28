from datetime import datetime
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, ConfigDict


class PipelineStageLogOut(BaseModel):
    id: int
    post_id: Optional[int] = None
    user_id: Optional[int] = None
    lead_id: Optional[int] = None
    stage: str
    status: str
    reason_code: Optional[str] = None
    reason_details: Optional[str] = None
    metrics: Optional[Dict[str, Any]] = None
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class PostEvalLabelCreate(BaseModel):
    post_id: int
    label: str  # relevant_direct, relevant_emerging, irrelevant, uncertain
    notes: Optional[str] = None


class PostEvalLabelOut(BaseModel):
    id: int
    post_id: int
    user_id: Optional[int] = None
    label: str
    notes: Optional[str] = None
    reviewer: Optional[str] = "user"
    created_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)



class ReviewQueueItem(BaseModel):
    post_id: int
    reddit_post_id: str
    title: str
    body: Optional[str] = None
    subreddit: str
    url: str
    permalink: str
    author: Optional[str] = None
    post_created_at: datetime
    discovered_at: Optional[datetime] = None
    review_category: str  # borderline, heuristic_rejected, qualified, random_sample
    rejection_reasons: List[str] = []
    latest_stage: Optional[str] = None
    latest_status: Optional[str] = None
    stage_logs: List[PipelineStageLogOut] = []
    user_label: Optional[str] = None
    label_notes: Optional[str] = None
    score_data: Optional[Dict[str, Any]] = None


class PipelineSummaryOut(BaseModel):
    total_posts_retrieved: int
    unique_posts_discovered: int
    heuristic_passed_count: int
    heuristic_rejected_count: int
    rejection_reasons_breakdown: Dict[str, int]
    stages_breakdown: Dict[str, Dict[str, int]]
    qualified_leads_count: int
    notifications_queued_count: int
    notifications_delivered_count: int
    borderline_candidates_count: int
    labeled_evaluation_count: int
    labels_breakdown: Dict[str, int]
    precision_at_20: Optional[float] = None
    false_negatives_by_stage: Dict[str, int] = {}


class SourceHealthLogOut(BaseModel):
    id: int
    source_name: str
    adapter_used: str
    http_status: int
    response_time_ms: int
    posts_returned: int
    new_posts_discovered: int
    oldest_timestamp: Optional[datetime] = None
    newest_timestamp: Optional[datetime] = None
    cursor_in: Optional[str] = None
    cursor_out: Optional[str] = None
    is_stale: bool
    error_message: Optional[str] = None
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class SourceHealthSummaryOut(BaseModel):
    source_name: str
    health_status: str
    active_source_adapter: str
    last_successful_scan_at: Optional[datetime] = None
    last_successful_request_at: Optional[datetime] = None
    last_post_retrieved_at: Optional[datetime] = None
    next_scheduled_scan_at: Optional[datetime] = None
    last_post_cursor: Optional[str] = None
    posts_examined_count: int
    total_requests_count: int
    failed_requests_count: int
    rate_limit_events_count: int
    rate_limit_remaining: int
    last_http_status: int
    oldest_post_timestamp: Optional[datetime] = None
    newest_post_timestamp: Optional[datetime] = None
    fallback_triggered: bool
    fallback_source: Optional[str] = None
    fallback_latency_ms: int
    stale_response_count: int
    last_error: Optional[str] = None
    recent_logs: List[SourceHealthLogOut] = []


class NotificationOutboxOut(BaseModel):
    id: int
    user_id: int
    lead_id: Optional[int] = None
    channel: str
    message_type: str
    idempotency_key: Optional[str] = None
    payload: Dict[str, Any] = {}
    status: str
    retry_count: int
    max_retries: int
    backoff_factor: int
    next_retry_at: Optional[datetime] = None
    last_attempt_at: Optional[datetime] = None
    sent_at: Optional[datetime] = None
    error_message: Optional[str] = None
    status_history: List[Any] = []
    created_at: Optional[datetime] = None
    lead_title: Optional[str] = None

    model_config = ConfigDict(from_attributes=True)


class OutboxStatsOut(BaseModel):
    total_count: int
    pending_count: int
    sending_count: int
    delivered_count: int
    retry_scheduled_count: int
    failed_permanently_count: int
    discarded_count: int
    delivery_success_rate: float
    average_retries: float

