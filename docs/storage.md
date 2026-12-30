# Project service

Owner: Madhur (Analyse and backend). The server saves encrypted projects, shares them with a client or another developer, carries requests, answers and approvals between them, and scans codebases. The interface does not call it yet, so refreshing the app still clears a session.

| File                        | Purpose                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `store.ts`                  | SQLite schema and queries, using Node's built-in `node:sqlite` |
| `vault.ts`                  | AES-256-GCM encryption and the key                             |
| `projectState.ts`           | Saved state schema and the evidence rule                       |
| `projects.ts`               | Cookie, roles, project and invitation routes                   |
| `records.ts`                | Requests, questions, answers and approvals                     |
| `scans.ts`, `scanWorker.ts` | Codebase scans in a separate process                           |

## Setup

Nothing is needed for local use. The first run creates `data.local/briefready.db` and `keys.local/database.key`. Git ignores both folders and the dev server refuses to serve either file.

- `DATABASE_PATH` moves the database. Keep the `.db` extension.
- `DATABASE_KEY` replaces the key file. Use it when hosting.
- Losing the key loses the projects. Back it up apart from the database. The server refuses to start if the key is missing or wrong, and never replaces it.

## Roles

There are no accounts. A private cookie identifies a browser. Whoever creates a project owns it and invites others with one-time links.

| Action                         | Owner    | Developer | Client                         |
| ------------------------------ | -------- | --------- | ------------------------------ |
| Open the project               | Yes      | Yes       | Yes, without the working draft |
| Save, share a scope, scan code | Yes      | Yes       | No                             |
| Send questions                 | Yes      | Yes       | No                             |
| Send a request, answer         | No       | No        | Yes                            |
| Approve or reject              | No       | No        | Yes                            |
| Withdraw                       | Own side | Own side  | Own requests                   |
| Invite, remove people, delete  | Yes      | No        | No                             |

People without access get `404`, as if the project did not exist.

## Projects

All paths start with `/api/projects`.

| Request       | Body                          | Success                                                |
| ------------- | ----------------------------- | ------------------------------------------------------ |
| `GET /`       |                               | `200` list of summaries, latest change first           |
| `POST /`      | `{ name, parentId?, state? }` | `201` summary                                          |
| `GET /:id`    |                               | `200` summary, with `state` (or `null`) for developers |
| `PATCH /:id`  | `{ version, name?, state? }`  | `200` summary                                          |
| `DELETE /:id` |                               | `204`                                                  |

A summary is `{ id, name, role, parentId, version, openCount, approvedScope, pending, inbox, createdAt, updatedAt }`. `openCount` matches the dashboard's unresolved count. It is `null` when there is no analysis or the request changed after it. `approvedScope` is the number of the last scope the client approved. `pending` counts records waiting for the client. `inbox` counts requests and answers waiting for a developer.

`state` replaces the saved state as a whole. `ProjectState` in `projectState.ts` defines it. The fields use the same names as the values in `src/main.tsx`: `source`, `sourceRevision`, `origin`, `previousOrigin`, `result`, `flagged`, `checked`, `skipped`, `fresh`, `edits` and `past`. `drafts` holds the review drafts' `notes`, and `followup` holds the Scope Replay message. Only `source` and `sourceRevision` are required.

## People

| Request                       | Body                                       | Success                            |
| ----------------------------- | ------------------------------------------ | ---------------------------------- |
| `POST /:id/invites`           | `{ role }`, either `client` or `developer` | `201` `{ token, role, expiresAt }` |
| `DELETE /:id/invites`         |                                            | `204`, cancels unused links        |
| `POST /join`                  | `{ token }`                                | `201` `{ id, role }`               |
| `GET /:id/people`             |                                            | `200` `{ members, invites }`       |
| `DELETE /:id/members/:member` |                                            | `204`                              |

Put the token in a link's fragment, such as `/#invite=…`, so it stays out of server logs. A link works once and expires after seven days. The token cannot be shown again.

## Records

A record is a frozen copy that waits for the other side. Later edits to the project do not change it. Sending or answering one never changes the project's `version`, so it cannot interrupt a save.

| Request                      | Body                      | Success                                 |
| ---------------------------- | ------------------------- | --------------------------------------- |
| `GET /:id/records?kind=`     |                           | `200` list, newest first                |
| `GET /:id/records/:number`   |                           | `200` record with `content` and `reply` |
| `POST /:id/records`          | See below                 | `201` record                            |
| `PATCH /:id/records/:number` | A new `status`, see below | `200` record                            |

### Requests from a client

The client sends `{ kind: "request", text, title? }`. The text is kept exactly as typed, up to 24,000 characters. A project can hold 20 unhandled requests. The server never sends one to Gemini. That still needs the developer's consent at analysis.

After using it, a developer sends `{ status: "handled" }`. Until then, the person who wrote it can send `{ status: "withdrawn" }`.

### Questions and answers

1. A developer sends `{ kind: "questions", version, ids?, title?, note? }`. The server takes up to five open questions from the saved analysis, so save first. `ids` picks particular findings. A new set supersedes one the client has not answered.
2. The client reads `content.questions`, which works with `AnswerFields` and `choices()`, and sends `{ status: "answered", answers }`, keyed by question id. One answer is enough. Answers are final.
3. A developer reviews `reply.answers` and adds them to the brief:

   ```ts
   const fit = matchAnswers(content.questions, reply.answers, claims);
   const next = applyAnswers(result, claims, fit.list, fit.answers);
   ```

   Always go through `matchAnswers`. A new analysis numbers its findings again, so an old id can point at a different one. Show `fit.left`, the questions that are no longer open.

