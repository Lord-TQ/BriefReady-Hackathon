# Codebase context v2 · Understand handoff

The scanner associates a client request with static evidence from one authorized snapshot. No changes to the client tree, team UI, database, Analyse, Generate or Verify. This is a Node library and a JSON CLI. It adds no filesystem or upload endpoint. Run in the trusted BriefReady directory, never in the inspected tree. Tested with Node 26.3.1.

## Quick start

```sh
npm ci
node --import tsx scripts/inspect-source.ts . "Add Google login"
node --import tsx scripts/inspect-source.ts --zip ../example.zip "Improve dashboard speed"
node --import tsx scripts/inspect-source.ts --github https://github.com/OWNER/REPO "Add payments"
node --import tsx scripts/inspect-source.ts --private --github https://github.com/OWNER/REPO "Add login"
node --env-file=.env --import tsx scripts/inspect-source.ts --consent-gemini . "Add login"
npm test
npm run build
node --import tsx tests/codebase.bench.ts
node --env-file=.env --import tsx tests/codebase.bench.ts --live
```

Put flags before the target. Quote the request. Supply a canonical local directory or a regular archive. Keep outputs outside client repositories. For private GitHub use an explicitly authorized repository-scoped Contents read-only token in BRIEFREADY_GITHUB_READ_TOKEN through your process environment. Do not paste credentials into command arguments. The scanner only issues GET requests to the GitHub API and its validated codeload redirect. It downloads a default-branch archive and strips its wrapper. It does not inspect Git history. The token goes only to api.github.com and only in private mode. The caller controls token scope. Public sample access and mocked private-token handling were checked. No scoped private token was available for a live private scan.

## Integrating with Understand

```ts
import { attachCodebase, inspectRepository, ParseCache } from "./src/understand/codebase"
import { codebaseSchema } from "./src/understand/codeContract"
import { compareSnapshots } from "./src/understand/codeChanges"

const cache = new ParseCache() // one authorized project and session
const result = await attachCodebase(existingResult,
  {kind:"zip",bytes:uploadedBuffer,id:"store"}, {cache,consent:false})
const before = codebaseSchema.parse(result.codebaseContext)
const after = await inspectRepository(
  {kind:"zip",bytes:updatedBuffer,id:"store"}, "Fix dashboard",
  {cache,limits:{files:800}})
const changes = compareSnapshots(before,after)
```

Pass the current Result after local or Gemini intake. Existing claims and attachments remain unchanged. Recompute when the source or answers change. Hindi, Marathi and Hinglish hints reuse mixedClaims. For additional languages pass the existing Gemini Result so anchored English labels can guide retrieval. Quotes must match the original code-point range. Exclusions may still nominate relevant code. A match implies neither intent nor approval. The standalone CLI uses the smaller local vocabulary.

### Madhur · Analyse and backend

- Result.codebaseContext is optional. Validate using codebaseSchema on the server. The schema checks shape, inventory digest, feature grades and evidence references. A digest cannot authenticate a submitted context. Recompute from authorized source when crossing a trust boundary. Never pass untrusted HTTP input through to the local path mode, provider override, cache, token or consent.
- Use repository.id, repository.snapshot and observed[].id together. The SHA-256 digest covers sorted decoded file hashes and test directories in the inspected subset. It is independent of the request. It is not a Git commit or a digest of excluded files. IDs such as E4 are scan-local.
- observed includes file, line and endLine (one-based inclusive, zero for path evidence), literal excerpt, value, method, origin, strength and explanation. Fragments cover the cited symbol or route, not surrounding credentials. Strength describes detection, never runtime success. technology, api, database, architecture and constraints contain observed IDs. A Node engine declaration is a constraint. Imports, lock entries, dependencies and configuration evidence remain separate.
- Inspect coverage, inspectedFiles, bounded, testDirs and warnings before interpreting gaps. Eligible counts supported production files reached. Counts for ignored directories do not enumerate descendants. Local traversal can stop at the entry limit. ZIP entry overflow rejects the input. Partial includes syntax or extraction caps. Rejected counts withheld facts. Unsupported formats have no negative evidentiary value.
- Keep raw files and outputs private. A host accepting ZIP bytes must enforce authentication, authorization, request size, rate limits and process isolation before ingestion. Return plain text or escaped JSON. Paths, requests and source names are untrusted. Do not feed them into instructions or execute them.

### Abdulla · Generate and Verify

- features groups evidence by topic. implementation-evidence means a recognized syntax-tree call, partial means weaker calls or placeholder-qualified results, declaration-only means names, dependencies or paths, no-evidence applies only to the inspected subset, and unknown signals incomplete coverage. Password login does not establish Google OAuth. A route can be disconnected, mocked or disabled.
- mappings group candidates by topic. A lexical fallback uses request words when there is no known topic. Scores are ordering weights, with 90 for calls, 75 routes, 65 symbols, 45 dependencies and 35 paths. Each match includes reasons, symbols and evidence IDs. Keep at most 12 files per topic. candidates deduplicates files at the highest score.
- review.interpretations contains only provisional Gemini links. Validate against observed and the corresponding mapping. Never promote them to observed facts. Local mode is the default. No changes to risks, dependency graphs, final questions, acceptance criteria, readiness or approval.
- PRE uses one snapshot. MID compares two contexts with a shared explicit id. Default ZIP id upload is refused for comparison. onlyBefore, onlyAfter and modified describe inspected files. observedBeforeOnly and observedAfterOnly retain evidence against the corresponding snapshot. A provisional diff needs review for coverage differences. Renames appear as two paths. POST uses a fresh request against the delivered snapshot.

