import pytest
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.models.post import DiscoveredPost
from app.models.lead import Lead, LeadFeedback
from app.models.service import UserServiceProfile, UserKeywordRule
from app.models.user import User
from app.services.scoring_engine import LeadScoringEngine
from app.routers.leads import record_lead_feedback, update_lead_outcome, list_leads
from app.routers.personalization import get_personalization_insights, apply_recommendation, ApplyRecommendationRequest
from app.schemas.lead import LeadFeedbackCreate, LeadOutcomeUpdate


@pytest.mark.asyncio
async def test_scoring_with_expanded_user_opportunity_profile():
    """Verify that scoring engine evaluates preferred/excluded project types, remote, and engagement preferences."""
    # 1. Preferred project types (+3 in service match score)
    profile_with_preferred = UserServiceProfile(
        service_name="Full Stack Web Dev",
        category="Web Development",
        keywords=["react", "fastapi"],
        preferred_project_types=["mvp", "integration"],
        remote_preferences="worldwide",
        preferred_engagement_types=["fixed_price", "monthly_retainer"]
    )

    score_result = LeadScoringEngine.score_post(
        title="[Hiring] Need an MVP built with FastAPI and React",
        body="Looking for a freelancer to build our prototype MVP. Budget is $1500 fixed price. Remote worldwide.",
        subreddit="forhire",
        post_created_at=datetime.now(timezone.utc),
        service=profile_with_preferred
    )

    explanation = score_result["score_explanation"]
    assert any("preferred:mvp" in term for term in explanation["matched_terms"])
    assert any("Matches preferred project type: mvp" in quote for quote in explanation["evidence_quotes"])
    assert any("preferred engagement" in quote.lower() for quote in explanation["evidence_quotes"])

    # 2. Excluded project types (feasibility = 2, uncertainties added)
    profile_with_excluded = UserServiceProfile(
        service_name="Python Automation",
        category="Automation",
        keywords=["python"],
        excluded_project_types=["maintenance", "bug fix"]
    )

    excluded_result = LeadScoringEngine.score_post(
        title="[Hiring] Need urgent bug fix and maintenance for legacy code",
        body="Ongoing maintenance and bug fix work needed.",
        subreddit="forhire",
        post_created_at=datetime.now(timezone.utc),
        service=profile_with_excluded
    )

    excl_exp = excluded_result["score_explanation"]
    assert excluded_result["feasibility_score"] == 2
    assert any("Matches explicitly excluded project type: bug fix" in unc or "excluded project type" in unc.lower() for unc in excl_exp["uncertainties"])
    assert any("excluded project type" in neg.lower() for neg in excl_exp["evidence_dimensions"]["negative"])

    # 3. Remote preference mismatch (remote_only vs onsite job)
    remote_only_profile = UserServiceProfile(
        service_name="DevOps Engineer",
        category="DevOps",
        keywords=["docker", "aws"],
        remote_preferences="remote_only"
    )

    onsite_result = LeadScoringEngine.score_post(
        title="[Hiring] DevOps engineer for on-site work in NYC office",
        body="Must be in-person on-site at our Manhattan location. Not remote.",
        subreddit="forhire",
        post_created_at=datetime.now(timezone.utc),
        service=remote_only_profile
    )

    onsite_exp = onsite_result["score_explanation"]
    assert any("onsite" in unc.lower() or "remote" in unc.lower() for unc in onsite_exp["uncertainties"])
    assert any("onsite" in neg.lower() or "remote" in neg.lower() for neg in onsite_exp["evidence_dimensions"]["negative"])


