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
