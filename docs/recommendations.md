# Item 6 — contextual recommendations and assumptions

## Implemented engine contract

`Result.recommendations` and `Result.assumptions` are optional arrays for compatibility with older saved analyses. New analysis and answer reconciliation populate both through `recommend(claims, verification)` in `src/generate/recommendations.ts`. Empty arrays mean no supported recommendation applies. No provider calls or dependencies are added.

The focused rules cover contact/enquiry options, login integration when verified context establishes existing authentication, and investigation before performance optimization. Inputs must be eligible, verified findings. Confirmed exclusions filter proposed options. Existing static/runtime uncertainty is retained; no file paths, runtime results, money, dates or numerical improvement promises are invented.

Each recommendation contains:

- `id`, `requirementIds`, `solution`, `reason`.
- `alternatives`: objects containing `solution`, `benefit`, `limitation`, and relative `complexity` (`lower` or `moderate`). The first option is the suggested solution.
- `evidence`: existing claim IDs and exact source spans.
- `assumptionIds` and `requiredDecision`.
- `status`: `suggested`, `selected` or `rejected`.
- `requiresScopeApproval: true`.

Each assumption contains `id`, `recommendationId`, `requirementIds`, `kind: technical_assumption`, `statement`, `reason`, and `status` (`pending`, `confirmed` or `rejected`). Its statement is explicitly a prerequisite to evaluate, not an established source fact. Explicit client statements remain in the existing claims registry rather than being relabeled assumptions.

`chooseRecommendation(advice, id, selected | rejected)` and `resolveAssumption(advice, id, confirmed | rejected)` return updated advice without mutating inputs. These are local reasoning helpers, not authenticated client-decision endpoints. Choosing an option never confirms its assumptions. Neither operation modifies requirements, tasks, scope approvals or readiness.

## Integration handoff

**Shreya:** Display suggestions separately from agreed scope. Render each option's benefit/limitation and required decision, and show assumptions as pending until explicitly resolved. Link evidence through the existing claim/source navigation. The Register assumption ledger currently shows its existing demo; this change does not replace that UI or wire selection controls.

**Madhur:** The existing loose result schema can retain these optional fields with project state, but advice fields submitted by a browser must never authorize scope or tasks. An authenticated, revision-bound decision history for recommendations and assumptions needs a backend contract before representing these local states as recorded client decisions. Existing formal approval routes remain authoritative.

**Tanishq:** Source findings and current verification remain the only basis for these rules. No repository scan observations are inferred. Verified existing authentication context is required for coexistence/replacement advice.

## Refresh and limits

Analysis and answer reconciliation regenerate advice from current claims, resetting advice statuses to suggested/pending. This intentionally avoids carrying decisions across changed requirements. Frontend review/flag changes should regenerate advice against the current verified claim set before displaying it. IDs identify advice within the current result, not durable cross-revision decisions.

This is a small deterministic engine, not a comprehensive architecture recommender. UI controls, authenticated decision persistence, historical assumption tracking and codebase-aware reuse suggestions remain integration/future work. Live Gemini and browser tests were not run for this engine change.

## Validation

Six focused tests cover evidence, alternatives, exclusions, unsupported work, existing-authentication context, non-mutating selection and assumption resolution, approval separation, performance uncertainty and answer refresh. Full-suite/build results are recorded in the workspace checklist.

Final validation: 352/352 tests passed outside the sandbox, 0 skipped. TypeScript, production build and diff whitespace checks passed. Existing build warnings remain.
