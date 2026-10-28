from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, Field


class ServiceCategoryOut(BaseModel):
    id: int
    slug: str
    name: str
    description: Optional[str]
    icon: str
    is_starter: bool

    class Config:
        from_attributes = True


class UserServiceProfileCreate(BaseModel):
    service_name: str
    category: str
    description: str
    keywords: List[str] = Field(default_factory=list)
    synonyms: List[str] = Field(default_factory=list)
    problems_solved: List[str] = Field(default_factory=list)
    deliverables: List[str] = Field(default_factory=list)
    technologies: List[str] = Field(default_factory=list)
    min_budget: Optional[float] = None
    preferred_clients: List[str] = Field(default_factory=list)
    excluded_work: List[str] = Field(default_factory=list)
    preferred_project_types: List[str] = Field(default_factory=list)
    excluded_project_types: List[str] = Field(default_factory=list)
    remote_preferences: Optional[str] = "remote_only"
    preferred_engagement_types: List[str] = Field(default_factory=lambda: ["fixed_price", "hourly_contract"])
    experience_level: Optional[str] = "Senior / Specialist"
    portfolio_urls: List[str] = Field(default_factory=list)
    tone: Optional[str] = "Professional & Practical"
    prohibited_claims: List[str] = Field(default_factory=list)
    is_active: bool = True


class UserServiceProfileUpdate(BaseModel):
    service_name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    keywords: Optional[List[str]] = None
    synonyms: Optional[List[str]] = None
    problems_solved: Optional[List[str]] = None
    deliverables: Optional[List[str]] = None
    technologies: Optional[List[str]] = None
    min_budget: Optional[float] = None
    preferred_clients: Optional[List[str]] = None
    excluded_work: Optional[List[str]] = None
    preferred_project_types: Optional[List[str]] = None
    excluded_project_types: Optional[List[str]] = None
    remote_preferences: Optional[str] = None
    preferred_engagement_types: Optional[List[str]] = None
    experience_level: Optional[str] = None
    portfolio_urls: Optional[List[str]] = None
    tone: Optional[str] = None
    prohibited_claims: Optional[List[str]] = None
    is_active: Optional[bool] = None


class UserServiceProfileOut(BaseModel):
    id: int
    user_id: int
    service_name: str
    category: str
    description: str
    keywords: List[str]
    synonyms: List[str]
    problems_solved: List[str]
    deliverables: List[str]
    technologies: List[str]
    min_budget: Optional[float]
    preferred_clients: List[str]
    excluded_work: List[str]
    preferred_project_types: List[str] = Field(default_factory=list)
    excluded_project_types: List[str] = Field(default_factory=list)
    remote_preferences: str = "remote_only"
    preferred_engagement_types: List[str] = Field(default_factory=lambda: ["fixed_price", "hourly_contract"])
    experience_level: str
    portfolio_urls: List[str]
    tone: str
    prohibited_claims: List[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class UserKeywordRuleUpdate(BaseModel):
    required_keywords: Optional[List[str]] = None
    optional_keywords: Optional[List[str]] = None
    negative_keywords: Optional[List[str]] = None
    target_subreddits: Optional[List[str]] = None
    excluded_subreddits: Optional[List[str]] = None
    enabled_sources: Optional[List[str]] = None
    language: Optional[str] = None
    max_post_age_hours: Optional[int] = None
    min_intent_score: Optional[int] = None
    min_relevance_threshold: Optional[int] = None


class UserKeywordRuleOut(BaseModel):
    id: int
    user_id: int
    required_keywords: List[str]
    optional_keywords: List[str]
    negative_keywords: List[str]
    target_subreddits: List[str]
    excluded_subreddits: List[str]
    enabled_sources: List[str] = Field(default_factory=lambda: ["reddit", "hacker_news", "job_feed"])
    language: str
    max_post_age_hours: int
    min_intent_score: int
    min_relevance_threshold: int
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True
