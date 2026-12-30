# Checkout omission: item 3

## Reproduced failure path

Using controlled provider responses, Gemini extraction returns Outlook login but omits the repair request. The local extractor identifies the repair, but Gemini mode previously used local findings only for specific conflict/example restoration. No checkout candidate reached independent review. Scope Replay's `taskFindings` requires an existing fragment of the repair, so it could not recover a completely missing finding. The same loss can follow unsuccessful targeted correction. A review rejection also removed the candidate from the findings entirely.

These are reproduced pipeline paths, not a diagnosis from a fresh live Gemini trace.

## Change

Before independent review, reuse grounded local repair findings absent from the provider results. Validate their evidence with the existing checks. For complex repair clauses that local task extraction cannot classify (such as preserving payment providers), submit the literal clause as an Unclear Scope question. The existing review call sees these candidates; no new provider calls are added.

If the reviewer rejects a repair, preserve its literal source passage as an Unclear Scope item marked `withheld: human_review`. This cannot enter the actionable checklist. It remains available to Scope Replay to ask about the prior exclusion. Reviewer rejection diagnostics remain intact.

## Validation

- New regressions failed before the fix and passed afterward.
- Main scenario checks separate Outlook and checkout decisions, anchored evidence, blocked checkout proposal, unchanged revision tasks, preserved dashboard and budget, and rejected findings excluded from the checklist.
- Paraphrases cover improvement, checkout page repair with payment-provider preservation, cart repair and dashboard optimization. Negative, tentative and conditional checkout requests do not become actionable work.
- Complete deterministic/mocked-provider suite: 340 passed, 0 failed, 0 skipped. Production build and diff checks passed. Existing build warnings remain.

## Limitations

No local `.env` or `GEMINI_API_KEY` was present. `LIVE_MIXED` and live fitness checks were not run. Live provider variability, browser integration and Hindi/Marathi recovery remain unverified. This targeted repair recovery is not general omission recovery for arbitrary requirements. That remains item 4.

Changes remain local on `generate-verify/pr13-review`, alongside the uncommitted item 2 changes. No commit or push performed.