4. Save the project, then send `{ status: "handled" }`. The client's answers stay on the record.

### Approvals

- **Scope:** `{ kind: "scope", title, note?, version }`. The server builds the brief from the saved analysis at that version, so save first. Flagged findings stay unclear, and the developer's own wording is kept apart in `edits`. A new scope supersedes one that is still pending.
- **Scope from Scope Replay:** add `followup: { source, claims }` with the follow-up text and the claims from `preview()`. Findings whose id starts with `F` must quote the follow-up, and the rest must quote the saved request.
- **Assumption:** `{ kind: "assumption", title, note?, recommendation?, evidence? }`. Any evidence must quote the saved request.
- **Delivery:** `{ kind: "delivery", title, note?, url? }`. Only `http` and `https` links are accepted.

The client sends `{ status, comment?, notes? }` with `approved` or `rejected`, and `notes` by finding id. Developers can only send `withdrawn`. A decision is final. Send a new record to ask again. The approved scope changes only when the client approves a newer one.

## Codebase scans

| Request                                   | Body                                                                        | Success                     |
| ----------------------------------------- | --------------------------------------------------------------------------- | --------------------------- |
| `POST /:id/scans`                         | ZIP bytes as `application/zip`, or `{ url }` for a public GitHub repository | `201` `{ number, context }` |
| `GET /:id/scans`                          |                                                                             | `200` list, newest first    |
| `GET /:id/scans/:number`                  |                                                                             | `200` codebase context      |
| `GET /:id/scans/compare?before=1&after=2` |                                                                             | `200` differences           |

Send `X-Code-Review-Consent: yes` only after the user agrees to the Gemini code review. Without it the scan stays on the server. For a private repository, upload a ZIP. The server does not accept GitHub tokens.

Each scan runs in its own process with a 60-second limit and without the database key. Two can run at once. The newest ten per project are kept. A context sent back inside a saved `result` is checked for consistency, but only the copy from `/scans` is known to come from the server.

## Conflict ids

Every side of an open conflict carries the same `conflict` value, such as `budget`, `timeline:delivery`, `design:product` or `scope:checkout`. `conflictGroups(claims)` in `src/pipeline.ts` returns `{ id, sides }` for the ones still open. Use it instead of comparing `reason` text.

## Connecting the interface

1. Call `GET /api/projects` before any save or join. It sets the cookie. A `POST` without it returns `400`, so a browser that blocks cookies reports an error instead of losing work.
2. Keep the `version` from each response and send it with the next `PATCH`. Send one save at a time per project.
3. On `409`, another tab saved first. Reload the project before saving again. Do not retry with the new version, because that overwrites the other tab.
4. After restoring a project, continue revision numbers above the saved `sourceRevision`. `run` in `src/main.tsx` starts at 0 in a new session, and a repeated number could make an old analysis look current.
5. Do not save the demo project. Change the “Session only” notice only once saving works, and tell users that projects are stored on the server.
6. Show client requests, answers, comments and record text as plain text. The server stores what people type.
7. For developers, show `inbox`. Put a first request in the request box. Compare a later one in Scope Replay.
8. Keep a client's typed answers on screen when a `409` says the questions were superseded. The new set may ask the same things.

| Status | Meaning                                                                             |
| ------ | ----------------------------------------------------------------------------------- |
| `400`  | Invalid data, with the failing `field`, or no cookie yet                            |
| `403`  | This role cannot do that                                                            |
| `404`  | Not found, or no access                                                             |
| `409`  | Out of date, already decided or too many unhandled requests. The `error` says which |
| `413`  | Over 4 MB, or 16 MB for a ZIP                                                       |
| `422`  | The scan could not read the code                                                    |
| `429`  | Over 120 requests a minute from one IP, or 10 scans                                 |
| `500`  | The database failed. Nothing was saved                                              |
| `503`  | Two scans are already running                                                       |

## Rules the server enforces

- Every confirmed or unclear finding needs a quote that matches its source at the stated code-point offsets. Missing findings cannot carry a quote. This covers `claims`, `questions`, the undo history and shared scopes. Work items and meeting events are stored without this check.
- Unknown fields are refused, so original files cannot be saved by accident. Attachments are kept as reviewed text.
- Names, states, records, replies and scans are encrypted. Dates, counts, roles, statuses and links between projects are not.
- Deleting a project deletes its people, links, records and scans. Linked maintenance cycles stay and lose their `parentId`.
- Errors and logs never include client text.

## Limits

- Without accounts, the server knows that a client link was used, not who used it. An owner could open one in another browser and approve their own work. Approval is a working record, not a signature.
- Clearing cookies loses access. Projects do not follow a user to another device. The cookie lasts one year from the last request, and saved projects do not expire.
- The abstract promises HTTPS. This server speaks HTTP, so host it behind an HTTPS proxy and set Express's `trust proxy` so the cookie is marked `Secure`.
- There is no key rotation yet.
- On Windows, a scan of a local folder with Node 22.13 or 24.0 reads no files. ZIP and GitHub scans are not affected.

## Tests

`tests/projects.test.ts` covers the service over HTTP, `tests/submissions.test.ts` covers client requests and answers, `tests/conflicts.test.ts` covers conflict ids, and `tests/devServer.test.ts` checks that the dev server refuses to serve the database, its key and `.env`.
