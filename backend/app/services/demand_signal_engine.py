import re
import logging
from typing import Dict, Any, List, Optional
from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_, func, desc
from app.models.community import DemandSignal
from app.models.lead import Lead
from app.models.post import DiscoveredPost

logger = logging.getLogger(__name__)

# Standard skill/tech dictionary for structured extraction
TECHNOLOGY_PATTERNS = [
    (r"\bpython\b", "Python"),
    (r"\btypescript\b", "TypeScript"),
    (r"\bjavascript\b", "JavaScript"),
    (r"\breact(?:\.js)?\b", "React"),
    (r"\bnext(?:\.js)?\b", "Next.js"),
    (r"\bnode(?:\.js)?\b", "Node.js"),
    (r"\bfastapi\b", "FastAPI"),
    (r"\bdjango\b", "Django"),
    (r"\bflask\b", "Flask"),
    (r"\bpostgres(?:ql)?\b", "PostgreSQL"),
    (r"\bsqlite\b", "SQLite"),
    (r"\bmongodb\b", "MongoDB"),
    (r"\bn8n\b", "n8n"),
    (r"\bzapier\b", "Zapier"),
    (r"\bmake(?:\.com)?\b", "Make"),
    (r"\bairtable\b", "Airtable"),
    (r"\bstripe\b", "Stripe"),
    (r"\bdocker\b", "Docker"),
    (r"\baws\b", "AWS"),
    (r"\bplaywright\b", "Playwright"),
    (r"\bselenium\b", "Selenium"),
    (r"\blangchain\b", "LangChain"),
    (r"\bllamaindex\b", "LlamaIndex"),
    (r"\bopenai\b|\bgpt[-4o]?\b", "OpenAI"),
    (r"\bclaude\b|\banthropic\b", "Claude"),
    (r"\bhubspot\b", "HubSpot"),
    (r"\bshopify\b", "Shopify"),
    (r"\btailwind\b", "Tailwind CSS"),
    (r"\bwordpress\b", "WordPress")
]

# Problem indicators to extract core business pain points
PROBLEM_PHRASES = [
    r"(?:need|looking for|require)\s+(?:someone|developer|expert|help)\s+to\s+([^.\n]+)",
    r"(?:struggling|stuck|frustrated)\s+with\s+([^.\n]+)",
    r"(?:automate|automating)\s+([^.\n]+)",
    r"(?:fix|fixing|broken|crashes|bug in)\s+([^.\n]+)",
    r"(?:manual|repetitive)\s+(?:work|process|task|data entry)\s*(?:involving|with)?\s*([^.\n]*)",
    r"(?:bottleneck|takes\s+\d+\s+hours?)\s*(?:every\s+day|weekly|to)?\s*([^.\n]*)"
]

# Solution categories mapping
SOLUTION_CATEGORIES = {
    "automation_workflows": [
        "n8n", "make", "zapier", "integromat", "workflow", "automate", "cron", "webhook", "pipe"
    ],
    "api_integration": [
        "api", "integration", "stripe", "hubspot", "airtable", "sync", "crm", "endpoint"
    ],
    "data_scraping": [
        "scraper", "scraping", "crawl", "playwright", "selenium", "extract", "csv", "data collection"
    ],
    "ai_llm_bots": [
        "llm", "ai agent", "gpt", "claude", "langchain", "llamaindex", "rag", "chatbot", "embeddings"
    ],
    "mvp_development": [
        "mvp", "full stack", "saas", "landing page", "nextjs", "build web", "prototype"
    ],
    "code_repair": [
        "fix bug", "broken", "debug", "crash", "error", "hotfix", "troubleshoot", "repair"
    ],
    "ecommerce_ops": [
        "shopify", "woocommerce", "ecommerce", "inventory", "shipping manifest", "order fulfillment"
    ]
}


