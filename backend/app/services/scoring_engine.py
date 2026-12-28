import re
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple
from app.models.service import UserServiceProfile, UserKeywordRule

from app.services.rules_loader import (
    get_buying_intent_patterns,
    get_disqualifying_patterns,
    get_emerging_opportunity_patterns,
    get_commercial_context_patterns,
    get_positive_payment_patterns,
    get_negative_payment_patterns,
    get_deadline_patterns,
    get_domain_capability_stems,
    get_personalization_modifiers,
    get_thresholds,
    get_scoring_weights,
    load_scoring_rules
)
from app.services.lead_intelligence_engine import LeadIntelligenceEngine

# Load shared versioned scoring rules from shared/scoring_rules.json
BUYING_INTENT_PATTERNS = get_buying_intent_patterns()
DISQUALIFYING_PATTERNS = get_disqualifying_patterns()
EMERGING_OPPORTUNITY_PATTERNS = get_emerging_opportunity_patterns()
COMMERCIAL_CONTEXT_PATTERNS = get_commercial_context_patterns()
POSITIVE_PAYMENT_PATTERNS = get_positive_payment_patterns()
NEGATIVE_PAYMENT_PATTERNS = get_negative_payment_patterns()
DEADLINE_PATTERNS = get_deadline_patterns()
DOMAIN_CAPABILITY_STEMS = get_domain_capability_stems()
BUDGET_PATTERNS = POSITIVE_PAYMENT_PATTERNS
SCORING_WEIGHTS = get_scoring_weights()
THRESHOLDS = get_thresholds()
PERSONALIZATION_MODIFIERS = get_personalization_modifiers()


# Project, Engagement, and Remote Preferences patterns (Phase 3 Opportunity Profile)
PROJECT_TYPE_PATTERNS = {
    "mvp": r"\b(?:mvp|minimum viable product|prototype|proof of concept|v1 launch)\b",
    "automation_script": r"\b(?:automation|script|scraped?|scraping|sync|crawler|bot|cron)\b",
    "api_integration": r"\b(?:api|webhook|integrate|integration|endpoints?|rest api|graphql)\b",
    "bug_fix": r"\b(?:bug|fix|issue|broken|debug|patch|error|crashing)\b",
    "fullstack_app": r"\b(?:full[- ]?stack|web app|saas application|frontend and backend|dashboard)\b",
    "wordpress": r"\b(?:wordpress|elementor|woocommerce|wp-admin|wp plugin)\b",
    "crypto": r"\b(?:crypto|web3|blockchain|solana|ethereum|nft|token|smart contract)\b",
    "mobile_native": r"\b(?:ios app|android app|swift|kotlin|react native|flutter)\b",
    "seo_marketing": r"\b(?:seo|content writing|copywriting|backlinks|marketing campaign)\b"
}

ENGAGEMENT_TYPE_PATTERNS = {
    "fixed_price": r"\b(?:fixed[- ]?price|flat fee|milestone|per project|\$\s*\d+\s*(?:total|flat|fixed))\b",
    "hourly_contract": r"\b(?:hourly|\/hr|\/hour|per hour|rate per hour)\b",
    "monthly_retainer": r"\b(?:monthly retainer|monthly basis|ongoing retainer|per month|\/mo)\b"
}

ONSITE_PATTERNS = r"\b(?:on[- ]?site|in[- ]?person|hybrid role|must be (?:located|local) in|local to|relocate|in office)\b"
REMOTE_PATTERNS = r"\b(?:remote|anywhere|work from home|wfh|worldwide|distributed|timezone friendly)\b"


