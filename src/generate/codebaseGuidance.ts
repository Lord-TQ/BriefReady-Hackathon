import {
  codebaseSchema,
  type CodebaseContext,
} from "../understand/codeContract";
import { changePlan } from "../understand/changeHints";
import { mapMultilingual } from "../understand/relevance";
import type { Claim } from "../types";

// Call only with a scan read from the authorized project scan service.
// The schema checks consistency. Authentication belongs to the service.
export function codebaseGuidance(
  context: CodebaseContext,
  request: string,
  claims: Claim[],
  followup = false,
) {
  const scan = codebaseSchema.safeParse(context);
  if (!scan.success || (!followup && context.request !== request)) return;
  const limited = context.bounded || !context.inspectedFiles;
  const byId = new Map(context.observed.map((fact) => [fact.id, fact]));
  const checked = changePlan(
    request,
    mapMultilingual(request, context.observed, claims),
    context.observed,
    limited,
    context.repository.snapshot,
    claims,
  ).changes;
  return {
    limited,
    snapshot: context.repository.snapshot,
    items: checked.map((change) => {
      const evidence = change.evidence.flatMap((id) => byId.get(id) ?? []);
      const linked = [
        ...new Set(
          (context.imports ?? [])
            .filter((link) => change.files.includes(link.to))
            .map((link) => link.from),
        ),
      ].slice(0, 8);
      const question =
        change.action === "Preserve"
          ? "Which behavior and interfaces must remain unchanged?"
          : change.grade === "source-match" && change.action === "Add"
            ? "Should the existing candidate be reused, extended, or replaced?"
            : change.action === "Remove"
              ? "Which callers and records need to remain compatible after removal?"
              : change.grade === "source-match"
                ? "What result and acceptance checks define the requested change?"
                : "Where is this behavior implemented, and what should be tested before estimating the work?";
      return { change, evidence, linked, question };
    }),
  };
}
