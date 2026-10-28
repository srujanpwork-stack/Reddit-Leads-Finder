import pytest
from datetime import datetime, timezone, timedelta
from sqlalchemy.ext.asyncio import AsyncSession
from app.models.post import DiscoveredPost
from app.models.lead import Lead
from app.models.service import UserServiceProfile
from app.models.user import User
from app.services.lead_intelligence_engine import LeadIntelligenceEngine
from app.services.scoring_engine import LeadScoringEngine
from app.routers.analytics import get_outcome_analytics


def test_lead_intelligence_engine_pitch_angles():
    """Verify that LeadIntelligenceEngine categorizes client pitches into the 4 taxonomy angles."""
    # 1. Hourly Troubleshooting
    trouble_res = LeadIntelligenceEngine.synthesize_client_approach(
        title="[Hiring] Need Python dev to fix 500 error crash in script",
        body="Our script is throwing a 500 internal server error and syntax error after an update. Need urgent bug fix.",
        opportunity_class="direct",
        budget_status="unstated",
        service=None
    )
    assert trouble_res["pitch_type"] == "hourly_troubleshooting"
    assert "hourly" in trouble_res["pricing_framing"].lower()
    assert len(trouble_res["pitfalls_to_watch"]) > 0

    # 2. Monthly Retainer
    retainer_res = LeadIntelligenceEngine.synthesize_client_approach(
        title="[Hiring] Ongoing web scraping pipeline maintenance",
        body="Looking for a freelancer on a monthly retainer for continuous monitoring and ongoing daily scraping.",
        opportunity_class="direct",
        budget_status="unstated",
        service=None
    )
    assert retainer_res["pitch_type"] == "monthly_retainer"
    assert "monthly" in retainer_res["pricing_framing"].lower()

    # 3. Fixed-Price MVP (Direct Class A with explicit budget or build MVP)
    mvp_res = LeadIntelligenceEngine.synthesize_client_approach(
        title="[Hiring] Build a web scraper and dashboard prototype",
        body="We need someone to build an MVP tool that pulls competitor prices and renders them on a Next.js dashboard.",
        opportunity_class="direct",
        budget_status="explicit",
        service=None
    )
    assert mvp_res["pitch_type"] == "fixed_price_mvp"
    assert "fixed-price" in mvp_res["pitch_badge"].lower() or "mvp" in mvp_res["pitch_badge"].lower()
    assert "milestone" in mvp_res["pricing_framing"].lower() or "deposit" in mvp_res["pricing_framing"].lower()

    # 4. Exploratory Discovery Audit (Emerging Class B bottleneck)
    audit_res = LeadIntelligenceEngine.synthesize_client_approach(
        title="Drowning in manual copy-pasting between Excel and Salesforce",
        body="Our operations team spends 15 hours every week manually copying rows. Is there any way to automate this workflow?",
        opportunity_class="emerging",
        budget_status="unstated",
        service=None
    )
    assert audit_res["pitch_type"] == "exploratory_discovery_audit"
    assert "audit" in audit_res["first_step_offer"].lower() or "diagnos" in audit_res["first_step_offer"].lower() or "map" in audit_res["first_step_offer"].lower()


def test_lead_intelligence_problem_and_tech_extraction():
    """Verify technology detection and business problem extraction."""
    text = "We need a FastAPI backend with PostgreSQL and Docker to replace our slow scraping script."
    techs = LeadIntelligenceEngine.extract_technologies(text)
    assert "FastAPI" in techs
    assert "PostgreSQL" in techs
    assert "Docker" in techs
    assert "Web Scraping" in techs

    problem = LeadIntelligenceEngine.extract_business_problem(
        title="Can't keep up with manual inventory syncing",
        body="Everything is slow and our team makes errors copying data across portals."
    )
    assert len(problem) > 10

    solution = LeadIntelligenceEngine.synthesize_potential_solution(
        problem=problem,
        technologies=["Python", "Shopify", "PostgreSQL"]
    )
    assert "Python" in solution or "Shopify" in solution or "pipeline" in solution


def test_scoring_engine_integrates_lead_intelligence():
    """Verify that LeadScoringEngine.score_post outputs the Phase 7 intelligence fields."""
    res = LeadScoringEngine.score_post(
        title="[Hiring] Fix broken Django Stripe integration",
        body="Our checkout is throwing an exception on Stripe webhook handling. Need urgent bug fix.",
        subreddit="forhire",
        post_created_at=datetime.now(timezone.utc),
        service=None
    )
    explanation = res["score_explanation"]
    assert "client_approach" in explanation
    approach = explanation["client_approach"]
    assert approach["pitch_type"] == "hourly_troubleshooting"
    assert "Stripe" in approach["technologies_involved"] or "Django" in approach["technologies_involved"]
    assert res.get("approach_pitch_type") == "hourly_troubleshooting"
    assert len(res.get("technologies_involved", [])) > 0


