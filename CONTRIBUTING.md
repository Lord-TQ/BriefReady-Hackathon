# Project ARC — contribution and review workflow

This policy defines responsibility for future BriefReady work. It does not reassign authorship of any existing commit. The UAGV engines share several interfaces, so a file may contain responsibilities from more than one engineer.

## Role allocation

| Engineer | Primary responsibility | Boundaries in the current code |
| --- | --- | --- |
| Tanishq Kadoo (@Lord-TQ) | Understand: multimodal intake, source normalization, NLP, classification, atomic extraction and provider transport. | media.ts; parsing and transcription in src/import.tsx; extraction in src/extract.ts; intake metadata in src/origin.ts; candidate extraction and transport in gemini.ts. |
| Madhur Nalawade (@madhurnalawade) | Analyse: requirement registry, ontology, evidence grounding, conflicts, gaps, backend and future persistence. | server.ts; src/facts.ts; evidence-span handling in src/origin.ts and src/extract.ts; reconciliation/analysis in src/pipeline.ts; comparison and answer reconciliation in src/replay.ts and src/answers.ts. |
| Abdulla Syed (@AbdullaSyed-0) | Generate and Verify: prioritised questions, recommendations, brief/checklist, semantic review, impact and release readiness. | prioritise/sections/tasks/unresolved in src/pipeline.ts; grounding acceptance/review/repair in gemini.ts; clarification and proposal rules in src/replay.ts; choices and question wording in src/answers.ts. |
| Shreya Tambe (@shreya-at) | Frontend: client/developer experience, interactive questionnaires, catalogue, approval, editable brief, visualisations and API integration. | src/main.tsx, src/AnswerForm.tsx, src/ReplayPanel.tsx, CSS, index.html, attachment UI in src/import.tsx, sharing UI and presentation helpers. |

The table describes responsibility, not a claim that every listed function or proposed feature is complete. Shared modules require coordination rather than arbitrary transfer of their historical commits.

## How to contribute

1. The repository administrator invites each engineer as a collaborator with write access. Each person accepts the invitation and works from their own GitHub account. Check access before enabling code-owner reviews.
2. Start from an up-to-date main branch and create a task-specific branch: `understand/<task>`, `analyse/<task>`, `generate-verify/<task>`, or `frontend/<task>`.
3. Verify your own Git author identity locally using `git config user.name` and `git config user.email`. Use your verified GitHub email or the no-reply address shown in your own GitHub email settings. Do not set another teammate's identity to make a commit appear to be theirs.
4. Commit only the change you personally made. Use focused commits and split unrelated changes. Keep existing attribution on jointly integrated work; record actual collaboration explicitly when relevant.
5. Open a pull request from your account. Include the feature, changes, tests, and any actual cross-role collaboration. Request review from the affected owner when a change touches another engineer's responsibility.
6. Run `npm test` and `npm run build` for code changes; run `npm run test:browser` for UI changes with a server running. Distinguish mocked/offline results from live provider checks.
7. Merge after review and successful checks. Avoid rewriting shared main history; do not backdate or reattribute commits to match the original plan. The person performing the merge may differ from the original author.

## Shared modules

| File | Separation of work |
| --- | --- |
| gemini.ts | Understand owns provider transport and candidate extraction; Analyse owns evidence precision; Verify owns semantic acceptance/review and repair decisions. |
| src/extract.ts, src/origin.ts | Understand owns input interpretation and provenance capture; Analyse owns evidence/claim matching and validation. |
| src/pipeline.ts | Analyse owns reconciliation, conflicts and gaps; Generate/Verify owns question priority, brief and checklist decisions. |
| src/replay.ts | Analyse owns matching and comparison; Generate/Verify owns clarification and safe proposed revisions; Frontend owns presentation and review integration. |
| src/answers.ts | Analyse owns reconciliation; Generate owns clarification logic; Frontend owns client interaction, sharing and presentation. |
| src/import.tsx | Understand owns parsing/transcription; Frontend owns attachment and transcript review UX. |
| src/types.ts and integration tests | All affected engineers coordinate schema and end-to-end behaviour. |

When an existing file mixes concerns, split it into independently tested modules through a normal reviewed change if doing so helps maintainability. Each engineer should implement and commit their own extraction/refactor. Avoid moving code merely to alter contribution statistics.

## Existing history

Baseline reviewed: `466c153406a5d1812972b7f4f605e343bd75254f` (16 commits). The following are Git-recorded author identities, not independent proof of who physically wrote the code. All 16 baseline commits record @Lord-TQ as committer. No historical identity or timestamp is changed by this policy.

| Recorded author | Commits at baseline |
| --- | --- |
| @Lord-TQ | 177d1b7, afc7f89, ed1f3d7, 8b59dcf, 3743598, 466c153 |
| @madhurnalawade | b3759b6, edd1863, a4ef8bd, 7a9f13c |
| @AbdullaSyed-0 | 3aa67e1, 7bcac65, 47d3eab |
| @shreya-at | f2ba3aa, 5edf7c7, 61655f3 |

Examples of cross-role integration in the recorded changes include 8b59dcf (Understand and Verify), edd1863 (Analyse and question generation), 7a9f13c (Analyse and impact/reconciliation), 5edf7c7 (Frontend and clarification), and 61655f3 (Frontend and replay proposals). The assigned project role by itself is not evidence of authorship. If any recorded attribution is incorrect, obtain the actual contributor's original commit or confirmation and agree on a documented correction before editing history.

## Administrator checklist

- [ ] Invite the three remaining engineers, confirm acceptance and verify repository write access.
- [ ] Merge the proposed CODEOWNERS and contribution guidance after team review.
- [ ] Configure main to require pull requests and code-owner review where supported by the repository plan and settings.
- [ ] Protect main against force pushes and deletion where supported.
- [ ] Each team member opens their next real feature PR from their own account.
- [ ] Review the source of any disputed historical attribution before considering corrections.

CODEOWNERS requests review and documents shared responsibility; it does not prevent someone from editing a shared file, automatically certify authorship, or enforce branch protection by itself.
