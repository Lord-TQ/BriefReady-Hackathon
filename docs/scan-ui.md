# Repository scanning

Codex-assisted frontend work for review by Shreya. Supersedes the preview-only scan notes in docs/frontend.md and README.md.

Open a non-demo project. Use Scan existing codebase or Views & stages → Insights. Choose a public HTTPS GitHub repository or a nonempty source ZIP up to 16 MiB. Private GitHub authorization is unavailable. Remove secrets and obtain permission first. The UI does not request Gemini code review.

Start scan first saves the project name, current source and reviewed attachment text, analysis and draft fields through the cookie-backed project API. The save can succeed even when the scan fails. The subsequent scan stores evidence on the server. Stop waiting cancels the browser request only. Check history before retrying. A stale version requires copying edits and reopening after refresh.

After editing or analysing a new requirement, run a new scan to update the evidence. The server has no endpoint for remapping a stored snapshot without providing source again. ZIP bytes are not retained by this UI after refresh. ZIP history uses the server project identifier because the API accepts raw bytes without a filename. Use Projects → Load saved projects to reopen with the same browser cookie. Only owner and developer entries are offered. Unsaved edits and stage-specific messages remain local. Demo scans are separate.

Run npm run build and npm start, then node tests/scanning.mjs with TEST_URL set to the server origin. Set LIVE_PUBLIC_SCAN=1 for a real expressjs/cookie-parser download. Cancellation is tested with a delayed request. Other ZIP operations use the actual server and worker. Edge verified failed ZIP recovery, real ZIP upload, a second project, reviewed requirements, rescan, previous snapshot, refresh, developer matches and a public GitHub scan (2/2 eligible files). The larger expressjs/express archive was rejected by the current engine. No server changes.
