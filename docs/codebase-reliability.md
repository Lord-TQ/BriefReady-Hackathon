# Codebase reliability review

Understand workstream, developed with OpenAI Codex assistance. Base 55c97bb. No changes to project service, database, frontend, or provider transport.

## Scanner behavior

- HTTPS GitHub roots accept surrounding whitespace, mixed-case hosts, .git and a trailing slash. Reject credentials, invalid owner names, paths and queries. The archive redirect stays restricted to the expected GitHub codeload origin and repository. Requests distinguish download timeout, access, missing or empty archive, and advertised or streamed oversize responses. The public UI supplies no token.
- ZIP handling keeps the 16 MiB input, 64 MiB expansion and 6,000 entry default guards, normalized duplicate rejection, type, link, path, size and CRC checks. A GitHub archive requires one root. Unsupported assets under test and fixture directories with literal percent or Unicode symbols are counted and skipped without opening them. Source paths still require the original safe character set. No checkout, extraction to disk, installation or execution of scanned code.
- Extra cache exclusions, SQLite, Prisma, Redis, SQLAlchemy and Drizzle signals, Flask routes and exported HTTP handlers. A Docker filename alone is configuration evidence only. Static route and import observations cannot establish runtime availability.
- Explicit English action hints use existing mappings, line references and evidence IDs. Cash on delivery joins payment retrieval when requested. Changes and preservation suggestions are review candidates. Negative or qualified clauses may receive no hint. Existing feature grades remain separate. Snapshot comparison includes call changes, feature evidence grade changes and changed candidate paths.
- Gemini stays optional. Existing tests cover explicit consent, the closed excerpt vocabulary, source checks, hostile strings and fallback. No live provider test or whole repository transfer to a model.

## Verification on Node 26.3.1

Run npm test, npm run build and node --import tsx tests/codebase.bench.ts. Combined local checkout with the frontend passed 269 tests including HTTP project access and worker checks. Edge used a real ZIP and real public GitHub download. Reload, two projects, saved history, editing the request, rescanning, developer evidence and invalid upload recovery passed. Client cancellation used a delayed route. Provider error status, timeout and oversize response cases use test doubles.

| Snapshot | Result | Time on this machine |
| --- | --- | --- |
| expressjs/express | Baseline rejected test fixture names. Now 9/9 eligible, 294 entries | 1,029 ms |
| expressjs/cookie-parser | 2/2 eligible, 18 entries | 1,264 ms |
| Eight fixed synthetic projects | 20/20 eligible files, 70/70 exact anchors | 1.71–28.93 ms per project |
| Repeated-source stress case | 500/600 eligible, 100 limited, 499 parse cache hits | 79 ms |

The fixed cases include React, Next.js, Express, Python/FastAPI, a Vue/Fastify workspace and payment examples. Before and after, the technology, feature grade and file retrieval checks each returned 12 expected items out of 12 with no extras. This small set does not measure general accuracy or the new action hints. Dedicated tests cover the mixed storefront example, grounded hints, preservation and incomplete coverage.

## Limits

Language and path signals are incomplete. Dynamic routes, aliases, dependency injection and implicit payment policies can be missed. COD can mean something else. An exported HTTP verb in route.ts may not be mounted. The latest ten saved scans are retained by the service. A changed request needs another upload or public fetch to obtain current mappings. No automatic source modification or claims of deployment.
