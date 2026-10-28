# Improvements Roadmap — Reddit Leads Finder

## 1. Objective

Evolve Reddit Leads Finder from a Reddit lead scraper into a personalized freelance-opportunity discovery agent.

The roadmap focuses on two goals:

1. **Improve discovery quality:** find more genuine opportunities while reducing irrelevant alerts.
2. **Build a differentiated product:** discover emerging business needs, identify productive communities, personalize ranking, and learn from user feedback.

The current project already includes Reddit ingestion, heuristic filtering, TypeSafe AI Jev classification, six-signal scoring, outreach generation, database persistence, Telegram notifications, and a web dashboard. Improvements should build on this foundation rather than begin with a full rewrite.

> **Implementation note:** The current design and limitations described here are based on `PROJECT_ANALYSIS.md`. Recommendations are proposed improvements, not claims that the current code has been independently executed or verified.

---

## 2. Priorities at a Glance

| Priority | Improvement | Expected benefit |
|---|---|---|
| P0 | Track every pipeline decision and rejection reason | Identify where useful leads are being lost |
| P0 | Create a labeled evaluation dataset | Measure quality before changing models or thresholds |
| P0 | Add user feedback for each lead | Learn which opportunities are actually useful |
| P0 | Review hard filters and the buying-intent gate | Reduce false negatives without flooding users with noise |
| P0 | Add source-health and freshness monitoring | Detect failed, stale, or incomplete ingestion |
| P1 | Separate direct-hiring leads from emerging opportunities | Find both explicit jobs and potential client problems |
| P1 | Improve personalized ranking and explanations | Prioritize leads that match each user's services |
| P1 | Discover and trial new communities systematically | Expand coverage beyond the hardcoded subreddit list |
| P1 | Establish shared scoring rules for TypeScript and Python | Prevent the two runtimes from drifting apart |
| P1 | Decouple ingestion, qualification, and notification delivery | Improve retry behavior and failure isolation |
| P2 | Build lead outcome analytics | Understand which sources and lead types generate results |
| P2 | Add more sources through adapters | Expand discovery after Reddit quality is measured |
| P2 | Add optional email/Discord/Slack notifications | Support more workflows after Telegram is reliable |

---

## 3. Phase 1 — Establish a Quality Baseline

**Priority:** P0  
**Estimated effort:** 3–5 days

### 3.1 Record stage-by-stage pipeline outcomes

Record what happens to each discovered post at every processing stage.

Recommended stages:

1. Retrieved from source
2. Normalized
3. Duplicate or new
4. Passed or rejected by heuristic filters
5. Classified by Jev or fallback classifier
6. Scored
7. Eligible or ineligible for notification
8. Notification queued
9. Notification delivered, retried, or failed
10. Reviewed by the user

For rejected posts, store a machine-readable reason code instead of only a generic rejected status.

Suggested reason codes include:

- `duplicate`
- `self_promotion`
- `unpaid_or_free_work`
- `homework_or_academic`
- `full_time_employment`
- `no_service_match`
- `low_buying_intent`
- `discussion_without_clear_opportunity`
- `below_notification_threshold`
- `source_parse_error`
- `classification_error`

Use reason codes appropriate to the actual implementation and keep them consistent across runtimes.

### 3.2 Create a review queue

Allow review of:
- High-scoring leads that were notified
- Borderline posts just below the threshold
- Posts rejected by heuristic filters
- Posts classified as emerging opportunities
- A small sample of randomly selected posts

Reviewing only notified posts creates selection bias: the system cannot learn what it missed if rejected posts are never examined.

### 3.3 Build a labeled evaluation dataset

Start by manually labeling a few hundred representative posts.

Suggested labels:

- `relevant_direct`: explicit paid work or hiring request
- `relevant_emerging`: plausible business need that may become paid work
- `irrelevant`: not a useful freelance opportunity
- `uncertain`: insufficient evidence to judge

Include posts from different subreddits, score ranges, rejection stages, and time periods. Avoid using only obvious examples.

Keep the dataset versioned so future scoring changes can be compared against the same examples.

### 3.4 Establish baseline metrics

Track at least:

| Metric | Definition |
|---|---|
| Precision@20 | Relevant leads among the 20 highest-ranked leads |
| Recall on labeled sample | Relevant posts found divided by all relevant posts in the labeled evaluation sample |
| Useful leads per day | Number of leads users mark relevant |
| False-negative rate by stage | Relevant posts rejected at each pipeline stage |
| Median discovery delay | Time between publication and first discovery |
| Duplicate alert rate | Repeated alerts for the same underlying post |
| Notification success rate | Notifications delivered divided by notifications attempted |
| Cost per qualified lead | AI and infrastructure cost divided by leads judged useful |

