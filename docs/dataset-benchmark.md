# Dataset benchmark

`tests/dataset.bench.ts` scores the local rules against a CSV with `enhanced_prompt` and `enhanced_completion` columns. It makes no network calls and takes a few seconds. The CSV is not in the repository.

```
node --import tsx tests/dataset.bench.ts <file.csv> development --misses all 40
node --import tsx tests/dataset.bench.ts <file.csv> holdout
```

Tune on `development`. Use `holdout` (about 30% of requests, chosen by a hash of the text) only to confirm a finished change.

## What is scored

The labels are model-written, and many add requirements that the request never states. Only labels that can be traced to the request's own words are scored. The rates are estimates for comparing versions, not a claim of accuracy.

| Measure                                      | Holdout before   | Holdout after    |
| -------------------------------------------- | ---------------- | ---------------- |
| Labelled evidence that the parser interprets | 538/1150 (46.8%) | 643/1150 (55.9%) |
| Traceable requirements that are confirmed    | 250/958 (26.1%)  | 389/958 (40.6%)  |
| Traceable exclusions that are kept           | 38/56 (67.9%)    | 43/56 (76.8%)    |
| Quoted ambiguous terms that are flagged      | 149/521 (28.6%)  | 179/521 (34.4%)  |
| Confirmed work that matches a label          | 407/1672 (24.3%) | 544/1273 (42.7%) |

Measured on project_brief_bench.csv: 2,008 rows, 51 unusable, against commit 8460f0b.

### Fewer wrong confirmations

A second round against commit 5d404a6 confirms less, and more of what it confirms matches a label.

| Measure                                      | Holdout before   | Holdout after    |
| -------------------------------------------- | ---------------- | ---------------- |
| Labelled evidence that the parser interprets | 643/1150 (55.9%) | 632/1150 (55.0%) |
| Traceable requirements that are confirmed    | 389/958 (40.6%)  | 368/958 (38.4%)  |
| Traceable exclusions that are kept           | 43/56 (76.8%)    | 41/56 (73.2%)    |
| Quoted ambiguous terms that are flagged      | 179/521 (34.4%)  | 183/521 (35.1%)  |
| Confirmed work that matches a label          | 544/1273 (42.7%) | 439/951 (46.2%)  |

- "Write a guide that explains tax law and payroll rules" stays one item.
- In a request that contains a prompt for an AI tool, directions about the answer stay Unclear. This rule causes most of the gain and most of the loss, because labels often restate those directions as requirements.
- Unquoted lines in a chat export are attributed to the person named.

On the 30 later Gemini requests, confirmed work that matches a label was 47/58 before and 48/59 after. The other Gemini measures did not change. On the same requests, the current local rules score 21/44 for confirmed work, 13/34 for requirements, 13/34 for ambiguous terms and 40/67 for evidence.

### Definitions

- **Labelled evidence interpreted:** a labelled source passage that a finding covers or restates.
- **Traceable requirements confirmed:** a labelled requirement with at least 75% of its key words in one clause of the request, confirmed with at least 70% of those words.
- **Traceable exclusions kept:** the same test for negative requirements, recorded as an exclusion or constraint.
- **Quoted ambiguous terms flagged:** a term quoted in the ambiguity labels that a finding marks Unclear.
- **Confirmed work that matches a label:** confirmed deliverables and features with at least 60% of their key words in one label. The total changes with how much a version confirms.

## Local rules and Gemini

`tests/dataset-live.bench.ts` sends requests to Google and uses quota. It paces calls to 12 a minute, stops at the first quota error and saves answers so a second run resumes.

```
node --env-file=.env --import tsx tests/dataset-live.bench.ts <file.csv> <answers.json> 40 125
```

One run on 40 holdout requests used 91 calls and 148,685 tokens with gemini-3.1-flash-lite. Two requests failed with invalid structured output and are left out. The table covers the other 38.

| Measure                             | Local before | Local after | Gemini |
| ----------------------------------- | ------------ | ----------- | ------ |
| Labelled evidence interpreted       | 34/80        | 40/80       | 55/80  |
| Traceable requirements confirmed    | 15/58        | 24/58       | 31/58  |
| Traceable exclusions kept           | 5/5          | 5/5         | 4/5    |
| Quoted ambiguous terms flagged      | 10/38        | 10/38       | 20/38  |
| Confirmed work that matches a label | 27/147       | 34/80       | 70/81  |

Run on 1 January 2027 (IST). All three columns use the same 38 requests, each at most 6,000 characters, and the same scorer. "Local after" is the version merged in PR #31, and the Gemini column predates the changes below. Quotes count as well as values here, so do not compare these rates with the 595-request tables.

Scored again with the current local rules, confirmed work that matches a label is 27/53. The other local rows are unchanged.

The sample is small. The labels were also written by a language model, which may favour Gemini's wording.

### Changes to the Gemini path

Measured on 30 further holdout requests. Both versions shared the same extraction answers.

| Measure                             | Local | Gemini before | Gemini after |
| ----------------------------------- | ----- | ------------- | ------------ |
| Labelled evidence interpreted       | 40/67 | 50/67         | 50/67        |
| Traceable requirements confirmed    | 14/34 | 18/34         | 18/34        |
| Quoted ambiguous terms flagged      | 12/34 | 19/34         | 22/34        |
| Confirmed work that matches a label | 24/58 | 47/58         | 47/58        |

- A correction that Gemini cannot link to an item is withheld on its own. Before, it discarded the whole analysis.
- A vague word that Gemini skips is added as an open question before the review.
- A name later in the same plain statement now supports a finding with a shorter quote.

One idea was tried and removed. Asking the reviewer to approve work that only the local rules found lowered confirmed work that matches a label from 47/58 to 56/79, because it approved fragments.

## Limits

- Most requests are prompts written for an AI tool, not messages from a client.
- A colleague's or vendor's statement stays Unclear on purpose, though the labels often count it as a requirement.
- The local rules read little outside English and the supported Hindi and Marathi phrases.
- The holdout was scored after each round of changes, six times in all. The rules were not tuned on its misses. The Gemini misses on the 38 compared requests were read afterwards, and the findings added on the 30 later ones were read too. Leave all of them out of any later holdout score.
