import pytest
from app.services.ai.openrouter import OpenRouterProvider
from app.services.ai.antigravity import AntigravityOAuthProvider
from app.services.ai.generator import ProposalGenerator
from app.models.ai import AIUsageRecord


@pytest.mark.asyncio
async def test_ai_provider_authentication_failure():
    """Test 8: AI provider handles missing or invalid credentials gracefully."""
    invalid_provider = OpenRouterProvider(api_key="sk-or-v1-invalid-key-example")
    
    # Validation should fail without raising unhandled crash
    is_valid = await invalid_provider.validate_credentials()
    assert is_valid is False

    health = await invalid_provider.health_check()
    assert health["status"] in ("invalid_key", "unconfigured")


@pytest.mark.asyncio
async def test_antigravity_oauth_status_verification():
    """Verify Antigravity OAuth adapter reports unavailable status and reason per section 7.2."""
    antigravity = AntigravityOAuthProvider()
    
    assert await antigravity.validate_credentials() is False
    health = await antigravity.health_check()
    
    assert health["status"] == "unavailable"
    assert health["is_supported"] is False
    assert "third-party oauth" in health["message"].lower()

    with pytest.raises(NotImplementedError) as exc_info:
        await antigravity.generate_text("test", "test")
    assert "unavailable" in str(exc_info.value).lower()


@pytest.mark.asyncio
async def test_proposal_fallback_when_ai_offline():
    """Test 8 & 9: Proposal generator transparently falls back to heuristic engine when AI key is missing."""
    draft, prompt_tokens, comp_tokens, cost, model_used = await ProposalGenerator.generate_proposal(
        title="[Hiring] Need an n8n workflow specialist to sync leads",
        body="We get 20 leads a day on Typeform and need them in HubSpot.",
        subreddit="automation",
        author="lead_buyer",
        service=None,
        ai_provider=None  # Simulating unconfigured or offline provider
    )

    assert draft is not None
    assert "reddit_dm_draft" in draft
    assert "Typeform" in draft["reddit_dm_draft"] or "n8n" in draft["reddit_dm_draft"].lower()
    assert model_used in ("heuristic_engine", "heuristic_fallback")
    assert prompt_tokens == 0
    assert cost == 0.0


@pytest.mark.asyncio
async def test_ai_budget_and_usage_tracking(sample_user, db_session):
    """Test 9: Tracks token consumption and costs per user."""
    usage1 = AIUsageRecord(
        user_id=sample_user.id,
        lead_id=None,
        provider_type="openrouter",
        model="meta-llama/llama-3.3-70b-instruct",
        call_type="proposal",
        prompt_tokens=450,
        completion_tokens=180,
        total_tokens=630,
        estimated_cost=0.000495
    )
    db_session.add(usage1)
    await db_session.commit()
    await db_session.refresh(usage1)

    assert usage1.id is not None
    assert usage1.total_tokens == 630
    assert usage1.estimated_cost > 0.0