Record the baseline before changing scoring rules or models. Set target values after observing real results rather than choosing arbitrary targets in advance.

---

## 4. Phase 2 — Improve Lead Qualification

**Priority:** P0  
**Estimated effort:** 4–7 days

### 4.1 Separate direct opportunities from emerging opportunities

The current pipeline emphasizes explicit hiring intent. This helps reduce noise but may reject posts where a potential client describes a business problem without explicitly saying they want to hire someone.

Create two opportunity classes.

#### Class A: Direct opportunities

Examples:
- A person is hiring a freelancer or contractor.
- A business requests a paid software project.
- The author asks for quotes, proposals, or development help.
- A budget or payment terms are stated.

Handling:
- Higher buying-intent threshold
- Higher notification priority
- Fast processing
- Outreach draft can be generated automatically for user review

#### Class B: Emerging opportunities

Examples:
- A business describes repetitive manual work.
- A founder needs an integration between existing tools.
- A team explains a workflow bottleneck that software could plausibly solve.
- A business is struggling with a process that could be automated.

Handling:
- Evaluate business context and problem clarity, not only explicit hiring phrases
- Use a separate score and notification category
- Avoid assuming the author is ready to buy
- Present the opportunity as a hypothesis for the user to review

Keep the two classes distinct in the database and dashboard so users can adjust their notification preferences independently.

### 4.2 Re-evaluate hard filters and thresholds

Review the existing heuristic disqualification filters and buying-intent hard gate using the labeled dataset.

For each rule:
1. Identify the reason it exists.
2. Measure how many posts it rejects.
3. Manually review a sample of rejected posts.
4. Estimate how many rejected posts are actually relevant.
5. Adjust or split the rule only when evidence supports the change.
6. Add regression tests for newly discovered false negatives.

Do not simply lower every threshold. The goal is to recover useful opportunities while preserving precision.

### 4.3 Treat unknown information differently from negative evidence

Do not treat missing budget information as equivalent to a zero budget.

Distinguish:
- **Positive evidence:** explicit payment, hiring, deadline, or budget
- **Negative evidence:** explicit request for free work, unpaid engagement, or disqualifying conditions
- **Unknown evidence:** the post does not state the budget or hiring status

Likewise, absence of explicit hiring language should not automatically imply absence of commercial intent.

### 4.4 Keep explanations and evidence

For each qualified lead, show:
- Why it was classified as an opportunity
- Which text supports the classification
- Whether budget and deadline were explicitly stated
- Which user services matched
- Which information remains unknown
- Why the score is high or low

Do not present inferred budget, urgency, or hiring intent as confirmed facts.

### 4.5 Evaluate Jev and fallback behavior separately

The report describes a Jev-based decision process and a local simulator/fallback when an API key is unavailable. Evaluate the actual API and fallback independently against the same labeled dataset.

Measure:
- Classification precision and recall
- False-positive and false-negative rates
- Latency and failure rate
- Cost per classified post, where applicable
- Agreement between the API and fallback

Do not assume the local simulator has the same real-world quality as the actual model without evidence.

---

## 5. Phase 3 — Add User Feedback and Personalization

**Priority:** P0/P1  
**Estimated effort:** 3–5 days for a first version

### 5.1 Add lead feedback actions

Provide simple actions in the dashboard and, where practical, Telegram:

- **Relevant** — this is a useful opportunity
- **Not relevant** — this is not useful to me
- **Pursued** — I contacted or intend to contact the potential client

Later, add outcome statuses such as:
- Replied
- Discussion started
- Proposal requested
- Won
- Lost
- Closed/no response

Keep user feedback separate from model predictions so the system can distinguish a model's decision from a user's judgment.

### 5.2 Improve the user opportunity profile

Allow users to define:

- Services offered
- Skills and technologies
- Preferred project types
- Minimum budget, if desired
- Excluded project types
- Preferred client types
- Experience level
- Remote/location preferences
- Preferred engagement types

Use this profile consistently during qualification, ranking, explanations, and feedback analysis.

### 5.3 Personalize ranking gradually

Start with transparent, configurable ranking adjustments based on user feedback. Do not immediately train a complex machine-learning model.

Suggested process:
1. Collect feedback.
2. Analyze relevance by service, source, category, and score band.
3. Identify repeated patterns.
4. Propose adjustments to keywords, weights, or thresholds.
5. Evaluate adjustments against the held-out labeled dataset.
6. Deploy changes only when they improve results without unacceptable noise.

Avoid automatically changing production scoring rules based on a tiny or biased feedback sample.

---

## 6. Phase 4 — Discover New Communities

**Priority:** P1  
**Estimated effort:** 5–8 days for an initial version

The current report identifies a hardcoded subreddit list and partially implemented dynamic niche discovery. Expand this in a controlled way.

