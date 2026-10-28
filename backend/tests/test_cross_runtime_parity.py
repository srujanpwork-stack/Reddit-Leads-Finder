import json
from pathlib import Path
from datetime import datetime, timezone
import pytest

from app.services.rules_loader import (
    load_scoring_rules,
    validate_scoring_rules_schema,
    get_disqualifying_patterns,
    get_buying_intent_patterns,
    get_emerging_opportunity_patterns,
    get_scoring_weights,
    get_thresholds,
    get_reason_codes,
)
from app.services.scoring_engine import LeadScoringEngine
from app.models.service import UserServiceProfile, UserKeywordRule


GOLDEN_POSTS_PATH = Path(__file__).resolve().parent.parent.parent / "shared" / "golden_posts.json"


def load_golden_dataset():
    with open(GOLDEN_POSTS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def test_shared_scoring_rules_specification_integrity():
    """Validates that shared/scoring_rules.json conforms to the strict specification."""
    rules = load_scoring_rules(force_reload=True)
    assert rules["rule_version"] == "1.0.0"
    assert "updated_at" in rules
    assert "description" in rules

    # Weights integrity
    weights = get_scoring_weights()
    assert sum(weights.values()) == pytest.approx(1.0, 0.0001)
    assert weights["buying_intent"] == 0.35
    assert weights["service_match"] == 0.30
    assert weights["recency"] == 0.10
    assert weights["specificity"] == 0.10
    assert weights["payment_evidence"] == 0.10
    assert weights["feasibility"] == 0.05

    # Thresholds integrity
    thresholds = get_thresholds()
    assert thresholds["direct_buying_intent_hard_gate"] == 8
    assert thresholds["emerging_buying_intent_hard_gate"] == 6
    assert thresholds["service_match_hard_gate"] == 6

    # Patterns non-empty
    disqual = get_disqualifying_patterns()
    assert len(disqual) >= 20
    buying = get_buying_intent_patterns()
    assert len(buying) >= 8
    emerging = get_emerging_opportunity_patterns()
    assert len(emerging) >= 4

    # Reason codes taxonomy
    reasons = get_reason_codes()
    assert "self_promotion" in reasons
    assert "job_seeker" in reasons
    assert "homework_or_academic" in reasons
    assert "full_time_employment" in reasons
    assert "unpaid_or_free_work" in reasons
    assert "flair_disqualified" in reasons


def test_specification_validation_rejection():
    """Ensures schema validator rejects invalid weight sums and missing sections."""
    # Invalid version
    with pytest.raises(ValueError, match="Unsupported scoring rules version"):
        validate_scoring_rules_schema({"rule_version": "2.0.0", "scoring_weights": {}})

    # Non-summing weights
    with pytest.raises(ValueError, match="must sum to 1.0"):
        validate_scoring_rules_schema({
            "rule_version": "1.0.0",
            "scoring_weights": {
                "buying_intent": 0.20,
                "service_match": 0.20,
                "recency": 0.10,
                "specificity": 0.10,
                "payment_evidence": 0.10,
                "feasibility": 0.05
            }
        })


def test_golden_posts_cross_runtime_parity():
    """
    Evaluates all 14 golden benchmark posts across pre-filter, scoring engine,
    and explanation models to guarantee dual-runtime parity.
    """
    dataset = load_golden_dataset()
    assert dataset["dataset_version"] == "1.0.0"

    # Setup profile and keyword rule from dataset
    profile_data = dataset["service_profiles"][0]
    service = UserServiceProfile(
        id=profile_data["id"],
        user_id=profile_data["user_id"],
        service_name=profile_data["service_name"],
        category=profile_data["category"],
        description=profile_data["description"],
        keywords=profile_data["keywords"],
        technologies=profile_data["technologies"],
        min_budget=profile_data["min_budget"],
        preferred_project_types=profile_data["preferred_project_types"],
        excluded_project_types=profile_data["excluded_project_types"],
        remote_preferences=profile_data["remote_preferences"],
        preferred_engagement_types=profile_data["preferred_engagement_types"],
        is_active=profile_data["is_active"]
    )

    rule_data = dataset["keyword_rule"]
    keyword_rule = UserKeywordRule(
        required_keywords=rule_data["required_keywords"],
        optional_keywords=rule_data["optional_keywords"],
        negative_keywords=rule_data["negative_keywords"],
        target_subreddits=rule_data["target_subreddits"],
        min_intent_score=rule_data["min_intent_score"],
        max_post_age_hours=rule_data["max_post_age_hours"]
    )

    now = datetime.now(timezone.utc)

    for item in dataset["golden_posts"]:
        post_id = item["id"]
        inp = item["input"]
        exp = item["expected"]

        # Run pre-filter
        eligible, reason, code = LeadScoringEngine.evaluate_pre_filter_with_code(
            title=inp.get("title") or "",
            body=inp.get("body") or "",
            keyword_rule=keyword_rule,
            subreddit=inp.get("subreddit"),
            flair=inp.get("flair")
        )

        assert eligible == exp["eligible"], (
            f"[{post_id}] Expected eligible={exp['eligible']}, got {eligible} (reason: {reason}, code: {code})"
        )

        if not exp["eligible"]:
            if "reason_code" in exp and exp["reason_code"] is not None:
                assert code == exp["reason_code"], (
                    f"[{post_id}] Expected reason_code={exp['reason_code']}, got {code}"
                )
            continue

        # For eligible posts, score them
        score_res = LeadScoringEngine.score_post(
            title=inp.get("title") or "",
            body=inp.get("body") or "",
            subreddit=inp.get("subreddit") or "forhire",
            post_created_at=now,
            service=service,
            keyword_rule=keyword_rule
        )

        if "opportunity_class" in exp:
            assert score_res["opportunity_class"] == exp["opportunity_class"], (
                f"[{post_id}] Expected opportunity_class={exp['opportunity_class']}, got {score_res['opportunity_class']}"
            )

        if "budget_status" in exp:
            assert score_res["budget_status"] == exp["budget_status"], (
                f"[{post_id}] Expected budget_status={exp['budget_status']}, got {score_res['budget_status']}"
            )

        if "deadline_status" in exp:
            assert score_res["deadline_status"] == exp["deadline_status"], (
                f"[{post_id}] Expected deadline_status={exp['deadline_status']}, got {score_res['deadline_status']}"
            )

        if "priority" in exp:
            assert score_res["priority"] == exp["priority"], (
                f"[{post_id}] Expected priority={exp['priority']}, got {score_res['priority']}"
            )

        if "min_total_score" in exp:
            assert score_res["total_score"] >= exp["min_total_score"], (
                f"[{post_id}] Expected total_score >= {exp['min_total_score']}, got {score_res['total_score']}"
            )

        if "max_total_score" in exp:
            assert score_res["total_score"] <= exp["max_total_score"], (
                f"[{post_id}] Expected total_score <= {exp['max_total_score']}, got {score_res['total_score']}"
            )

        if "min_buying_intent_score" in exp:
            assert score_res["buying_intent_score"] >= exp["min_buying_intent_score"], (
                f"[{post_id}] Expected buying_intent >= {exp['min_buying_intent_score']}, got {score_res['buying_intent_score']}"
            )

        if "min_service_match_score" in exp:
            assert score_res["service_match_score"] >= exp["min_service_match_score"], (
                f"[{post_id}] Expected service_match >= {exp['min_service_match_score']}, got {score_res['service_match_score']}"
            )

        if "feasibility_score" in exp:
            assert score_res["feasibility_score"] == exp["feasibility_score"], (
                f"[{post_id}] Expected feasibility_score={exp['feasibility_score']}, got {score_res['feasibility_score']}"
            )

        if "expected_factor_substring" in exp:
            factors_str = " ".join(score_res["explanation"]["factors"]).lower()
            assert exp["expected_factor_substring"].lower() in factors_str, (
                f"[{post_id}] Expected '{exp['expected_factor_substring']}' in explanation factors, got {score_res['explanation']['factors']}"
            )


@pytest.mark.asyncio
async def test_get_scoring_rules_endpoint(sample_user):
    """Verifies that the /pipeline/scoring-rules router endpoint returns active specification."""
    from app.routers.pipeline import get_scoring_rules
    rules = await get_scoring_rules(current_user=sample_user)
    assert rules["rule_version"] == "1.0.0"
    assert "scoring_weights" in rules
    assert "thresholds" in rules
    assert "reason_codes" in rules
    assert rules["thresholds"]["direct_buying_intent_hard_gate"] == 8

