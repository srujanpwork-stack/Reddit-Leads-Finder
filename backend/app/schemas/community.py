from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field, ConfigDict


class DemandSignalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    post_id: Optional[int] = None
    lead_id: Optional[int] = None
    community_source: str
    opportunity_class: str
    business_problem: str
    solution_category: str
    technologies_involved: List[str]
    customer_context: Optional[str] = None
    buying_intent_evidence: Optional[str] = None
    recurrence_count: int
    created_at: datetime
    updated_at: datetime


class CommunityTrialRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    candidate_id: Optional[int] = None
    subreddit: str
    sample_size: int
    posts_retrieved: int
    passed_prefilter: int
    qualified_leads: int
    class_a_direct_count: int
    class_b_emerging_count: int
    yield_per_100: float
    median_age_hours: float
    status: str
    error_message: Optional[str] = None
    trial_summary: Optional[Dict[str, Any]] = None
    created_at: datetime


class CandidateCommunityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    subreddit: str
    discovery_rationale: str
    matched_solution_categories: List[str]
    status: str
    trial_posts_examined: int
    trial_qualified_leads: int
    direct_yield_count: int
    emerging_yield_count: int
    yield_per_100: float
    reliability_score: float
    freshness_score: float
    median_post_age_hours: float
    exploration_cost_units: int
    last_trialed_at: Optional[datetime] = None
    promoted_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    trial_runs: Optional[List[CommunityTrialRunOut]] = None


class TrialCandidateRequest(BaseModel):
    subreddit: str = Field(..., description="The subreddit to trial, e.g. 'ecommerce' or 'nocode'")
    sample_size: int = Field(50, ge=10, le=100, description="Number of posts to evaluate in the sample")


class PromoteCandidateRequest(BaseModel):
    subreddit: str = Field(..., description="The subreddit to promote into user's target subreddits")


class RejectCandidateRequest(BaseModel):
    subreddit: str = Field(..., description="The subreddit to dismiss/reject")


class CommunityDiscoverySummaryOut(BaseModel):
    total_candidates: int
    suggested_count: int
    trialed_count: int
    promoted_count: int
    rejected_count: int
    avg_yield_per_100: float
    exploration_budget_used: int
    exploration_budget_limit: int
    top_demanded_categories: List[Dict[str, Any]]
    top_recurring_technologies: List[Dict[str, Any]]
