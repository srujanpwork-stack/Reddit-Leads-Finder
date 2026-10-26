import re
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple
from app.models.service import UserServiceProfile, UserKeywordRule

# Strong signals of active client hiring intent
BUYING_INTENT_PATTERNS = [
    (r"^\[(?:hiring|task|paid|bounty|job)\]|\b\[(?:hiring|task|paid|bounty|job)\]\b", 12, "Hiring/Task tag identified"),
    (r"\b(?:we are hiring|i am hiring|currently hiring|looking to hire|need to hire|actively hiring|hiring for|hiring a|hiring an|seeking a|seeking an)\b", 10, "Explicit hiring language"),
    (r"\b(?:looking for (?:a |someone to |an? )?(?:developer|freelancer|consultant|specialist|expert|engineer|programmer|contractor|builder|coder|scripter))\b", 10, "Seeking dedicated professional"),
    (r"\b(?:need someone to (?:build|code|script|automate|scrape|fix|create|develop|integrate|sync|set up|write))\b", 10, "Direct development request"),
    (r"\b(?:looking for a (?:python|react|fullstack|backend|frontend|ai|n8n|zapier|web|software) dev(?:eloper)?)\b", 10, "Seeking specific tech developer"),
    (r"\b(?:(?:i am |we are )?willing to pay (?:upfront|half|\$|well|hourly|fixed|for quality|for someone|rates|for this)|\b(?:paid gig|paid job|paid work)\b|(?:i |we )?can pay (?:via|\$|upfront|hourly|fixed|upon|invoice)|flat fee|fixed price|fixed compensation)\b", 8, "Explicit confirmation of payment"),
    (r"\b(?:bounty|paid task|paying \$?\d+|willing to compensate|fixed compensation)\b", 8, "Bounty or paid task stated"),
    (r"\b(?:budget|rate|hourly rate)\s*[:\$]?\s*\$?\d+", 8, "Concrete budget or compensation figure stated"),
    (r"\b(?:need help (?:automating|building|fixing|implementing|creating|setting up|scraping))\b", 7, "Direct implementation assistance request"),
    (r"\b(?:can anyone (?:build|develop|automate|fix|recommend a dev|code a script))\b", 6, "Request for service builder"),
    (r"\b(?:dm me|send (?:a )?dm|send me your portfolio|send your github|pm me|drop your portfolio|quote me)\b", 5, "Direct invitation for outreach")
]

