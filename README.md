# BriefReady

Turn a client message into an editable project brief, a confirmed deliverables checklist and up to five prioritised clarification questions. Built for CodeOfDuty.

## Run locally

Use Node.js 22.13+ or 24+ and npm. From the repository root run `npm ci`, then `npm run dev`. Open [the workspace](http://127.0.0.1:4173). For a production build use `npm run build` followed by `npm start`. Stop the development server first.

Pasted text, Word (DOCX), TXT, Markdown and text-layer PDFs work without an API key. Audio and images need Gemini. To enable Gemini, copy `.env.example` to `.env`, enter your own server-side Gemini key, then restart. Do not use a VITE-prefixed variable. The model can be changed via GEMINI_MODEL if the replacement supports structured multimodal responses. Each teammate should use their own credentials.

## Start the pitch with Scope Replay

Select **Try Scope Replay** on the blank request page. The fitness app demo runs on local rules, so it works without network access to Gemini. The same comparison is available after analysing your own request. Select **Scope Replay**, paste one follow-up, then optionally enable Gemini for that message.

1. Show the two quotes about payments. The client originally ruled them out for the first release and then requested them.
2. Select **Propose**. The draft grows from two deliverables to three and adds a payment-provider question. Click it again to undo.
3. Ask about the trainer dashboard, keep the original launch date and ask about the tentative diet plans. The proposed launch would move 13 calendar days earlier. BriefReady calculates the date difference only, without predicting effort or cost.
4. Copy the draft reply or revision after reviewing every change. Return to the original brief to show that it is untouched.

How follow-ups are treated:

- **Repeated.** The same amount, date or item in other words needs no decision. “$2k” matches “$2,000” and “2027-02-28” matches “28 February 2027”. If everything repeats, the reply says nothing changes.
- **Changed or reversed.** Explicit substitutions update the original item. Removing agreed work takes it out of the checklist. A shared word is not a match, so Google analytics never replaces Google login.
- **Design change.** “Build a vintage website” after “Build a modern website” changes the style, not the website. The reply asks whether to replace or combine the styles. If the client names both (“vintage instead of modern”), the change can be proposed. References are still needed before the style is confirmed.
- **Conflict.** A message that contradicts itself, or misremembers the original (“the budget stays at…” with a different figure), raises one question and cannot be proposed. So does a direction that contradicts its own figure, such as “increase the budget” to a lower amount.
- **Uncertain.** Tentative, conditional, relative and second-hand requests (“my partner thinks…”) stay locked until the client confirms.

The comparison uses English phrase rules, normalised amounts and dates, and noun matching. It does not understand every phrasing. Inspect both quotes and use **Change match** for errors. One follow-up is held in memory. The revision starts from source findings and excludes free-form edits. It is a proposal for review, never an approval or a message sent to a client. Refreshing clears the session.

## Client answers

Questions appear one at a time beside the brief. Tap a choice or type an answer. The brief updates immediately and the next question appears. **Not sure yet** skips a question and **Undo** reverses the last answer.

For a client who is elsewhere, open **Questions** and expand **Client answering from somewhere else?** to copy a link or paste their numbered reply.

Exact answers become confirmed findings that quote the client. Vague, conditional or undecided answers stay open. The next most important questions then move up. The original request is never changed.

The link carries the questions in its URL fragment, without the request or brief. Anyone with the link can read them. Nothing is stored or sent by the page. While the app runs on loopback, the link opens only on the same computer, so send **Copy questions** instead.

## Two-minute demo

1. Select **Brand website**, optionally enable **Gemini review**, then **Analyse request**.
2. Select an item to highlight its exact passage. Inspect “modern” and “ASAP”. Online sales is a missing decision. The application should never assume checkout.
3. Open the brief. Compare its two tasks with the proposed questions. Show why asking about sales affects the catalogue, checkout and estimate.
4. Return to analysis, select a confirmed item and flag it as unclear. Verify the checklist shrinks. A manual edit appears as user-edited and can be restored.
5. Copy the three outputs separately, download Markdown, or print all sections to PDF through your browser. Start over with **Login issue** to show how the follow-up questions change.

## Audio, images and documents

Select **Attach audio, image, video or document** under the request, or under a Scope Replay follow-up. Add up to four files at a time. Their text goes below anything already typed.

| Input | Formats | Read by |
|---|---|---|
| Audio | MP3, M4A, WAV, OGG, OPUS, WEBM, or record up to 3 minutes | Gemini |
| Video | MP4 up to 3 minutes and 12 MB with readable duration metadata | Gemini, with separate speech and visible text cues |
| Image | PNG, JPG, WEBP | Gemini |
| Document | DOCX, TXT, MD, text-layer PDF up to 30 pages | Your browser |
| Scanned PDF | PDF | Gemini |

Nothing goes to Gemini until you select **Send to Gemini for transcription**, which names the files. Check the text against each source before adding it. A file that cannot be read must be retried or removed, so it is never skipped silently. In the analysis, each finding names its file and the timestamp, page or image position. Click a timestamp during review to play that part. Positions are approximate. Editing the request afterwards removes these references. The follow-up in Scope Replay does not show them.

Attachments that disagree, such as two budgets, stay unclear and raise a question. So do estimates such as “around 2500 rupees” and examples such as “a website like Amazon”, which name no agreed features.

## What runs where

| Stage | Behaviour | Source |
|---|---|---|
| Understand | One request up to 24,000 UTF-16 units. Gemini splits longer requests into at most three sections with overlapping context. Up to four attachments at a time, 8 MB each or 12 MB for MP4. PDF.js and Mammoth read PDF and Word text in the browser. Server checks supported file signatures before cloud transcription. | [Intake](src/import.tsx), [attachment sources](src/origin.ts), [media API](media.ts) |
| Analyse | Local English rules extract claims and original code-point spans. Gemini mode uses a structured extraction, deterministic filters, one bounded repair when needed and a separate semantic review. | [Local extractor](src/extract.ts), [Gemini](gemini.ts) |
| Generate | Reconcile conflicts, select domain and intent questions, rank decisions by the number of affected areas with extra weight for conflicts and urgency, then compile confirmed scope. | [Pipeline](src/pipeline.ts), [types](src/types.ts) |
| Verify and edit | Check exact quotes, inspect sources, flag findings, edit derived text, copy and export. Unresolved fields remain “To be confirmed.” | [Workspace](src/main.tsx) |

The app uses React, TypeScript, Vite, Express and Zod. It does not need a database, task queue or a separate Python service. Analysis is synchronous per request. All UI state is in memory. Copy work before refreshing.

Gemini analysis returns an `extractionDiagnostics` array for integration. It contains the stage, candidate and submitted quote when available, issue code, exact code-point locations, correction outcome, and whether the recorded candidate was withheld or needs human interpretation. A successful correction passed the deterministic check and still goes through semantic review. An ambiguous quote can list up to eight possible locations. The API returns the same diagnostic shape with HTTP 502 when structured output is invalid. The workspace continues to show summary warnings.

## Data handling and limitations

- Local rule analysis stays in the browser. For AI mode, the source and intermediate claims go through the server to Google Gemini. A cloud file transcription is a separate action. Review provider terms and obtain consent before sending client material or recording anyone. Use synthetic examples for demos.
- The application does not persist client history or save uploads to disk. The server uses in-memory rate limits of ten analysis requests and ten transcriptions per minute per IP. Each AI analysis normally uses two calls, with at most one extra repair call. A call that times out, meets an overloaded provider or returns an unreadable answer is retried once, so a real outage can take twice as long to report. Quota errors are not retried. Provider quotas and charges can apply.
- The default server binds to loopback. Never expose the development server publicly. For shared hosting use the production build behind authentication, HTTPS and appropriate request and spending limits. There is no built-in account system.
- Rules are heuristic and mainly English. Relative dates, complex negotiations, speaker changes and unusual project types can be missed. Gemini can misread context, even with a second pass using the same provider. Review source passages before sending a quote. A valid substring does not guarantee correct interpretation.
- File evidence refers to user-reviewed text. Image positions are approximate vertical locations, not bounding boxes. Only words are read from images, so a photo or mockup without text returns nothing. Word files lose images and layout. Older DOC files are not supported. No diarisation, persistent projects or direct messaging integrations. Browser recording requires microphone permission and a supported secure context. Recording stops after 60 seconds.
- Source edits invalidate prior results. Reanalysis replaces the previous draft after a warning if edits or checked tasks exist. Copy first. Edited fields remain distinct from verified work. Markdown exports contain user-supplied text. Use a viewer with raw HTML disabled.

## Validation

See the [Codebase context v2 guide](docs/codebase.md) for read-only local, ZIP and GitHub scanning, optional Gemini consent, benchmark results and the UAGV integration contract. Run `node --import tsx scripts/inspect-source.ts . "Add Google login"` from BriefReady to try it locally.

- `npm test` runs the local regression suite and mocked provider checks.
- `npm run build` checks TypeScript and builds static assets.

- `node --import tsx tests/briefready.bench.ts development` scores the six-case development set. Run with `holdout` for the separate eight-case synthetic set. The report uses counts for precision, recall, quote anchoring and support, and records per-case misses. The holdout is kept fixed for comparisons and has yet to be independently reviewed.

- Add `--live` after the dataset name to compare local rules, Gemini's raw first extraction and the verified pipeline. This sends the synthetic cases to Gemini and uses provider quota. The comparison uses the same successful cases for all three scores and lists incomplete cases separately.

- `node --import tsx tests/performance.bench.ts` measures local extraction, PDF page merging, and local processing with mocked Gemini replies. The live comparison separately reports real request attempts, retries and the token counts returned by the provider.
- With the server running, `npm run test:browser` exercises desktop and mobile layouts, PDF and Word import, mixed attachments with mocked transcription, evidence, review, edits, clipboard and stale state. It uses Edge on Windows when present. Otherwise install the Playwright browser with `npx playwright install chromium`.
- Set LIVE_GEMINI to 1 for an optional live browser test. This sends a synthetic screenshot and text to the configured provider. The default browser test requires no provider.

Passing fixtures are not a general accuracy benchmark. The [evaluation plan](BriefReady-Acceptance-Plan.md) describes a proposed held-out comparison. The [original research](BriefReady-Round-1.md) and [system plan](BriefReady-System-Plan.md) are planning records. This README describes the implemented version.

## Credits and next steps

Codex and Claude Code assisted with research, design, implementation and testing. Claude Code wrote much of the Scope Replay comparison, the shared style and fact matching, and their regression tests. Google Gemini supplies optional inference. Dependencies include PDF.js, Mammoth, Lucide, Inter and Manrope. See the lockfile for exact versions. No client interviews or comparative accuracy claims are presented.

Next priorities are held-out evaluation with freelance developers, stronger cross-message revision tracking and better multilingual and document-region evidence.

## Frontend workspace
Use Dashboard to open a session project or try the labelled demo. Refreshing clears drafts. See the [frontend audit and phase reports](docs/frontend.md) for integration status and browser test instructions.
Use **Views & stages** to open PRE, MID, POST or Insights. Open Juniper Studio from Projects for the demo milestone. **More exports** is on the brief. With the server running, use `node tests/lifecycle.mjs` for the lifecycle and Insights browser checks. See [frontend reports](docs/frontend.md) for integration limits.
