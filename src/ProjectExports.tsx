import { useState } from "react";
import type { Claim, Result } from "./types";
import { locate, type Part } from "./origin";
import { Button, Dialog } from "./ui";

export function saveMarkdown(name: string, body: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([body], { type: "text/markdown;charset=utf-8" }),
  );
  a.download = name + ".md";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
// Every download says which project and which analysis it came from.
export const about = (projectName: string, result: Result) =>
  [
    "Project: " + projectName,
    "Source revision " +
      (result.sourceRevision ?? "unspecified") +
      " · " +
      (result.language ?? "Language unspecified"),
  ].join("\n\n");
export function ProjectExports({
  projectName,
  result,
  claims,
  origin,
  brief,
  checklist,
  pending,
}: {
  projectName: string;
  result: Result;
  claims: Claim[];
  origin?: Part[];
  brief: string;
  checklist: string;
  pending: string[];
}) {
  const [open, show] = useState(false);
  const [format, choose] = useState("Requirement summary");
  if (!open) return <button onClick={() => show(true)}>More exports</button>;
  const summary = claims
    .map((c) => "- " + [c.id, c.status, c.category, c.value].join(" · "))
    .join("\n");
  const quotes = claims
    .map((c) =>
      [
        "## " + c.id + " · " + c.status + " · " + c.value,
        ...c.evidence.map((span) =>
          [
            "- " +
              ((origin && locate(origin, [span])) || "Request") +
              " · Characters " +
              (span.start + 1) +
              "–" +
              span.end,
            "> " + span.quote.replaceAll("\n", "\n> "),
          ].join("\n"),
        ),
        ...(!c.evidence.length ? ["No source quotation."] : []),
      ].join("\n"),
    )
    .join("\n\n");
  const documents: Record<string, string> = {
    "Requirement summary": summary,
    "Evidence references": quotes,
    "Project brief": brief,
    "Deliverables checklist": checklist,
  };
  const body = [
    "# " + format,
    about(projectName, result),
    "Draft for review. Extraction status and checklist progress do not establish client approval.",
    documents[format],
    ...(pending.length && format !== "Project brief"
      ? ["## Unresolved decisions", pending.join("\n")]
      : []),
  ].join("\n\n");
  return (
    <Dialog title="Export project" close={() => show(false)}>
      <label className="field">
        Document
        <select
          aria-label="Document"
          className="jump"
          value={format}
          onChange={(e) => choose(e.target.value)}
        >
          {Object.keys(documents).map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <p>
        Review source quotations for private details before sharing. Revision
        summaries are available in Scope Replay.
      </p>
      <pre
        style={{
          whiteSpace: "pre-wrap",
          overflowWrap: "anywhere",
          maxHeight: "35vh",
          overflow: "auto",
        }}
      >
        {body}
      </pre>
      <Button
        className="btn primary"
        disabled={!documents[format]}
        onClick={() =>
          saveMarkdown("BriefReady-" + format.replaceAll(" ", "-"), body)
        }
      >
        Download selection
      </Button>
    </Dialog>
  );
}
