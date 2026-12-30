# Local design review

Base 8242c05. Interface work only. Preserve both merged scanning branches, project cookie and version checks, extraction and evidence offsets, consent and reviewed text. No new authentication.

| Journey | Existing behavior | Design decision |
| --- | --- | --- |
| Dashboard and onboarding | Two project seeds and session-only creation | Keep isolated workspaces, surface saved records, distinguish demo, add project intent and direct source entry |
| Input | Local documents, multilingual text, optional media via transcription, review, correction | Preserve importer and playback, surface recording time and processing state |
| Analysis | Rule or Gemini results, citations, work items, filters, conflicts, exclusions, draft notes, answer sharing and undo | Direct decisions navigation and guided questions with source review |
| Brief | Editable sections, checklist, questions, copy, Markdown, print | Dedicated report navigation and print treatment |
| Project stages | PRE discovery, MID milestone review, POST maintenance with parent links | Visible stage navigation, guided demo and independent client and developer views |
| Insights | Live project scans, previous snapshots, separately labelled examples | Compare server snapshots, consent, use actual verification and readiness for current work |
| Replay | Manual match and proposed changes with impact and revision export | Keep immutable original, identify unchanged work and proposed changes |
| Settings | Browser cookie, role previews, unavailable account actions | Separate guest access from authorized server operations |

The old project selector hid the lifecycle and technical features. Two horizontal menus competed for space. The new shell uses an overview, a persistent project rail and a single mobile menu. The dashboard excludes the fictional project from totals. User approval is required before publishing.