class DemandSignalEngine:
    """
    Extracts structured demand signals from posts and leads.
    Classifies problems, solution categories, and technologies.
    """

    @classmethod
    def extract_signals_from_text(
        cls,
        title: str,
        body: str,
        subreddit: str,
        opportunity_class: str = "direct",
        category_hint: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Extracts structured signals from title, body, and subreddit.
        """
        full_text = f"{title}\n{body}".lower()

        # 1. Extract Technologies
        technologies = []
        for pattern, tech_name in TECHNOLOGY_PATTERNS:
            if re.search(pattern, full_text):
                technologies.append(tech_name)

        # 2. Extract Business Problem
        problem = ""
        for pat in PROBLEM_PHRASES:
            match = re.search(pat, f"{title}. {body}", re.IGNORECASE)
            if match:
                problem = match.group(0).strip()
                if len(problem) > 160:
                    problem = problem[:157] + "..."
                break

        if not problem:
            # Fallback to title
            clean_title = re.sub(r"\[.*?\]", "", title).strip()
            problem = clean_title if clean_title else "Operational workflow assistance"

        # 3. Determine Solution Category
        solution_category = "general_freelance"
        if category_hint and category_hint in SOLUTION_CATEGORIES:
            solution_category = category_hint
        else:
            category_scores = {}
            for cat, keywords in SOLUTION_CATEGORIES.items():
                score = sum(1 for kw in keywords if kw in full_text)
                if score > 0:
                    category_scores[cat] = score

            if category_scores:
                solution_category = max(category_scores.items(), key=lambda x: x[1])[0]

        # 4. Inferred Customer Context
        customer_context = "SMB Owner / Team Lead"
        if any(w in full_text for w in ["founder", "startup", "co-founder", "pre-seed", "seed"]):
            customer_context = "Early-Stage Startup Founder"
        elif any(w in full_text for w in ["agency", "client", "our clients"]):
            customer_context = "Agency Operator"
        elif any(w in full_text for w in ["shopify", "store", "ecommerce", "brand"]):
            customer_context = "E-Commerce Merchant"
        elif any(w in full_text for w in ["investor", "real estate", "auction", "property"]):
            customer_context = "Real Estate Investor"
        elif any(w in full_text for w in ["solo", "freelancer", "creator"]):
            customer_context = "Solo Creator / Operator"

        # 5. Extract Buying Intent Evidence
        intent_evidence = ""
        intent_matches = re.findall(r"(?:budget\s*[:$]?\s*[\d,]+|paying\s*[$]?\s*[\d,]+|\$[\d,]+(?:\s*-\s*\$[\d,]+)?|willing to pay|hiring)", full_text)
        if intent_matches:
            intent_evidence = ", ".join(intent_matches[:3])
        elif opportunity_class == "emerging":
            intent_evidence = "Active operational bottleneck with commercial software impact"
        else:
            intent_evidence = "Explicit hiring or service inquiry"

        return {
            "community_source": subreddit.replace("r/", "").strip(),
            "opportunity_class": opportunity_class,
            "business_problem": problem,
            "solution_category": solution_category,
            "technologies_involved": technologies,
            "customer_context": customer_context,
            "buying_intent_evidence": intent_evidence
        }

    @classmethod
    async def record_demand_signal(
        cls,
        db: AsyncSession,
        post: DiscoveredPost,
        lead: Optional[Lead] = None,
        opportunity_class: str = "direct"
    ) -> DemandSignal:
        """
        Extracts and stores a demand signal record in the database.
        Checks for recurrence of identical problem/solution patterns.
        """
        signals = cls.extract_signals_from_text(
            title=post.title,
            body=post.body or "",
            subreddit=post.subreddit,
            opportunity_class=opportunity_class
        )

        # Check for existing similar signal to increment recurrence count
        stmt = select(DemandSignal).where(
            and_(
                DemandSignal.community_source == signals["community_source"],
                DemandSignal.solution_category == signals["solution_category"],
                DemandSignal.opportunity_class == signals["opportunity_class"]
            )
        ).limit(1)
        existing_signal = (await db.execute(stmt)).scalar_one_or_none()

        if existing_signal and existing_signal.business_problem[:40].lower() in signals["business_problem"].lower():
            existing_signal.recurrence_count += 1
            existing_signal.updated_at = datetime.now(timezone.utc)
            # Merge any new technologies
            merged_tech = list(set(existing_signal.technologies_involved + signals["technologies_involved"]))
            existing_signal.technologies_involved = merged_tech
            return existing_signal

        new_signal = DemandSignal(
            post_id=post.id,
            lead_id=lead.id if lead else None,
            community_source=signals["community_source"],
            opportunity_class=signals["opportunity_class"],
            business_problem=signals["business_problem"],
            solution_category=signals["solution_category"],
            technologies_involved=signals["technologies_involved"],
            customer_context=signals["customer_context"],
            buying_intent_evidence=signals["buying_intent_evidence"],
            recurrence_count=1
        )
        db.add(new_signal)
        return new_signal

    @classmethod
    async def get_aggregated_demand_patterns(
        cls,
        db: AsyncSession,
        limit: int = 10
    ) -> Dict[str, Any]:
        """
        Returns top demanded solution categories, technologies, and sources.
        """
        # Category aggregation
        cat_stmt = select(
            DemandSignal.solution_category,
            func.count(DemandSignal.id).label("count"),
            func.sum(DemandSignal.recurrence_count).label("total_occurrences")
        ).group_by(DemandSignal.solution_category).order_by(desc("total_occurrences")).limit(limit)
        cat_rows = (await db.execute(cat_stmt)).all()

        categories = [
            {"category": row[0], "signal_count": row[1], "recurrences": row[2] or row[1]}
            for row in cat_rows
        ]

        # Fetch recent signals for tech frequency calculation
        signals_stmt = select(DemandSignal.technologies_involved).limit(200)
        tech_rows = (await db.execute(signals_stmt)).scalars().all()

        tech_counter: Dict[str, int] = {}
        for tech_list in tech_rows:
            if isinstance(tech_list, list):
                for tech in tech_list:
                    tech_counter[tech] = tech_counter.get(tech, 0) + 1

        sorted_tech = sorted(tech_counter.items(), key=lambda x: x[1], reverse=True)[:limit]
        technologies = [{"technology": t[0], "count": t[1]} for t in sorted_tech]

        return {
            "categories": categories,
            "technologies": technologies
        }
