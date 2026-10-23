import pytest
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from app.models.market import MarketResearchRun, MarketNiche
from app.services.market_research import MarketResearchEngine


@pytest.mark.asyncio
async def test_market_research_execution_and_scoring(db_session):
    """Test 15 & 16: Independent daily market research and multi-factor niche scoring."""
    run_record = await MarketResearchEngine.run_daily_research(db_session)

    assert run_record.id is not None
    assert run_record.status == "completed"
    assert run_record.niches_discovered > 0

    # Query discovered niches
    stmt = (
        select(MarketNiche)
        .options(selectinload(MarketNiche.evidence_items))
        .where(MarketNiche.run_id == run_record.id)
        .order_by(MarketNiche.overall_score.desc())
    )
    niches = (await db_session.execute(stmt)).scalars().all()

    assert len(niches) >= 3
    top_niche = niches[0]
    
    # Verify required niche details from Section 9.3
    assert top_niche.niche_name is not None
    assert top_niche.target_customer is not None
    assert top_niche.customer_problem is not None
    assert top_niche.opportunity_rationale is not None
    assert 0.0 <= top_niche.overall_score <= 100.0
    assert top_niche.demand_score > 0
    assert top_niche.supply_score > 0
    assert top_niche.learning_difficulty is not None
    assert top_niche.starter_price_estimate is not None
    assert len(top_niche.validation_steps) > 0
    assert top_niche.confidence_level in ("High", "Medium", "Medium (Inferred from category history)")
