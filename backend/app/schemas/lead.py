from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field, ConfigDict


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
    source_type: str = "reddit"
    external_id: str = ""

    model_config = ConfigDict(from_attributes=True)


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

    model_config = ConfigDict(from_attributes=True)


class GeneratedMessageUpdate(BaseModel):
    user_edited_dm: str


class LeadStatusUpdate(BaseModel):
    status: str = Field(description="new, saved, contacted, responded, converted, dismissed")
    notes: Optional[str] = None


class LeadNoteUpdate(BaseModel):
    notes: str


class LeadRegenerateRequest(BaseModel):
    custom_instructions: Optional[str] = None


class LeadFeedbackCreate(BaseModel):
    feedback: str = Field(description="'relevant', 'not_relevant', or 'pursued'")
    reason: Optional[str] = Field(None, description="'wrong_tech', 'budget_too_low', 'location_mismatch', 'not_hiring', 'low_quality', 'great_fit'")
    notes: Optional[str] = None


class LeadOutcomeUpdate(BaseModel):
    outcome_status: str = Field(description="'replied', 'discussion_started', 'proposal_requested', 'won', 'lost', 'closed_no_response'")
    notes: Optional[str] = None


class LeadFeedbackOut(BaseModel):
    id: int
    lead_id: int
    user_id: int
    feedback: str
    outcome_status: Optional[str] = None
    reason: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class LeadOut(BaseModel):
    id: int
    user_id: int
    post_id: int
    service_id: Optional[int]
    status: str
    priority: str
    opportunity_class: str = "direct"
    budget_status: str = "unstated"
    deadline_status: str = "unstated"
    user_feedback: Optional[str] = None
    feedback_reason: Optional[str] = None
    feedback_notes: Optional[str] = None
    outcome_status: Optional[str] = None
    outcome_updated_at: Optional[datetime] = None
    total_score: int
    buying_intent_score: int
    service_match_score: int
    recency_score: int
    specificity_score: int
    payment_evidence_score: int
    feasibility_score: int
    score_explanation: Dict[str, Any]
    client_approach: Optional[Dict[str, Any]] = None
    extracted_problem: Optional[str] = None
    potential_solution: Optional[str] = None
    technologies_involved: List[str] = []
    approach_pitch_type: Optional[str] = None
    source_type: str = "reddit"
    notes: Optional[str]
    contacted_at: Optional[datetime]
    responded_at: Optional[datetime]
    converted_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime
    
    # Nested relations
    post: DiscoveredPostOut
    generated_messages: List[GeneratedMessageOut] = []

    model_config = ConfigDict(from_attributes=True)
