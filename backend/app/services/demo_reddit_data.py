import random
from datetime import datetime, timezone, timedelta
from typing import List, Dict, Any

# Curated realistic Reddit posts reflecting real-world freelance hiring scenarios
SAMPLE_REDDIT_POSTS: List[Dict[str, Any]] = [
    {
        "id": "rd_lead_001",
        "title": "[Hiring] Need an AI workflow automated in n8n or Python to process inbound client documents",
        "subreddit": "forhire",
        "author": "growth_operator_99",
        "score": 14,
        "num_comments": 8,
        "permalink": "/r/forhire/comments/rd_lead_001/hiring_need_an_ai_workflow_automated_in_n8n_or/",
        "body": """We run a boutique logistics consultancy and receive around 40-60 PDF shipment manifests every morning. Currently, my assistant manually copies vendor names, invoice values, container IDs, and delivery dates into Google Sheets and our internal database. It's taking 3 hours every day and errors keep slipping through.

Looking for someone experienced with n8n or Python scripts to build a workflow that:
1. Watches an inbox or Google Drive folder for new PDFs
2. Uses an LLM (Claude 3.5 or GPT-4o-mini) to extract structured JSON data
3. Validates totals against line items
4. Inserts the clean rows into our Postgres DB and alerts us in Slack if a document has missing data

Budget: $600 - $1,200 depending on reliability and turnaround time.
Willing to pay half upfront for someone with proven workflow automation experience. Please DM with how you'd structure this and any similar pipelines you've built. No agencies please, looking for an individual freelancer.""",
        "relative_minutes_ago": 12,
        "true_intent": "high",
        "category_hint": "ai-agents-automation"
    },
    {
        "id": "rd_lead_002",
        "title": "Need help automating customer lead follow-ups from Typeform into HubSpot CRM",
        "subreddit": "smallbusiness",
        "author": "solar_direct_ceo",
        "score": 7,
        "num_comments": 4,
        "permalink": "/r/smallbusiness/comments/rd_lead_002/need_help_automating_customer_lead_followups/",
        "body": """Our residential solar installation business gets 15-25 inquiries a day through a Typeform on our site. Right now our sales reps frequently forget to follow up within the first hour, and leads go cold. 

We need someone to connect Typeform -> Zapier/Make -> HubSpot:
- Immediately create or update the contact in HubSpot
- Assign to available rep based on territory/zip code
- Trigger a personalized confirmation SMS via Twilio
- Set a calendar reminder task if status hasn't moved after 24h

Can anyone recommend a developer or freelancer who can set this up cleanly this week? Willing to pay for quality work. We have all API keys and accounts ready.""",
        "relative_minutes_ago": 28,
        "true_intent": "high",
        "category_hint": "n8n-make-zapier"
    },
    {
        "id": "rd_lead_003",
        "title": "[Hiring] Python developer to fix broken web scraper & automate daily CSV export",
        "subreddit": "forhire",
        "author": "data_hound_mike",
        "score": 9,
        "num_comments": 5,
        "permalink": "/r/forhire/comments/rd_lead_003/hiring_python_developer_to_fix_broken_web_scraper/",
        "body": """I hired a dev on Upwork 6 months ago who wrote a Python Playwright script that collects public commercial real estate auction listings from a county government site. 

Last week the county redesigned their portal and changed pagination, so the script crashes with a TimeoutError on line 42.

Need a skilled Python developer to:
1. Inspect the new DOM structure and update selectors/navigation
2. Add proper error retry logic and logging
3. Package it so it runs automatically every morning at 6 AM via cron/systemd or Docker
4. Export clean deduplicated CSVs to Dropbox

Budget: $250 - $450 flat fee. Can pay via PayPal or Stripe invoice today upon delivery and verification. Send a DM with your GitHub or Python experience.""",
        "relative_minutes_ago": 45,
        "true_intent": "high",
        "category_hint": "python-scripting-automation"
    },
    {
        "id": "rd_lead_004",
        "title": "Looking for a Next.js / Tailwind developer to build modern landing page for B2B SaaS launch",
        "subreddit": "startups",
        "author": "fintech_founder_dan",
        "score": 18,
        "num_comments": 12,
        "permalink": "/r/startups/comments/rd_lead_004/looking_for_a_nextjs_tailwind_developer_to_build/",
        "body": """We are launching an automated compliance audit tool for fintech startups next month. We already have the Figma designs ready (high fidelity, responsive mobile/desktop variants, approximately 4 pages: Home, Pricing, Security/Compliance, and Blog template).

We need an experienced frontend developer who can turn these Figma files into a clean Next.js 14 (App router) + Tailwind CSS site.
Requirements:
- Clean modular component structure
- Smooth micro-interactions and fast Lighthouse score (95+)
- Working waitlist/contact form wired up to Supabase or Resend
- Deployed on Vercel or Render

Budget: $800 - $1,500. Deadline: 10 days.
Please DM with your portfolio links of recent Next.js sites you've personally built. Looking to hire immediately.""",
        "relative_minutes_ago": 80,
        "true_intent": "high",
        "category_hint": "web-landing-development"
    },
    {
        "id": "rd_lead_005",
        "title": "Urgent: FastAPI backend memory leak in production (Docker on Render)",
        "subreddit": "webdev",
        "author": "cloud_builder_art",
        "score": 12,
        "num_comments": 15,
        "permalink": "/r/webdev/comments/rd_lead_005/urgent_fastapi_backend_memory_leak_in_production/",
        "body": """Our Python FastAPI API running in Docker on Render is running out of memory every 6 hours and restarting (OOM 137). We're serving background async jobs and image resizing using Pillow and httpx.

We need a senior backend / Python engineer to jump on this today. Someone who knows how to profile memory using memory_profiler or tracemalloc, identify the unclosed connection or circular reference, and patch it.

Willing to pay $100/hr or fixed emergency rate ($400 - $600) to diagnose and fix this today. Drop a message with your experience in Python profiling and async debugging.""",
        "relative_minutes_ago": 110,
        "true_intent": "high",
        "category_hint": "bug-fixing-maintenance"
    },
    {
        "id": "rd_lead_006",
        "title": "Need an interactive dashboard built for our e-commerce metrics (Shopify + Meta Ads)",
        "subreddit": "freelance_forhire",
        "author": "direct2consumer_brand",
        "score": 6,
        "num_comments": 3,
        "permalink": "/r/freelance_forhire/comments/rd_lead_006/need_an_interactive_dashboard_built_for_our/",
        "body": """We run two Shopify stores and spend around $30k/mo on Meta ads. Our team spends an hour every morning pulling CAC, ROAS, net margin, and inventory turnover into three messy Google Sheets.

Looking to hire a freelancer who can build an automated, clean dashboard (Streamlit, Looker Studio, or Metabase connected to PostgreSQL).
It needs to fetch data automatically via APIs or webhooks, calculate blended ROAS, and present clear charts for our weekly executive meeting.

Budget: $750 - $1,200. Open to milestone-based payout. Please share any dashboard or BI examples you've delivered.""",
        "relative_minutes_ago": 190,
        "true_intent": "high",
        "category_hint": "data-dashboards-spreadsheets"
    },
    {
        "id": "rd_lead_007",
        "title": "Can anyone recommend how to connect Stripe webhooks to an existing database?",
        "subreddit": "freelance",
        "author": "curious_builder",
        "score": 4,
        "num_comments": 6,
        "permalink": "/r/freelance/comments/rd_lead_007/can_anyone_recommend_how_to_connect_stripe_webhooks/",
        "body": """We're adding subscription billing to our platform. We built the checkout session, but customer subscription cancellations and payment failures aren't syncing back to our user database. 

Is this something that requires a dedicated backend developer or can someone set up a webhook handler for us? If someone is available to implement and test this securely, let me know your rate. Need this done before public beta next week.""",
        "relative_minutes_ago": 260,
        "true_intent": "medium",
        "category_hint": "api-webhooks"
    },
    {
        "id": "rd_lead_008",
        "title": "[FOR HIRE] Senior Full Stack Developer - React, Next.js, Node, Python ($45/hr)",
        "subreddit": "forhire",
        "author": "freelance_coder_sam",
        "score": 3,
        "num_comments": 1,
        "permalink": "/r/forhire/comments/rd_lead_008/for_hire_senior_full_stack_developer/",
        "body": """Hello Reddit! I am an experienced full stack developer with 7 years of commercial experience building web apps. Available for 20-30 hours per week. Technologies: React, TypeScript, Tailwind, FastAPI, PostgreSQL. Check my portfolio at https://example.com. Contact me on DM or email.""",
        "relative_minutes_ago": 150,
        "true_intent": "negative_self_promo",
        "category_hint": "none"
    },
    {
        "id": "rd_lead_009",
        "title": "How do I fix this syntax error in my Python homework? (Free help please)",
        "subreddit": "Python",
        "author": "student_coder_22",
        "score": 1,
        "num_comments": 7,
        "permalink": "/r/Python/comments/rd_lead_009/how_do_i_fix_this_syntax_error/",
        "body": """Hey guys, beginner student here. My professor asked us to write a loop to calculate prime numbers, but I keep getting IndentationError. Can someone show me the answer? Thanks in advance!""",
        "relative_minutes_ago": 320,
        "true_intent": "negative_student_advice",
        "category_hint": "none"
    },
    {
        "id": "rd_lead_010",
        "title": "Need a developer to build a custom internal tool: Slack bot that queries our PostgreSQL database with natural language",
        "subreddit": "automation",
        "author": "saas_coo_elena",
        "score": 15,
        "num_comments": 11,
        "permalink": "/r/automation/comments/rd_lead_010/need_a_developer_to_build_a_custom_internal_tool/",
        "body": """Our non-technical team members (sales, support) constantly ask the engineering team for simple SQL queries like 'how many accounts signed up this week in Europe?' or 'what is customer X's MRR?'.

We want to hire someone to build a secure Slack bot:
- Uses an LLM to generate read-only SQL queries against an isolated replica DB
- Validates the query against a whitelist of tables
- Executes and formats the response table into a Slack block message
- Must have permission controls so only specific Slack channels can invoke it

Budget: $1,000 - $2,000. Timeline: 2-3 weeks.
Looking for someone who has worked with Slack Bolt SDK and SQL agents. Drop a message with your technical plan.""",
        "relative_minutes_ago": 400,
        "true_intent": "high",
        "category_hint": "ai-agents-automation"
    }
]