@pytest.mark.asyncio
async def test_record_lead_feedback_and_audit_history(db_session: AsyncSession, sample_user: User):
    """Verify recording user feedback ('relevant', 'not_relevant', 'pursued') and maintaining audit trail."""
    post = DiscoveredPost(
        reddit_post_id="t3_feedback_001",
        title="Looking for Python scraper",
        body="Need data extracted from public directories.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/fb1",
        permalink="/r/forhire/fb1",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="new",
        priority="high",
        total_score=88,
        buying_intent_score=26,
        service_match_score=22
    )
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    # 1. Record 'relevant' feedback
    fb1 = await record_lead_feedback(
        lead_id=lead.id,
        req=LeadFeedbackCreate(
            feedback="relevant",
            reason="great_fit",
            notes="Direct match with our scraper capabilities"
        ),
        current_user=sample_user,
        db=db_session
    )

    assert fb1.user_feedback == "relevant"
    assert fb1.feedback_reason == "great_fit"
    # Ensure AI confidence score was not overwritten by human feedback
    assert fb1.total_score == 88

    # Check audit record
    audit_res = await db_session.execute(
        select(LeadFeedback).where(LeadFeedback.lead_id == lead.id)
    )
    audit_entries = audit_res.scalars().all()
    assert len(audit_entries) == 1
    assert audit_entries[0].feedback == "relevant"
    assert audit_entries[0].reason == "great_fit"

    # 2. Change feedback to 'not_relevant' with rejection reason
    fb2 = await record_lead_feedback(
        lead_id=lead.id,
        req=LeadFeedbackCreate(
            feedback="not_relevant",
            reason="wrong_tech",
            notes="Client actually wants C# instead of Python"
        ),
        current_user=sample_user,
        db=db_session
    )

    assert fb2.user_feedback == "not_relevant"
    assert fb2.feedback_reason == "wrong_tech"

    # Verify second audit record was appended
    audit_res2 = await db_session.execute(
        select(LeadFeedback).where(LeadFeedback.lead_id == lead.id).order_by(LeadFeedback.created_at.asc())
    )
    assert len(audit_res2.scalars().all()) == 2


