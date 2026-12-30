# Item 5 — adaptive clarification

**Phase completed:** Focused question-relevance and follow-up corrections.

**Functionality implemented:**

- Existing checkout context and withheld payment findings no longer settle the client's sales decision or prematurely unlock provider questions.
- Withheld exclusions cannot suppress payment or account-linking questions.
- Explicitly different releases have independent sales prerequisites. A phase-one checkout decision cannot unlock phase-two provider selection.
- Recognized clear sales answers remove the repeated sales question from the active selection. Undecided answers remain open; conditional or negative purchasing wording does not count as positive sales confirmation.
- Existing ranking, priority explanations, localized text, independent questions, and five-question defaults are preserved. Overflow remains in source claims and is selected in later rounds; selection itself does not mutate or approve requirements.

**Files changed:** `src/generate/questions.ts`, `tests/generate.questions.test.ts`, this report and the workspace checklist. No shared API or persistence schema change.

**Root causes identified:** Sales detection accepted any confirmed non-exclusion, including existing Context and withheld findings. Prerequisite detection was global across releases. Raw recognized sales answers affected provider selection without removing the answered sales question.

**Tests executed:** New regressions reproduced the three behavioral gaps and a withheld-exclusion gap before correction. Tests also verify that eight questions survive two rounds of five and three without mutating the input.

**Actual test results:** Full suite outside the sandbox: 346 passed, 0 failed, 0 skipped. TypeScript and production build passed. Diff whitespace check passed. Existing bundler warnings remain.

**Remaining limitations:** Browser and live Gemini checks were not run. Direct sales-answer recognition is deliberately conservative and heuristic. This change targets the existing sales/provider prerequisite mechanism; it does not add questionnaires for every possible domain. Formal answer reconciliation remains in the existing answer pipeline, and selection does not imply approval.

**Dependencies on other team members:** None for these local changes.

**Git commit:** None. Work remains local on `generate-verify/pr13-review` alongside items 2–4.

**Next phase:** Item 6 — contextual recommendations and assumption tracking.
