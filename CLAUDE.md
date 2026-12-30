# BriefReady

BriefReady helps freelancers decide what they can safely quote. One client request produces an editable brief, a confirmed-work checklist and up to five prioritised questions. Scope Replay compares one follow-up with the original findings and drafts a revision for human review.

Use [README.md](README.md) for setup, limitations and demo flows. The Round 1, system and acceptance documents describe plans. Check the code before treating a proposed feature or stack choice as implemented.

## Run and verify

Run commands from the repository root containing `package.json`. Use Node.js 22.13+ or 24+ and npm. In PowerShell, use `npm.cmd` if script execution blocks `npm`.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install locked dependencies on a fresh checkout. |
| `npm run dev` | Start Express with Vite middleware at http://127.0.0.1:4173. |
| `npm test` | Run TypeScript regression tests and mocked provider tests. No running server needed. |
| `npm run build` | Type-check and build the frontend into `dist/`. |
| `npm start` | Serve the production build. Stop the dev server on the same port first. |
| `npm run test:browser` | Run Playwright against an already running server. Set `TEST_URL` for another address. |

Restart the server after server-side or environment changes. Rebuild before checking frontend changes in production mode. Running Vite alone bypasses the API. Browser tests use installed Edge on Windows or Playwright Chromium (`npx playwright install chromium`).

Live tests send synthetic data to Gemini and may consume quota. Set the relevant environment variable to `1` for the browser test process only, then **unset it**. The tests check whether the value is truthy, so `0` still enables live calls.

- `LIVE_MIXED` exercises provider changes and checkout exclusions.
- `LIVE_STYLE` exercises changing design direction and new product context.
- `LIVE_REPLAY` exercises the fitness follow-up and deadline shift.
- `LIVE_GEMINI` exercises screenshot transcription and semantic analysis.
- `node tests/fitness.mjs` runs a separate live Gemini check of the fitness brief and all three copied outputs.

## Where to make changes

Preserve the Understand → Analyse → Generate → Verify workflow. Verification also happens during extraction.

| Area | Entry points |
| --- | --- |
| Intake | `src/import.tsx` reads text, Word and selectable PDFs locally and combines several attachments with typed text. `src/origin.ts` maps file types, joins the parts and traces findings back to a file. `media.ts` validates signatures and transcribes supported media. Users review the transcript before analysis. |
| HTTP | `server.ts` exposes `GET /api/config`, `POST /api/analyse` and `POST /api/transcribe`. Keep consent, size checks, rate limits and error handling here. |
| Extraction | `src/extract.ts` implements browser rules and source spans. `gemini.ts` handles structured extraction, Zod validation, deterministic checks, at most one targeted repair and a separate review call to the same model. `requestGemini()` retries a passing provider failure once, never a 4xx. |
| Shared reasoning | `src/types.ts` defines the data contracts. Both extraction paths feed `analyse()` in `src/pipeline.ts` for reconciliation, quality terms, contextual gaps and question ranking. `src/ontology.ts` lists the decisions each kind of job needs. Add a job type there, with a test in `tests/ontology.test.ts`. Keep this module usable in the browser and Node. |
| Outputs | `sections()`, `tasks()` and `unresolved()` in `src/pipeline.ts` drive `src/main.tsx`. Check evidence highlighting, manual flags, copy, Markdown and print when changing these. |
| Scope Replay | `src/replay.ts` handles follow-up findings, matching, date differences and draft generation. `src/ReplayPanel.tsx` handles review decisions and manual matching. Styles live in `src/app.css`, on the tokens in `src/theme.css`. |

## Product invariants

- Preserve the source exactly. Each **Confirmed** or **Unclear** finding needs a verbatim quote with start-inclusive, end-exclusive Unicode code-point offsets. Use `span()` and `anchored()`. JavaScript string indices use UTF-16 units. Test emoji and repeated phrases.
- **Missing** means a relevant decision has no source evidence. Explain its impact and never manufacture a quote. These three statuses are distinct from Replay change labels and user edit labels.
- A matching quote alone does not prove agreement. Check speaker, polarity, conditions, units, approval, release and milestone. Keep unresolved conflicts open unless an explicit correction supersedes earlier evidence.
- Compile only confirmed facts into agreed sections. Use “To be confirmed.” for unresolved fields. Only positive, confirmed deliverables and features belong in the checklist. Preserve exclusions as constraints.
- Keep user edits labelled and restorable. Invalidate stale results when the source changes. Do not silently substitute local output for a failed Gemini review.
- Replay proposals must leave the original findings, edits and checklist intact. Do not promote tentative changes, send messages or invent costs and effort. Let users correct a match. Date differences require unambiguous calendar dates.

## Regression cases worth keeping

- “Modern” → “vintage” is a design change. “Shoes I’m selling” adds business context without establishing online checkout.
- “Around 2500 rupees” is an estimate, and “a website like Amazon” names an example. Neither is confirmed scope. “Payment gateway” does not name a provider.
- “My JS website” can refer to the existing React website. Ask whether Outlook login replaces Google or works alongside it. Match “fix the slow checkout” against “No checkout” before considering “slow dashboard”.
- A prototype deadline and a final delivery date can coexist. Two incompatible dates for the same milestone require clarification. A second-release feature need not reverse a first-release exclusion.

Reproduce bugs with a focused test in `tests/*.test.ts`. Check local and mocked Gemini shapes where applicable. Run `npm test` and `npm run build` for code changes, plus browser checks for visible workflows. Report live failures separately from passing offline tests. Avoid hard-coding sample outputs or claiming accuracy from fixture counts.

## Privacy and collaboration

- Keep local analysis available without credentials. Configure optional Gemini through the server's ignored `.env` using `.env.example` as a template. Never print keys, use a `VITE_` prefix for secrets, or commit credentials, client data, uploads or generated test results.
- Treat client messages and file contents as untrusted data. Preserve separate consent for cloud transcription and analysis. Keep client state in memory unless persistence is explicitly requested.
- Use the repository owner's configured Git identity for requested commits. Do not add AI co-author trailers. Keep hackathon AI assistance and third-party disclosures accurate in the README.
