import re
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple
from app.models.service import UserServiceProfile, UserKeywordRule

# Strong signals of active client hiring intent
BUYING_INTENT_PATTERNS = [
    (r"\b(?:hiring|looking to hire|seeking|need to hire)\b", 10, "Explicit hiring language"),
    (r"\b(?:looking for (?:a |someone to |an? )?(?:developer|freelancer|consultant|specialist|expert|engineer|programmer|contractor))\b", 10, "Seeking dedicated professional"),
    (r"\b(?:willing to pay|paid gig|paid job|paid work|can pay|compensation)\b", 8, "Explicit confirmation of payment"),
    (r"\b(?:budget|rate|hourly rate|flat fee|fixed price)\s*[:\$]?\s*\$?\d+", 8, "Concrete budget or compensation figure stated"),
    (r"\b(?:need help (?:automating|building|fixing|implementing|creating|setting up))\b", 7, "Direct implementation assistance request"),
    (r"\b(?:can anyone (?:build|develop|automate|fix|recommend a dev))\b", 6, "Request for service builder"),
    (r"\b(?:dm me|send (?:a )?dm|send me your portfolio|send your github|pm me)\b", 5, "Direct invitation for outreach")
]

# Signals indicating non-leads (self-promotion, free advice seekers, homework)
DISQUALIFYING_PATTERNS = [
    (r"^\[for hire\]|\bfor hire\b", "Self-promotional contractor advertisement"),
    (r"\b(?:homework|assignment|classmate|professor|college class)\b", "Academic/homework request"),
    (r"\b(?:free help|for free|zero budget|no budget|cannot pay|equity only|unpaid)\b", "Unpaid or free-help solicitation"),
    (r"\b(?:check out my project|feedback on my saas|i made this)\b", "Self-promotional showcase without hiring intent")
]

# Payment evidence patterns
BUDGET_PATTERNS = [
    r"\$\s*\d+(?:,\d+)?(?:\s*-\s*\$?\s*\d+(?:,\d+)?)?",
    r"\b\d+\s*(?:usd|eur|gbp)\b",
    r"\b(?:budget|rate)\s*[:=]\s*\$?\d+",
    r"\b(?:\$\d+/hr|\$\d+\s*per hour|\d+\$/hour)\b"
]


