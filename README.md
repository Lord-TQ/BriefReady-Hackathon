# BriefReady

**Turn client messages into a project brief you can trace back to the original conversation.**

BriefReady helps freelancers and software teams decide what to build, what to ask next and what changed after approval. Select a requirement to see the words behind it. When two messages disagree, the client can resolve the question before it reaches the checklist.

[Hosted demo](https://briefready-hackathon.onrender.com/) · [Run locally](#run-locally) · [Client walkthrough](docs/client-discovery.md) · [Technical guide](docs/guide.md) · [Contribute](CONTRIBUTING.md)

![Juniper Studio scope analysis showing two conflicting budgets alongside confirmed website requirements](docs/images/briefready-workspace.png)

## Try the Juniper Studio walkthrough

On your first visit, close the guided tour. Then choose **Start walkthrough** on the dashboard and **Analyse request**. The fictional clothing brand wants a gallery and a contact form, rules out online payments and quotes two different budgets. The walkthrough works without an API key.

| Step | What to try | What to look for |
| --- | --- | --- |
| 1. Check the evidence | Select the gallery requirement. | The matching phrase is highlighted in the request. |
| 2. Resolve a conflict | Open **Decisions** and choose between ₹25,000 and ₹30,000. | The budget changes while the gallery and contact form stay in scope. |
| 3. Review the brief | Open **Project brief** and compare the checklist with the exclusions. | Online payments stay outside the agreed work. |
| 4. Review the build | Simulate approval, advance through handoff and open the website preview. | In **Annotate**, drag to draw or tap to place a comment. Use **Suggest move** to mark a layout change. |
| 5. Handle a change | Try the payment follow-up in **Scope Replay**. | Compare both messages and decide whether to propose the change, ask the client or keep the original. |
| 6. Start a support cycle | Open **Support**, use the demo bug report and start a new cycle. | The Safari bug opens as a linked project, and the original stays as it was. |

Demo approvals are simulated. For a recorded client decision, use a saved project and [invite a second browser](docs/client-discovery.md). The hosted demo is shared and can lag behind the latest GitHub changes, so use fictional requests there.

## Run locally

Use Node.js 22.13+ or 24+ and npm. Run these commands in a terminal.

```sh
git clone https://github.com/Lord-TQ/BriefReady-Hackathon.git
cd BriefReady-Hackathon
npm ci
npm run dev
```

Open [localhost on port 4173](http://127.0.0.1:4173). The server creates a local SQLite database and a separate encryption key on first use. To run the production version, stop the development server, run `npm run build`, then `npm start`.

### Choose how to process a request

| Input or action | Processing | Setup |
| --- | --- | --- |
| Pasted text, TXT, Markdown, DOCX and searchable PDFs | Browser parsing and local English rules | No API key |
| Voice recordings, audio, images, MP4 up to 3 minutes and scanned PDFs | Gemini transcription after confirmation | Server-side Gemini key |
| Optional semantic review | Gemini reviews the request and findings, followed by evidence checks | Server-side Gemini key |
| Codebase scan | Static analysis of an authorised ZIP or public GitHub repository | No key for the default scan. Sending selected excerpts to Gemini requires separate consent. |

To enable Gemini, copy [`.env.example`](.env.example) to `.env`, set `GEMINI_API_KEY` and restart the server. Keep the key on the server. Get permission before sharing client material with a provider. [See file limits and data handling](docs/guide.md#data-handling-and-limitations).

## Work with a client

- **Plan the work.** Review confirmed, unclear and missing findings. Send up to five prioritised questions at a time. Export the reviewed brief as Markdown or print it to PDF.
- **Agree on a version.** Save the project and share a fixed snapshot. A client can answer questions, submit preferences and approve or reject the shared version. Later draft edits stay separate.
- **Check your understanding.** Compare technical options, share one as an assumption and ask the client to confirm or correct your reading of a requirement. None of these approves scope.
- **Check the implementation.** [Scan an existing codebase](docs/codebase.md), inspect source references and compare compatible snapshots. A partial scan can miss files. Confirm behaviour in the running application.
- **Review changes.** Collect website drawings, pins and suggested moves in the project inbox. If the site blocks embedding, use the separate preview link and describe the requested change. Compare follow-ups before changing scope and track support requests after handoff.

## Architecture

| Stage | Responsibility | Main modules |
| --- | --- | --- |
| Understand | Import material and preserve source locations | [Intake](src/import.tsx), [origins](src/origin.ts), [media](media.ts), [language, meetings and codebase scans](src/understand) |
| Analyse | Extract requirements and reconcile conflicts | [Extraction](src/extract.ts), [facts](src/facts.ts), [decisions by job type](src/ontology.ts), [pipeline](src/pipeline.ts) |
| Generate | Rank questions, suggest options, apply answers and assemble the brief | [Questions and recommendations](src/generate), [brief](src/pipeline.ts), [answers](src/answers.ts), [Scope Replay](src/replay.ts) |
| Verify | Check evidence, review interpretations and assess readiness | [Semantic checks](gemini.ts), [evidence checks](src/verify), [readiness](readiness.ts), [review records](records.ts) |

The UI uses React, TypeScript and Vite. [Express](server.ts) serves the API, Zod validates submitted records and [SQLite](store.ts) stores saved projects. See the [technical guide](docs/guide.md) for request limits, evaluation and known limitations.

### Storage and access

**Save before refreshing.** Saved drafts and review records persist. Unsaved changes and original media do not. Browser cookies grant project access, so keep invitations private and preserve the browser profile you used to create the project.

For hosting, use HTTPS, a persistent `DATABASE_PATH` and a stable `DATABASE_KEY`. Back up the database and key separately. Losing the key makes saved content unreadable. The optional `DEMO_PASSWORD` protects a shared demo. Individual identity verification requires additional authentication. Read the [storage and recovery guide](docs/storage.md) before deployment.

## Verify a change

| Command | What it checks |
| --- | --- |
| `npm test` | 432 automated tests, including extraction, evidence, sharing and storage |
| `npm run build` | TypeScript checks and the production bundle |
| `npm run test:browser` | Desktop and mobile interactions, imports, editing and exports |
| `node tests/review.mjs` | Client and developer workflow in separate browser contexts |
| `node tests/walkthrough.mjs` | Juniper Studio walkthrough at four viewport widths |
| `node tests/navigation-tour.mjs` | First-visit tour on desktop and mobile |

For browser tests, start the app in another terminal and create a `test-results` directory. Use Edge on Windows or install Chromium with `npx playwright install chromium`. Use a separate test database. The default checks use local rules or simulated provider responses. [Evaluation details](docs/guide.md#validation) explain the optional live runs.

**Known issue:** the first-visit tour covers the page in a new browser, which stops the other browser scripts at their first click. `navigation-tour.mjs` is not affected. With the tour marked as seen, all 12 suites we ran on 1 January 2027 passed.

### Dataset testing

We tested BriefReady on an external CSV of 2,008 project prompts, 1,957 of them usable. We tuned the local rules on 1,362 and kept 595 aside to check the changes. No model was trained on this data.

**Local rules, 595 requests kept aside**

| Measure | Before | Now |
| --- | --- | --- |
| Confirmed work that matches a label | 407/1672 (24.3%) | 439/951 (46.2%) |
| Traceable requirements confirmed | 250/958 (26.1%) | 368/958 (38.4%) |
| Traceable exclusions kept | 38/56 (67.9%) | 41/56 (73.2%) |
| Quoted ambiguous terms flagged | 149/521 (28.6%) | 183/521 (35.1%) |
| Labelled evidence interpreted | 538/1150 (46.8%) | 632/1150 (55.0%) |

**Local rules and Gemini on the same requests**

We also sent 70 of the requests kept aside to `gemini-3.1-flash-lite`, in two sets. Two of the first 40 failed with invalid output and are left out.

| Measure | Set 1 (38): local | Set 1 (38): Gemini | Set 2 (30): local | Set 2 (30): Gemini |
| --- | --- | --- | --- | --- |
| Confirmed work that matches a label | 27/53 (51%) | **70/81 (86%)** | 21/44 (48%) | **48/59 (81%)** |
| Traceable requirements confirmed | 24/58 (41%) | **31/58 (53%)** | 13/34 (38%) | **18/34 (53%)** |
| Quoted ambiguous terms flagged | 10/38 (26%) | **20/38 (53%)** | 13/34 (38%) | **22/34 (65%)** |
| Labelled evidence interpreted | 40/80 (50%) | **55/80 (69%)** | 40/67 (60%) | **50/67 (75%)** |
| Traceable exclusions kept | **5/5** | 4/5 | None in set | None in set |

Every quote matched its source exactly in all of these runs. That shows the words are the client's, not that they were interpreted correctly.

Read these as comparisons, not accuracy:

- A language model wrote the labels, which may favour Gemini. Most prompts were written for AI tools, not by clients.
- The Gemini samples are small. Set 1 uses answers saved before the latest Gemini changes, and set 2 was used to choose those changes.
- The Gemini comparison also counts quoted words, so its rates cannot be compared with the 595-request table.

Tested on 1 January 2027. See the [method, definitions and limits](docs/dataset-benchmark.md).

## Team

Built for **CodeOfDuty**.

| Team member | Focus |
| --- | --- |
| [Tanishq Kadoo](https://github.com/Lord-TQ) | Multimodal intake, requirement extraction and codebase understanding |
| [Madhur Nalawade](https://github.com/madhurnalawade) | Requirement analysis, backend and project storage |
| [Abdulla Syed](https://github.com/AbdullaSyed-0) | Clarification questions, brief generation and verification |
| [Shreya Tambe](https://github.com/shreya-at) | Frontend, client experience and collaboration workflows |

See [contribution guidelines](CONTRIBUTING.md) and [development tools and credits](docs/guide.md#credits-and-next-steps).
