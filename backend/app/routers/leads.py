from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, or_, desc
from sqlalchemy.orm import selectinload
from app.database import get_db
from app.models.user import User
from app.models.lead import Lead, GeneratedMessage, LeadStatusHistory, LeadFeedback
from app.models.post import DiscoveredPost
from app.models.service import UserServiceProfile
from app.models.ai import AIProviderConfig, AIUsageRecord
from app.schemas.lead import (
    LeadOut,
    LeadStatusUpdate,
    LeadNoteUpdate,
    GeneratedMessageOut,
    GeneratedMessageUpdate,
    LeadRegenerateRequest,
    LeadFeedbackCreate,
    LeadOutcomeUpdate,
    LeadFeedbackOut
)
from app.routers.auth import get_current_user
from app.services.ai.generator import ProposalGenerator
from app.services.ai.openrouter import OpenRouterProvider
from app.security import decrypt_secret
from app.config import settings

router = APIRouter(prefix="/leads", tags=["Leads & Outreach Proposals"])


@router.get("", response_model=List[LeadOut])
async def list_leads(
    status: Optional[str] = Query(None, description="Filter by status: new, saved, contacted, responded, converted, dismissed"),
    priority: Optional[str] = Query(None, description="Filter by priority: high, medium, low"),
    opportunity_class: Optional[str] = Query(None, description="Filter by opportunity class: direct, emerging"),
    pitch_type: Optional[str] = Query(None, description="Filter by strategic approach pitch type: fixed_price_mvp, hourly_troubleshooting, exploratory_discovery_audit, monthly_retainer"),
    source_type: Optional[str] = Query(None, description="Filter by source type: reddit, hacker_news, job_feed"),
    user_feedback: Optional[str] = Query(None, description="Filter by user feedback: relevant, not_relevant, pursued, unreviewed"),
    outcome_status: Optional[str] = Query(None, description="Filter by outcome status: replied, discussion_started, proposal_requested, won, lost, closed_no_response"),
    service_id: Optional[int] = Query(None, description="Filter by matched service ID"),
    subreddit: Optional[str] = Query(None, description="Filter by subreddit name"),
    min_score: Optional[int] = Query(None, description="Minimum total score"),
    search: Optional[str] = Query(None, description="Search keyword in post title or body"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns paginated, filterable leads for the authenticated user."""
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(Lead.user_id == current_user.id)
    )

    if isinstance(status, str) and status:
        stmt = stmt.where(Lead.status == status)
    if isinstance(priority, str) and priority:
        stmt = stmt.where(Lead.priority == priority)
    if isinstance(opportunity_class, str) and opportunity_class and opportunity_class != "all":
        stmt = stmt.where(Lead.opportunity_class == opportunity_class)
    if isinstance(pitch_type, str) and pitch_type and pitch_type != "all":
        stmt = stmt.where(Lead.approach_pitch_type == pitch_type)
    if isinstance(source_type, str) and source_type and source_type != "all":
        stmt = stmt.where(Lead.source_type == source_type)
    if isinstance(user_feedback, str) and user_feedback:
        if user_feedback == "unreviewed":
            stmt = stmt.where(Lead.user_feedback.is_(None))
        else:
            stmt = stmt.where(Lead.user_feedback == user_feedback)
    if isinstance(outcome_status, str) and outcome_status:
        stmt = stmt.where(Lead.outcome_status == outcome_status)
    if isinstance(service_id, int):
        stmt = stmt.where(Lead.service_id == service_id)
    if isinstance(min_score, int):
        stmt = stmt.where(Lead.total_score >= min_score)

    has_subreddit = isinstance(subreddit, str) and bool(subreddit)
    has_search = isinstance(search, str) and bool(search.strip())

    if has_subreddit or has_search:
        stmt = stmt.join(DiscoveredPost, Lead.post_id == DiscoveredPost.id)
        if has_subreddit:
            stmt = stmt.where(DiscoveredPost.subreddit == subreddit)
        if has_search:
            search_term = f"%{search.strip()}%"
            stmt = stmt.where(
                or_(
                    DiscoveredPost.title.ilike(search_term),
                    DiscoveredPost.body.ilike(search_term)
                )
            )

    safe_offset = offset if isinstance(offset, int) else 0
    safe_limit = limit if isinstance(limit, int) else 50
    stmt = stmt.order_by(desc(Lead.total_score), desc(Lead.created_at)).offset(safe_offset).limit(safe_limit)
    leads = (await db.execute(stmt)).scalars().all()
    return leads


@router.get("/{lead_id}", response_model=LeadOut)
async def get_lead_details(
    lead_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns single lead with complete post metadata and proposal history."""
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead


@router.put("/{lead_id}/status", response_model=LeadOut)
async def update_lead_status(
    lead_id: int,
    req: LeadStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates lead pipeline status and records timestamp and history audit."""
    valid_statuses = {"new", "saved", "contacted", "responded", "converted", "dismissed"}
    if req.status not in valid_statuses:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of: {', '.join(valid_statuses)}")

    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    old_status = lead.status
    lead.status = req.status
    now = datetime.now(timezone.utc)

    if req.status == "contacted" and not lead.contacted_at:
        lead.contacted_at = now
    elif req.status == "responded" and not lead.responded_at:
        lead.responded_at = now
    elif req.status == "converted" and not lead.converted_at:
        lead.converted_at = now

    # Record history
    history = LeadStatusHistory(
        lead_id=lead.id,
        user_id=current_user.id,
        old_status=old_status,
        new_status=req.status,
        notes=req.notes
    )
    db.add(history)
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead


@router.put("/{lead_id}/notes", response_model=LeadOut)
async def update_lead_notes(
    lead_id: int,
    req: LeadNoteUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Updates private notes on a lead."""
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead.notes = req.notes
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead


@router.put("/{lead_id}/messages/{message_id}", response_model=GeneratedMessageOut)
async def edit_generated_dm(
    lead_id: int,
    message_id: int,
    req: GeneratedMessageUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Allows user to edit and save a modified Reddit DM draft."""
    lead_stmt = select(Lead).where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    lead = (await db.execute(lead_stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    msg_stmt = select(GeneratedMessage).where(
        and_(GeneratedMessage.id == message_id, GeneratedMessage.lead_id == lead_id)
    )
    msg = (await db.execute(msg_stmt)).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message draft not found")

    msg.user_edited_dm = req.user_edited_dm
    msg.is_edited = True
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return msg


@router.post("/{lead_id}/regenerate", response_model=GeneratedMessageOut)
async def regenerate_proposal(
    lead_id: int,
    req: LeadRegenerateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Regenerates the outreach draft and proposal using AI or heuristic engine."""
    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages),
            selectinload(Lead.matched_service)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Load AI Provider config
    ai_cfg_stmt = select(AIProviderConfig).where(AIProviderConfig.user_id == current_user.id)
    ai_cfg = (await db.execute(ai_cfg_stmt)).scalar_one_or_none()

    ai_provider = None
    chosen_model = settings.DEFAULT_MODEL_PROPOSAL
    if ai_cfg and ai_cfg.is_active:
        raw_key = decrypt_secret(ai_cfg.api_key_encrypted) if ai_cfg.api_key_encrypted else settings.OPENROUTER_API_KEY
        if raw_key:
            ai_provider = OpenRouterProvider(api_key=raw_key)
            chosen_model = ai_cfg.selected_model_proposal or chosen_model

    post = lead.post
    service = lead.matched_service

    # Custom instructions added to post context if supplied
    post_body = post.body or ""
    if req.custom_instructions:
        post_body += f"\n\n[USER CUSTOM INSTRUCTION FOR OUTREACH: {req.custom_instructions}]"

    proposal_data, prompt_toks, comp_toks, cost, model_used = await ProposalGenerator.generate_proposal(
        title=post.title,
        body=post_body,
        subreddit=post.subreddit,
        author=post.author,
        service=service,
        ai_provider=ai_provider,
        model=chosen_model
    )

    next_version = len(lead.generated_messages) + 1
    new_msg = GeneratedMessage(
        lead_id=lead.id,
        version=next_version,
        reddit_dm_draft=proposal_data.get("reddit_dm_draft", ""),
        detailed_proposal=proposal_data.get("detailed_proposal", ""),
        why_relevant=proposal_data.get("why_relevant", ""),
        suggested_deliverables=proposal_data.get("suggested_deliverables", []),
        clarification_questions=proposal_data.get("clarification_questions", []),
        confidence_note=proposal_data.get("confidence_note", ""),
        model_used=model_used,
        tokens_used=prompt_toks + comp_toks,
        cost=cost,
        is_edited=False
    )
    db.add(new_msg)

    if prompt_toks + comp_toks > 0:
        usage = AIUsageRecord(
            user_id=current_user.id,
            lead_id=lead.id,
            provider_type="openrouter",
            model=model_used,
            call_type="proposal_regenerate",
            prompt_tokens=prompt_toks,
            completion_tokens=comp_toks,
            total_tokens=prompt_toks + comp_toks,
            estimated_cost=cost
        )
        db.add(usage)

    await db.commit()
    await db.refresh(new_msg)
    return new_msg


@router.post("/{lead_id}/feedback", response_model=LeadOut)
async def record_lead_feedback(
    lead_id: int,
    req: LeadFeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Records explicit user relevance feedback (Relevant, Not Relevant, Pursued)
    with optional structured reason and audit trail.
    """
    valid_feedback = {"relevant", "not_relevant", "pursued"}
    if req.feedback not in valid_feedback:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid feedback '{req.feedback}'. Must be one of: {', '.join(valid_feedback)}"
        )

    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    lead.user_feedback = req.feedback
    lead.feedback_reason = req.reason
    lead.feedback_notes = req.notes

    # Keep user feedback separate from model predictions in audit trail
    feedback_audit = LeadFeedback(
        lead_id=lead.id,
        user_id=current_user.id,
        feedback=req.feedback,
        reason=req.reason,
        notes=req.notes
    )
    db.add(feedback_audit)
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead


@router.post("/{lead_id}/outcome", response_model=LeadOut)
async def update_lead_outcome(
    lead_id: int,
    req: LeadOutcomeUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Updates granular outreach outcome (Replied, Discussion started, Proposal requested, Won, Lost, Closed/no response).
    """
    valid_outcomes = {
        "replied",
        "discussion_started",
        "proposal_requested",
        "won",
        "lost",
        "closed_no_response",
        "closed"
    }
    if req.outcome_status not in valid_outcomes:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid outcome '{req.outcome_status}'. Must be one of: {', '.join(valid_outcomes)}"
        )

    stmt = (
        select(Lead)
        .options(
            selectinload(Lead.post),
            selectinload(Lead.generated_messages)
        )
        .where(and_(Lead.id == lead_id, Lead.user_id == current_user.id))
    )
    lead = (await db.execute(stmt)).scalar_one_or_none()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    now = datetime.now(timezone.utc)
    lead.outcome_status = req.outcome_status
    lead.outcome_updated_at = now
    if req.outcome_status == "won":
        lead.status = "converted"
        lead.converted_at = now

    if req.notes:
        existing_notes = lead.notes or ""
        lead.notes = f"{existing_notes}\n[Outcome {req.outcome_status}]: {req.notes}".strip()

    # Create audit record
    feedback_audit = LeadFeedback(
        lead_id=lead.id,
        user_id=current_user.id,
        feedback=lead.user_feedback or "pursued",
        outcome_status=req.outcome_status,
        reason=lead.feedback_reason,
        notes=req.notes
    )
    db.add(feedback_audit)
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead

