import { useState } from "react";
import { api, explain } from "./projectApi";
import { Button } from "./ui";
import type { Advice } from "./generate/recommendations";
import type {
  UnderstandingCheck,
  UnderstandingResponse,
} from "./generate/understanding";
import type { Answers } from "./answers";
export type Guidance = Advice & {
  version: number;
  sourceRevision: number;
  checks: Omit<UnderstandingCheck, "basis" | "history">[];
};
const labels = {
  correct: "Correct",
  correct_with_changes: "Correct with changes",
  incorrect: "Incorrect",
  undecided: "Undecided",
} as const;
export function understandingResponse(
  value?: string,
): UnderstandingResponse | undefined {
  if (!value) return;
  try {
    const response = JSON.parse(value) as UnderstandingResponse;
    if (response && Object.hasOwn(labels, response.outcome)) return response;
  } catch {
    return;
  }
}
export function UnderstandingFields({
  checks,
  answers,
  onChange,
}: {
  checks: Guidance["checks"];
  answers: Answers;
  onChange: (answers: Answers) => void;
}) {
  return (
    <>
      <p>These responses clarify requirements. Scope approval is separate.</p>
      {checks.map((c) => {
        const answer = understandingResponse(answers[c.id]);
        function update(next: UnderstandingResponse) {
          onChange({
            ...answers,
            [c.id]:
              next.outcome === "correct_with_changes" &&
              !next.correction?.trim()
                ? ""
                : JSON.stringify(next),
          });
        }
        return (
          <fieldset key={c.id}>
            <legend>{c.statement}</legend>
            {c.evidence.map((e, i) => (
              <p key={i}>
                <q>{e.quote}</q>
              </p>
            ))}
            <UnderstandingChoice key={c.id} value={answer} save={update} />
          </fieldset>
        );
      })}
    </>
  );
}
function UnderstandingChoice({
  value,
  save,
}: {
  value?: UnderstandingResponse;
  save: (response: UnderstandingResponse) => void;
}) {
  const [outcome, set] = useState<UnderstandingResponse["outcome"] | undefined>(
    value?.outcome,
  );
  const [correction, edit] = useState(value?.correction ?? "");
  return (
    <>
      <div className="reg-tools">
        {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
          <Button
            key={key}
            aria-pressed={outcome === key}
            onClick={() => {
              set(key);
              save({
                outcome: key,
                ...(key === "correct_with_changes" ? { correction } : {}),
              });
            }}
          >
            {labels[key]}
          </Button>
        ))}
      </div>
      {outcome === "correct_with_changes" && (
        <label>
          Client correction
          <textarea
            rows={3}
            maxLength={2000}
            value={correction}
            onChange={(e) => {
              edit(e.target.value);
              save({ outcome, correction: e.target.value });
            }}
          />
        </label>
      )}
    </>
  );
}
export function GuidancePanel({
  id,
  onShared,
}: {
  id: string;
  onShared: (status: string) => void;
}) {
  const [data, set] = useState<Guidance>(),
    [ids, pick] = useState<string[]>([]),
    [busy, lock] = useState(false),
    [status, say] = useState("");
  async function run(action: () => Promise<void>) {
    lock(true);
    say("");
    try {
      await action();
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  const share = (record: object) =>
    run(async () => {
      const saved = await api("/" + id + "/records", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(record),
      });
      onShared("Shared guidance record #" + saved.number);
    });
  return (
    <section>
      <h3>Technical guidance and understanding checks</h3>
      <p>
        Save your analysis before loading guidance for the current source
        revision.
      </p>
      <Button
        disabled={busy}
        onClick={() =>
          run(async () => {
            set(await api("/" + id + "/guidance"));
            pick([]);
          })
        }
      >
        Load saved guidance
      </Button>
      {data && (
        <>
          <p>
            Saved version {data.version} · Source revision {data.sourceRevision}
          </p>
          {data.recommendations.map((r) => (
            <details key={r.id}>
              <summary>
                {r.solution} · {r.requirementIds.join(", ")}
              </summary>
              <p>{r.reason}</p>
              {r.evidence.map((e, i) => (
                <p key={i}>
                  <q>{e.span.quote}</q>
                </p>
              ))}
              {data.assumptions
                .filter((a) => a.recommendationId === r.id)
                .map((a) => (
                  <p key={a.id}>Pending assumption · {a.statement}</p>
                ))}
              {r.alternatives.map((o, index) => (
                <div key={o.solution}>
                  <strong>{o.solution}</strong>
                  <p>
                    {o.benefit} {o.limitation}
                  </p>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      share({
                        kind: "assumption",
                        title: "Technical option · " + o.solution,
                        option: { id: r.id, index, version: data.version },
                      })
                    }
                  >
                    Share {o.solution} option
                  </Button>
                </div>
              ))}
            </details>
          ))}
          {!data.recommendations.length && (
            <p>No technical recommendations for the saved findings.</p>
          )}
          <details>
            <summary>Choose understanding checks</summary>
            {data.checks.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(c.id)}
                  disabled={ids.length >= 5 && !ids.includes(c.id)}
                  onChange={(e) =>
                    pick(
                      e.target.checked
                        ? [...ids, c.id]
                        : ids.filter((id) => id !== c.id),
                    )
                  }
                />
                {c.statement}
              </label>
            ))}
            <Button
              disabled={busy || !ids.length}
              onClick={() =>
                share({
                  kind: "questions",
                  title: "Understanding checks",
                  version: data.version,
                  ids,
                  understanding: true,
                })
              }
            >
              Share understanding checks
            </Button>
          </details>
        </>
      )}
      <p role="status">{busy ? "Loading guidance…" : status}</p>
    </section>
  );
}
