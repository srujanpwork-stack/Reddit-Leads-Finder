import pytest
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.pipeline import PipelineStageLog, PostEvalLabel
from app.models.user import User
from app.services.scoring_engine import LeadScoringEngine
from app.services.scheduler import MonitoringScheduler, log_pipeline_stage
from app.routers.pipeline import get_pipeline_summary, list_pipeline_logs, get_review_queue, submit_post_evaluation
from app.schemas.pipeline import PostEvalLabelCreate


@pytest.mark.asyncio
async def test_evaluate_pre_filter_returns_standard_reason_codes():
    """Verify that heuristic pre-filter deterministically returns standardized reason codes."""
    # 1. Self promotion [FOR HIRE]
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="[FOR HIRE] Senior Python Developer",
        body="Available for projects"
    )
    assert not eligible
    assert code == "self_promotion"

    # 2. Job seeker
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="I need a job and don't know what to do next",
        body="Looking for career advice"
    )
    assert not eligible
    assert code == "job_seeker"

    # 3. Academic homework
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="Need python help with my college homework",
        body="Class assignment for computer science"
    )
    assert not eligible
    assert code == "homework_or_academic"

    # 4. Corporate W-2 job
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="[Hiring] Software Engineer — $120k/year full-time W-2 employee with benefits",
        body="401k match and health insurance"
    )
    assert not eligible
    assert code == "full_time_employment"

    # 5. Non-technical / Administrative
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="Hiring Virtual Assistant for administrative support",
        body="Data entry clerk needed"
    )
    assert not eligible
    assert code == "non_technical"

    # 6. Showcase / discussion
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="Built an open-source tool [GitHub Included]",
        body="Showcase of my weekend project"
    )
    assert not eligible
    assert code in ("self_promotion", "discussion_without_clear_opportunity")

    # 7. Disqualified flair
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="Python code snippet",
        body="How to use asyncio",
        flair="Tutorial"
    )
    assert not eligible
    assert code == "flair_disqualified"

    # 8. Qualified post passes with no reason code
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="[Hiring] Need Python Developer to build scraping automation pipeline",
        body="Paying $500 flat fee upfront via invoice"
    )
    assert eligible
    assert code is None

    # 9. Disqualification: Unrelated creative niche (movie editor)
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="[Hiring] Looking to Hire an Experienced Movie Editor to Teach Me Cinematic Edits!",
        body="Need video editor for premiere pro"
    )
    assert not eligible
    assert code == "unrelated_freelance_niche"

    # 10. Disqualification: Tutorial/showcase post sharing a guide ("How I...")
    eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
        title="How I structured a client onboarding workflow in n8n (webhook to welcome packet)",
        body="Here is a walkthrough of my n8n setup with stripe"
    )
    assert not eligible
    assert code == "discussion_without_clear_opportunity"


@pytest.mark.asyncio
async def test_pipeline_stage_logging_records_outcomes(db_session: AsyncSession, sample_user: User):
    """Verify that stage-by-stage decision logging records retrieval, filter, scoring, and qualification."""
    # Insert raw post
    post = DiscoveredPost(
        reddit_post_id="t3_obs_test_101",
        title="[Hiring] Need Python Script to automate daily CSV reporting",
        body="Paying $400 flat rate for a custom script.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/comments/obs_test_101",
        permalink="/r/forhire/comments/obs_test_101",
        author="client_business",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post)
    await db_session.flush()

    # Log retrieval stage
    log_pipeline_stage(db_session, stage="retrieval", status="passed", post_id=post.id)

    # Log heuristic filter stage
    log_pipeline_stage(db_session, stage="heuristic_filter", status="passed", post_id=post.id, user_id=sample_user.id)

    # Log scoring stage
    log_pipeline_stage(
        db_session,
        stage="scoring",
        status="passed",
        post_id=post.id,
        user_id=sample_user.id,
        metrics={"total_score": 85, "buying_intent_score": 20, "service_match_score": 25}
    )

    # Create lead and log qualification
    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="new",
        priority="high",
        total_score=85,
        buying_intent_score=20,
        service_match_score=25,
        recency_score=15,
        specificity_score=10,
        payment_evidence_score=10,
        feasibility_score=5
    )
    db_session.add(lead)
    await db_session.flush()

    log_pipeline_stage(
        db_session,
        stage="qualification",
        status="qualified",
        post_id=post.id,
        user_id=sample_user.id,
        lead_id=lead.id,
        metrics={"total_score": 85, "priority": "high"}
    )
    await db_session.commit()

    # Query logs via router function
    logs = await list_pipeline_logs(
        stage=None,
        status=None,
        reason_code=None,
        post_id=post.id,
        limit=50,
        offset=0,
        current_user=sample_user,
        db=db_session
    )

    assert len(logs) == 4
    stages_logged = [l.stage for l in logs]
    assert "retrieval" in stages_logged
    assert "heuristic_filter" in stages_logged
    assert "scoring" in stages_logged
    assert "qualification" in stages_logged


