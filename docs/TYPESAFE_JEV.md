# TypeSafe AI Jev "System One" Decision Model

## 1. Overview & Paradigm

The **TypeSafe AI Jev Decision Engine** is a non-autoregressive decision model and generalized classifier developed by TypeSafe AI (founded by Diogo Almeida). Unlike standard autoregressive generative Large Language Models (LLMs) that sequentially sample tokens with high latency and potential hallucination, Jev is purpose-built for **instantaneous, schema-constrained decision intelligence**.

In the Reddit Freelance Lead Finder application, Jev operates as a **System One filter and calibrator**, evaluating candidate subreddits and posts before expensive generative models are invoked for proposal drafting.

```
┌────────────────────────────────────────────────────────┐
│               Discovered Reddit Post                   │
└──────────────────────────┬─────────────────────────────┘
                           │
                           ▼
┌────────────────────────────────────────────────────────┐
│        TypeSafe AI Jev Non-Autoregressive Model        │
│          POST https://api.typesafe.ai/v1/systemone     │
│                                                        │
│  Parallel Evaluator:                                   │
│  ├── is_hiring_client      [noul: binary probability]  │
│  ├── is_disqualified       [noul: binary filter]       │
│  ├── subreddit_suitability [choice: 4 discrete tiers]  │
│  ├── buying_intent_score   [score: 0 - 100 continuous] │
│  └── urgency               [choice: 3 urgency levels]  │
└──────────────────────────┬─────────────────────────────┘
                           │
       ┌───────────────────┴───────────────────┐
       ▼                                       ▼
 [Disqualified / Noise]                 [High-Intent Lead]
  Probability > 0.65                     Probability ≥ 0.70
  ├── Discard early                      ├── Calibrate Lead Score
  └── Skip LLM tokens                    ├── Multi-factor Ranking
                                         └── Generate AI Proposal
```

---

## 2. API Contract & Wire Protocol

Jev communicates via HTTP POST to `https://api.typesafe.ai/v1/systemone` (with fallback to `https://api.typesafe.ai/v1/decide`).

### Request Structure
```json
{
  "model": "jev-latest",
  "state": {
    "title": "[Hiring] Senior Python & FastAPI developer for Stripe webhook integration",
    "body": "Looking to hire a reliable developer immediately. Budget: $1,500 flat fee...",
    "subreddit": "forhire",
    "author": "client_corp"
  },
  "questions": {
    "is_hiring_client": {
      "type": "noul",
      "instructions": "The author is an individual or business seeking to hire, contract, or pay for freelance technical assistance. They are NOT selling their own services, seeking free help, or posting tutorials."
    },
    "is_disqualified": {
      "type": "noul",
      "instructions": "The post is disqualified: it is a self-promotional contractor advertisement (such as [FOR HIRE]), student homework or exam question, spam, or an unpaid/equity-only offer."
    },
    "subreddit_suitability": {
      "type": "choice",
      "instructions": "Classify the intent within this subreddit context",
      "options": {
        "direct_hiring_market": "A community or thread dedicated to job offers and paid contract hiring (e.g. forhire, freelance_forhire).",
        "business_problem_signal": "A business owner or operational community seeking a technical solution (e.g. smallbusiness, startups).",
        "discussion_or_tutorial": "General programming discussion, tutorial, or showcase with no hiring intent.",
        "spam_or_noise": "Irrelevant noise, self-promotion, or spam."
      }
    },
    "buying_intent_score": {
      "type": "score",
      "instructions": "Evaluate the strength of commercial buying intent, budget readiness, and clarity of requirement on a 0 to 100 scale."
    },
    "urgency": {
      "type": "choice",
      "instructions": "Urgency of the need described by the client",
      "options": {
        "immediate": "Needs help today or within a few days (e.g. emergency bug fix, tight deadline).",
        "standard": "Standard freelance engagement (1-4 weeks).",
        "exploratory": "Exploratory inquiry or vague roadmap."
      }
    }
  }
}
```

