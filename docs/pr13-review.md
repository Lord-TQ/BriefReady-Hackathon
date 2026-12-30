# PR #13 Generate and Verify review

Reviewed PR #13 merge `c05e150` against its first parent, with fixes applied on current `main` baseline `c6997f4`. Scope: question selection and ranking, dependency traversal, readiness, deterministic verification, eligibility, and the server approval/readiness handoff. This is a code and regression-test review, not live Gemini validation.

## Findings and fixes

1. **Invalid evidence coordinates passed verification.** `Array.slice` truncates fractional positions, treats NaN as zero, and clamps an oversized end. An exact resulting quote therefore did not prove the submitted coordinates were valid. The quality gate now requires integer coordinates, a nonempty interval, and bounds within the Unicode code-point source. A regression covers fractional starts/ends, NaN, Infinity and oversized ends.
2. **Readiness accepted dependency details for different work.** The evaluator checked the lookup key but did not validate the summary's task and claim identities. A mismatched summary with no blockers could release an otherwise approved task. It now treats mismatched identities like missing dependency information and blocks development. A regression independently changes each identity.

Both new regression tests failed before the fixes and passed afterward. These are validation gaps in shared helpers; the review does not establish exploitation through the current HTTP endpoint, which constructs the graph on the server.

## Preserved behavior

- Unsupported confirmed findings are reopened and retained for correction; eligibility controls brief/checklist inclusion.
- Confirmation, verification and client approval remain separate. Readiness requires a current approval covering the requirement wording.
- Requirement/task revocations and rejections take precedence; stale revisions and other projects cannot supply approval when project identity is supplied.
- Missing dependency entries block readiness. Direct and indirect hard blockers propagate; unrelated tasks remain independent.
- Phase-specific exclusions preserve later-release work and questions. Independent questions remain distinct and priorities remain consistent across outputs.
- The existing server endpoint remains authoritative; no parallel readiness engine or schema was introduced.

## Validation

- Targeted eligibility, approval, graph, priority and quality-gate suite: 36 passed, 0 failed.
- Full regression suite outside the sandbox: 337 passed, 0 failed, 0 skipped (23.51 seconds).
- Production build: passed TypeScript and Vite. Existing large-bundle and Lucide module-directive warnings remain.
- Browser and live Gemini tests were not run for these internal validation changes. The checkout omission remains item 3, outside this review's fixes.

Changes are local on `generate-verify/pr13-review`; no commit, push or remote mutation was performed.
