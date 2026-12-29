# BriefReady | System design and team handoff

Planning document for CodeOfDuty. The official build window must be confirmed before implementation. No product, deployment or measured results are represented here.

[Round 1 research](BriefReady-Round-1.md) · [Acceptance and demonstration plan](BriefReady-Acceptance-Plan.md)

## What the user should be able to do

A freelancer preparing an estimate pastes one request, checks the basis of each proposed commitment, edits a brief and copies three outputs independently. A reviewer should be able to answer “Where did the client say that?” without searching through the entire message. The client questions should cover the decisions most likely to change the quote.

**Release boundary.** Pasted text is the first complete product. Voice, screenshots, PDF, collaboration, history and integrations wait until all mandatory checks pass. No client communication is sent automatically. A checked task means the user marked progress. It never implies client acceptance.

## Proposed choices and trade-offs

| Decision | Reason | Cost or reconsideration trigger |
|---|---|---|
| React, TypeScript and Vite, with simple CSS and a native text editor | One interactive workspace needs selection, editing and clipboard support. Static assets can share the API origin. | Next.js adds little for a single private screen. Revisit it for server-rendered public pages. Rich formatting can wait. |
| FastAPI, Pydantic and ordinary Python functions | Validate structured model output and isolate each UAGV stage for inspection. | Adopt a workflow framework only if resumable branches become necessary. |
| One structured-output provider behind an adapter | One integration limits initial setup. Choose a model during the permitted window using the same pilot, price and latency conditions. | A fresh review call to the same model can share biases. Track errors separately from deterministic failures. |
| Exact string validation, targeted language rules and small domain guides | Offsets, duplication, numeric consistency and inclusion rules can be checked predictably. | Rules alone cannot establish the meaning of negation, revisions or references. Preserve ambiguity when review cannot resolve it. |
| Session memory, no accounts or database | One request does not require cross-session storage. | Refresh can lose work. Tell users before they start. User-controlled copy is the first way to save. |
| Pytest and Playwright after the window opens | Separate reasoning checks from full browser tasks. | Model variability requires repeated live runs in addition to predictable offline checks. |

## The four handoffs

### 1. Understand — owner 1

Preserve the exact text received from the editor in a read-only source version. Reject blank input and explain size limits before submission. Never silently truncate. Segmentation uses a working view with positions mapped back to the source. Keep speaker names only when supplied. Treat unknown speakers as unknown.

The model proposes atomic claims and supporting excerpts in one extraction pass. Identify the domain, state, scope level, deliverable type and one or more work intents. A domain inference guides questions only. Existing React technology is context unless the client explicitly requires its use. Split adding login and repairing a dashboard into separate tasks. Attach shared budget or schedule constraints once, with links to both tasks when applicable.

**Handoff:** original version, ordered source segments, provisional work items, quoted candidate claims and context. No commitments yet.

### 2. Analyse — owner 2

Each claim records its work item, category, subject, action, polarity, conditions, owner if stated, status, rationale and evidence. Every passage retains the source version, exact quote and start-inclusive, end-exclusive position. Use Unicode code-point positions in the shared representation. The browser must translate positions for text selection. Repeated quotes require surrounding context to identify the correct occurrence.

| Status | Required proof | Permitted use |
|---|---|---|
| Confirmed | Exact passage and clear support in context | Appropriate brief section. Only positive agreed work enters the checklist. |
| Unclear | Exact passage or passages and a specific uncertainty | Decision register and possible question. Keep the corresponding brief field unresolved. |
| Missing | Relevant decision and explanation of what it affects | Decision register and possible question. No invented source. |

An invalid quote is a failed extraction. Repair it or withhold it with a review warning. Do not disguise it as a missing client decision. Clear exclusions are confirmed constraints. Distinguish desired features from existing ones, suggested prices from approved budgets, and target dates from commitments. Preserve currency, units, qualifiers, ranges and milestone names. A maximum is a ceiling. Never convert it into a fixed price.

Resolve apparent conflicts only when an explicit correction clearly replaces the same fact. Retain both passages for inspection. Two dated milestones can coexist. A disagreement on a single milestone without a clear correction stays unclear. A question asked by a designer cannot establish a client decision.

**Scope selection.** Combine common decisions with relevant task and domain decisions. Remove resolved items, merge duplicates and suppress questions whose premise is still unconfirmed.

| Work context | Relevant decisions | Avoid |
|---|---|---|
| New clothing website | Showcase or sales, pages, content owner, launch target | Payment gateway before sales are requested |
| Existing login failure | Expected result, observed failure, reproduction steps, affected environment | Site map or redesign |
| Add Google login | Account linking, existing authentication, acceptance conditions | Assuming a full rebuild |
| Dashboard performance | Affected view, measurement conditions, acceptable loading time | Treating “fast” as a numeric target |
| Logo design | Intended use, file formats, brand references, approval owner | Hosting and software stack |
| Unknown service | Desired result, essential constraints and acceptance | Guessing a product category |

