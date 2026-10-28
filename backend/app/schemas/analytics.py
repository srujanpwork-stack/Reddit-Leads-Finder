from typing import List, Optional
from pydantic import BaseModel, Field, ConfigDict


class OutcomeFunnelSummary(BaseModel):
    total_leads: int = 0
    reviewed_leads: int = 0
    review_rate: float = 0.0
    pursued_leads: int = 0
    pursuit_rate: float = 0.0
    response_count: int = 0
    response_rate: float = 0.0
    won_count: int = 0
    conversion_rate: float = 0.0
    lost_count: int = 0
    closed_no_response_count: int = 0
    pending_outcomes_count: int = 0


class TimingAndCostMetrics(BaseModel):
    median_discovery_delay_minutes: float = 0.0
    avg_discovery_delay_minutes: float = 0.0
    total_ai_cost_usd: float = 0.0
    useful_leads_count: int = 0
    cost_per_useful_lead_usd: float = 0.0
    cost_per_won_lead_usd: float = 0.0


class SubredditConversionStat(BaseModel):
    subreddit: str
    total_leads: int
    reviewed_count: int
    pursued_count: int
    response_count: int
    won_count: int
    conversion_rate: float
    relevance_rate: float
    has_sufficient_data: bool = False


class ServiceConversionStat(BaseModel):
    service_id: int
    service_name: str
    category: str
    total_leads: int
    reviewed_count: int
    pursued_count: int
    won_count: int
    conversion_rate: float
    has_sufficient_data: bool = False


class OpportunityClassConversionStat(BaseModel):
    opportunity_class: str
    label: str
    total_leads: int
    reviewed_count: int
    pursued_count: int
    response_count: int
    won_count: int
    conversion_rate: float
    has_sufficient_data: bool = False


class ScoreBandConversionStat(BaseModel):
    band: str
    total_leads: int
    reviewed_count: int
    pursued_count: int
    won_count: int
    conversion_rate: float


class PitchTypeConversionStat(BaseModel):
    pitch_type: str
    label: str
    total_leads: int
    pursued_count: int
    response_count: int
    won_count: int
    conversion_rate: float
    has_sufficient_data: bool = False


class OutcomeAnalyticsResponse(BaseModel):
    funnel: OutcomeFunnelSummary
    timing_and_cost: TimingAndCostMetrics
    by_subreddit: List[SubredditConversionStat]
    by_service: List[ServiceConversionStat]
    by_opportunity_class: List[OpportunityClassConversionStat]
    by_score_band: List[ScoreBandConversionStat]
    by_pitch_type: List[PitchTypeConversionStat]

    model_config = ConfigDict(from_attributes=True)
