import re
from typing import Dict, Any, List, Optional
from app.models.service import UserServiceProfile

# Technology recognition catalog
KNOWN_TECH_CATALOG = [
    ("Python", r"\bpython(?:3)?\b"),
    ("FastAPI", r"\bfastapi\b"),
    ("Django", r"\bdjango\b"),
    ("Flask", r"\bflask\b"),
    ("TypeScript", r"\btypescript|ts\b"),
    ("JavaScript", r"\bjavascript|js\b"),
    ("React", r"\breact(?:\.js)?\b"),
    ("Next.js", r"\bnext(?:\.js|js)?\b"),
    ("Node.js", r"\bnode(?:\.js|js)?\b"),
    ("Vue.js", r"\bvue(?:\.js)?\b"),
    ("PostgreSQL", r"\bpostgres(?:ql)?\b"),
    ("MySQL", r"\bmysql\b"),
    ("MongoDB", r"\bmongodb|mongo\b"),
    ("Redis", r"\bredis\b"),
    ("Docker", r"\bdocker\b"),
    ("AWS", r"\baws|amazon web services\b"),
    ("GCP", r"\bgcp|google cloud\b"),
    ("OpenAI / LLM", r"\bopenai|chatgpt|gpt[- ]?4|llm|anthropic|claude\b"),
    ("Web Scraping", r"\bscraping|scraper|scraped|beautifulsoup|scrapy|selenium|playwright|puppeteer\b"),
    ("Automation", r"\bzapier|make\.com|integromat|n8n|workflow automation\b"),
    ("Airtable", r"\bairtable\b"),
    ("Stripe", r"\bstripe\b"),
    ("Shopify", r"\bshopify\b"),
    ("WordPress", r"\bwordpress|woocommerce|elementor\b"),
    ("REST API", r"\brest(?:ful)? api|endpoints?|api integration\b"),
    ("GraphQL", r"\bgraphql\b"),
    ("Tailwind CSS", r"\btailwind(?:css)?\b"),
    ("Supabase", r"\bsupabase\b"),
    ("Firebase", r"\bfirebase\b"),
]

# Strategic approach trigger patterns
TROUBLESHOOTING_PATTERNS = re.compile(
    r"\b(?:bug|broken|error|fix|debug|troubleshoot|crash|crashing|failing|urgent fix|broken script|issue with my|not working|syntax error|500 error|exception|failing test)\b",
    re.IGNORECASE
)

RETAINER_PATTERNS = re.compile(
    r"\b(?:monthly|retainer|ongoing|part[- ]?time|weekly maintenance|support contract|daily scraping|continuous monitoring|long[- ]?term|recurring basis|maintenance contract)\b",
    re.IGNORECASE
)

BUILD_MVP_PATTERNS = re.compile(
    r"\b(?:build|develop|create|prototype|mvp|bot|script|app|tool|pipeline|saas|dashboard|extension|plugin|full application|web application)\b",
    re.IGNORECASE
)


