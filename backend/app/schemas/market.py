from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel


class MarketEvidenceOut(BaseModel):
    id: int
    niche_id: int
    source_url: str
    title: str
    excerpt: Optional[str]
    post_date: Optional[datetime]
    signal_type: str

    class Config:
        from_attributes = True


class MarketNicheOut(BaseModel):
    id: int
    run_id: int
    niche_name: str
    target_customer: str
    customer_problem: str
    opportunity_rationale: str
    demand_score: float
    supply_score: float
    willingness_to_pay_score: float
    feasibility_score: float
    repeatability_score: float
    overall_score: float
    confidence_level: str
    demand_evidence: Dict[str, Any]
    supply_evidence: Dict[str, Any]
    suggested_package: str
    learning_difficulty: str
    starter_price_estimate: str
    validation_steps: List[str]
    is_saved: bool
    is_dismissed: bool
    created_at: datetime
    evidence_items: List[MarketEvidenceOut] = []

    class Config:
        from_attributes = True


class MarketResearchRunOut(BaseModel):
    id: int
    run_date: datetime
    status: str
    posts_analyzed: int
    niches_discovered: int
    error_message: Optional[str]
    created_at: datetime
    niches: List[MarketNicheOut] = []

    class Config:
        from_attributes = True