@pytest.mark.asyncio
async def test_update_lead_granular_outcomes(db_session: AsyncSession, sample_user: User):
    """Verify updating granular outreach outcomes ('replied', 'won', 'lost', etc.)."""
    post = DiscoveredPost(
        reddit_post_id="t3_outcome_001",
        title="Need FastAPI dev",
        body="Building REST API backend.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/oc1",
        permalink="/r/forhire/oc1",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add(post)
    await db_session.flush()

    lead = Lead(
        user_id=sample_user.id,
        post_id=post.id,
        status="contacted",
        priority="high",
        total_score=80
    )
    db_session.add(lead)
    await db_session.commit()
    await db_session.refresh(lead)

    # 1. Update outcome to 'replied'
    res1 = await update_lead_outcome(
        lead_id=lead.id,
        req=LeadOutcomeUpdate(
            outcome_status="replied",
            notes="Client replied via Reddit DM, requesting call"
        ),
        current_user=sample_user,
        db=db_session
    )
    assert res1.outcome_status == "replied"
    assert res1.outcome_updated_at is not None

    # 2. Update outcome to 'won'
    res2 = await update_lead_outcome(
        lead_id=lead.id,
        req=LeadOutcomeUpdate(
            outcome_status="won",
            notes="Contract signed for $1,200"
        ),
        current_user=sample_user,
        db=db_session
    )
    assert res2.outcome_status == "won"
    assert res2.status == "converted"


@pytest.mark.asyncio
async def test_filter_leads_by_user_feedback_and_outcome(db_session: AsyncSession, sample_user: User):
    """Verify querying leads with user_feedback and outcome_status query filters."""
    p1 = DiscoveredPost(
        reddit_post_id="t3_filt_01",
        title="Post 1",
        body="Body 1",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/1",
        permalink="/r/forhire/1",
        post_created_at=datetime.now(timezone.utc)
    )
    p2 = DiscoveredPost(
        reddit_post_id="t3_filt_02",
        title="Post 2",
        body="Body 2",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/2",
        permalink="/r/forhire/2",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add_all([p1, p2])
    await db_session.flush()

    lead1 = Lead(
        user_id=sample_user.id,
        post_id=p1.id,
        status="new",
        priority="high",
        total_score=82,
        user_feedback="relevant",
        outcome_status="replied"
    )
    lead2 = Lead(
        user_id=sample_user.id,
        post_id=p2.id,
        status="new",
        priority="low",
        total_score=45,
        user_feedback="not_relevant",
        feedback_reason="budget_too_low",
        outcome_status="closed_no_response"
    )
    db_session.add_all([lead1, lead2])
    await db_session.commit()

    # Filter by user_feedback="relevant"
    relevant_leads = await list_leads(
        user_feedback="relevant",
        current_user=sample_user,
        db=db_session
    )
    assert len(relevant_leads) == 1
    assert relevant_leads[0].id == lead1.id

    # Filter by outcome_status="closed_no_response"
    closed_leads = await list_leads(
        outcome_status="closed_no_response",
        current_user=sample_user,
        db=db_session
    )
    assert len(closed_leads) == 1
    assert closed_leads[0].id == lead2.id


@pytest.mark.asyncio
async def test_personalization_insights_and_recommendations(db_session: AsyncSession, sample_user: User):
    """Verify personalization insights computation and 1-click recommendation application."""
    # Create posts in different subreddits
    p1 = DiscoveredPost(
        reddit_post_id="t3_insight_01",
        title="Scrape data",
        body="Python job",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/ins1",
        permalink="/r/forhire/ins1",
        post_created_at=datetime.now(timezone.utc)
    )
    p2 = DiscoveredPost(
        reddit_post_id="t3_insight_02",
        title="Build scraper for low budget",
        body="Will pay $10",
        subreddit="slavelabour",
        url="https://reddit.com/r/slavelabour/ins2",
        permalink="/r/slavelabour/ins2",
        post_created_at=datetime.now(timezone.utc)
    )
    p3 = DiscoveredPost(
        reddit_post_id="t3_insight_03",
        title="WordPress plugin maintenance needed",
        body="PHP and WordPress only",
        subreddit="slavelabour",
        url="https://reddit.com/r/slavelabour/ins3",
        permalink="/r/slavelabour/ins3",
        post_created_at=datetime.now(timezone.utc)
    )
    db_session.add_all([p1, p2, p3])
    await db_session.flush()

    lead1 = Lead(
        user_id=sample_user.id,
        post_id=p1.id,
        status="new",
        total_score=85,
        user_feedback="relevant"
    )
    lead2 = Lead(
        user_id=sample_user.id,
        post_id=p2.id,
        status="new",
        total_score=40,
        user_feedback="not_relevant",
        feedback_reason="budget_too_low"
    )
    lead3 = Lead(
        user_id=sample_user.id,
        post_id=p3.id,
        status="new",
        total_score=35,
        user_feedback="not_relevant",
        feedback_reason="wrong_tech"
    )
    db_session.add_all([lead1, lead2, lead3])
    await db_session.commit()

    # Get insights
    insights = await get_personalization_insights(current_user=sample_user, db=db_session)
    assert insights.total_feedback_count == 3
    assert insights.relevant_count == 1
    assert insights.not_relevant_count == 2
    assert insights.top_reasons.get("budget_too_low") == 1
    assert insights.top_reasons.get("wrong_tech") == 1

    # Check generated recommendations
    assert len(insights.recommendations) > 0

    # Apply recommendation to exclude subreddit
    rec_subreddit = next(
        (r for r in insights.recommendations if r.recommendation_type == "exclude_subreddit"),
        None
    )
    if rec_subreddit:
        apply_res = await apply_recommendation(
            req=ApplyRecommendationRequest(
                recommendation_type="exclude_subreddit",
                value=rec_subreddit.value
            ),
            current_user=sample_user,
            db=db_session
        )
        assert apply_res["success"] is True

        # Verify keyword rule was updated with excluded subreddit
        rule_stmt = select(UserKeywordRule).where(UserKeywordRule.user_id == sample_user.id)
        rule_res = await db_session.execute(rule_stmt)
        rule = rule_res.scalars().first()
        assert rec_subreddit.value.lower() in [s.lower() for s in (rule.excluded_subreddits or [])]

    # Test applying add_negative_keyword recommendation
    apply_kw_res = await apply_recommendation(
        req=ApplyRecommendationRequest(
            recommendation_type="add_negative_keyword",
            value="cheap work"
        ),
        current_user=sample_user,
        db=db_session
    )
    assert apply_kw_res["success"] is True

    rule_stmt2 = select(UserKeywordRule).where(UserKeywordRule.user_id == sample_user.id)
    rule_res2 = await db_session.execute(rule_stmt2)
    rule2 = rule_res2.scalars().first()
    assert "cheap work" in rule2.negative_keywords