class LeadIntelligenceEngine:
    """
    Synthesizes strategic client approach recommendations, tactical pitch framing,
    extracted business problems, and architectural solutions for freelance opportunities.
    """

    @classmethod
    def extract_technologies(cls, text: str, service: Optional[UserServiceProfile] = None) -> List[str]:
        """Extracts recognized technologies from post text or falls back to service profile."""
        detected = []
        lower_text = text.lower() if text else ""
        for name, pattern in KNOWN_TECH_CATALOG:
            if re.search(pattern, lower_text):
                detected.append(name)

        if not detected and service and service.technologies:
            detected = list(service.technologies[:4])

        if not detected:
            detected = ["Modern APIs", "Automated Scripting"]

        return list(dict.fromkeys(detected))

    @classmethod
    def extract_business_problem(cls, title: str, body: str) -> str:
        """Extracts and cleans the primary client business problem statement."""
        clean_title = re.sub(r"^\[(?:hiring|looking for|for hire|job|seeking)\]\s*", "", title or "", flags=re.IGNORECASE).strip()
        if clean_title:
            return clean_title[:140]

        # Extract first substantive sentence from body
        if body:
            sentences = [s.strip() for s in re.split(r"[.!?\n]", body) if len(s.strip()) > 15]
            if sentences:
                return sentences[0][:140]

        return "Client requires custom technical assistance or automated workflow support."

    @classmethod
    def synthesize_potential_solution(
        cls,
        problem: str,
        technologies: List[str],
        service: Optional[UserServiceProfile] = None
    ) -> str:
        """Synthesizes an architectural technical solution tailored to the matched service."""
        tech_summary = ", ".join(technologies[:3]) if technologies else "modern APIs"
        if service and service.service_name:
            return f"Implement a modular {service.service_name.lower()} leveraging {tech_summary} with automated logging and error handling."
        return f"Build a resilient, idempotent software pipeline using {tech_summary} with clear environment configuration and automated retries."

    @classmethod
    def synthesize_client_approach(
        cls,
        title: str,
        body: str,
        opportunity_class: str = "direct",
        budget_status: str = "unstated",
        deadline_status: str = "unstated",
        total_score: int = 50,
        service: Optional[UserServiceProfile] = None,
        evidence_quotes: Optional[List[str]] = None
    ) -> Dict[str, Any]:
        """
        Synthesizes structured client approach recommendations:
        - Pitch Type: fixed_price_mvp, hourly_troubleshooting, exploratory_discovery_audit, monthly_retainer
        - Angle Name & Tactical Rationale
        - Recommended First-Step Offer (low-risk entry point)
        - Pricing Strategy & Framing Advice
        - Scope Creep & Red Flags Warning
        """
        full_text = f"{title}\n{body}".lower()
        extracted_problem = cls.extract_business_problem(title, body)
        technologies = cls.extract_technologies(full_text, service)
        potential_solution = cls.synthesize_potential_solution(extracted_problem, technologies, service)

        # 1. Determine Pitch Type & Strategy
        # Priority A: Active bug/crash/troubleshooting
        if TROUBLESHOOTING_PATTERNS.search(full_text) and not (opportunity_class == "emerging" and "build" in full_text):
            pitch_type = "hourly_troubleshooting"
            pitch_badge = "Hourly Troubleshooting"
            angle_name = "Targeted Diagnostic Troubleshooting Sprint"
            rationale = (
                "The client faces an active bug, broken script, or crash in an existing setup. "
                "An open-ended project quote introduces risk; leading with a capped hourly diagnostic "
                "resolves their acute pain immediately while de-risking the engagement."
            )
            first_step_offer = "Offer a capped 2-4 hour diagnostic spike to reproduce the error, inspect logs, and ship an immediate hotfix."
            pricing_framing = "Propose an hourly rate ($60-$120/hr) with a hard initial spend cap (e.g. max 4 hours) so the client feels in complete financial control."
            pitfalls_to_watch = [
                "Unvetted legacy codebases frequently harbor hidden technical debt.",
                "Ensure client provides access to staging/sandbox rather than debugging directly in live production.",
                "Avoid scope creep from 'one quick fix' into unpaid full refactoring."
            ]

        # Priority B: Monthly recurring / continuous operations
        elif RETAINER_PATTERNS.search(full_text):
            pitch_type = "monthly_retainer"
            pitch_badge = "Monthly Retainer"
            angle_name = "Monthly Retainer & System Reliability SLA"
            rationale = (
                "The post describes recurring maintenance, ongoing data extraction, or regular monitoring. "
                "Positioning as an ongoing technical partner provides reliable predictable revenue for you and peace of mind for the client."
            )
            first_step_offer = "Propose an initial 30-day trial sprint with weekly milestone check-ins and agreed response times."
            pricing_framing = "Quote a monthly retainer tier ($600-$2,000/mo) covering up to X hours/month with priority Slack or email response."
            pitfalls_to_watch = [
                "Clearly specify unused hours policy (hours do not roll over indefinitely).",
                "Define business hours response SLA vs weekend emergency callouts.",
                "Set clear boundaries between maintenance and net-new feature additions."
            ]

        # Priority C: Class A Direct with build scope or explicit budget
        elif opportunity_class == "direct" and (budget_status == "explicit" or BUILD_MVP_PATTERNS.search(full_text)):
            pitch_type = "fixed_price_mvp"
            pitch_badge = "Fixed-Price MVP"
            angle_name = "Milestone-Delivered MVP Prototype"
            rationale = (
                "The client has a concrete deliverable requirement with clear commercial intent. "
                "A fixed-price MVP with defined milestones minimizes client risk and prevents protracted hourly haggling."
            )
            first_step_offer = "Deliver a functional proof-of-concept prototype or sandbox demo within 3-5 days to validate the core architecture."
            pricing_framing = "Anchor to a 2-phase milestone contract (50% deposit upon kickoff, 50% upon acceptance test verification and deployment)."
            pitfalls_to_watch = [
                "Clarify acceptance criteria in writing before commencing implementation.",
                "Confirm all necessary API keys, accounts, and webhook permissions are accessible.",
                "Define whether cloud hosting setup and post-deployment maintenance are included."
            ]

        # Priority D: Class B Emerging Opportunity or Unstated Scope/Budget
        else:
            pitch_type = "exploratory_discovery_audit"
            pitch_badge = "Discovery Audit"
            angle_name = "Exploratory Architecture & Workflow Audit"
            rationale = (
                "The client is experiencing a manual workflow bottleneck or integration friction, but lacks a technical roadmap or stated budget. "
                "Leading with a discovery audit positions you as a trusted technical advisor rather than a commodity freelancer."
            )
            first_step_offer = "Offer an async workflow mapping session or 15-minute architecture review resulting in a system diagram and feasibility spec."
            pricing_framing = "Offer an entry discovery audit ($150-$300) that is credited directly toward full implementation if they choose to proceed."
            pitfalls_to_watch = [
                "Clients with unstated budgets may be early-stage or exploring without allocated capital.",
                "Do not give away custom architectural blueprints for free in initial DMs.",
                "Verify whether the client has administrative authority over the SaaS tools involved."
            ]

        return {
            "pitch_type": pitch_type,
            "pitch_badge": pitch_badge,
            "angle_name": angle_name,
            "rationale": rationale,
            "first_step_offer": first_step_offer,
            "pricing_framing": pricing_framing,
            "pitfalls_to_watch": pitfalls_to_watch,
            "extracted_problem": extracted_problem,
            "potential_solution": potential_solution,
            "technologies_involved": technologies
        }