## Limits and safeguards

- Defaults are 6,000 entries, 500 files, 128 KiB per file and 8 MiB total. Maximum configurable values are 12,000, 2,000, 512 KiB and 24 MiB. Archives are limited to 16 MiB compressed and 64 MiB declared expansion. Read one entry at a time. Parse in batches of 32, cap observed facts at 10,000, reuse up to 500 parsed entries by basename and content hash. Full files are reread to detect changes. Order can influence which files fit. Use a narrower authorized subtree when coverage is low.
- Ignore hidden, dependency, test, fixture, private and sensitive paths. Reject unsafe archive names, links, duplicate names and encrypted entries. Never install, import or execute target code. Use stable local trees or immutable archives. Filesystem races and malicious parser workloads require host isolation. Secret detection is heuristic. Avoid embedding credentials in requests, paths, names or output. The CLI and JSON preserve the original request. No automatic cloud transfer.
- Code review requires consent distinct from text and media analysis. Only fixed allowlisted symbols or endpoint fragments, evidence IDs, kinds and eligible topic labels leave the scanner. No request prose, filenames, argument values or arbitrary code. A conservative 4,096-byte prompt, data and schema budget bounds input. Provider tokenization and protocol overhead vary. At most 12 excerpts, 768 output tokens per attempt, one call with at most one retry and a shared 30-second deadline. Missing key, timeout, unsupported link, malformed output or budget overflow leaves deterministic results available. Usage is provider-reported. The live benchmark sends only one synthetic fixture.
- Babel handles JS and TS. Other languages use line patterns. Dynamic routes, aliases, decorators, generated code, non-English identifiers and custom frameworks may be missed. Configuration, filenames and heuristic feature grades can produce false positives. No runtime, repository-wide completeness or independent security audit is claimed.

## Measured results

176 tests passed, TypeScript and production build passed, and browser regression checks passed for desktop, mobile, attachments, edits, Scope Replay and clipboard outputs. The CLI example located password sign-in and a dashboard declaration. Google login and payments had no evidence. The local BriefReady scan found three Express endpoints. A public Spoon-Knife archive downloaded but contained no supported production source. The project archive returned HTTP 404 anonymously.

The eight synthetic cases in tests/codebase-holdout.json were separate from development tests. They were authored with this module without independent review. First-run precision and recall use unique per-case technology names, exact topic and grade pairs for positive evidence, and exact candidate paths. See [first run](codebase-first-run.json), [local rerun](codebase-local.json), [live rerun](codebase-live.json) and [development log](codebase-log.md).

| Metric | First precision | First recall | Rerun precision | Rerun recall |
|---|---:|---:|---:|---:|
| Technology | 12/12 | 12/12 | 12/12 | 12/12 |
| Feature grades | 12/13 | 12/12 | 12/12 | 12/12 |
| File retrieval | 12/12 | 12/12 | 12/12 | 12/12 |

The first pass misclassified checkout sessions as authentication. Correcting that rule used the holdout, so the rerun is a regression result. Test fresh unseen projects before generalizing. Source anchoring was 70/70 exact path or line fragments. This checks literal presence, not semantic correctness. Six safety checks passed. All 20 eligible files were inspected. Local timings were 1.25–23.90 ms including in-memory ZIP ingestion. The 600-file duplicate-content stress case read 500, reported 100 limited, reused 499 parses and took 68 ms. This does not measure 600 unique files.

The first live response was withheld as unsupported (104 prompt and 103 output tokens). With per-excerpt topic options, one live request used 115 prompt and 98 output tokens, about 1.45 s including scanning. Zero of two accepted links lacked a matching labeled topic, path and excerpt. There were no accepted first-run links, so the initial unsupported-link rate is undefined. This tiny sample cannot establish a hallucination rate for arbitrary repositories.

## Git review

Branch **understand/codebase-intelligence-v2** starts at **6e2a9ea** on **understand/adaption-labs**. Commits through the integration guide follow.

- 6b19b51 Read bounded local trees and GitHub or uploaded ZIP snapshots without extraction
- d35b0c5 Separate manifest and lock declarations from imports and deployment configuration
- ac279c9 Parse JS and TS syntax trees and collect framework routes, models and symbols
- c64d566 Grade feature signals conservatively and keep Google and password sign-in separate
- cd3e5ad Rank request topics by calls, endpoints, symbols, dependencies and paths
- 732e4f5 Constrain optional Gemini review to consented evidence links with local fallback
- 59d8639 Reuse multilingual claims and preserve original text for technical retrieval
- a7fd1d2 Anchor observed facts to exact source fragments and a content-addressed inventory
- 1b2d549 Bound evidence volume and reuse parsed content in small serial batches
- 7a91b6b Reject risky inputs and suppress secret-like identifiers before handoff
- 07b71f2 Validate optional Understand context and expose local, ZIP and GitHub CLI modes
- 0a3e0ca Compare same-project snapshots and distinguish partial scans from deletions
- 6d1437d Reduce incidental call matches and retain multiple imports per line
- 1b9b9e3 Measure eight separate synthetic cases, six safety checks and a bounded 600-file scan
- 5010ebb Separate checkout sessions from login and restrict review choices per excerpt
- 18ac391 Keep consent flags separate from client text and verify inventory kinds
- 6ce720f Document the UAGV handoff, CLI, preliminary measurements and remaining limits
