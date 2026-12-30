# Understand v2 development checklist
Base 6e2a9ea. All 21 remote branches checked. No later scanner changes. Baseline 156/156 and build passed. Each entry below records the changed files (plus this log), cumulative focused tests and type check.

1. Read-only local, GitHub and archive inputs
2. Separate declarations from source signals
3. Extract architecture and routes
4. Grade feature evidence
5. Rank provisional matches
6. Bound Gemini interpretation
7. Preserve multilingual requests
8. Validate evidence and snapshot references
9. Measure and bound work
10. Exercise privacy and hostile inputs
11. Attach a validated optional context
12. Compare snapshots
13. Evaluate and document the handoff

## 1. Read bounded local trees and GitHub or uploaded ZIP snapshots without extraction

docs/codebase-log.md, package-lock.json, package.json, src/understand/repository.ts, tests/codebase-v2.test.ts

Focused tests pass 3. TypeScript passed.

## 2. Separate manifest and lock declarations from imports and deployment configuration

src/understand/technology.ts, tests/codebase-v2.test.ts

Focused tests pass 5. TypeScript passed.

## 3. Parse JS and TS syntax trees and collect framework routes, models and symbols

src/understand/architecture.ts, tests/codebase-v2.test.ts

Focused tests pass 7. TypeScript passed.

## 4. Grade feature signals conservatively and keep Google and password sign-in separate

src/understand/features.ts, tests/codebase-v2.test.ts

Focused tests pass 8. TypeScript passed.

## 5. Rank request topics by calls, endpoints, symbols, dependencies and paths

src/understand/architecture.ts, src/understand/relevance.ts, tests/codebase-v2.test.ts

Focused tests pass 9. TypeScript passed.

## 6. Constrain optional Gemini review to consented evidence links with local fallback

gemini.ts, src/understand/codeReview.ts, tests/codebase-v2.test.ts

Focused tests pass 10. TypeScript passed.

## 7. Reuse multilingual claims and preserve original text for technical retrieval

src/understand/relevance.ts, tests/codebase-v2.test.ts

Focused tests pass 11. TypeScript passed.

## 8. Anchor observed facts to exact source fragments and a content-addressed inventory

src/understand/codebase.ts, tests/codebase-v2.test.ts

Focused tests pass 12. TypeScript passed.

## 9. Bound evidence volume and reuse parsed content in small serial batches

src/understand/codebase.ts, tests/codebase-v2.test.ts

Focused tests pass 13. TypeScript passed.

## 10. Reject risky inputs and suppress secret-like identifiers before handoff

src/understand/codebase.ts, src/understand/repository.ts, tests/codebase-v2.test.ts

Focused tests pass 16. TypeScript passed.

## 11. Validate optional Understand context and expose local, ZIP and GitHub CLI modes

scripts/inspect-source.ts, src/types.ts, src/understand/codeContract.ts, src/understand/codebase.ts, tests/codebase-v2.test.ts

Focused tests pass 17. TypeScript passed.

## 12. Compare same-project snapshots and distinguish partial scans from deletions

src/understand/codeChanges.ts, tests/codebase-v2.test.ts

Focused tests pass 18. TypeScript passed.

## 12a. Reduce incidental call matches and retain multiple imports per line

src/understand/architecture.ts, src/understand/features.ts, src/understand/technology.ts, tests/codebase-v2.test.ts

Focused tests pass 19. TypeScript passed.

## 13. Measure eight separate synthetic cases, six safety checks and a bounded 600-file scan

docs/codebase-first-run.json, tests/codebase-holdout.json, tests/codebase.bench.ts

Focused tests pass 19. TypeScript passed.

## 13a. Separate checkout sessions from login and restrict review choices per excerpt

src/understand/codeReview.ts, src/understand/features.ts, tests/codebase-v2.test.ts

Focused tests pass 20. TypeScript passed.

## 13b. Keep consent flags separate from client text and verify inventory kinds

scripts/inspect-source.ts, src/understand/codeContract.ts, tests/codebase-v2.test.ts

Focused tests pass 21. TypeScript passed.

## 14. Document the UAGV handoff, CLI, preliminary measurements and remaining limits

README.md, docs/codebase-live.json, docs/codebase-local.json, docs/codebase.md

Focused tests pass 21. TypeScript passed.
