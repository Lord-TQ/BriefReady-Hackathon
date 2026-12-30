# Local design review

Base 8242c05. Interface work only. Preserve both merged scanning branches, project cookie and version checks, extraction and evidence offsets, consent and reviewed text. No new authentication.

| Journey                  | Existing behavior                                                                                                   | Design decision                                                                                               |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Dashboard and onboarding | Two project seeds and session-only creation                                                                         | Keep isolated workspaces, surface saved records, distinguish demo, add project intent and direct source entry |
| Input                    | Local documents, multilingual text, optional media via transcription, review, correction                            | Preserve importer and playback, surface recording time and processing state                                   |
| Analysis                 | Rule or Gemini results, citations, work items, filters, conflicts, exclusions, draft notes, answer sharing and undo | Direct decisions navigation and guided questions with source review                                           |
| Brief                    | Editable sections, checklist, questions, copy, Markdown, print                                                      | Dedicated report navigation and print treatment                                                               |
| Project stages           | PRE discovery, MID milestone review, POST maintenance with parent links                                             | Visible stage navigation, guided demo and independent client and developer views                              |
| Insights                 | Live project scans, previous snapshots, separately labelled examples                                                | Compare server snapshots, consent, use actual verification and readiness for current work                     |
| Replay                   | Manual match and proposed changes with impact and revision export                                                   | Keep immutable original, identify unchanged work and proposed changes                                         |
| Settings                 | Browser cookie, role previews, unavailable account actions                                                          | Separate guest access from authorized server operations                                                       |

The old project selector hid the lifecycle and technical features. Two horizontal menus competed for space. The new shell uses an overview, a persistent project rail and a single mobile menu. The dashboard excludes the fictional project from totals. User approval is required before publishing.

## Highlighter redesign, December 2026

The interface is built around the marked-up client message.

- **Colour means status.** Green is confirmed, yellow is unclear, pink is missing and blue is a change or link. Buttons stay neutral.
- **Serif is the client, sans is the app.** Source Serif 4 sets the client's own words. Hanken Grotesk sets everything else.
- **One navigation.** The sidebar groups pages by stage (Plan, Build, Support). The step bar shows Request, Analysis, Decisions and Brief. Every page is a history entry, so Back works.
- **Paste first.** Home reads the message as it is typed with local rules, then creates the project and opens its analysis.
- **Dark and light themes** follow the system or the choice in Project settings. `darkreader-lock` stops Dark Reader from recolouring the app.
- **In-app questions** (`ask()` in `src/ui.tsx`) replace native confirm dialogs. `tests/navigation.mjs` accepts them for the browser tests.

`src/theme.css` holds the tokens and controls, `src/app.css` the screens, and `src/previews.css` the fictional client websites. `src/MarkedText.tsx` draws the highlights from code-point offsets and skips any span that no longer matches its quote.
