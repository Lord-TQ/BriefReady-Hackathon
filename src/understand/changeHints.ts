import { vocabulary, type Evidence } from "./features";
import type { mapRequest } from "./relevance";

// Explain explicit actions only. Hint lines use fixed labels, never raw client text.
export function changeHints(
  request: string,
  mapping: ReturnType<typeof mapRequest>,
  observed: Evidence[],
  limited: boolean,
) {
  const facts = new Map(observed.map((x) => [x.id, x]));
  const notes = new Set<string>();
  const parts = request.split(
    /[,;.!?\n]|\band\s+(?=add|fix|remove|keep|replace|disable|improve|enable|preserve|modify|optimize)/i,
  );
  for (const part of parts.slice(0, 100)) {
    const command =
      /^\s*(?:please\s+)?(add|enable|fix|improve|modify|optimize|remove|disable|keep|preserve)\b/i
        .exec(part)?.[1]
        .toLowerCase();
    if (
      !command ||
      /\b(?:not|never|except|without|instead|unless|don't)\b/i.test(part)
    )
      continue;
    const intent = /^(remove|disable)$/.test(command)
      ? "Removal"
      : /^(keep|preserve)$/.test(command)
        ? "Preservation"
        : /^(add|enable)$/.test(command)
          ? "Addition"
          : "Modification";
    const payment = /cash[-_\s]*on[-_\s]*delivery|\bcod\b/i;
    const checkout = /checkout/i;
    const google = /google[- ]?(?:login|sign[- ]?in|oauth|auth)/i;
    for (const row of mapping.mappings) {
      if (row.topic === "lexical") continue;
      const filter = payment.test(part)
        ? payment
        : checkout.test(part)
          ? checkout
          : google.test(part)
            ? google
            : null;
      if (
        filter &&
        row.topic !== (filter === google ? "googleLogin" : "payment")
      )
        continue;
      if (!filter && !vocabulary[row.topic].test(part)) continue;
      const label =
        filter === payment
          ? "Cash on delivery"
          : filter === checkout
            ? "Checkout"
            : filter === google
              ? "Google login"
              : row.topic;
      const refs = row.matches
        .flatMap((m) => m.evidence)
        .map((id) => facts.get(id))
        .filter((f): f is Evidence => !!f && (!filter || filter.test(f.value)));
      const direct = refs.find(
        (f) => f.method !== "path" && f.kind !== "stack",
      );
      const location = direct
        ? direct.file + " line " + direct.line + " (" + direct.id + ")"
        : "";
      const finding =
        direct && intent === "Addition"
          ? "Existing source match · " +
            location +
            ". Review for reuse before adding functionality."
          : direct
            ? intent +
              " candidate · " +
              location +
              ". Verify behavior before changing it."
            : refs.length
              ? "Path or dependency only. Check implementation before " +
                intent.toLowerCase() +
                "."
              : intent === "Addition" && !limited
                ? "Addition candidate. No direct evidence found in inspected files."
                : "Insufficient evidence for " +
                  intent.toLowerCase() +
                  ". Review manually.";
      notes.add(label + " · " + finding);
      if (
        filter === google &&
        intent === "Addition" &&
        mapping.mappings.some(
          (m) => m.topic === "authentication" && m.matches.length,
        )
      )
        notes.add(
          "Review existing authentication matches and preserve unrelated sign-in methods.",
        );
    }
  }
  return [...notes].slice(0, 20);
}
