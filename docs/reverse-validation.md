# Item 7 — reverse requirement validation

## Reasoning interface

`Result.understandingChecks` contains one source-linked check per non-Missing finding with valid evidence. New analysis and answer reconciliation regenerate the checks. Verified interpretations get a concise “We understand…” statement. Unverified or unclear interpretations show the literal source passage as unresolved instead of repeating an unsupported interpretation. Every check retains exact quotes, category, requirement ID and verification status; exclusions and conditional source wording remain visible in evidence.

The outcome values are `correct`, `correct_with_changes`, `incorrect`, and `undecided`. These represent understanding feedback, not formal scope approval.

`respondToUnderstanding(checks, checkId, response, currentClaims)` returns updated checks, affected requirement IDs, affected explicit decision IDs, `requiresReconciliation`, and `requiresScopeApproval: true`. It supports partial correction of one check without changing unrelated checks or source findings. Each check retains its feedback history in the returned data. A correction must contain 1–2000 nonblank characters. Unknown/duplicate checks, reused IDs with changed interpretations or evidence, and invalid response combinations are rejected.

For a changed, rejected or undecided interpretation, `requiresReconciliation` remains true. If the original finding was unverified, even a `correct` response requires reconciliation and retains its original verification status. Related conflict members are included in affected requirements so a correction cannot silently settle only one side.

## Integration requirements

**Shreya:** Display the statement with its supporting evidence and four outcome choices. Ask for correction text only for `correct_with_changes`. Show unresolved wording as unresolved. These helpers do not implement the interactive UI, send messages or record an authenticated client response.

**Madhur:** Record feedback against the authorized project and current revision before calling the reasoning helper. For responses requiring reconciliation, append the client's correction as new source evidence and use the established analysis/answer or revision process. Do not keep a task actionable on the basis of a superseded interpretation. Review and approval remain separate server-managed steps. The helper itself intentionally does not rewrite requirements, revoke approvals, save history or change readiness.

Optional result fields fit the existing loose saved-result schema, but browser-supplied statuses, history and `basis` are untrusted data. `basis` is a comparison value for the current claim wording and evidence, not an authentication mechanism. Durable revision history requires the backend contract. Reanalysis regenerates pending checks; it does not carry old understanding decisions into changed scope.

## Validation and limits

Six focused tests cover independent requirements and exclusions, partial correction without mutation, confirmation versus approval, uncertainty and condition preservation, rejected/undecided history, stale requirements, and unsupported interpretations. Complete test/build results are recorded in the workspace checklist.

Final validation: 358/358 tests passed outside the sandbox, 0 skipped. TypeScript, production build and diff whitespace checks passed. An earlier concurrent test/build run hit one dev-server `ECONNRESET`; the complete suite passed when rerun without the concurrent build. Existing bundler warnings remain.

This is the Generate/Verify reasoning component. Interactive UI, authenticated feedback persistence and automatic correction reconciliation remain explicit team integration work. Live Gemini and browser checks were not run for this component.
