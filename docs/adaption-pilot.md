# Adaption pilot for BriefReady

Adaptive Data supports JSONL instruction datasets, translation and similar-example generation. This fits offline expansion of synthetic BriefReady development data. Use separate label checks for domain, atomic work, exclusions, uncertainty, existing functionality and numeric evidence. [Adaptive Data overview](https://docs.adaptionlabs.ai/adaptive-data/overview)

AutoScientist supports instruction training from a prepared dataset. An API run requires an authenticated account and an owned, processed dataset. The browser import workflow can use an authenticated session without a separate API key. Credit availability and model access for Project ARC were not verified. [Getting started](https://docs.adaptionlabs.ai/introduction/getting-started) · [App walkthrough](https://docs.adaptionlabs.ai/runbooks/adaptive-data-app-walkthrough/) · [Training workflow](https://docs.adaptionlabs.ai/autoscientist/overview)

## Pilot setup

1. Generate the synthetic development file with `node --import tsx scripts/export-adaption-seed.ts`. Map its `prompt` and `completion` string fields. Keep the frozen holdout outside this import.
2. Expand small batches for code switching, native-script quantities, uncertain speech, conflicting documents and requirements with negation or release qualifiers. Review the generated values against the passages before using them as labels.
3. Run a training experiment only after confirming workspace credits, base-model access and the dataset size requirement. Save the model identifier, training inputs, run cost and configuration.
4. Compare the resulting model on the same untouched holdout as BriefReadyBench's local, Gemini first-pass and verified paths. Record malformed and failed outputs separately. Use the shared evidence, negation and uncertainty scores. Repeat on independently reviewed samples before any production decision.

The seed contains six original synthetic examples, including an instruction-manipulation case. There is no configured Adaption connector or API key in this checkout. No cloud import, augmentation, training, credit use or model comparison was performed.
