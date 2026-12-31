# Project service

Owner: Madhur (Analyse and backend). The server saves encrypted projects, shares them with a client or another developer, carries requests, answers and approvals between them, and scans codebases. Use **Save project** to persist a draft. Refreshing clears unsaved edits and original media attachments.

| File                        | Purpose                                                        |
| --------------------------- | -------------------------------------------------------------- |
| `store.ts`                  | SQLite schema and queries, using Node's built-in `node:sqlite` |
| `vault.ts`                  | AES-256-GCM encryption and the key                             |
| `projectState.ts`           | Saved state schema and the evidence rule                       |
| `projects.ts`               | Cookie, roles, project and invitation routes                   |
| `records.ts`                | Requests, questions, answers and approvals                     |
| `readiness.ts`              | Feeds the client's decisions into the readiness check          |
| `scans.ts`, `scanWorker.ts` | Codebase scans in a separate process                           |
| `rotateKey.ts`              | Changes the encryption key                                     |

## Setup

Nothing is needed for local use. The first run creates `data.local/briefready.db` and `keys.local/database.key`. Git ignores both folders and the dev server refuses to serve either file.

- `DATABASE_PATH` moves the database. Keep the `.db` extension.
- `DATABASE_KEY` replaces the key file. Use it when hosting.
- Losing the key loses the projects. Back it up apart from the database. The server refuses to start if the key is missing or wrong, and never replaces it.

## Hosting

1. Put the server behind a proxy that provides HTTPS. Most hosting services include one.
2. Set `TRUST_PROXY=1`, or the number of proxies in front of the server. The cookie is then `Secure`, limits count each visitor, and `/api` refuses plain HTTP. Leave it blank when there is no proxy, because visitors could then forge their address.
3. Set `HOST=0.0.0.0` if the service needs it, `DATABASE_KEY`, and a `DATABASE_PATH` on a disk that survives restarts.
4. Run `npm run build`, then `npm start`.

Anyone who can open the site can use your Gemini quota, up to 10 reviews a minute each.

## Changing the key

1. Stop the server and back up the database and its key.
2. If you use the key file, run `npm run rotate-key`. If you use `DATABASE_KEY`, put the new key in `NEXT_DATABASE_KEY` first, run the command, then move it to `DATABASE_KEY`.
3. Start the server.

If the command is interrupted, run it again. It never prints a key. The old key file is renamed to `old-<time>.key` and only opens older backups. A server left running by mistake refuses to save and logs `KEY_CHANGED_RESTART_SERVER`.

## Roles

There are no accounts. A private cookie identifies a browser. Whoever creates a project owns it and invites others with one-time links.

| Action                         | Owner    | Developer | Client                         |
| ------------------------------ | -------- | --------- | ------------------------------ |
| Open the project               | Yes      | Yes       | Yes, without the working draft |
| Save, share a scope, scan code | Yes      | Yes       | No                             |
| See task readiness             | Yes      | Yes       | No                             |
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

The client sends `{ kind: "request", text, topic?, title? }`. `topic` is `request`, `change`, `feedback`, `bug`, `maintenance` or `feature`, and sets the title when there is none. Requests saved before topics existed have none. The text is kept exactly as typed, up to 24,000 characters. A project can hold 20 unhandled requests. The server never sends one to Gemini. That still needs the developer's consent at analysis.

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

The client sends `{ status, comment?, notes? }` with `approved` or `rejected`, and `notes` by finding id. Developers can only send `withdrawn`, while it is pending. The client can take an approval back with `{ status: "revoked", comment? }`. The original reply stays, and `reply.revoked` holds the comment and time. An earlier approval does not come back. Any other decision is final, so send a new record to ask again.

A scope record holds `version` (the save it came from) and `sourceRevision` (the analysis it came from). These are separate counters.

## Readiness

`GET /:id/readiness` is for the owner and developers. It returns `{ version, sourceRevision, approvedScope, tasks, requirements, dependencies }` for the saved analysis:

```json
{
  "tasks": [
    {
      "id": "W-R01",
      "claimId": "R01",
      "kind": "Task",
      "title": "Create a mobile app",
      "state": "Blocked by dependency",
      "reason": "Waiting on unresolved decisions: R03, R04.",
      "hardBlockers": ["R03", "R04"],
      "verificationStatus": "passed"
    }
  ],
  "requirements": [
    {
      "id": "R01",
      "category": "Deliverable",
      "value": "Create a mobile app",
      "reason": "",
      "confirmed": true,
      "grounded": true,
      "verified": true,
      "approved": true,
      "ready": false
    }
  ]
}
```

- **States:** `Verification failed`, `Awaiting clarification`, `Blocked by dependency`, `Awaiting approval` and `Ready for development`.
- **The five flags are different facts.** `confirmed`: the client said it. `grounded`: the quote is exact. `verified`: the quote supports the finding. `approved`: the client approved it as it is now. `ready`: every task of it can start. Do not show one as another.
- **`dependencies`** is `{ edges, byDecision, byTask, cycles, invalid }`. In `byTask`, `hardBlockers` must be settled first, directly or through another decision. `softBlockers` can wait.

The server works it out on each call, so save first and call it again after a save or a client decision. Never send readiness or approvals to the server. Do not use `result.readiness` for this, because it never sees approvals.

- The newest approved scope replaces every earlier one. Taking it back, or rejecting the same scope again, returns its tasks to `Awaiting approval`. Rejecting a proposal with changes leaves the earlier approval alone.
- Tasks are compared by the client's words, so a new analysis keeps an approval even when findings get new numbers. A changed task needs a new approval.
- Adding a separate task does not affect the others. Changing the budget, dates, exclusions or any other agreed term ends every approval until the client approves a new scope. This includes terms the client confirms by answering a question.
- Approval never makes up for failed verification. Such a finding is saved as `Unclear` with `withheld` set to `failed`, `human_review` or `needs_clarification`. It stays in the register but not in the brief, the checklist or the scope a client sees.
- `409` means there is no current analysis. `422` means the project is far larger than a real request.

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
8. In Insights, replace the example readiness and dependency records with `/readiness`.
9. Keep a client's typed answers on screen when a `409` says the questions were superseded. The new set may ask the same things.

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
- Encryption protects the database file, not the running server. Anyone who can read both the file and its key can read the projects. This is not end-to-end encryption.
- On Windows, the key file has the permissions of its folder. Keep the app out of shared folders, or set `DATABASE_KEY`.
- There is no limit on how many projects one visitor can save, only on requests a minute. Add accounts or a storage quota before opening the server to the public.
- On Windows, a scan of a local folder with Node 22.13 or 24.0 reads no files. ZIP and GitHub scans are not affected.

## Tests

`tests/projects.test.ts` covers the service over HTTP, `tests/submissions.test.ts` covers client requests and answers, `tests/readiness.test.ts` covers approvals and readiness, `tests/hosting.test.ts` covers HTTPS and key changes, `tests/conflicts.test.ts` covers conflict ids, and `tests/devServer.test.ts` checks that the dev server refuses to serve the database, its key and `.env`.
