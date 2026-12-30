# Item 4 — focused omission and hallucination safeguards

## Changes

The semantic review's `omitted` flag previously produced only a generic warning and an unlocated diagnostic. It now triggers a bounded comparison against source-backed local findings. Missing material is retained as specific, quoted human-review items with exact evidence locations. Matching requires compatible categories, overlapping evidence and a supported restatement, so an unrelated finding sharing a broad quote does not automatically establish coverage.

Recovery considers source findings other than Context, generic Scope or Missing decisions. Each candidate passes the existing evidence checks. At most 25 items are recovered per analysis, with no additional provider calls. Recovery occurs after independent review and therefore keeps every recovered item Unclear with `withheld: human_review`; it never establishes verified or approved scope.

Rejected interpretations now retain the literal source passage as a withheld Scope question. The rejected interpretation remains in extraction diagnostics, including its original value and evidence. It does not enter agreed briefs or actionable checklists. Existing eligibility, grounding, numeric, currency, negation, condition and readiness checks remain active.

## Tests

New regressions first failed against the previous code and then passed. They check omitted contact-form work, checkout exclusion, budget and deadline, exact evidence locations, the two-call provider budget and rejected hallucinations excluded from actionable tasks. The targeted suite also exercises checkout recovery, milestone separation, vague qualities, named examples and spoken requests.

The initial full run caught three speculative local-recovery regressions. Recovery was narrowed to independently flagged omissions; all original assertions were preserved.

Final validation: 342/342 tests passed outside the sandbox, 0 skipped; TypeScript and production build passed. Existing bundle-size and Lucide directive warnings remain.

## Limits

This is bounded human-review recovery, not automatic confirmation of missing requirements. The local extractor is heuristic and may miss source content, particularly unfamiliar or multilingual phrasing. If no reliable missing passage is identified, the original omission warning remains. A reviewer that incorrectly reports complete coverage can still miss non-repair requirements. No benchmark improvement or general completeness guarantee is claimed.

No Gemini credentials are configured locally; live Gemini and browser checks were not run for this change. Application APIs and persistence contracts are unchanged. Changes remain local, uncommitted, on `generate-verify/pr13-review`.
