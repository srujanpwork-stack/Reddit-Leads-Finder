import pytest
from unittest.mock import AsyncMock, patch
import httpx
from app.services.ai.typesafe_jev import TypeSafeJevClient
from app.services.scoring_engine import LeadScoringEngine
from app.models.service import UserServiceProfile, UserKeywordRule
from datetime import datetime, timezone


@pytest.mark.asyncio
async def test_typesafe_jev_calibrated_hiring_intent():
    """Verify Jev model correctly classifies high-intent hiring posts."""
    client = TypeSafeJevClient(api_key="")  # Unconfigured -> uses calibrated local decision logic
    
    title = "[Hiring] Senior Python & FastAPI developer for Stripe webhook integration"
    body = "Looking to hire a reliable developer immediately. Budget: $1,500 flat fee. Must have experience with webhooks, PostgreSQL, and Docker. DM me with portfolio."
    subreddit = "forhire"
    
    decision = await client.decide_post_intent(title, body, subreddit, author="client_corp")
    
    assert "results" in decision
    results = decision["results"]
    
    # Check noul question: is_hiring_client
    hiring = results["is_hiring_client"]
    assert hiring["value"] is True
    assert hiring["probability"] >= 0.70
    assert hiring["confidence"] >= 0.80
    
    # Check noul question: is_disqualified
    disqual = results["is_disqualified"]
    assert disqual["value"] is False
    assert disqual["probability"] < 0.20
    
    # Check choice question: subreddit_suitability
    sub_suit = results["subreddit_suitability"]
    assert sub_suit["value"] == "direct_hiring_market"
    
    # Check score question: buying_intent_score
    score_q = results["buying_intent_score"]
    assert score_q["value"] >= 65.0
    
    # Check choice question: urgency
    urgency = results["urgency"]
    assert urgency["value"] == "immediate"


@pytest.mark.asyncio
async def test_typesafe_jev_disqualification_filters():
    """Verify Jev model immediately flags [FOR HIRE] ads and unpaid gigs."""
    client = TypeSafeJevClient(api_key="")
    
    # 1. Self-promotional contractor advertisement
    forhire_post = "[FOR HIRE] Experienced Fullstack Python/React Developer available for hire at $45/hr"
    forhire_dec = await client.decide_post_intent(forhire_post, "Hire me for your next MVP. Portfolio: https://github.com", "forhire")
    assert forhire_dec["results"]["is_disqualified"]["value"] is True
    assert forhire_dec["results"]["is_disqualified"]["probability"] > 0.90
    assert "FOR HIRE" in forhire_dec["results"]["is_disqualified"]["reason"]
    
    # 2. Homework / academic problem
    homework_post = "Need help with Python homework assignment for my college professor"
    hw_dec = await client.decide_post_intent(homework_post, "Due tomorrow night. I need someone to write the Dijkstra algorithm.", "learnpython")
    assert hw_dec["results"]["is_disqualified"]["value"] is True
    assert hw_dec["results"]["is_disqualified"]["probability"] > 0.85
    
    # 3. Unpaid / equity-only request
    unpaid_post = "Looking for co-founder / developer. Equity only, zero budget for payment."
    unpaid_dec = await client.decide_post_intent(unpaid_post, "We have a billion dollar idea. Unpaid until seed round.", "startups")
    assert unpaid_dec["results"]["is_disqualified"]["value"] is True
    assert unpaid_dec["results"]["is_disqualified"]["probability"] > 0.85


@pytest.mark.asyncio
async def test_typesafe_jev_subreddit_evaluation():
    """Verify Jev subreddit classification recommendations."""
    client = TypeSafeJevClient(api_key="")
    
    high_eval = await client.evaluate_subreddit_relevance("r/forhire")
    assert high_eval["tier"] == "high_yield"
    assert high_eval["recommended"] is True
    assert high_eval["confidence"] >= 0.90
    
    med_eval = await client.evaluate_subreddit_relevance("automation")
    assert med_eval["tier"] == "medium_yield"
    assert med_eval["recommended"] is True
    
    low_eval = await client.evaluate_subreddit_relevance("programmerhumor")
    assert low_eval["tier"] == "exploratory"
    assert low_eval["recommended"] is False