class LeadScoringEngine:
    """
    Evaluates discovered posts against user service profiles and keyword rules.
    Calculates explainable multi-signal scores (0 - 100) and priority bands.
    """

    @classmethod
    def evaluate_pre_filter(
        cls,
        title: str,
        body: str,
        keyword_rule: Optional[UserKeywordRule] = None
    ) -> Tuple[bool, Optional[str]]:
        """
        Fast heuristic filter. Returns (is_eligible, disqualification_reason).
        """
        full_text = f"{title} {body}".lower()

        # 1. Check disqualifying patterns
        for pattern, reason in DISQUALIFYING_PATTERNS:
            if re.search(pattern, full_text):
                return False, reason

        # 2. Check negative keywords if configured
        if keyword_rule and keyword_rule.negative_keywords:
            for neg_kw in keyword_rule.negative_keywords:
                neg_kw = neg_kw.strip().lower()
                if neg_kw and neg_kw in full_text:
                    return False, f"Matched negative keyword: '{neg_kw}'"

        # 3. Check required keywords if configured
        if keyword_rule and keyword_rule.required_keywords:
            for req_kw in keyword_rule.required_keywords:
                req_kw = req_kw.strip().lower()
                if req_kw and req_kw not in full_text:
                    return False, f"Missing required keyword: '{req_kw}'"

        return True, None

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
        full_text = f"{title} \n {body}".lower()
        evidence_quotes = []
        uncertainties = []

        # 1. Buying Intent Score (Max 30)
        buying_intent_score = 0
        for pattern, points, desc in BUYING_INTENT_PATTERNS:
            match = re.search(pattern, full_text)
            if match:
                matched_snippet = match.group(0)
                buying_intent_score += points
                evidence_quotes.append(f"Intent signal: '{matched_snippet}' ({desc})")
        buying_intent_score = min(30, max(0, buying_intent_score))
        if buying_intent_score < 10:
            uncertainties.append("Buying intent is ambiguous; may be exploring options or seeking general advice.")

        # 2. Service Match Score (Max 25)
        service_match_score = 0
        matched_service_terms = []
        if service:
            # Check service name & category
            if service.service_name.lower() in full_text or service.category.lower() in full_text:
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
                if re.search(rf"\b{re.escape(tech.lower())}\b", full_text):
                    service_match_score += 3
                    matched_service_terms.append(tech)

            # Check problems solved
            for prob in (service.problems_solved or []):
                # match overlapping words
                prob_words = [w.lower() for w in prob.split() if len(w) > 4]
                if any(w in full_text for w in prob_words):
                    service_match_score += 2

            # Deduplicate matched terms and add to evidence
            matched_service_terms = list(set(matched_service_terms))
            if matched_service_terms:
                evidence_quotes.append(f"Matched service capabilities: {', '.join(matched_service_terms[:5])}")
            else:
                uncertainties.append("No explicit service or tech keywords matched; general relevance only.")
        else:
            # Fallback when scoring independently
            service_match_score = 15
        service_match_score = min(25, max(0, service_match_score))

        # 3. Recency Score (Max 15)
        # 0-2 hours: 15 pts, 2-6 hours: 12 pts, 6-12 hours: 9 pts, 12-24 hours: 6 pts, >24 hours: 3 pts
        now = datetime.now(timezone.utc)
        created_dt = post_created_at if post_created_at.tzinfo else post_created_at.replace(tzinfo=timezone.utc)
        age_hours = max(0.0, (now - created_dt).total_seconds() / 3600.0)
        if age_hours <= 2.0:
            recency_score = 15
            evidence_quotes.append(f"Posted very recently ({age_hours * 60:.0f} minutes ago) — prime window for outreach")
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
        if has_technical_terms:
            specificity_score += 3

        specificity_score = min(10, max(0, specificity_score))
        if specificity_score < 4:
            uncertainties.append("Description is brief or vague; will require exploratory discovery questions.")

        # 5. Payment Evidence (Max 10)
        payment_evidence_score = 0
        found_budgets = []
        for b_pat in BUDGET_PATTERNS:
            matches = re.findall(b_pat, full_text)
            if matches:
                found_budgets.extend(matches)

        if found_budgets:
            payment_evidence_score = 10
            evidence_quotes.append(f"Stated budget/payment evidence found: '{found_budgets[0]}'")
        elif re.search(r"\b(?:paid|pay|compensation|invoice|paypal|stripe|hourly)\b", full_text):
            payment_evidence_score = 6
            evidence_quotes.append("Mentions paid engagement or payment mechanism")
        else:
            payment_evidence_score = 2
            uncertainties.append("No explicit budget stated; fee expectations will need to be qualified during initial contact.")

        # 6. Feasibility & User Capability Fit (Max 10)
        feasibility_score = 8  # Standard freelance scope baseline
        if service and service.excluded_work:
            for excl in service.excluded_work:
                if excl.lower() in full_text:
                    feasibility_score = 2
                    uncertainties.append(f"Post mentions work user prefers to exclude: '{excl}'")
                    break

        # 7. TypeSafe AI Jev Decision Calibration (if available)
        jev_meta = {}
        if jev_decision and "results" in jev_decision:
            jev_res = jev_decision["results"]
            is_hiring = jev_res.get("is_hiring_client", {})
            h_prob = is_hiring.get("probability", 0.5)
            h_conf = is_hiring.get("confidence", 0.8)
            urgency_data = jev_res.get("urgency", {})
            urgency_val = urgency_data.get("value", "standard")

            if is_hiring.get("value") is True and h_prob >= 0.70:
                # Calibrate buying intent score with Jev's non-autoregressive decision model
                buying_intent_score = max(buying_intent_score, min(30, int(h_prob * 30)))
                evidence_quotes.append(f"TypeSafe Jev: {int(h_prob * 100)}% validated hiring probability (Confidence: {h_conf})")

            if urgency_val == "immediate":
                evidence_quotes.append("TypeSafe Jev: Immediate timeline / high client urgency detected")

            jev_meta = {
                "model": jev_decision.get("model", "jev-latest"),
                "is_hiring_client": is_hiring.get("value"),
                "hiring_probability": h_prob,
                "confidence": h_conf,
                "urgency": urgency_val,
                "subreddit_suitability": jev_res.get("subreddit_suitability", {}).get("value"),
                "latency_ms": jev_decision.get("latency_ms", 120),
                "is_live": jev_decision.get("is_live", False)
            }

        # Calculate Total
        total_score = (
            buying_intent_score +
            service_match_score +
            recency_score +
            specificity_score +
            payment_evidence_score +
            feasibility_score
        )
        total_score = min(100, max(0, total_score))

        # Priority Band
        if total_score >= 70:
            priority = "high"
        elif total_score >= 50:
            priority = "medium"
        else:
            priority = "low"

        score_explanation = {
            "total_score": total_score,
            "priority": priority,
            "breakdown": {
                "buying_intent": {"score": buying_intent_score, "max": 30},
                "service_match": {"score": service_match_score, "max": 25},
                "recency": {"score": recency_score, "max": 15},
                "problem_specificity": {"score": specificity_score, "max": 10},
                "payment_evidence": {"score": payment_evidence_score, "max": 10},
                "feasibility": {"score": feasibility_score, "max": 10}
            },
            "evidence_quotes": evidence_quotes,
            "uncertainties": uncertainties,
            "matched_terms": matched_service_terms,
            "age_hours": round(age_hours, 1),
            "jev_decision": jev_meta
        }

        return {
            "total_score": total_score,
            "priority": priority,
            "buying_intent_score": buying_intent_score,
            "service_match_score": service_match_score,
            "recency_score": recency_score,
            "specificity_score": specificity_score,
            "payment_evidence_score": payment_evidence_score,
            "feasibility_score": feasibility_score,
            "score_explanation": score_explanation
        }
