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
