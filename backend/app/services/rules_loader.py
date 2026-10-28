import json
import logging
from pathlib import Path
from typing import Dict, Any, List, Tuple, Optional

logger = logging.getLogger(__name__)

# Search paths for shared/scoring_rules.json
CANDIDATE_PATHS = [
    Path(__file__).resolve().parent.parent.parent.parent / "shared" / "scoring_rules.json",
    Path.cwd() / "shared" / "scoring_rules.json",
    Path("/home/srujan/Documents/GitHub/Reddit-Leads-Finder/shared/scoring_rules.json")
]

_CACHED_RULES: Optional[Dict[str, Any]] = None


def load_scoring_rules(force_reload: bool = False) -> Dict[str, Any]:
    """
    Loads and validates the shared scoring specification from shared/scoring_rules.json.
    Raises ValueError on invalid schema or missing required sections.
    """
    global _CACHED_RULES
    if _CACHED_RULES is not None and not force_reload:
        return _CACHED_RULES

    rules_path: Optional[Path] = None
    for p in CANDIDATE_PATHS:
        if p.exists() and p.is_file():
            rules_path = p
            break

    if not rules_path:
        raise FileNotFoundError(
            f"Could not locate shared/scoring_rules.json in candidate paths: {[str(p) for p in CANDIDATE_PATHS]}"
        )

    try:
        with open(rules_path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except Exception as e:
        logger.error(f"Failed to read scoring rules from {rules_path}: {e}")
        raise ValueError(f"Failed to read {rules_path}: {e}")

    # Validate specification schema
    validate_scoring_rules_schema(data)

    _CACHED_RULES = data
    logger.info(f"Loaded scoring specification version {data.get('rule_version')} from {rules_path}")
    return _CACHED_RULES


def validate_scoring_rules_schema(data: Dict[str, Any]) -> None:
    """
    Validates required fields, version constraints, and scoring weight sums.
    """
    if not isinstance(data, dict):
        raise ValueError("Scoring rules specification must be a JSON object.")

    version = data.get("rule_version")
    if not version or not isinstance(version, str):
        raise ValueError("Missing or invalid 'rule_version' in scoring rules.")

    if not version.startswith("1."):
        raise ValueError(f"Unsupported scoring rules version: {version}. Expected 1.x.x.")

    weights = data.get("scoring_weights")
    if not isinstance(weights, dict):
        raise ValueError("Missing 'scoring_weights' object in scoring rules.")

    expected_weights = ["buying_intent", "service_match", "recency", "specificity", "payment_evidence", "feasibility"]
    for w in expected_weights:
        if w not in weights or not isinstance(weights[w], (int, float)):
            raise ValueError(f"Missing or invalid weight for '{w}' in scoring_weights.")

    total_weight = sum(weights.values())
    if abs(total_weight - 1.0) > 0.001:
        raise ValueError(f"Scoring weights must sum to 1.0 (got {total_weight}).")

    # Validate pre_filter section
    pre_filter = data.get("pre_filter")
    if not isinstance(pre_filter, dict) or "disqualifying_patterns" not in pre_filter:
        raise ValueError("Missing 'pre_filter.disqualifying_patterns' array in scoring rules.")

    # Validate thresholds
    thresholds = data.get("thresholds")
    if not isinstance(thresholds, dict) or "direct_buying_intent_hard_gate" not in thresholds:
        raise ValueError("Missing 'thresholds' object in scoring rules.")


def get_disqualifying_patterns() -> List[Tuple[str, str, str]]:
    """Returns list of (pattern, reason, reason_code) tuples."""
    rules = load_scoring_rules()
    patterns = rules["pre_filter"]["disqualifying_patterns"]
    return [(p["pattern"], p["reason"], p["reason_code"]) for p in patterns]


def get_buying_intent_patterns() -> List[Tuple[str, int, str]]:
    """Returns list of (pattern, weight, reason) tuples."""
    rules = load_scoring_rules()
    patterns = rules["buying_intent"]["patterns"]
    return [(p["pattern"], p["weight"], p["reason"]) for p in patterns]


def get_emerging_opportunity_patterns() -> List[Tuple[str, int, str]]:
    """Returns list of (pattern, weight, reason) tuples for Class B emerging opportunities."""
    rules = load_scoring_rules()
    patterns = rules["emerging_opportunities"]["patterns"]
    return [(p["pattern"], p["weight"], p["reason"]) for p in patterns]


def get_commercial_context_patterns() -> List[str]:
    rules = load_scoring_rules()
    return rules["emerging_opportunities"]["commercial_context_patterns"]


def get_positive_payment_patterns() -> List[str]:
    rules = load_scoring_rules()
    return rules["payment_evidence"]["positive_patterns"]


def get_negative_payment_patterns() -> List[str]:
    rules = load_scoring_rules()
    return rules["payment_evidence"]["negative_patterns"]


def get_deadline_patterns() -> List[str]:
    rules = load_scoring_rules()
    return rules["deadline_evidence"]["patterns"]


def get_domain_capability_stems() -> Dict[str, List[str]]:
    rules = load_scoring_rules()
    return rules["domain_capability_stems"]


def get_personalization_modifiers() -> Dict[str, int]:
    rules = load_scoring_rules()
    return rules["personalization_modifiers"]


def get_thresholds() -> Dict[str, Any]:
    rules = load_scoring_rules()
    return rules["thresholds"]


def get_scoring_weights() -> Dict[str, float]:
    rules = load_scoring_rules()
    return rules["scoring_weights"]


def get_reason_codes() -> Dict[str, Any]:
    rules = load_scoring_rules()
    return rules.get("reason_codes", {})


def get_client_approach_taxonomy() -> Dict[str, Any]:
    rules = load_scoring_rules()
    return rules.get("client_approach_taxonomy", {})