# Signals indicating non-leads (self-promotion, corporate W-2 recruitment, showcases, homework)
DISQUALIFYING_PATTERNS = [
    # 1. Self-promotional contractor advertisement
    (r"^\[(?:offer|for hire|forhire|selling|service|freelancer|available)\]|\b\[(?:offer|for hire|forhire|selling|service|freelancer|available)\]|\bfor hire\b", "Self-promotional contractor advertisement"),
    (r"\b(?:hire me|open to work|looking for a job|seeking a role|open to opportunities|available for work|available for hire)\b", "Job seeker looking for employment"),
    (r"\b(?:i am a freelancer|i am offering|offering my services|hire us|my portfolio|check out my portfolio|resume)\b", "Self-promotional contractor advertisement"),
    (r"\b(?:i will (?:build|cut|help|do|create|fix|audit|automate)|i'll (?:build|cut|help|do|create|fix|audit|automate)|let me (?:build|help|audit|automate)|hire my|my services include|dm me if you need|offering my services)\b", "Freelancer self-pitch without tag"),

    # 2. Project showcases, OSS releases, portfolio demos (NOT clients hiring)
    (r"^(?:built|i built|we built|i made|we made|i created|we created|introducing|announcing|showcase|show hn|my new)\b", "Self-promotional project showcase"),
    (r"\b(?:check out my project|feedback on my saas|i made this|showcase|built an? (?:open[- ]source|tool|app|workflow|saas|dashboard|bot|script|library)|we built|we launched)\b", "Self-promotional showcase without hiring intent"),
    (r"\b(?:\[(?:showcase|project|discussion|tutorial|guide|open source|oss|free tool)\]|github included|repo in comments|github\.com\/[a-z0-9_.-]+\/[a-z0-9_.-]+)\b", "Open-source project or repository share"),
    (r"\b(?:building in public|build in public|day \d+ of|month \d+ (?:day \d+ )?of|my journey|devlog|progress update|milestone reached)\b", "Building in public devlog or progress update"),

    # 3. Community megathreads & discussions & questions
    (r"\b(?:daily thread|weekly thread|monthly thread|what are you working on|discussion thread|megathread|pinned thread|community spotlight)\b", "Community discussion megathread"),
    (r"\b(?:what'?s the (?:most|best)|how do you (?:handle|deal|solve)|what are your thoughts on|an update from|my story|story of how|ama\b|ask me anything)\b", "Community question, AMA, or personal story"),

    # 4. Job seekers & career advice
    (r"\b(?:i need a job|looking for guidance|what to do next|career advice|how to get hired|can't find a job|job hunt|struggling to find|burnt out|venting|need advice on my career)\b", "Job seeker or career advice inquiry"),

    # 5. Corporate W-2 employment / Recruiter job postings (NOT freelance contracts)
    (r"\b(?:full-time\s+w-?2|w-?2\s+position|w-?2\s+employee|w-?2\s+only|full-time\s+employee|corporate\s+role)\b", "Corporate W-2 employment, not freelance contract"),
    (r"\b(?:salary\s*:\s*\$?\d{2,3}k|\$?\d{2,3}k\s*-\s*\$?\d{2,3}k\s*\/?(?:year|yr|annually)?|\$\d{2,3},\d{3}\s*\/?(?:year|yr|annually))\b", "Corporate salaried employee position"),
    (r"\b(?:benefits\s+package|401\s*k\s+match|health\s+insurance|dental\s+and\s+vision|paid\s+time\s+off|pto\s+days)\b", "Employee benefits description (corporate job)"),
    (r"\b(?:join\s+our\s+team\s+full-time|apply\s+at\s+greenhouse\.io|apply\s+via\s+lever\.co|workdayjobs\.com)\b", "Corporate ATS recruitment posting"),

    # 6. Investment / Fundraising / Capital solicitations
    (r"\b(?:raising (?:pre-seed|seed|round|\$|₹|funding|capital)|seeking (?:investors|angel|funding|capital)|pitch deck|pre-seed|seed round|series [a-c]|equity only|sweat equity)\b", "Investment solicitation or capital raising"),

    # 7. Non-developer / administrative / telemarketing / physical tasks & casual chat
    (r"\b(?:virtual assistant|executive assistant|administrative support|admin assistant|administrative assistant|personal assistant|office assistant|customer support rep|data entry clerk)\b", "Administrative or general office support"),
    (r"\b(?:cold\s+calling|appointment\s+setter|telemarketing|call\s+center|door\s+to\s+door|tour\s+guide|storage\s+host|maths?\s+tutor|mock\s+interview)\b", "Non-technical physical or telemarketing task"),
    (r"\b(?:someone fun to talk|looking for friends|friendship|chatting|lonely|dating|someone to chat)\b", "Casual or social conversation inquiry"),

    # 8. Academic homework & unpaid free help
    (r"\b(?:homework|assignment|classmate|professor|college class)\b", "Academic/homework request"),
    (r"\b(?:free help|for free|zero budget|no budget|cannot pay|equity only|unpaid)\b", "Unpaid or free-help solicitation")
]

# Capability stems for semantic matching against user services
DOMAIN_CAPABILITY_STEMS = {
    "python": ["python", "script", "scripting", "scrape", "scraper", "scraping", "crawler", "playwright", "selenium", "beautifulsoup", "csv", "data export", "cron"],
    "automation": ["automate", "automation", "automated", "workflow", "n8n", "make.com", "zapier", "integromat", "webhook", "crm", "hubspot", "airtable", "sync", "pipeline"],
    "ai": ["ai agent", "ai agents", "llm", "gpt", "claude", "chatbot", "langchain", "crewai", "rag", "openai", "fine-tune"],
    "dev": ["developer", "programmer", "software", "backend", "frontend", "fullstack", "react", "nextjs", "fastapi", "node", "api", "website", "mvp", "bug fix"]
}

# Payment evidence patterns
BUDGET_PATTERNS = [
    r"\$\s*([1-9]\d{1,4})(?:\s*-\s*\$?\s*([1-9]\d{1,4}))?(?!\s*(?:k\s*)?(?:mrr|arr|valuation|revenue|annual\s+revenue))\b",
    r"\b([1-9]\d{1,4})\s*(?:usd|eur|gbp)\b",
    r"\b(?:budget|rate)\s*[:=]\s*\$?\s*([1-9]\d{0,4})",
    r"\b(?:\$[1-9]\d*/hr|\$[1-9]\d*\s*per hour|\d+\$/hour)\b"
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

        # Cap total score if post does not sufficiently align with the specified service
        if service is not None and service_match_score < 6:
            total_score = min(30, total_score)
            uncertainties.append("Insufficient alignment with user's specific services (capped at 30)")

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