**Handoff:** validated claims, unresolved decisions, applicable task links, excluded candidates and reasons for warnings.

### 3. Generate — owner 3

Compile the brief from verified claim references. Keep overview, scope, deliverables, features, constraints, budget, dates, client responsibilities, developer responsibilities and acceptance criteria separate. Use “To be confirmed.” for unresolved fields. Keep the reason in a separate decision register. Do not turn suggested answers or illustrative examples into commitments.

For each actionable deliverable or feature, offer one checklist entry traceable to the same claim. A budget, deadline, pre-existing feature or exclusion is never a work item. Include owners only when established. An unresolved owner does not erase a clear task.

For questions, link each decision to the affected work and decisions it blocks. Count distinct affected items once, handle circular dependencies as a group, and avoid counting repeated mentions as impact. Put contradictions that prevent quoting first, then decisions that change scope or block multiple tasks. Use rework exposure, explicit urgency and source order to break ties. Merge equivalent questions and retain at most five. Explain priority in the workspace, but copy only client-facing language. An empty list is acceptable.

**Example.** Whether visitors can buy online determines whether to discuss checkout. Ask about sales first. If sales are explicitly excluded, skip payment questions entirely. If payments are confirmed and the provider is already stated, avoid asking for the provider again.

### 4. Verify — owner 4

Recheck all source links, amounts, units, owners, dates and checklist eligibility. Compare the original against the proposed output in a separate semantic review pass to catch omitted work and unsupported interpretations. The reviewer sees original context and claims without the extractor's rationale. It can challenge a claim but cannot silently add scope.

Allow one targeted repair, then recheck the entire result. Cap normal processing at extraction and review, with at most one extra inference for repair. Any changed semantic claim requiring further independent verification stays withheld or unresolved. Never promote a claim after a review timeout. Explain incomplete review and allow retry without losing the request.

**Human review.** Keep three requirement statuses. Track user authorship separately. Editing “10 pages” to “15 pages” creates a labelled user change, preserves the original and removes the source-confirmed badge from the edit. Keep that label in copied drafts. Manual additions do not enter the verified checklist. Offer restore and separate copying of source-backed material.

A changed request creates a new version. Mark previous results stale immediately and prevent accidental copying as current. Keep previous edits available for comparison. Preserve completion only for unchanged tasks after review. Ignore late responses for older versions. A new unrelated request starts with a clear workspace.

## Workspace and failure behaviour

1. **Intake.** Show one paste area, a synthetic example, processing disclosure and clear action. Preserve line breaks. Use a visible character count.
2. **Review.** Place original text alongside grouped findings. Selecting evidence highlights the exact passage and moves focus appropriately. Missing items show a reason. Provide text labels in addition to colour. Stack panels on small screens.
3. **Deliver.** Show editable brief, checklist and ranked questions with independent copy controls. Report success only after clipboard confirmation. Provide selectable text if copying fails.
4. **Recover.** Preserve input on errors. Explain malformed output, rate limits and provider unavailability without exposing internal payloads. Never substitute a canned result for a failed analysis.

Treat client content as data. Give the model no tools or external actions. Render text as inert content, keep service credentials on the server, limit request size and frequency, isolate sessions and omit raw requests from analytics and error logs. Describe external processing before submission. Verify provider retention settings before making privacy promises. Use synthetic examples for judging and avoid sending sensitive client information.

## Delivery sequence once permitted

| Portion of available build time | Integration checkpoint |
|---|---|
| First 15% | Agree on terms, evidence positions, ownership and one shared example. Confirm model access and deployment feasibility. |
| 15–45% | Demonstrate one real paste through all four stages with working edit and copy. Integrate early enough to detect broken handoffs. |
| 45–65% | Run mandatory checks. Fix source errors, checklist leakage, conflicts, stale edits and missing outputs before expanding scope. |
| 65–80% | Deepen task-specific questions and dependency explanations. Compare against the baseline. |
| Final 20% | Freeze features, rerun checks on the deployed build, document limitations and disclosures, rehearse and retain a labelled backup demonstration. |

If time contracts, remove optional inputs, formatting and orchestration first. Preserve quotation integrity, uncertainty labels, human editing, all three copy actions and verification. Team members own the four stages above, but every handoff should be reviewed by its recipient.

## Later extensions

Voice requires timestamped transcription and a way to resolve uncertain words. Screenshots require region references and separation of visible UI from requested functionality. PDFs need page references and handling for unreadable pages. Each modality must pass its own evidence and deletion checks before it can supply confirmed claims. Do not advertise any modality until demonstrated.
