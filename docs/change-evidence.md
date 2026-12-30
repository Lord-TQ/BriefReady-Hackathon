# Change evidence handoff

The version 2 scan response now includes optional changes and imports lists. Older saved scans have neither. Re-scan to obtain them. Each change is a review proposal, never approval, task creation or proof of runtime behavior.

- Understand supplies action (Add, Modify, Remove, Preserve), feature, source (exact quote and Unicode code point offsets in request), matched requirementIds, snapshot, files, evidence IDs, grade, reason and reviewRequired. Match by repository.id and snapshot before resolving evidence in observed. An empty requirement list means no confident binding. Never reuse an ID across scans.
- Analyse can compare the current request to the saved request and resolve requirement IDs against the matching analysis. Reanalyse on change. A missing match only describes the inspected subset. Bounded scans can have unknown coverage.
- Generate and Verify can ask whether an existing candidate should be reused or preserved. Validate the source span and observed lines before relying on an excerpt. Keep approvals on the project service. No readiness change is inferred from the scanner.
- The client displays source matches, indirect configuration or path evidence, and unknown or absent evidence separately from optional Gemini interpretations. Imports trace direct static relative references resolved inside the inspected inventory. Dynamic resolution, shadowed aliases and runtime behavior need manual review.

Deterministic parsing is bounded to 100 clauses and 32 suggestions, 16 evidence IDs each and 2,000 import links. Only simple template parameters are mapped. Requests with uncertainty or ambiguous negation may be omitted. The existing 500 file, 8 MiB inspected and 16 MiB archive defaults remain. Existing privacy filters apply. Run node --import tsx --test tests/change-evidence.test.ts for the language, snapshot and linkage fixtures.