@pytest.mark.asyncio
async def test_rejection_reason_tracking_and_metrics(db_session: AsyncSession, sample_user: User):
    """Verify that rejection reason codes are accurately grouped in pipeline summary metrics."""
    # Post 1: Rejected for self_promotion
    p1 = DiscoveredPost(
        reddit_post_id="t3_rej_1",
        title="[FOR HIRE] Python Developer",
        body="Hire me",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/1",
        permalink="/r/forhire/1",
        post_created_at=datetime.now(timezone.utc)
    )
    # Post 2: Rejected for low_buying_intent
    p2 = DiscoveredPost(
        reddit_post_id="t3_rej_2",
        title="General discussion on Python scripting",
        body="What do you think of Python?",
        subreddit="Python",
        url="https://reddit.com/r/Python/2",
        permalink="/r/Python/2",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add_all([p1, p2])
    await db_session.flush()

    log_pipeline_stage(
        db_session,
        stage="heuristic_filter",
        status="rejected",
        post_id=p1.id,
        user_id=sample_user.id,
        reason_code="self_promotion",
        reason_details="Self-promotional contractor advertisement"
    )

    log_pipeline_stage(
        db_session,
        stage="qualification",
        status="rejected",
        post_id=p2.id,
        user_id=sample_user.id,
        reason_code="low_buying_intent",
        reason_details="Buying intent score 0 < 8 threshold"
    )

    await db_session.commit()

    summary = await get_pipeline_summary(current_user=sample_user, db=db_session)

    assert summary.rejection_reasons_breakdown.get("self_promotion") == 1
    assert summary.rejection_reasons_breakdown.get("low_buying_intent") == 1
    assert summary.heuristic_rejected_count >= 1


@pytest.mark.asyncio
async def test_review_queue_and_ground_truth_labeling(db_session: AsyncSession, sample_user: User):
    """Verify that review queue returns items and user evaluation labels can be submitted."""
    # Create a borderline post
    post = DiscoveredPost(
        reddit_post_id="t3_borderline_1",
        title="Looking for someone to help with Python data export",
        body="Might have small budget",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/b1",
        permalink="/r/forhire/b1",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="new",
        priority="medium",
        total_score=52,
        buying_intent_score=10,
        service_match_score=15
    )
    db_session.add(lead)
    await db_session.commit()

    # Check review queue category: borderline
    items = await get_review_queue(category="borderline", limit=10, current_user=sample_user, db=db_session)
    assert len(items) >= 1
    assert any(i.post_id == post.id for i in items)

    # Submit ground-truth evaluation label
    label_resp = await submit_post_evaluation(
        payload=PostEvalLabelCreate(
            post_id=post.id,
            label="relevant_emerging",
            notes="Author needs data export, plausible freelance engagement"
        ),
        current_user=sample_user,
        db=db_session
    )
    assert label_resp.label == "relevant_emerging"

    # Verify review queue item reflects the label
    updated_items = await get_review_queue(category="borderline", limit=10, current_user=sample_user, db=db_session)
    matching = next(i for i in updated_items if i.post_id == post.id)
    assert matching.user_label == "relevant_emerging"
    assert matching.label_notes == "Author needs data export, plausible freelance engagement"
