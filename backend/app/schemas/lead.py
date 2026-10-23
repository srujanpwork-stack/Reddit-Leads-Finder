from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class DiscoveredPostOut(BaseModel):
    id: int
    reddit_post_id: str
    title: str
    body: Optional[str]
    subreddit: str
    url: str
    permalink: str
    author: Optional[str]
    post_created_at: datetime
    discovered_at: datetime
    score: int
    num_comments: int
    is_deleted: bool

    class Config:
        from_attributes = True


class GeneratedMessageOut(BaseModel):
    id: int
    lead_id: int
    version: int
    reddit_dm_draft: str
    detailed_proposal: Optional[str]
    why_relevant: Optional[str]
    suggested_deliverables: List[str]
    clarification_questions: List[str]
    confidence_note: Optional[str]
    model_used: Optional[str]
    tokens_used: int
    cost: float
    is_edited: bool
    user_edited_dm: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class GeneratedMessageUpdate(BaseModel):
    user_edited_dm: str


class LeadStatusUpdate(BaseModel):
    status: str = Field(description="new, saved, contacted, responded, converted, dismissed")
    notes: Optional[str] = None


class LeadNoteUpdate(BaseModel):
    notes: str


class LeadRegenerateRequest(BaseModel):
    custom_instructions: Optional[str] = None


class LeadOut(BaseModel):
    id: int
    user_id: int
    post_id: int
    service_id: Optional[int]
    status: str
    priority: str
    total_score: int
    buying_intent_score: int
    service_match_score: int
    recency_score: int
    specificity_score: int
    payment_evidence_score: int
    feasibility_score: int
    score_explanation: Dict[str, Any]
    notes: Optional[str]
    contacted_at: Optional[datetime]
    responded_at: Optional[datetime]
    converted_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime
    
    # Nested relations
    post: DiscoveredPostOut
    generated_messages: List[GeneratedMessageOut] = []

    class Config:
        from_attributes = True