### 6.1 Extract demand signals

From relevant posts, extract structured signals such as:
- Business problem
- Potential solution category
- Technologies or skills involved
- Business or customer context
- Evidence of buying intent
- Community/source
- Whether the post appears to be a direct or emerging opportunity

### 6.2 Generate candidate communities

Use recurring problems and solution categories to propose related communities for evaluation. Do not automatically add every suggested community to regular scanning.

### 6.3 Trial each candidate

For each candidate community:
1. Fetch a representative sample where permitted and available.
2. Measure total posts and relevant posts.
3. Measure direct and emerging opportunity yield separately.
4. Estimate source reliability and freshness.
5. Estimate processing cost.
6. Compare results with existing sources.
7. Promote only communities that provide measurable value.

### 6.4 Rank sources by yield

Useful source metrics:
- Qualified leads per 100 posts
- Direct opportunities per day
- Emerging opportunities per day
- Precision from reviewed samples
- Median post age at discovery
- Source failure rate
- Processing cost

Retain an exploration budget so the system can continue testing new communities rather than overfitting to currently productive ones.

---

## 7. Phase 5 — Improve Ingestion Reliability

**Priority:** P0/P1  
**Estimated effort:** 3–6 days, depending on current implementation

### 7.1 Add source-health monitoring

For each configured source, record:
- Last successful request
- Last successful post retrieval
- Requests attempted and failed
- HTTP status and rate-limit events
- Number of posts returned
- Number of new posts discovered
- Oldest/newest publication timestamps observed
- Pagination/cursor state, where supported
- Whether a fallback source was used

A configured fallback does not guarantee coverage. Report actual source health and fallback usage.

### 7.2 Test coverage and pagination

Test whether the ingestion process:
- Misses posts between scans
- Repeatedly fetches the same page
- Correctly advances and recovers cursors
- Handles empty results and malformed responses
- Handles partial failures in parallel subreddit requests
- Correctly deduplicates posts from different sources
- Detects stale source responses

Where possible, compare a test sample against the source's visible recent posts to estimate coverage.

### 7.3 Decouple processing stages

The report describes synchronous scanning in the Cloudflare Worker and identifies Cloudflare Queues as a possible improvement.

Consider a queue-based flow:

1. Fetch source posts.
2. Normalize and persist them.
3. Enqueue newly discovered post IDs.
4. Process classification and scoring asynchronously.
5. Generate outreach only for qualified leads.
6. Enqueue notifications.
7. Dispatch notifications and record outcomes.

Make each stage idempotent so retries do not create duplicate leads or unnecessary outreach generations.

### 7.4 Make notification delivery observable

Track notification states such as:
- Pending
- Sending
- Delivered
- Retry scheduled
- Failed permanently

Use bounded retries and backoff. Since sending to Telegram and committing a database update are separate operations, do not assume strict exactly-once delivery. Design for possible retries and duplicates, and use deduplication keys where possible.

---

## 8. Phase 6 — Reduce Architecture Drift

**Priority:** P1  
**Estimated effort:** 2–4 days for a shared rules specification

The report identifies duplicated scoring rules in TypeScript and Python.

### 8.1 Create a shared scoring specification

Move configurable elements into a versioned shared specification, for example:

`shared/scoring_rules.json`

Possible contents:
- Keyword groups
- Disqualification patterns
- Signal weights
- Thresholds
- Direct/emerging opportunity rules
- Rule version
- Explanation templates or reason codes

Validate the specification on startup and define how unsupported versions are handled.

### 8.2 Add cross-runtime parity tests

Use one shared test dataset to verify that TypeScript and Python:
- Apply the same disqualification rules
- Produce equivalent signal values
- Apply the same thresholds
- Emit consistent reason codes
- Handle missing and malformed fields consistently

If some behavior must differ between runtimes, document the difference explicitly.

### 8.3 Avoid a premature full rewrite

Keep the current runtimes while the project is improving. Reassess whether both are needed after measuring operational complexity and deployment needs.

---

## 9. Phase 7 — Build a Better Lead Intelligence Experience

**Priority:** P1/P2

For each lead, present a useful summary rather than only a link and score.

Recommended lead detail fields:
- Original post, author, community, and timestamp
- Extracted business problem
- Potential solution
- Direct or emerging opportunity classification
- Buying-intent evidence
- Budget/deadline, if explicitly stated
- Skills and technologies involved
- Personalized match score
- Explanation of the score
- Unknown or uncertain information
- Suggested approach to the client
- Generated outreach draft
- Lead status and history

### 9.1 Add outcome analytics

Build reports showing:
- Which communities produce useful leads
- Which services attract demand
- Which opportunity categories receive replies
- Which score ranges perform best
- Time from publication to discovery
- User review and pursuit rates
- AI and infrastructure cost per useful lead