class LeadScoringEngine:
    """
    Evaluates discovered posts against user service profiles and keyword rules.
    Calculates explainable multi-signal scores (0 - 100), opportunity classes (Direct vs Emerging),
    and evidence statuses for positive, negative, and unknown information.
    """

    @classmethod
    def evaluate_pre_filter_with_code(
        cls,
        title: str,
        body: str,
        keyword_rule: Optional[UserKeywordRule] = None,
        subreddit: Optional[str] = None,
        flair: Optional[str] = None
    ) -> Tuple[bool, Optional[str], Optional[str]]:
        """
        Fast heuristic filter returning (is_eligible, disqualification_reason, reason_code).
        Distinguishes explicit hiring, emerging business problem signals, and non-leads.
        """
        # 0. Check post flair if available
        if flair:
            clean_flair = flair.lower()
            if re.search(r"(?:showcase|discussion|feedback|opinion|question|article|blog|guide|tutorial|meme|rant|for\s*hire|offer)", clean_flair):
                return False, f"Disqualified post flair: '{flair}'", "flair_disqualified"

        clean_title = (title or "").strip()
        clean_body = (body or "").strip()
        if not clean_title and not clean_body:
            return False, "Empty or malformed post content", "empty_content"

        full_text = f"{clean_title}\n{clean_body}".lower()
        has_explicit_hiring = bool(re.search(r"^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b", clean_title, re.I)) or bool(re.search(r"\b(?:looking to hire|need to hire|actively hiring|paying \$?\d+|paid gig|bounty)\b", clean_title, re.I))

        # 1. Check disqualifying patterns
        for item in DISQUALIFYING_PATTERNS:
            pattern, reason = item[0], item[1]
            code = item[2] if len(item) > 2 else "heuristic_disqualified"
            if re.search(pattern, full_text):
                if has_explicit_hiring:
                    is_always_disqualified = code in (
                        "full_time_employment",
                        "homework_or_academic",
                        "unpaid_or_free_work",
                        "unrelated_freelance_niche",
                        "non_technical"
                    )
                    is_contractor_ad = bool(re.search(r"\b(?:\[for hire\]|for hire|hire me|offering my services|available for hire|open to work|my portfolio)\b", full_text, re.I))
                    if not is_always_disqualified and not is_contractor_ad:
                        if code in ("self_promotion", "discussion_without_clear_opportunity"):
                            continue
                return False, reason, code

        # 2. Non-hiring subreddit gate (Re-evaluated for Phase 2)
        # In discussion-heavy subreddits, permit either explicit hiring intent OR strong emerging business problem signals
        if subreddit:
            sub_clean = subreddit.lower().replace("r/", "").strip()
            discussion_subreddits = ["saas", "chatgptcoding", "webdev", "reactjs", "entrepreneur", "technology", "programming"]
            if sub_clean in discussion_subreddits:
                has_hiring_tag = bool(re.search(r"^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b", title, re.IGNORECASE))
                has_direct_hiring = bool(re.search(r"\b(?:we are hiring|i am hiring|looking to hire|need to hire|actively hiring|paying \$?\d+|bounty|paid gig)\b", full_text, re.IGNORECASE))
                has_emerging_problem = any(bool(re.search(pat, full_text)) for pat, _, _ in EMERGING_OPPORTUNITY_PATTERNS)
                if not has_hiring_tag and not has_direct_hiring and not has_emerging_problem:
                    return False, f"Subreddit r/{sub_clean} is a discussion forum; post lacks hiring intent or business problem signals", "discussion_without_clear_opportunity"

        # 3. Check negative keywords if configured
        if keyword_rule and keyword_rule.negative_keywords:
            for neg_kw in keyword_rule.negative_keywords:
                neg_kw = neg_kw.strip().lower()
                if neg_kw and neg_kw in full_text:
                    return False, f"Matched negative keyword: '{neg_kw}'", "negative_keyword_matched"

        # 4. Check required keywords if configured
        if keyword_rule and keyword_rule.required_keywords:
            for req_kw in keyword_rule.required_keywords:
                req_kw = req_kw.strip().lower()
                if req_kw and req_kw not in full_text:
                    return False, f"Missing required keyword: '{req_kw}'", "missing_required_keyword"

        return True, None, None

    @classmethod
    def evaluate_pre_filter(
        cls,
        title: str,
        body: str,
        keyword_rule: Optional[UserKeywordRule] = None,
        subreddit: Optional[str] = None,
        flair: Optional[str] = None
    ) -> Tuple[bool, Optional[str]]:
        """
        Fast heuristic filter. Returns (is_eligible, disqualification_reason).
        """
        eligible, reason, _ = cls.evaluate_pre_filter_with_code(
            title=title,
            body=body,
            keyword_rule=keyword_rule,
            subreddit=subreddit,
            flair=flair
        )
        return eligible, reason


    @classmethod
    async def evaluate_with_jev(
        cls,
        title: str,
        body: str,
        subreddit: str,
        author: Optional[str] = None,
        keyword_rule: Optional[UserKeywordRule] = None,
        jev_client: Optional[Any] = None
    ) -> Tuple[bool, Optional[str], Optional[Dict[str, Any]]]:
        """
        Evaluates post and subreddit through TypeSafe AI Jev System One decision model.
        Returns: (is_eligible, disqualification_reason, jev_decision)
        """
        # Step 1: Inexpensive fast heuristic check
        eligible, reason = cls.evaluate_pre_filter(title, body, keyword_rule)
        if not eligible:
            return False, reason, None

        # Step 2: Query Jev decision model
        from app.services.ai.typesafe_jev import typesafe_jev
        client = jev_client or typesafe_jev
        jev_decision = await client.decide_post_intent(title, body, subreddit, author)

        results = jev_decision.get("results", {})
        is_disqualified = results.get("is_disqualified", {})
        if is_disqualified.get("value") is True or is_disqualified.get("probability", 0) > 0.65:
            disqual_reason = is_disqualified.get("reason") or "Filtered by TypeSafe Jev (classified as disqualified noise or ad)"
            return False, disqual_reason, jev_decision

        is_hiring = results.get("is_hiring_client", {})
        if is_hiring.get("value") is False and is_hiring.get("probability", 1.0) < 0.35:
            return False, "Filtered by TypeSafe Jev (low commercial hiring intent probability)", jev_decision

        sub_fit = results.get("subreddit_suitability", {})
        if sub_fit.get("value") == "spam_or_noise":
            return False, "Filtered by TypeSafe Jev (subreddit context flagged as spam/noise)", jev_decision

        return True, None, jev_decision

    @classmethod
    def score_post(
        cls,
        title: str,
        body: str,
        subreddit: str,
        post_created_at: datetime,
        service: Optional[UserServiceProfile],
        keyword_rule: Optional[UserKeywordRule] = None,
        jev_decision: Optional[Dict[str, Any]] = None
    ) -> Dict[str, Any]:
        """
        Calculates a transparent score (0-100) across 6 weighted dimensions.
        """
        full_text = f"{title or ''} \n {body or ''}".lower()
        evidence_quotes = []
        uncertainties = []
        evidence_dimensions: Dict[str, List[str]] = {
            "positive": [],
            "negative": [],
            "unknown": []
        }

        # 1. Dual Opportunity Class Analysis (Direct Class A vs Emerging Class B)
        direct_intent_score = 0
        direct_intent_quotes = []
        for pattern, points, desc in BUYING_INTENT_PATTERNS:
            match = re.search(pattern, full_text)
            if match:
                matched_snippet = match.group(0)
                direct_intent_score += points
                direct_intent_quotes.append(f"Direct hiring signal: '{matched_snippet}' ({desc})")

        emerging_intent_score = 0
        emerging_intent_quotes = []
        for pattern, points, desc in EMERGING_OPPORTUNITY_PATTERNS:
            match = re.search(pattern, full_text)
            if match:
                matched_snippet = match.group(0)
                emerging_intent_score += points
                emerging_intent_quotes.append(f"Emerging problem: '{matched_snippet}' ({desc})")

        has_commercial_context = any(bool(re.search(pat, full_text)) for pat in COMMERCIAL_CONTEXT_PATTERNS)
        if has_commercial_context:
            emerging_intent_score += 4
            evidence_dimensions["positive"].append("Commercial/business operational context identified")

        # Classify Opportunity Class (Section 4.1)
        has_hiring_tag = bool(re.search(r"^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b", title, re.IGNORECASE))
        if direct_intent_score >= 8 or has_hiring_tag:
            opportunity_class = "direct"
            opportunity_rationale = "Direct client hiring opportunity with explicit contract signals (Class A)"
            buying_intent_score = min(30, max(0, direct_intent_score))
            evidence_quotes.extend(direct_intent_quotes)
            evidence_dimensions["positive"].extend(direct_intent_quotes)
        elif emerging_intent_score >= 6 or (has_commercial_context and emerging_intent_score >= 4):
            opportunity_class = "emerging"
            opportunity_rationale = "Business process bottleneck or workflow automation hypothesis (Class B)"
            buying_intent_score = min(25, max(8, emerging_intent_score + direct_intent_score))
            evidence_quotes.extend(emerging_intent_quotes)
            evidence_dimensions["positive"].extend(emerging_intent_quotes)
            evidence_dimensions["unknown"].append("Author has not explicitly stated ready-to-hire status (exploratory hypothesis)")
        else:
            opportunity_class = "direct"
            opportunity_rationale = "Potential freelance lead; hiring intent is exploratory or unconfirmed"
            buying_intent_score = min(30, max(0, direct_intent_score))
            if direct_intent_quotes:
                evidence_quotes.extend(direct_intent_quotes)
                evidence_dimensions["positive"].extend(direct_intent_quotes)
            uncertainties.append("Buying intent is ambiguous; may be exploring options or seeking general advice.")
            evidence_dimensions["unknown"].append("Commercial buying intent is ambiguous")

        # 2. Service Match Score (Max 25)
        service_match_score = 0
        matched_service_terms = []
        if service:
            # Check service name & category
            if (service.service_name and service.service_name.lower() in full_text) or (service.category and service.category.lower() in full_text):
                service_match_score += 8
                matched_service_terms.append(service.service_name)

            # Check service keywords
            for kw in (service.keywords or []):
                if kw.lower() in full_text:
                    service_match_score += 4
                    matched_service_terms.append(kw)

            # Check synonyms
            for syn in (service.synonyms or []):
                if syn.lower() in full_text:
                    service_match_score += 3
                    matched_service_terms.append(syn)

            # Check technologies
            for tech in (service.technologies or []):
                clean_t = tech.lower().strip()
                if not clean_t:
                    continue
                tech_pat = (
                    r"\b(?:make\.com|integromat)\b" if clean_t == "make"
                    else r"\b(?:node\.js|nodejs)\b" if clean_t == "node"
                    else r"\b(?:next\.js|nextjs)\b" if clean_t == "next"
                    else rf"\b{re.escape(clean_t)}\b"
                )
                if re.search(tech_pat, full_text):
                    service_match_score += 3
                    matched_service_terms.append(clean_t)

            # Check problems solved
            for prob in (service.problems_solved or []):
                prob_words = [w.lower() for w in prob.split() if len(w) > 4]
                if any(w in full_text for w in prob_words):
                    service_match_score += 2

            # Check preferred project types
            if service.preferred_project_types:
                for pt in service.preferred_project_types:
                    clean_pt = pt.lower().strip()
                    pat = PROJECT_TYPE_PATTERNS.get(clean_pt, rf"\b{re.escape(clean_pt)}\b")
                    if re.search(pat, full_text):
                        service_match_score += 3
                        matched_service_terms.append(f"preferred:{clean_pt}")
                        evidence_quotes.append(f"Matches preferred project type: {clean_pt}")
                        evidence_dimensions["positive"].append(f"Matches preferred project type: {clean_pt}")
                        break

            # Deduplicate matched terms and add to evidence
            matched_service_terms = list(set(matched_service_terms))
            if matched_service_terms:
                evidence_quotes.append(f"Matched service capabilities: {', '.join(matched_service_terms[:5])}")
                evidence_dimensions["positive"].append(f"Matched capabilities: {', '.join(matched_service_terms[:5])}")
            else:
                uncertainties.append("No explicit service or tech keywords matched; general relevance only.")
                evidence_dimensions["unknown"].append("No direct service capability keywords matched")
        else:
            service_match_score = 15
        service_match_score = min(25, max(0, service_match_score))

        # 3. Recency Score (Max 15)
        now = datetime.now(timezone.utc)
        created_dt = post_created_at if getattr(post_created_at, "tzinfo", None) else post_created_at.replace(tzinfo=timezone.utc) if hasattr(post_created_at, "replace") else post_created_at
        age_hours = max(0.0, (now - created_dt).total_seconds() / 3600.0)
        if age_hours <= 2.0:
            recency_score = 15
            evidence_quotes.append(f"Posted very recently ({age_hours * 60:.0f} minutes ago) — prime window for outreach")
            evidence_dimensions["positive"].append(f"Very recent ({age_hours * 60:.0f}m ago)")
        elif age_hours <= 6.0:
            recency_score = 12
        elif age_hours <= 12.0:
            recency_score = 9
        elif age_hours <= 24.0:
            recency_score = 6
        elif age_hours <= 48.0:
            recency_score = 4
            uncertainties.append("Post is over 24 hours old; competition may have already responded.")
        else:
            recency_score = 2
            uncertainties.append(f"Post is {age_hours:.0f} hours old; opportunity may be stale.")

        # 4. Problem Specificity (Max 10)
        specificity_score = 0
        word_count = len(body.split())
        has_bullets = bool(re.search(r"^\s*[-*•\d]\.?\s+", body, re.MULTILINE))
        has_technical_terms = bool(re.search(r"\b(?:api|database|postgres|docker|webhook|sql|react|python|script|n8n|zapier|crm|figma)\b", full_text))

        if word_count > 60:
            specificity_score += 4
        if has_bullets:
            specificity_score += 3
            evidence_quotes.append("Client provided structured, itemized requirements or numbered deliverables")
            evidence_dimensions["positive"].append("Structured requirements or bullet deliverables")
        if has_technical_terms:
            specificity_score += 3

        specificity_score = min(10, max(0, specificity_score))
        if specificity_score < 4:
            uncertainties.append("Description is brief or vague; will require exploratory discovery questions.")
            evidence_dimensions["unknown"].append("Brief scope; requirements need exploratory clarification")

        # 5. Payment Evidence & Budget Status (Section 4.3: Distinguishing unknown from negative)
        has_negative_payment = any(bool(re.search(neg_pat, full_text)) for neg_pat in NEGATIVE_PAYMENT_PATTERNS)
        found_budgets = []
        for b_pat in BUDGET_PATTERNS:
            matches = re.findall(b_pat, full_text)
            if matches:
                found_budgets.extend(matches)

        if has_negative_payment:
            budget_status = "unpaid"
            payment_evidence_score = 0
            evidence_dimensions["negative"].append("Explicit request for unpaid / volunteer / equity-only work")
            uncertainties.append("Explicit request for unpaid / volunteer / equity-only engagement")
        elif found_budgets:
            budget_status = "explicit"
            payment_evidence_score = 10
            evidence_quotes.append(f"Stated budget/payment evidence found: '{found_budgets[0]}'")
            evidence_dimensions["positive"].append(f"Explicit monetary budget stated: '{found_budgets[0]}'")
        elif re.search(r"\b(?:paid|pay|compensation|invoice|paypal|stripe|hourly)\b", full_text):
            budget_status = "explicit"
            payment_evidence_score = 6
            evidence_quotes.append("Mentions paid engagement or payment mechanism")
            evidence_dimensions["positive"].append("Mentions paid engagement or payment mechanism")
        else:
            # Unknown evidence: neutral baseline, not penalized to zero
            budget_status = "unstated"
            payment_evidence_score = 4
            evidence_dimensions["unknown"].append("Budget unstated: fee expectations to be qualified during initial discovery")

        # Check preferred engagement types
        if service and service.preferred_engagement_types:
            for eng in service.preferred_engagement_types:
                clean_eng = eng.lower().strip()
                eng_pat = ENGAGEMENT_TYPE_PATTERNS.get(clean_eng, rf"\b{re.escape(clean_eng)}\b")
                if re.search(eng_pat, full_text):
                    payment_evidence_score = min(10, payment_evidence_score + 2)
                    evidence_quotes.append(f"Matches preferred engagement: {clean_eng.replace('_', ' ')}")
                    evidence_dimensions["positive"].append(f"Matches preferred engagement: {clean_eng.replace('_', ' ')}")
                    break

        # 6. Deadline Evidence & Status
        has_deadline = any(bool(re.search(d_pat, full_text)) for d_pat in DEADLINE_PATTERNS)
        if has_deadline:
            deadline_status = "explicit"
            evidence_dimensions["positive"].append("Client indicated urgent timeline or explicit deadline")
            evidence_quotes.append("Urgent timeline or explicit deadline indicated")
        else:
            deadline_status = "unstated"
            evidence_dimensions["unknown"].append("Timeline unstated: project schedule to be confirmed")

        # 7. Feasibility & User Capability Fit (Max 10)
        feasibility_score = 8  # Standard freelance scope baseline
        if service and service.excluded_work:
            for excl in service.excluded_work:
                if excl.lower() in full_text:
                    feasibility_score = 2
                    uncertainties.append(f"Post mentions work user prefers to exclude: '{excl}'")
                    evidence_dimensions["negative"].append(f"Mentions excluded work preference: '{excl}'")
                    break

        if service and service.excluded_project_types:
            for excl_pt in service.excluded_project_types:
                clean_excl = excl_pt.lower().strip()
                excl_pat = PROJECT_TYPE_PATTERNS.get(clean_excl, rf"\b{re.escape(clean_excl)}\b")
                if re.search(excl_pat, full_text):
                    feasibility_score = 2
                    uncertainties.append(f"Post matches excluded project type: '{clean_excl}'")
                    evidence_dimensions["negative"].append(f"Matches excluded project type: {clean_excl}")
                    break

        if service and service.remote_preferences:
            pref = service.remote_preferences.lower()
            if pref == "remote_only":
                if re.search(ONSITE_PATTERNS, full_text):
                    feasibility_score = 2
                    uncertainties.append("Post indicates onsite / in-person requirements, but profile prefers remote only")
                    evidence_dimensions["negative"].append("Requires onsite presence (mismatch with remote-only preference)")
                elif re.search(REMOTE_PATTERNS, full_text):
                    evidence_dimensions["positive"].append("Remote work explicitly confirmed")
            elif pref == "us_only":
                if re.search(r"\b(?:eu only|uk only|canada only|asia only|india only|australia only|must be in europe)\b", full_text):
                    feasibility_score = 3
                    uncertainties.append("Post requires non-US residency, but profile prefers US only")
                    evidence_dimensions["negative"].append("Regional mismatch: Non-US requirement (profile is US-only)")

        # 8. TypeSafe AI Jev Decision Calibration (if available)
        jev_meta = {}
        if jev_decision and "results" in jev_decision:
            jev_res = jev_decision["results"]
            is_hiring = jev_res.get("is_hiring_client", {})
            h_prob = is_hiring.get("probability", 0.5)
            h_conf = is_hiring.get("confidence", 0.8)
            urgency_data = jev_res.get("urgency", {})
            urgency_val = urgency_data.get("value", "standard")
            sub_fit_val = jev_res.get("subreddit_suitability", {}).get("value")

            if is_hiring.get("value") is True and h_prob >= 0.70:
                opportunity_class = "direct"
                opportunity_rationale = "Direct hiring probability validated by TypeSafe Jev (Class A)"
                buying_intent_score = max(buying_intent_score, min(30, int(h_prob * 30)))
                evidence_quotes.append(f"TypeSafe Jev: {int(h_prob * 100)}% validated hiring probability (Confidence: {h_conf})")
                evidence_dimensions["positive"].append(f"TypeSafe Jev: {int(h_prob * 100)}% hiring probability")
            elif sub_fit_val == "business_problem_signal" and opportunity_class != "direct":
                opportunity_class = "emerging"
                opportunity_rationale = "Business problem signal validated by TypeSafe Jev (Class B)"
                evidence_dimensions["positive"].append("TypeSafe Jev: Subreddit context flagged as business problem signal")

            if urgency_val == "immediate":
                deadline_status = "explicit"
                evidence_quotes.append("TypeSafe Jev: Immediate timeline / high client urgency detected")
                evidence_dimensions["positive"].append("TypeSafe Jev: Immediate urgency")

            jev_meta = {
                "model": jev_decision.get("model", "jev-latest"),
                "is_hiring_client": is_hiring.get("value"),
                "hiring_probability": h_prob,
                "confidence": h_conf,
                "urgency": urgency_val,
                "subreddit_suitability": sub_fit_val,
                "latency_ms": jev_decision.get("latency_ms", 120),
                "is_live": jev_decision.get("is_live", False)
            }

        # Opportunity Class Hard Gate:
        # Loosened: Direct requires intent >= 6 (or explicit hiring tag), Emerging requires intent/pain >= 5
        has_hiring_tag = bool(re.search(r"^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b", title, re.IGNORECASE))
        min_intent_req = 6 if opportunity_class == "direct" else 5
        if buying_intent_score < min_intent_req and not has_hiring_tag:
            return {
                "total_score": 0,
                "priority": "low",
                "opportunity_class": opportunity_class,
                "opportunity_rationale": opportunity_rationale,
                "budget_status": budget_status,
                "deadline_status": deadline_status,
                "buying_intent_score": buying_intent_score,
                "service_match_score": service_match_score,
                "recency_score": recency_score,
                "specificity_score": specificity_score,
                "payment_evidence_score": payment_evidence_score,
                "feasibility_score": feasibility_score,
                "score_explanation": {
                    "total_score": 0,
                    "priority": "low",
                    "opportunity_class": opportunity_class,
                    "opportunity_rationale": opportunity_rationale,
                    "budget_status": budget_status,
                    "deadline_status": deadline_status,
                    "factors": [f"Disqualified: No verified commercial hiring intent or business problem signal (score {buying_intent_score} < {min_intent_req})"],
                    "breakdown": {
                        "buying_intent": {"score": buying_intent_score, "max": 30},
                        "service_match": {"score": service_match_score, "max": 25},
                        "recency": {"score": recency_score, "max": 15},
                        "problem_specificity": {"score": specificity_score, "max": 10},
                        "payment_evidence": {"score": payment_evidence_score, "max": 10},
                        "feasibility": {"score": feasibility_score, "max": 10}
                    },
                    "evidence_dimensions": evidence_dimensions,
                    "evidence_quotes": [],
                    "uncertainties": [f"Disqualified: No verified commercial hiring intent or business problem signal (score {buying_intent_score} < {min_intent_req})"],
                    "matched_terms": matched_service_terms,
                    "age_hours": round(age_hours, 1),
                    "jev_decision": jev_meta
                },
                "explanation": {
                    "total_score": 0,
                    "priority": "low",
                    "opportunity_class": opportunity_class,
                    "opportunity_rationale": opportunity_rationale,
                    "budget_status": budget_status,
                    "deadline_status": deadline_status,
                    "factors": [f"Disqualified: No verified commercial hiring intent or business problem signal (score {buying_intent_score} < {min_intent_req})"],
                    "evidence_dimensions": evidence_dimensions,
                    "evidence_quotes": [],
                    "uncertainties": [f"Disqualified: No verified commercial hiring intent or business problem signal (score {buying_intent_score} < {min_intent_req})"]
                }
            }

        # Calculate Total Score
        total_score = (
            buying_intent_score +
            service_match_score +
            recency_score +
            specificity_score +
            payment_evidence_score +
            feasibility_score
        )
        total_score = min(100, max(0, total_score))

        # Cap total score if post does not sufficiently align with the specified service
        if service is not None and service_match_score < 6:
            total_score = min(30, total_score)
            uncertainties.append("Insufficient alignment with user's specific services (capped at 30)")
            evidence_dimensions["unknown"].append("Low service alignment")

        # Priority Band
        if total_score >= 70:
            priority = "high"
        elif total_score >= 50:
            priority = "medium"
        else:
            priority = "low"

        factors = list(evidence_quotes) + list(evidence_dimensions.get("negative", [])) + list(uncertainties)

        # Synthesize strategic client approach and lead intelligence (Phase 7)
        approach_data = LeadIntelligenceEngine.synthesize_client_approach(
            title=title,
            body=body,
            opportunity_class=opportunity_class,
            budget_status=budget_status,
            deadline_status=deadline_status,
            total_score=total_score,
            service=service,
            evidence_quotes=evidence_quotes
        )

        score_explanation = {
            "total_score": total_score,
            "priority": priority,
            "opportunity_class": opportunity_class,
            "opportunity_rationale": opportunity_rationale,
            "budget_status": budget_status,
            "deadline_status": deadline_status,
            "factors": factors,
            "breakdown": {
                "buying_intent": {"score": buying_intent_score, "max": 30},
                "service_match": {"score": service_match_score, "max": 25},
                "recency": {"score": recency_score, "max": 15},
                "problem_specificity": {"score": specificity_score, "max": 10},
                "payment_evidence": {"score": payment_evidence_score, "max": 10},
                "feasibility": {"score": feasibility_score, "max": 10}
            },
            "evidence_dimensions": evidence_dimensions,
            "evidence_quotes": evidence_quotes,
            "uncertainties": uncertainties,
            "matched_terms": matched_service_terms,
            "age_hours": round(age_hours, 1),
            "jev_decision": jev_meta,
            "client_approach": approach_data,
            "extracted_problem": approach_data["extracted_problem"],
            "potential_solution": approach_data["potential_solution"],
            "technologies_involved": approach_data["technologies_involved"],
            "approach_pitch_type": approach_data["pitch_type"]
        }

        return {
            "total_score": total_score,
            "priority": priority,
            "opportunity_class": opportunity_class,
            "opportunity_rationale": opportunity_rationale,
            "budget_status": budget_status,
            "deadline_status": deadline_status,
            "buying_intent_score": buying_intent_score,
            "service_match_score": service_match_score,
            "recency_score": recency_score,
            "specificity_score": specificity_score,
            "payment_evidence_score": payment_evidence_score,
            "feasibility_score": feasibility_score,
            "client_approach": approach_data,
            "extracted_problem": approach_data["extracted_problem"],
            "potential_solution": approach_data["potential_solution"],
            "technologies_involved": approach_data["technologies_involved"],
            "approach_pitch_type": approach_data["pitch_type"],
            "score_explanation": score_explanation,
            "explanation": score_explanation
        }

