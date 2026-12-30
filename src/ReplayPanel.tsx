import { CodebaseGuidance, type ScanSelection } from "./CodebaseGuidance";
import { review } from "./api";
import React, { useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  GitCompareArrows,
  Check,
  Copy,
  ChevronDown,
  RotateCcw,
  Loader2,
  ShieldCheck,
  MessageCircleQuestion,
  Plus,
  LockKeyhole,
  FileCheck2,
} from "lucide-react";
import type { Result, Claim } from "./types";
import { sections, analyse } from "./pipeline";
import { about, saveMarkdown } from "./ProjectExports";
import { Importer } from "./import";
import { ask } from "./ui";
import { join, typed } from "./origin";
import {
  compare,
  replayFindings,
  preview,
  followup,
  baseline,
  shift,
  type Choice,
} from "./replay";

export function Replay({
  projectName,
  authorizedScan,
  shareRevision,
  suggested,
  result,
  base,
  available,
  back,
  copy,
  demo,
  edited,
}: {
  authorizedScan?: ScanSelection;
  projectName: string;
  shareRevision?: (source: string, claims: Claim[]) => Promise<string>;
  suggested?: string;
  result: Result;
  base: Claim[];
  available: boolean;
  back: () => void;
  copy: (s: string) => void;
  demo: boolean;
  edited: boolean;
}) {
  const [text, setText] = useState(demo ? followup : (suggested ?? ""));
  const [incoming, setIncoming] = useState<Result | undefined>(() =>
    demo ? analyse(followup) : undefined,
  );
  const [ai, setAI] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [choices, setChoices] = useState<Record<string, Choice>>({}),
    [links, setLinks] = useState<Record<string, string>>({});
  const [view, setView] = useState(0);
  const [sharing, lock] = useState(false),
    [shared, report] = useState("");
  const changes = compare(
    base,
    incoming
      ? replayFindings(result.source, incoming.source, incoming.claims)
      : [],
    links,
  );
  const plan = preview(base, changes, choices);
  const total = changes.filter((c) => c.kind !== "Repeated").length;
  const done = total - plan.pending.length;
  function choose(id: string, choice: Choice) {
    const n = { ...choices };
    if (n[id] === choice) delete n[id];
    else n[id] = choice;
    setChoices(n);
  }
  async function edit() {
    if (
      done &&
      !(await ask("Edit the follow-up?", {
        body: "This clears only the review decisions on this page.",
      }))
    )
      return;
    setLinks({});
    setChoices({});
    setIncoming(undefined);
    setView(0);
  }
  const pending = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => pending.current?.abort(), []);
  async function submit() {
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setError("");
    try {
      if (!ai) {
        setIncoming(analyse(text));
        return;
      }
      const response = await review(text, ai, controller.signal);
      if (!controller.signal.aborted) setIncoming(response);
    } catch (error) {
      if (!controller.signal.aborted)
        setError(
          error instanceof Error
            ? error.message
            : "Verification failed. Retry or compare locally.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="replay">
      <div className="row top">
        <button className="btn ghost" onClick={back}>
          <ArrowLeft />
          Back to brief
        </button>
        <small>
          <LockKeyhole />
          Original preserved
        </small>
      </div>
      <div className="heading row">
        <div>
          <h1>Scope Replay</h1>
          <p>
            Compare a new message with the original findings. Decide what to
            propose.
          </p>
        </div>
        {incoming && (
          <button className="btn ghost" onClick={edit}>
            <RotateCcw />
            Edit follow-up
          </button>
        )}
      </div>
      {edited && (
        <p className="note warn">
          Your manual edits stay in the original brief. This revision starts
          from source findings only.
        </p>
      )}
      {incoming && suggested && suggested !== text && (
        <p className="note warn">
          This comparison uses an earlier follow-up. Select Edit follow-up, then
          Use MID draft to review the new message.
        </p>
      )}
      {!incoming && suggested && suggested !== text && (
        <button
          className="btn ghost"
          disabled={busy}
          onClick={async () => {
            if (
              !text ||
              (await ask("Replace this follow-up with the MID draft?"))
            )
              setText(suggested);
          }}
        >
          Use MID draft
        </button>
      )}
      {!incoming ? (
        <div className="grid composer">
          <section className="panel">
            <h2>Original request</h2>
            <p className="source">{result.source}</p>
          </section>
          <section className="panel">
            <div className="row">
              <h2>Client follow-up</h2>
              {result.source === baseline && (
                <button
                  className="ref"
                  disabled={busy}
                  onClick={() => setText(followup)}
                >
                  Use sample
                </button>
              )}
            </div>
            <textarea
              aria-label="Client follow-up"
              autoFocus
              disabled={busy}
              value={text}
              maxLength={12000}
              placeholder="Paste the new client message here…"
              onChange={(e) => setText(e.target.value)}
            />
            {!busy && (
              <Importer
                available={available}
                used={text.length}
                onUse={(added) =>
                  setText(
                    join([...(text.trim() ? [typed(text)] : []), ...added]),
                  )
                }
              />
            )}
            {available && (
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={ai}
                  disabled={busy}
                  onChange={(e) => setAI(e.target.checked)}
                />
                Gemini review <small>Sends the follow-up to Google</small>
              </label>
            )}
            {busy && (
              <button
                onClick={() => {
                  pending.current?.abort();
                  setBusy(false);
                }}
              >
                Cancel comparison
              </button>
            )}
            {error && (
              <p role="alert" className="note warn">
                {error}
              </p>
            )}
            <button
              className="btn primary"
              onClick={submit}
              disabled={busy || !text.trim()}
            >
              {busy ? <Loader2 className="spin" /> : <GitCompareArrows />}
              Compare requests
            </button>
          </section>
        </div>
      ) : (
        <>
          <details className="sources">
            <summary>
              <ChevronDown />
              View both messages · {incoming.mode}
              {demo && text === followup ? " · Example" : ""}
            </summary>
            <div className="pair">
              <div>
                <small>Original</small>
                {result.source}
              </div>
              <div>
                <small>Follow-up</small>
                {incoming.source}
              </div>
            </div>
          </details>
          {incoming.warnings.map((w) => (
            <p key={w} className="note warn">
              {w}
            </p>
          ))}
          <details className="impact-trace surface">
            <summary>Compare original and proposed briefs</summary>
            <p>
              {
                plan.before.filter((before) =>
                  plan.after.some(
                    (after) =>
                      after.id === before.id && after.value === before.value,
                  ),
                ).length
              }{" "}
              original deliverables preserved in this draft. Reconsider approval
              for affected work before sharing.
            </p>
            {authorizedScan && incoming && (
              <CodebaseGuidance
                key={authorizedScan.number + "-" + incoming.source}
                selection={authorizedScan}
                followup={incoming.source}
              />
            )}
            <p>
              Original findings from this request · {plan.pending.length}{" "}
              decisions still open. Draft changes require approval.
            </p>
            <div className="scopeDiff">
              {plan.proposed.map(({ next, prior }) => (
                <p
                  key={next.id}
                  className={next.category === "Exclusion" ? "minus" : "plus"}
                >
                  <b>
                    {next.category === "Exclusion"
                      ? "Exclude"
                      : prior
                        ? "Modify"
                        : "Add"}
                  </b>{" "}
                  {prior && <del>{prior.value} → </del>}
                  {next.value}
                </p>
              ))}
              <details>
                <summary>Unchanged findings</summary>
                {base
                  .filter((c) =>
                    plan.claims.some(
                      (x) => x.id === c.id && x.value === c.value,
                    ),
                  )
                  .map((c) => (
                    <p key={c.id}>{c.value}</p>
                  ))}
              </details>
            </div>
            <div className="brief-pair">
              {[base, plan.claims].map((claims, i) => (
                <section key={i}>
                  <h2>{i ? "Proposed scope" : "Original scope"}</h2>
                  {sections(claims).map((row) => (
                    <article key={row.title}>
                      <strong>{row.title}</strong>
                      <p>{row.body}</p>
                    </article>
                  ))}
                </section>
              ))}
            </div>
          </details>
          <div className="replay-layout">
            <div className="changes">
              <div className="row">
                <h2>Review changes</h2>
                <small>
                  {total
                    ? done + " of " + total + " reviewed"
                    : changes.length
                      ? "No changes to review"
                      : ""}
                </small>
              </div>
              <div className="meter">
                <i
                  style={{
                    width: total
                      ? (done / total) * 100 + "%"
                      : changes.length
                        ? "100%"
                        : "0%",
                  }}
                />
              </div>
              <small>
                Check each match. Change the linked finding if the comparison is
                wrong.
              </small>
              {!changes.length && (
                <p className="note warn">
                  No comparable findings. Try a more specific request.
                </p>
              )}
              {changes.map(({ prior, next, allow, kind, settles }, i) => {
                const clash =
                  prior &&
                  plan.proposed.some(
                    (c) => c.prior?.id === prior.id && c.next.id !== next.id,
                  );
                return (
                  <article
                    className={"panel delta " + (choices[next.id] || "")}
                    key={next.id}
                  >
                    <div className="row">
                      <b className={"tag " + kind.split(" ")[0]}>{kind}</b>
                      <small>
                        {next.category} · {String(i + 1).padStart(2, "0")}
                      </small>
                    </div>
                    <h3>
                      {kind === "Design change"
                        ? prior?.value + " → " + next.value
                        : next.value}
                    </h3>
                    {shift(changes[i]) && (
                      <p className="shift">
                        Requested date · {shift(changes[i])}
                      </p>
                    )}
                    <div className="pair">
                      <div>
                        <small>Original {prior && "· " + prior.id}</small>
                        {prior ? (
                          [
                            prior,
                            ...base.filter((c) => settles?.includes(c.id)),
                          ]
                            .flatMap((c) => c.evidence)
                            .map((e, i) => <q key={i}>{e.quote}</q>)
                        ) : (
                          <em>
                            {kind === "New context"
                              ? "Not previously mentioned"
                              : kind === "Repeated"
                                ? "The rest of the original scope"
                                : "No match found"}
                          </em>
                        )}
                      </div>
                      <ArrowRight />
                      <div>
                        <small>Follow-up</small>
                        {next.evidence.map((e, i) => (
                          <q key={i}>{e.quote}</q>
                        ))}
                      </div>
                    </div>
                    <details className="match">
                      <summary>Change match</summary>
                      <select
                        aria-label={"Match " + next.id}
                        value={prior?.id || ""}
                        onChange={(e) => {
                          const n = { ...choices };
                          delete n[next.id];
                          setChoices(n);
                          setLinks({ ...links, [next.id]: e.target.value });
                        }}
                      >
                        <option value="">No prior finding</option>
                        {base
                          .filter((c) => c.status !== "Missing")
                          .map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.id} · {c.value}
                            </option>
                          ))}
                      </select>
                    </details>
                    {clash && (
                      <small>
                        Another proposal already replaces this finding. Undo it
                        or change the match.
                      </small>
                    )}
                    {kind === "Repeated" && (
                      <small>
                        Already covered. Nothing to decide unless the match is
                        wrong.
                      </small>
                    )}
                    {!allow && kind !== "Repeated" && (
                      <small>
                        {next.reason ||
                          "Confirm the intent before adding this to a proposal."}
                      </small>
                    )}
                    {kind !== "Repeated" && (
                      <div className="decide">
                        {(["propose", "ask", "keep"] as const).map((c, j) => (
                          <button
                            key={c}
                            disabled={j === 0 && (!allow || !!clash)}
                            aria-pressed={choices[next.id] === c}
                            onClick={() => choose(next.id, c)}
                          >
                            {j === 0 ? (
                              <Plus />
                            ) : j === 1 ? (
                              <MessageCircleQuestion />
                            ) : (
                              <ShieldCheck />
                            )}
                            {["Propose", "Ask client", "Keep original"][j]}
                          </button>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
            <aside className="impact">
              <div className="impact-head">
                <small>
                  <GitCompareArrows />
                  LIVE PREVIEW
                </small>
                <h2>Proposed revision</h2>
                <div className="counters" aria-live="polite">
                  {[
                    [plan.proposed.length, "Proposed"],
                    [plan.ask.length, "To clarify"],
                    [plan.keep.length, "Kept original"],
                  ].map(([n, l]) => (
                    <div key={l}>
                      <strong>{n}</strong>
                      <small>{l}</small>
                    </div>
                  ))}
                </div>
              </div>
              <div className="impact-body">
                <details className="impact-trace">
                  <summary>
                    Decision impact · {plan.proposed.length} proposed
                  </summary>
                  {changes.map((c) => (
                    <article key={c.next.id}>
                      <strong>
                        {c.kind} ·{" "}
                        {choices[c.next.id] ??
                          (c.kind === "Repeated"
                            ? "Repeated"
                            : "Pending review")}
                      </strong>
                      <p>Original · {c.prior?.value ?? "No linked finding"}</p>
                      <p>Requested · {c.next.value}</p>
                      {c.next.affects?.length ? (
                        <p>Affects · {c.next.affects.join(", ")}</p>
                      ) : null}
                      {c.clarification && <p>{c.clarification}</p>}
                      {shift(c) && <p>Requested date change · {shift(c)}</p>}
                    </article>
                  ))}
                  <p>
                    Effort, cost, dependency and rework estimates are
                    unavailable. Date differences describe the request only.
                  </p>
                </details>
                <div className="switch">
                  {["Impact", "Client reply", "Revision"].map((t, i) => (
                    <button
                      key={t}
                      aria-pressed={view === i}
                      onClick={() => setView(i)}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                {view === 0 &&
                  changes.map(
                    (c) =>
                      shift(c) && (
                        <p key={c.next.id} className="shift">
                          {choices[c.next.id] === "keep"
                            ? "Original date kept"
                            : choices[c.next.id] === "propose"
                              ? "Proposed date"
                              : "Requested date"}{" "}
                          ·{" "}
                          {choices[c.next.id] === "keep"
                            ? c.prior?.value
                            : shift(c)}
                        </p>
                      ),
                  )}
                {view === 0 ? (
                  <>
                    <div className="row">
                      <strong>Deliverables</strong>
                      <b>
                        {plan.before.length} → {plan.after.length}
                      </b>
                    </div>
                    <div className="scrollbox">
                      {plan.removed.map((c) => (
                        <div key={c.id}>
                          <del>{c.value}</del>
                        </div>
                      ))}
                      {plan.after.map((c) => (
                        <div
                          className={c.id.startsWith("F") ? "addition" : ""}
                          key={c.id}
                        >
                          {c.id.startsWith("F") ? <Plus /> : <Check />}
                          {c.value}
                        </div>
                      ))}
                      {plan.proposed
                        .filter(
                          (c) =>
                            c.next.category !== "Feature" &&
                            c.next.category !== "Deliverable",
                        )
                        .map((c) => (
                          <div className="addition" key={c.next.id}>
                            <ArrowRight />
                            {c.next.value}
                          </div>
                        ))}
                    </div>
                    <strong>Client questions · {plan.questions.length}</strong>
                    {plan.questions.length ? (
                      plan.questions.map((q, i) => <p key={i}>{q}</p>)
                    ) : (
                      <p>
                        {total
                          ? "Choose “Ask client” to add a question."
                          : "Nothing to clarify."}
                      </p>
                    )}
                    <button className="btn primary" onClick={() => setView(1)}>
                      Preview reply <ArrowRight />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="draft">
                      {view === 1 ? plan.reply : plan.draft}
                    </div>
                    <button
                      className="btn primary"
                      disabled={!changes.length || !!plan.pending.length}
                      onClick={() => copy(view === 1 ? plan.reply : plan.draft)}
                    >
                      <Copy />
                      Copy {view === 1 ? "reply" : "revision"}
                    </button>
                    {view === 2 && (
                      <button
                        className="btn ghost"
                        disabled={!changes.length || !!plan.pending.length}
                        onClick={() =>
                          saveMarkdown(
                            "BriefReady-proposed-revision",
                            about(projectName, result) + "\n\n" + plan.draft,
                          )
                        }
                      >
                        Download revision summary
                      </button>
                    )}
                    {view === 2 && shareRevision && (
                      <>
                        <button
                          className="btn"
                          disabled={
                            sharing ||
                            !!plan.pending.length ||
                            !plan.proposed.length
                          }
                          onClick={async () => {
                            if (
                              !(await ask("Request approval?", {
                                body: "This saves the draft and submits the proposed scope for client approval. A pending scope will be superseded.",
                                yes: "Submit for approval",
                              }))
                            )
                              return;
                            lock(true);
                            try {
                              report(
                                await shareRevision(
                                  incoming.source,
                                  plan.claims,
                                ),
                              );
                            } finally {
                              lock(false);
                            }
                          }}
                        >
                          {sharing
                            ? "Submitting…"
                            : "Request revision approval"}
                        </button>
                        <p role="status">{shared}</p>
                      </>
                    )}{" "}
                    {!!plan.pending.length && (
                      <small>
                        Review the remaining {plan.pending.length} before
                        copying.
                      </small>
                    )}
                  </>
                )}
                <small>
                  <FileCheck2 />
                  Changes remain proposals until approved.
                </small>
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  );
}