def generate_demo_posts(count: int = 10, offset_hours: int = 0) -> List[Dict[str, Any]]:
    """Generates a batch of normalized Reddit post dictionaries."""
    now = datetime.now(timezone.utc)
    results = []
    
    for idx, sample in enumerate(SAMPLE_REDDIT_POSTS[:count]):
        post_time = now - timedelta(minutes=sample["relative_minutes_ago"] + (offset_hours * 60))
        results.append({
            "reddit_post_id": sample["id"],
            "title": sample["title"],
            "body": sample["body"],
            "subreddit": sample["subreddit"],
            "url": f"https://www.reddit.com{sample['permalink']}",
            "permalink": sample["permalink"],
            "author": sample["author"],
            "post_created_at": post_time,
            "discovered_at": now,
            "score": sample["score"],
            "num_comments": sample["num_comments"],
            "is_deleted": False,
            "raw_metadata": {
                "source": "demo_simulator",
                "upvote_ratio": 0.92,
                "over_18": False,
                "category_hint": sample.get("category_hint", "general")
            }
        })
    return results


def generate_random_simulated_post() -> Dict[str, Any]:
    """Generates a single realistic new post for testing real-time continuous monitoring."""
    now = datetime.now(timezone.utc)
    random_id = f"lead_{int(now.timestamp())}_{random.randint(100, 999)}"
    
    templates = [
        {
            "title": "[Hiring] Looking for an automation specialist to connect webhook alerts to Slack and Airtable",
            "body": "Need someone to build a reliable webhook listener in Python or n8n that captures Stripe payment failures, updates Airtable, and alerts our on-call channel in Slack with customer details. Budget: $400. Need this completed within 48 hours. Please DM your previous webhook work.",
            "sub": "forhire",
            "category": "n8n-make-zapier"
        },
        {
            "title": "Need help debugging an async Python pipeline connecting to Claude 3.5 API",
            "body": "Our batch processing script is hitting rate limits and dropping responses without retrying. Looking for a Python specialist to add exponential backoff, token budgeting, and logging. Flat fee $300. Can pay immediately.",
            "sub": "automation",
            "category": "python-scripting-automation"
        },
        {
            "title": "Looking for developer to build a modern responsive landing page in Next.js",
            "body": "We have Figma designs for a 3-page SaaS site. Need clean TypeScript + Tailwind CSS implementation with working waitlist form. Budget is $800 - $1200. Please share live links of sites you've coded.",
            "sub": "freelance_forhire",
            "category": "web-landing-development"
        }
    ]
    template = random.choice(templates)
    return {
        "reddit_post_id": random_id,
        "title": template["title"],
        "body": template["body"],
        "subreddit": template["sub"],
        "url": f"https://www.reddit.com/r/{template['sub']}/comments/{random_id}/",
        "permalink": f"/r/{template['sub']}/comments/{random_id}/",
        "author": f"client_{random.randint(1000, 9999)}",
        "post_created_at": now - timedelta(minutes=random.randint(1, 15)),
        "discovered_at": now,
        "score": random.randint(3, 20),
        "num_comments": random.randint(1, 5),
        "is_deleted": False,
        "raw_metadata": {"source": "live_simulator", "category_hint": template["category"]}
    }
