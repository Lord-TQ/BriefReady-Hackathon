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
## Phases 3 and 4 review

### Phase 3 · Requirements
Open Requirements, analyse a request, then use the register above the evidence panels. Search source quotations or values, filter by category or status, and sort by priority. Work items and project constraints come from Understand. Exclusions have their own view. Trace uses exact evidence spans, claim IDs, work item references and generated section IDs. Inspect opens the source. In Brief, jump to any section and inspect generated text even after editing.

Conflicts use the current pipeline's explicit reason strings and shared questions. New engine wording will require stable conflict identifiers. Draft a choice, correction, combination, review request or deferral and copy it. Decisions lets you draft a response per finding. The original finding remains authoritative. Changing analysis, flagging or reconciling answers clears review drafts. Copy drafts first. Meeting proposals remain separate from the fictional assumption ledger. Recorded approval, rejection, assumption and revision histories require backend records. Revisions links to actual Scope Replay and includes a labelled comparison example.

Files include src/main.tsx, src/Register.tsx, src/ReviewDrafts.tsx, src/register.css, tests/workspaces.mjs and docs/frontend.md. Phase 3 implementation and tests span 4e86be1 through a30b4f8.

### Phase 4 · Client and developer views
Choose Client or Developer in Views & stages. The client view links to intake, attachment review and the editable brief. Draft decisions, feedback, changes or maintenance messages and copy them for sharing. Developer shows the current brief, exact source links, extracted work, exclusions, acceptance findings, request drafts and any supplied repository candidates. Both views share the active project in one browser session. Refresh clears it. Neither client messages nor approvals are sent to a server.

Live filters include category, extraction status, engine priority, search and sort. The Juniper Studio demo has fictional approval history, module, priority and status filters. Authoritative approved scope, dependency and readiness records, milestone previews, role permissions and shared project storage require Madhur and Abdulla's services. Repository references require an attached codebase context. Missing links are omitted. No additional engine or questionnaire work.

Files include src/Projects.tsx, src/RoleViews.tsx, src/main.tsx, src/roles.css, src/Register.tsx, tests/workspaces.mjs and docs/frontend.md. Phase 4 begins at 073d5db.

### Verification
Production builds passed at both phase checkpoints. All 176 automated tests passed. Original Edge regression suite passed including Scope Replay, edits, stale state, clipboard, attachments and mobile. Product navigation passed at 1366, 768 and 375 pixels plus the multilingual mobile checks. New tests passed at 1366 and 390 pixels for conflict drafts, inspection, exclusion display, traceability, brief edits, shared feedback, demo filters, project isolation and stale results. Browser tests used local and mocked responses. No shared-server or authenticated multi-user test was possible.

From the checkout run npm test and npm run build, then npm start. In a second terminal run npm run test:browser, node tests/product.mjs and node tests/workspaces.mjs. Set TEST_URL to the running origin if using another port. This review used http://127.0.0.1:4174. The next approval gate is Phase 5.
## Phase 5 checklist
Connect PRE discovery, MID review and POST maintenance to the current project. Reuse existing decisions and Scope Replay. Preserve the parent request across cycles. Keep stage browsing independent of approved state transitions. Current server offers config, analyse and transcribe only.
## Phase 6 checklist
Render codebase context, readiness, graph, impact, revised scope, timeline and exports. Use the existing scanner on synthetic ZIP snapshots for the example. No network scan or AI calls from the example. Use only provided replay calculations and explicitly labelled synthetic project records for absent APIs.