@pytest.mark.asyncio
async def test_evaluate_with_jev_integration():
    """Verify LeadScoringEngine.evaluate_with_jev filters disqualified posts."""
    # Qualifying post
    eligible, reason, jev_dec = await LeadScoringEngine.evaluate_with_jev(
        title="[Hiring] Need Python scraping bot for real estate listings",
        body="Budget $500. Must output to CSV and run on VPS weekly. PM me your rates.",
        subreddit="forhire",
        author="biz_owner"
    )
    assert eligible is True
    assert reason is None
    assert jev_dec is not None
    assert jev_dec["results"]["is_hiring_client"]["value"] is True

    # Disqualified post ([FOR HIRE])
    disq_eligible, disq_reason, disq_dec = await LeadScoringEngine.evaluate_with_jev(
        title="[FOR HIRE] Python developer ready for contracts",
        body="Contact me at developer@example.com",
        subreddit="forhire"
    )
    assert disq_eligible is False
    assert any(term in disq_reason.lower() for term in ["advertisement", "disqualified", "for hire", "noise"])


def test_score_post_with_jev_calibration():
    """Verify score_post calibrates intent and embeds jev_decision metadata."""
    srv = UserServiceProfile(
        id=1,
        user_id=1,
        service_name="Python Automation",
        category="Automation",
        keywords=["python", "scraping", "stripe"],
        synonyms=["crawler", "bot"],
        technologies=["Python", "FastAPI"],
        is_active=True
    )
    
    jev_mock_decision = {
        "model": "jev-latest",
        "is_live": True,
        "latency_ms": 14,
        "results": {
            "is_hiring_client": {"value": True, "probability": 0.95, "confidence": 0.96},
            "is_disqualified": {"value": False, "probability": 0.02, "confidence": 0.98},
            "subreddit_suitability": {"value": "direct_hiring_market", "confidence": 0.95},
            "buying_intent_score": {"value": 92.0, "confidence": 0.95},
            "urgency": {"value": "immediate", "confidence": 0.94}
        }
    }
    
    score_res = LeadScoringEngine.score_post(
        title="[Hiring] Urgent: Fix broken Stripe webhook and webhook queue in FastAPI",
        body="Production issue. Budget: $400. Need someone right now to patch and test.",
        subreddit="forhire",
        post_created_at=datetime.now(timezone.utc),
        service=srv,
        jev_decision=jev_mock_decision
    )
    
    assert score_res["total_score"] >= 70
    assert score_res["priority"] == "high"
    explanation = score_res["score_explanation"]
    assert "jev_decision" in explanation
    assert explanation["jev_decision"]["hiring_probability"] == 0.95
    assert explanation["jev_decision"]["urgency"] == "immediate"
    assert any("TypeSafe Jev" in q for q in explanation["evidence_quotes"])


@pytest.mark.asyncio
async def test_typesafe_jev_live_api_call_structure():
    """Verify HTTP payload and response parsing when live API key is set."""
    mock_response_data = {
        "model": "jev-latest",
        "results": {
            "is_hiring_client": {"value": True, "probability": 0.98, "confidence": 0.99},
            "is_disqualified": {"value": False, "probability": 0.01, "confidence": 0.99},
            "subreddit_suitability": {"value": "direct_hiring_market", "confidence": 0.97},
            "buying_intent_score": {"value": 95.0, "confidence": 0.96},
            "urgency": {"value": "immediate", "confidence": 0.95}
        }
    }

    client = TypeSafeJevClient(api_key="ts_test_key_xyz123")
    
    with patch("httpx.AsyncClient.post") as mock_post:
        mock_resp = AsyncMock()
        mock_resp.status_code = 200
        mock_resp.json = lambda: dict(mock_response_data)
        mock_post.return_value = mock_resp
        
        result = await client.decide_post_intent(
            title="Need developer for quick script",
            body="Budget is $200. Need it today.",
            subreddit="forhire",
            author="lead_gen_boss"
        )
        
        # Verify call arguments
        mock_post.assert_called_once()
        call_args = mock_post.call_args
        called_url = call_args[0][0]
        assert "/systemone" in called_url
        headers = call_args[1]["headers"]
        assert headers["Authorization"] == "Bearer ts_test_key_xyz123"
        payload = call_args[1]["json"]
        assert payload["model"] == "jev-latest"
        assert "is_hiring_client" in payload["questions"]
        assert payload["questions"]["is_hiring_client"]["type"] == "noul"
        assert payload["questions"]["subreddit_suitability"]["type"] == "choice"
        assert payload["questions"]["buying_intent_score"]["type"] == "score"
        
        assert result["results"]["is_hiring_client"]["probability"] == 0.98
        assert result["is_live"] is True
