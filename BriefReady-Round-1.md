# BriefReady | CodeOfDuty Round 1

Planning only. No implementation, interviews or product benchmarks have been completed.

## The decision we want to improve

A freelance web developer receives a message before quoting a job. Which work can they include, what is still tentative, and which answer could change the estimate most? Our first audience is independent web developers who scope and deliver their own projects. Small agency leads are a secondary audience. Both choices are hypotheses to verify.

## Evidence and limits

| Finding | What it supports | Limit |
|---|---|---|
| In the [NaPiRE study, Table 9, p. 17](https://arxiv.org/pdf/1611.10288#page=17), 109 of 228 respondents (48%) ranked incomplete or hidden requirements among their top five problems. 93 (41%) selected communication problems between team and customer. | Ask about omissions as well as ambiguous wording. | These are rankings by software organisations. They do not measure the percentage of projects that failed. |
| The [Scottish Trades Union Congress report, pp. 2 and 11](https://www.stuc.org.uk/resources/freelance-and-forgotten-a-report-on-worker-exploitation-in-scotlands-creative-industries.pdf#page=11) reports 805 survey responses across creative industries and a 59% finding on unclear or unreasonable expectations in freelance work. Respondents describe extra work without adjusted terms. | Investigate how freelancers record scope and changes. | Mixed employment statuses, one region and a broader creative sector. The measure combines unclear and unreasonable expectations. |

Neither establishes local demand, willingness to pay, or that a better brief prevents disputes. Some changes reflect genuine new needs or bargaining power. The product can document scope, but cannot enforce it.

## Alternatives and originality

Public product descriptions only. No hands-on comparison has been performed.

| Alternative | What it already offers | What to compare |
|---|---|---|
| [Granotic Brief from Emails](https://granotic.com/marketplace/client-brief/brief-from-emails) | Pasted correspondence, separation of fact and inference, conflicts, assumptions and up to three immediate questions | Can a reviewer trace each commitment to the exact passage and keep tentative items out of the checklist? |
| [BriefCraft](https://trybriefcraft.com/) | Freelancer intake, vague terms, gaps, clarification questions, draft scope, exclusions and risks | Does the question set change appropriately between repair and new build requests? |
| Manual review and a general LLM with the same instructions | Practical baselines for the same task | How many unsupported commitments survive, and how long does checking take? |

Avoid claims of being first. The proposed advantage is that a freelancer can inspect the evidence for every item they quote and see why the first question matters.

## Three improvements to demonstrate

1. **Trace each commitment.** Selecting a checklist item reveals the exact source passage. A quoted number with pending approval stays unclear. Explicit exclusions remain visible as constraints and never become delivery tasks.
2. **Adapt questions to the job.** For a broken login on an existing site, ask for reproduction steps if absent. For a new clothing website, ask whether it needs purchasing before raising provider choices.
3. **Explain priority.** Show which decisions each answer unlocks. Whether customers can buy online changes the estimate and determines whether checkout questions apply. Count relevant blocked decisions and break ties by rework risk. Treat this ranking as a hypothesis.

## Illustrative demo for judges

> Build a modern website for our clothing label with a contact form. We will supply photos. ₹25,000 is pending approval. Need it ASAP.

Confirmed work includes the website and contact form. The client supplies photos. Design direction, approved budget and delivery date remain “To be confirmed.” Online buying is an open decision. Ask whether visitors should buy online or just browse, and explain its effect on scope.

Repeat with only “₹25,000 is approved” replacing the pending statement. The budget should change and its clarification should disappear. The deliverables must stay unchanged. Then switch to an existing login bug and check that shopping and page-count questions disappear.

## Interview plan before the build window

Recruit five freelance web developers who recently estimated client work, including both fixes and new builds. This is a proposed discovery sample, not a representative survey. Ask for 15 minutes. Explain the purpose, ask permission to take notes, and allow participants to skip any question. Use paraphrased examples with identifying details removed. Do not collect private client threads.

1. Walk me through the last request you priced, from the first message to the estimate.
2. What was explicit? What did you have to decide or ask about?
3. What changed after quoting, if anything? Was it a new request or a misunderstanding?
4. How did you check what had been agreed? What did that take in time or effort?
5. Which question, if answered earlier, would have changed your estimate?
6. What do you use today, and what client material would you avoid putting into an AI tool?

After the unaided interview, read the demo aloud. Ask what they would include, exclude and ask first. Record participant code, job type, existing process, concrete incident, consequence, workaround, privacy limit and counterexamples. Separate their words from team interpretation. If most examples involve later changes despite clear initial agreement, reconsider the prevention claim.

## Evaluation after permission to build

Prepare a pilot of 12 synthetic requests across new builds, fixes, additions and mixed tasks. Include conflicting dates, pending budgets, negation, requests embedded in quoted replies and attempts to instruct the model. Two reviewers independently label expected commitments, exclusions, evidence spans and critical questions before seeing outputs. Resolve disagreements and retain a held-out subset.

Compare manual review, a strong fixed prompt with the same model, BriefReady and Granotic where available. Use identical synthetic inputs, rotate conditions across participants so nobody sees a case twice, and hide tool names from scorers. Compare shared tasks only. Report missing capabilities separately. No private inputs in external tools.

| Measure | Scoring |
|---|---|
| Unsupported commitments | Count unsupported items in the brief and checklist, including incorrect owners, numbers and dates. Report totals and rates. |
| Confirmed coverage | Correct confirmed requirements included divided by all labelled confirmed requirements. Prevent an empty brief from winning. |
| Evidence | Score exact quote matches separately from human judgement that the passage supports the claim in context. |
| Clarifications | Count critical gaps covered by the first three questions, duplicates, irrelevant questions and questions already answered. |
| Effort | Median time to a reviewed scope and questions, including manual corrections. |

Proposed demo gates are zero unsupported commitments, valid exact spans for all confirmed and unclear items, and at least 90% confirmed coverage on the pilot. These are targets. Report raw counts, failures and exclusions. If the workflow cannot improve on the fixed prompt without sacrificing coverage, narrow the claim to the specific benefit actually observed.

## Delivery plan and disclosure

Once permitted, four owners cover Understand (source and context), Analyse (evidence and status), Generate (brief, checklist and questions) and Verify (review, editing, copying and testing). Integrate one pasted request first. Test the mandatory workflow before optional modalities. Keep source text separate from edits and disclose external model processing before submission.

Planning assistance used Codex for research and synthesis and Claude Code for critique of positioning and experimental design. The team should record subsequent AI use, external services and reused materials separately.