Only calculate conversion metrics when sufficient outcome data exists. Clearly distinguish missing outcomes from unsuccessful outcomes.

### 9.2 Keep outreach user-controlled

Generate personalized drafts, but require the user to review and send them. Avoid fully autonomous outreach until quality, user consent, platform rules, and message-delivery behavior have been carefully evaluated.

---

## 10. Future Source Expansion

**Priority:** P2 — after Reddit quality and reliability improve

Use modular source adapters so new sources can be added without rewriting the qualification pipeline.

Potential sources to investigate include:
- Hacker News hiring and project discussions
- Public job feeds and APIs
- Public business/community forums
- Other sources with suitable access methods and permitted use

For every source, verify current availability, terms, rate limits, and data-use requirements before implementation. Do not assume that a public page or feed permits unrestricted automated collection.

Each adapter should provide normalized posts, source-specific IDs, timestamps, canonical URLs, and source-health information.

---

## 11. Testing Strategy

Add tests alongside every improvement.

### Qualification tests
- Direct paid request passes.
- Business problem without explicit hiring language can enter the emerging-opportunity path.
- Explicit unpaid work is rejected when the user has excluded it.
- Missing budget is treated as unknown, not automatically zero.
- A relevant post is not rejected solely because a particular keyword is absent.
- Prompt-injection text inside a Reddit post cannot override system instructions.
- Every rejection has a consistent reason code.

### Ingestion tests
- Source timeout
- HTTP 429/rate limiting
- Empty and malformed responses
- Partial failure across multiple communities
- Cursor restart and recovery
- Duplicate posts
- Stale source results
- Fallback source selection and reporting

### Notification tests
- Duplicate outbox entries
- Retry and backoff behavior
- Permanent failure handling
- Quiet hours
- HTML escaping
- Telegram failure after queueing
- Recovery after worker restart

### Cross-runtime tests
Run equivalent scoring examples against both TypeScript and Python implementations and compare their results.

### Evaluation tests
Use a fixed, versioned labeled dataset to compare precision, recall, and false negatives before deploying scoring changes.

---

## 12. Suggested Implementation Order

### Sprint 1 — Observability and baseline
- [ ] Add stage-by-stage decision logs and reason codes.
- [ ] Record source-health and freshness metrics.
- [ ] Create a review queue that includes rejected and borderline posts.
- [ ] Label an initial representative dataset.
- [ ] Measure baseline precision and false negatives.

### Sprint 2 — Qualification quality
- [ ] Separate direct and emerging opportunities.
- [ ] Review the buying-intent hard gate against labeled examples.
- [ ] Distinguish positive, negative, and unknown evidence.
- [ ] Add explanations for classification and scoring.
- [ ] Add regression tests for false negatives.

### Sprint 3 — Feedback and personalization
- [ ] Add Relevant, Not relevant, and Pursued actions.
- [ ] Persist user feedback and lead-status history.
- [ ] Analyze results by user profile, source, and opportunity category.
- [ ] Tune rules only after evaluating changes on held-out examples.

### Sprint 4 — Source discovery and reliability
- [x] Add candidate-community evaluation.
- [x] Rank communities by measured yield and reliability.
- [ ] Test pagination, cursors, stale responses, and fallback behavior.
- [ ] Decouple ingestion and qualification if current execution limits justify it.

### Sprint 5 — Product intelligence
- [ ] Improve lead detail pages.
- [ ] Add source and outcome analytics.
- [ ] Add shared scoring rules and cross-runtime parity tests.
- [ ] Evaluate additional sources based on measured demand and permitted access.

---

## 13. Success Criteria

The project should be considered improved when evaluation demonstrates that it:

1. Finds more relevant opportunities in a representative labeled sample.
2. Reduces avoidable false negatives without creating excessive irrelevant alerts.
3. Identifies source failures and stale data visibly.
4. Avoids duplicate notifications during retries and restarts as far as practical.
5. Produces consistent scoring across supported runtimes.
6. Personalizes ranking based on user preferences and reviewed feedback.
7. Demonstrates that new communities or sources improve qualified-lead yield.
8. Measures costs and outcomes rather than relying on raw post counts.

Do not use the total number of scraped posts as the primary success metric. The goal is to deliver **more genuinely useful freelance opportunities with less noise and less wasted effort**.

---

## 14. Immediate Next Step

Implement **Phase 1 — Establish a Quality Baseline** before making large changes to the scoring model or adding many new sources.

The most important first question is:

> At which stage are relevant opportunities being lost: source ingestion, heuristic filtering, Jev classification, score thresholds, or notification delivery?

Once that is measurable, the next improvements can be prioritized using evidence from the actual system.
