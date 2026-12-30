import { CopyText } from "./Feedback";
import { useState } from "react";
import type { codebaseGuidance } from "./generate/codebaseGuidance";
import { api, explain } from "./projectApi";
import { Button } from "./ui";
export type ScanSelection = { id: string; number: number; snapshot: string };
export function CodebaseGuidance({
  selection,
  followup,
}: {
  selection: ScanSelection;
  followup?: string;
}) {
  const [guide, set] = useState<ReturnType<typeof codebaseGuidance>>(),
    [busy, lock] = useState(false),
    [error, fail] = useState("");
  async function load() {
    lock(true);
    fail("");
    set(undefined);
    try {
      set(
        await api(
          "/" + selection.id + "/scans/" + selection.number + "/impact",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ snapshot: selection.snapshot, followup }),
          },
        ),
      );
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <Button disabled={busy} onClick={load}>
        {followup
          ? "Inspect follow-up component impact"
          : "Load codebase-aware questions"}
      </Button>
      <p role="status">{busy ? "Checking saved evidence…" : error}</p>
      {guide && (
        <>
          <p>
            Snapshot {guide.snapshot.slice(0, 12)} ·{" "}
            {guide.limited
              ? "Partial coverage. Unseen files may contain relevant work."
              : "Inspected source only."}{" "}
            Review findings before proposing changes.
          </p>
          {guide.items.length > 0 && (
            <CopyText
              text={[
                "Technical handoff · Review required",
                "Snapshot " + guide.snapshot,
                guide.limited
                  ? "Partial scan coverage."
                  : "Inspected source only.",
                ...guide.items.flatMap(
                  ({ change, evidence, linked, question }) => [
                    "",
                    change.action + " " + change.feature,
                    change.source.quote,
                    question,
                    ...evidence.map(
                      (e) => e.id + " " + e.file + " line " + e.line,
                    ),
                    ...(linked.length
                      ? ["Inspect importers: " + linked.join(", ")]
                      : []),
                  ],
                ),
              ].join("\n")}
            />
          )}
          {!guide.items.length && (
            <p>No grounded codebase change suggestions for this request.</p>
          )}
          {guide.items.map(({ change, evidence, linked, question }, i) => (
            <section key={i}>
              <h3>
                {change.action} · {change.feature}
              </h3>
              <p>
                <q>{change.source.quote}</q> ·{" "}
                {change.requirementIds.join(", ") || "No matching requirement"}
              </p>
              <p>{question}</p>
              {evidence.map((e) => (
                <p key={e.id}>
                  {e.id} · {e.file}
                  {e.line ? " line " + e.line : ""} · {e.value}
                </p>
              ))}
              {linked.length > 0 && (
                <p>Direct importers to check · {linked.join(", ")}</p>
              )}
            </section>
          ))}
        </>
      )}
    </section>
  );
}