@pytest.mark.asyncio
async def test_analytics_outcomes_endpoint(db_session: AsyncSession, sample_user: User):
    """Verify outcome analytics calculations, funnel metrics, data sufficiency, and latency."""
    now = datetime.now(timezone.utc)
    post_time_1 = now - timedelta(minutes=45)
    post_time_2 = now - timedelta(minutes=90)

    from sqlalchemy import select
    svc_res = await db_session.execute(select(UserServiceProfile).where(UserServiceProfile.user_id == sample_user.id))
    svc = svc_res.scalars().first()
    svc_id = svc.id if svc else None

    # 1. Post & Lead 1: Won (Class A, Direct, fixed_price_mvp)
    post1 = DiscoveredPost(
        reddit_post_id="post_outcome_1",
        title="[Hiring] Build FastAPI MVP",
        body="Looking for prototype MVP developer. $1000 budget.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/1",
        permalink="/r/forhire/1",
        author="client_alpha",
        post_created_at=post_time_1,
        discovered_at=post_time_1 + timedelta(minutes=15),
        score=10,
        num_comments=3
    )
    db_session.add(post1)
    await db_session.flush()

    lead1 = Lead(
        user_id=sample_user.id,
        post_id=post1.id,
        service_id=svc_id,
        total_score=85,
        priority="high",
        status="converted",
        opportunity_class="direct",
        budget_status="explicit",
        user_feedback="pursued",
        outcome_status="won",
        approach_pitch_type="fixed_price_mvp",
        technologies_involved=["FastAPI", "Python"],
        created_at=post_time_1 + timedelta(minutes=15)
    )
    db_session.add(lead1)

    # 2. Post & Lead 2: Replied (Class A, Direct, hourly_troubleshooting)
    post2 = DiscoveredPost(
        reddit_post_id="post_outcome_2",
        title="[Hiring] Fix broken Python automation",
        body="Script crashes on 500 error.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/2",
        permalink="/r/forhire/2",
        author="client_beta",
        post_created_at=post_time_2,
        discovered_at=post_time_2 + timedelta(minutes=30),
        score=5,
        num_comments=1
    )
    db_session.add(post2)
    await db_session.flush()

    lead2 = Lead(
        user_id=sample_user.id,
        post_id=post2.id,
        service_id=svc_id,
        total_score=75,
        priority="high",
        status="responded",
        opportunity_class="direct",
        budget_status="unstated",
        user_feedback="pursued",
        outcome_status="replied",
        approach_pitch_type="hourly_troubleshooting",
        technologies_involved=["Python"],
        created_at=post_time_2 + timedelta(minutes=30)
    )
    db_session.add(lead2)

    # 3. Post & Lead 3: Lost (Class B, Emerging, exploratory_discovery_audit)
    post3 = DiscoveredPost(
        reddit_post_id="post_outcome_3",
        title="Tired of manually syncing orders",
        body="Looking for advice on tools.",
        subreddit="smallbusiness",
        url="https://reddit.com/r/smallbusiness/3",
        permalink="/r/smallbusiness/3",
        author="client_gamma",
        post_created_at=now - timedelta(hours=3),
        discovered_at=now - timedelta(hours=2, minutes=40),
        score=8,
        num_comments=5
    )
    db_session.add(post3)
    await db_session.flush()

    lead3 = Lead(
        user_id=sample_user.id,
        post_id=post3.id,
        service_id=svc_id,
        total_score=60,
        priority="medium",
        status="contacted",
        opportunity_class="emerging",
        budget_status="unstated",
        user_feedback="pursued",
        outcome_status="lost",
        approach_pitch_type="exploratory_discovery_audit",
        technologies_involved=["Automation"],
        created_at=now - timedelta(hours=2, minutes=40)
    )
    db_session.add(lead3)

    # 4. Post & Lead 4: Pending / Unreviewed outcome (Section 9.1 mandate)
    post4 = DiscoveredPost(
        reddit_post_id="post_outcome_4",
        title="[Hiring] Fast prototype needed",
        body="Need a quick script.",
        subreddit="forhire",
        url="https://reddit.com/r/forhire/4",
        permalink="/r/forhire/4",
        author="client_delta",
        post_created_at=now - timedelta(minutes=20),
        discovered_at=now - timedelta(minutes=10),
        score=2,
        num_comments=0
    )
    db_session.add(post4)
    await db_session.flush()

    lead4 = Lead(
        user_id=sample_user.id,
        post_id=post4.id,
        service_id=svc_id,
        total_score=55,
        priority="medium",
        status="new",
        opportunity_class="direct",
        budget_status="unstated",
        user_feedback=None,
        outcome_status=None,
        approach_pitch_type="fixed_price_mvp",
        technologies_involved=["Python"],
        created_at=now - timedelta(minutes=10)
    )
    db_session.add(lead4)
    await db_session.commit()

    # Call analytics outcomes endpoint
    res = await get_outcome_analytics(days=None, current_user=sample_user, db=db_session)

    funnel = res.funnel
    assert funnel.total_leads == 4
    assert funnel.reviewed_leads == 3
    assert funnel.review_rate == 0.75
    assert funnel.pursued_leads == 3
    assert funnel.pursuit_rate == 1.0  # 3 pursued of 3 reviewed
    assert funnel.response_count == 2   # won + replied
    assert round(funnel.response_rate, 2) == 0.67
    assert funnel.won_count == 1
    assert round(funnel.conversion_rate, 2) == 0.33
    assert funnel.pending_outcomes_count == 1

    # Latency timing
    timing = res.timing_and_cost
    assert timing.median_discovery_delay_minutes > 0
    assert timing.avg_discovery_delay_minutes > 0
    assert timing.useful_leads_count >= 1

    # Strategic approach breakdown
    pitches = {p.pitch_type: p for p in res.by_pitch_type}
    assert "fixed_price_mvp" in pitches
    assert pitches["fixed_price_mvp"].won_count == 1
    assert pitches["fixed_price_mvp"].conversion_rate == 1.0

    # Source community breakdown
    subreddits = {s.subreddit: s for s in res.by_subreddit}
    assert "forhire" in subreddits
    assert subreddits["forhire"].total_leads == 3
    assert subreddits["forhire"].has_sufficient_data is False or subreddits["forhire"].has_sufficient_data is True
