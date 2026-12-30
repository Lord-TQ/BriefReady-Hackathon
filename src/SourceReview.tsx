import type { Result } from "./types";
import { Badge } from "./ui";
export function Meeting({ result }: { result: Result }) {
  if (!result.meetingEvents?.length) return null;
  return (
    <details className="review-detail">
      <summary>
        Meeting notes · {result.meetingEvents.length} statements
      </summary>
      <p>
        Speaker labels come from the transcript. Identities and approvals
        require confirmation.
      </p>
      {result.meetingEvents.map(({ speaker, kind, evidence, owner }, i) => (
        <article key={i}>
          <strong>
            <bdi>{speaker}</bdi>
          </strong>{" "}
          <Badge>{kind.replaceAll("-", " ")}</Badge>
          {owner && (
            <span>
              {" "}
              · Owner <bdi>{owner}</bdi>
            </span>
          )}
          <p dir="auto">{evidence.quote}</p>
        </article>
      ))}
    </details>
  );
}
export function Diagnostics({
  items,
}: {
  items: Result["extractionDiagnostics"];
}) {
  if (!items?.length) return null;
  return (
    <details className="review-detail">
      <summary>Extraction review · {items.length} findings</summary>
      {items.map(
        (
          {
            stage,
            segment,
            candidate,
            issue,
            correction,
            withheld,
            needsHumanInterpretation,
          },
          i,
        ) => (
          <article key={i}>
            <Badge>{withheld ? "Withheld" : "Review note"}</Badge> {stage}
            {segment != null && " · Section " + segment}
            {candidate && (
              <>
                <p>
                  Proposed {candidate.category} · <bdi>{candidate.value}</bdi>
                </p>
                <p>
                  Submitted evidence · <q dir="auto">{candidate.quote}</q>
                </p>
              </>
            )}
            <p>{issue.message}</p>
            <small>
              Correction {correction.replaceAll("-", " ")} ·{" "}
              {needsHumanInterpretation
                ? "Human review required"
                : "No further interpretation requested"}
            </small>
          </article>
        ),
      )}
    </details>
  );
}