### Response Structure
```json
{
  "model": "jev-latest",
  "results": {
    "is_hiring_client": {
      "value": true,
      "probability": 0.948,
      "confidence": 0.96
    },
    "is_disqualified": {
      "value": false,
      "probability": 0.021,
      "confidence": 0.98,
      "reason": null
    },
    "subreddit_suitability": {
      "value": "direct_hiring_market",
      "confidence": 0.95,
      "probabilities": {
        "direct_hiring_market": 0.92,
        "business_problem_signal": 0.05,
        "discussion_or_tutorial": 0.02,
        "spam_or_noise": 0.01
      }
    },
    "buying_intent_score": {
      "value": 88.5,
      "confidence": 0.94
    },
    "urgency": {
      "value": "immediate",
      "confidence": 0.92
    }
  },
  "latency_ms": 14,
  "is_live": true
}
```

---

## 3. Question Types Reference

| Type | Name | Output Fields | Application in Lead Finder |
| :--- | :--- | :--- | :--- |
| `noul` | Binary Decision | `value` (bool), `probability` (float: 0.0 - 1.0), `confidence` (float) | Used for `is_hiring_client` and `is_disqualified` to determine whether candidate post warrants outreach. |
| `choice` | Discrete Classification | `value` (string), `confidence` (float), `probabilities` (dict) | Used for `subreddit_suitability` and `urgency` to classify community type and client engagement speed. |
| `score` | Continuous Scale | `value` (float), `confidence` (float) | Used for `buying_intent_score` (0.0 to 100.0) reflecting commercial budget readiness. |

---

## 4. Pipeline Integration & Disqualification Logic

The integration is implemented in [`app/services/scoring_engine.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scoring_engine.py) and [`app/services/scheduler.py`](file:///home/srujan/Documents/GitHub/Reddit-Leads-Finder/backend/app/services/scheduler.py):

1. **Pre-Filter Execution**:
   - `LeadScoringEngine.evaluate_with_jev(...)` queries the Jev model.
   - If `is_disqualified.probability > 0.65`: **Dropped** (classified as noise, student homework, or self-promotional advertisement).
   - If `is_hiring_client.probability < 0.35`: **Dropped** (lacks commercial hiring intent).
   - If `subreddit_suitability == "spam_or_noise"`: **Dropped**.
2. **Score Calibration**:
   - If `is_hiring_client == true` with probability $\ge 0.70$, buying intent points are dynamically calibrated:
     $$\text{BuyingIntentScore} = \max(\text{HeuristicScore}, \min(30, \lfloor P_{\text{hiring}} \times 30 \rfloor))$$
   - Urgency of type `immediate` adds high-priority evidence to the lead.
3. **Transparent Audit Metadata**:
   - Every qualified lead persists the full Jev decision payload inside `lead.score_explanation["jev_decision"]`.

---

## 5. Fail-Safe Calibrated Simulator

When `TYPESAFE_API_KEY` is not provided (such as in local development, automated testing, or demo mode), `TypeSafeJevClient` runs an internal **Calibrated Local Decision Model**:
- Deterministically parses syntax signals, regex patterns, compensation numbers, and negative constraints.
- Generates exact `noul`, `choice`, and `score` responses matching the live TypeSafe API schema.
- Guarantees zero runtime downtime and 100% test reliability.

---

## 6. Endpoints Reference

### Validate TypeSafe API Key
- **Endpoint**: `POST /api/v1/settings/ai/test-typesafe`
- **Response**:
  ```json
  {
    "status": "success",
    "is_live": true,
    "message": "TypeSafe AI Jev System One decision model (jev-latest) connected and active!"
  }
  ```

### Evaluate Subreddit Intent
- **Endpoint**: `POST /api/v1/settings/ai/evaluate-subreddit`
- **Request**: `{ "subreddit": "forhire" }`
- **Response**:
  ```json
  {
    "subreddit": "forhire",
    "tier": "high_yield",
    "recommended": true,
    "confidence": 0.95,
    "rationale": "High concentration of active buyers and business owners requesting direct technical services."
  }
  ```
