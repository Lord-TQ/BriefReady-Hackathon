# Frontend audit and integration
Base 56a0f6a from PR 4 includes PRs 2 and 3. PR 1 proposes frontend ownership of main, styles and UI interactions. The current branch contains all remote Understand heads. No frontend branch existed at inspection. Baseline 176 passing tests and successful production build. Edge at 4174 displayed Request, Analysis, Brief, Scope Replay and attachments.

Phase 1 checklist
- Audit main.tsx, AnswerForm, ReplayPanel, Importer, origin, Result and browser tests.
- Keep the current React workspace mounted when navigating. Isolate project presentation.
- Share accessible controls and visual tokens.
- Add navigation destinations and project settings.
- Create and open in-memory projects with a labelled sample dashboard.

Existing functionality includes review, editing, exports and questionnaire controls. Only config, analyse and transcribe are served. Project storage, approvals, history and authorized roles depend on Madhur. Readiness and dependency values depend on Abdulla. The navigation can link to existing work and describe unavailable destinations. Sample progress is independent of user activity. Tanishq owns the input processors and evidence contracts. Keep the existing questionnaire and its links intact.

Phase 2 checklist
- Extend existing file picker and recording with drop, validation, status and explicit retries.
- Review original and edited cues with media playback.
- Render language tags, source and interpretations.
- Render typed meeting events.
- Show input and coverage warnings with recovery guidance.
- Explain withheld candidates and repairs.
- Link exact quotes to revisions and attachment locations.
- Handle interrupted analysis, stale responses and retries.

## Phase 1 report
The dashboard uses session projects, project settings, filters, latest activity, unresolved counts and a labelled demo row. Request stays the initial route for compatibility. Client, developer and lifecycle navigation gives access to the existing workspace and identifies missing integrations. Full role and lifecycle flows await phases 4 and 5. Refresh clears the session. Avoid using these drafts as persistent project records.

Files include docs/frontend.md, src/Artwork.tsx, src/Projects.tsx, src/main.tsx, src/ui.tsx, src/product.css and tests/product.mjs. Commits ddd94df through 32bb5ad. Production build, existing Edge suite and session navigation checks passed at this checkpoint.

## Phase 2 report
The importer retains the existing readers, consent and media controls. It adds drop, file status, retries, cue review and original file access. The workspace consumes Result fields for meeting notes, diagnostic details, location references, language tags and coverage. Synchronous requests expose waiting, cancellation and recovery. The provider can continue working after browser cancellation. Source language is shown when returned. English interface copy remains. No separate translation or progress engine was added.

Files include src/main.tsx, src/import.tsx, src/SourceReview.tsx, src/product.css, src/ui.tsx and tests/product.mjs. Commits 01d1b5f through 4b7f52d. The existing browser test caught a transcript sizing regression. Grouping controls with each cue corrected it.

## Verification and handoff
Run npm test, npm run build, then npm start and in another terminal npm run test:browser and node tests/product.mjs. Set TEST_URL to the running origin if different from port 4173. In this run 176 unit tests passed, the production build passed, the original Edge suite passed and tests/product.mjs passed at 1366, 768, 375 and 390 pixels. The new checks cover project isolation, a Markdown drop, transcript edits, Hindi, Marathi, Hinglish and Bengali in one source, meeting decisions and mocked Gemini interruption, retry and diagnostics. Media responses were mocked. Live transcription and language accuracy were outside these frontend checks. No hosted rollout. The standalone catalogue and quiz remain outside scope.

Next approval gate covers Phase 3 requirement intelligence and Phase 4 client and developer workspaces. Approval records, conflicts, assumptions, role data and persistence require the respective engine and backend contracts.
## Phase 3 checklist
Review register, work items, exclusions, conflicts, assumption ledger, decision drafts, editor navigation, revision records and traceability. Use Result and existing section, replay and conflict outputs. Approval, assumption and revision services are missing. Keep session proposals outside project truth.
## Phase 4 checklist
Connect client and developer navigation to one mounted project. Reuse request, attachment, review and brief controls. Pass the current Result, claims and edits through the same component. Share drafts across views. Check stale data, project isolation, filters and mobile overflow. Backend role authorization, approvals, task dependencies, milestones and feedback delivery remain unavailable.
