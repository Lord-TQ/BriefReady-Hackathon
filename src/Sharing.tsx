import {
  GuidancePanel,
  UnderstandingFields,
  understandingResponse,
  type Guidance,
} from "./Guidance";
import { SiteReview } from "./SiteReview";
import { SubmitFeedback, CopyText } from "./Feedback";
import { useState, useEffect } from "react";
import { api, saveProject, explain, type Snapshot } from "./projectApi";
import type { SessionProps } from "./RoleViews";
import { asks, matchAnswers, type Ask, type Answers } from "./answers";
import { AnswerFields } from "./AnswerForm";
import type { Claim } from "./types";
import { Copy, RefreshCw } from "lucide-react";
import { Button } from "./ui";
type RecordView = {
  createdBy: string;
  createdAt: string;
  number: number;
  title: string;
  kind: string;
  status: string;
  content: {
    version?: number;
    followup?: string;
    brief?: { title: string; body: string }[];
    edits?: Record<string, string>;
    questions?: Ask[];
    understanding?: Guidance["checks"];
    guidance?: boolean;
    evidence?: Claim["evidence"];
    unresolved?: string[];
    text?: string;
    note?: string;
    recommendation?: string;
    url?: string;
  };
  reply?: {
    revoked?: { comment?: string };
    answers?: Answers;
    comment?: string;
  };
};
function post(path: string, value: unknown, method = "POST") {
  return api(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(value),
  });
}
export function Rows({
  id,
  client = false,
  apply,
  load,
}: {
  load?: (t: string) => void;
  id: string;
  client?: boolean;
  apply?: (a: Ask[], v: Answers) => void;
}) {
  const [rows, setRows] = useState<RecordView[]>([]),
    [detail, show] = useState<RecordView>(),
    [answers, fill] = useState<Answers>({}),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [draft, write] = useState("");
  const [filter, choose] = useState("all");
  const path = "/" + id + "/records";
  async function run(work: () => Promise<void>) {
    lock(true);
    say("");
    try {
      await work();
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  const refresh = async () => {
    setRows(await api(path));
    show(undefined);
  };
  useEffect(() => {
    void run(refresh);
  }, [id]);
  async function decide(status: string) {
    if (!detail || !confirm("Submit this final response? It cannot be edited."))
      return;
    await post(
      path + "/" + detail.number,
      ["handled", "withdrawn"].includes(status)
        ? { status }
        : status === "answered"
          ? { status, answers }
          : { status, comment: draft },
      "PATCH",
    );
    await refresh();
    say("Response recorded.");
    write("");
    fill({});
  }
  return (
    <div className="recordRows">
      {!client && (
        <p>
          {
            rows.filter(
              (r) =>
                r.status === "answered" ||
                (r.status === "pending" && r.kind === "request"),
            ).length
          }{" "}
          in inbox ·{" "}
          {
            rows.filter((r) => r.status === "pending" && r.kind !== "request")
              .length
          }{" "}
          waiting for client
        </p>
      )}
      <Button disabled={busy} onClick={() => run(refresh)}>
        <RefreshCw />
        Refresh activity
      </Button>
      <label>
        Activity filter
        <select value={filter} onChange={(e) => choose(e.target.value)}>
          <option value="all">All activity</option>
          <option value="inbox">Requests and answers to handle</option>
          <option value="pending">Awaiting response</option>
          <option value="history">Completed and archived</option>
        </select>
      </label>
      {rows
        .filter(
          (r) =>
            filter === "all" ||
            (filter === "inbox"
              ? r.status === "answered" ||
                (r.kind === "request" && r.status === "pending")
              : filter === "pending"
                ? r.status === "pending"
                : r.status !== "pending"),
        )
        .map((r) => (
          <Button
            key={r.number}
            disabled={busy}
            onClick={() =>
              run(async () => {
                show(await api(path + "/" + r.number));
                fill({});
                write("");
              })
            }
          >
            #{r.number} {r.title} · {r.status}
          </Button>
        ))}
      {!rows.length && !busy && <p>No shared records yet.</p>}
      {detail && (
        <article>
          <h3>
            {detail.title} · {detail.status}
          </h3>
          <small>
            Record #{detail.number} · {detail.createdBy} ·{" "}
            {new Date(detail.createdAt).toLocaleString()}{" "}
            {detail.content.version &&
              " · Saved version " + detail.content.version}
          </small>
          {detail.reply?.revoked && (
            <p>Approval revoked · {detail.reply.revoked.comment}</p>
          )}
          {!client &&
            detail.status === "pending" &&
            detail.kind !== "request" && (
              <Button
                disabled={busy}
                onClick={() => run(() => decide("withdrawn"))}
              >
                Withdraw review
              </Button>
            )}
          {client && detail.status === "approved" && (
            <Button
              disabled={busy}
              onClick={() => run(() => decide("revoked"))}
            >
              Revoke approval
            </Button>
          )}
          <p style={{ whiteSpace: "pre-wrap" }}>
            {detail.content.text ?? detail.content.note}
          </p>
          {load && detail.kind === "request" && detail.content.text && (
            <Button onClick={() => load(detail.content.text!)}>
              Use request
            </Button>
          )}
          {!client &&
            (detail.kind === "request" || detail.status === "answered") &&
            (detail.status === "pending" || detail.status === "answered") && (
              <Button
                disabled={busy}
                onClick={() => run(() => decide("handled"))}
              >
                Mark handled
              </Button>
            )}
          <p>{detail.content.recommendation}</p>
          {detail.content.guidance && (
            <>
              <p>
                Technical option only · Any scope change requires separate
                approval.
              </p>
              {detail.content.evidence?.map((e, i) => (
                <p key={i}>
                  <q>{e.quote}</q>
                </p>
              ))}
            </>
          )}
          {detail.content.followup && (
            <p>Proposed change · {detail.content.followup}</p>
          )}
          {detail.content.url && (
            <>
              <p>{detail.content.url}</p>
              {client &&
                detail.kind === "delivery" &&
                detail.status === "pending" && (
                  <SiteReview
                    key={detail.number}
                    id={id}
                    record={detail.number}
                    url={detail.content.url}
                  />
                )}
            </>
          )}
          {detail.content.brief?.map((r) => (
            <section key={r.title}>
              <b>{r.title}</b>
              <p>{r.body}</p>
              {detail.content.edits?.[r.title] !== undefined && (
                <p>Developer edit · {detail.content.edits[r.title]}</p>
              )}
            </section>
          ))}
          {detail.content.unresolved?.map((s, i) => (
            <p key={i}>Unresolved · {s}</p>
          ))}
          {detail.reply?.comment && <p>{detail.reply.comment}</p>}
          {detail.content.questions &&
            (client && detail.status === "pending" ? (
              <>
                {detail.content.understanding ? (
                  <UnderstandingFields
                    key={detail.number}
                    checks={detail.content.understanding}
                    answers={answers}
                    onChange={fill}
                  />
                ) : (
                  <AnswerFields
                    list={detail.content.questions}
                    answers={answers}
                    onChange={fill}
                  />
                )}
                <Button
                  disabled={
                    busy || !Object.values(answers).some((x) => x.trim())
                  }
                  onClick={() => run(() => decide("answered"))}
                >
                  Submit answers
                </Button>
              </>
            ) : (
              <>
                {detail.content.questions.map((q) => (
                  <p key={q.id}>
                    {q.question} ·{" "}
                    {detail.content.understanding
                      ? understandingResponse(
                          detail.reply?.answers?.[q.id],
                        )?.outcome.replaceAll("_", " ") || "Awaiting response"
                      : detail.reply?.answers?.[q.id] || "Awaiting response"}
                    {detail.content.understanding &&
                      understandingResponse(detail.reply?.answers?.[q.id])
                        ?.correction && (
                        <q>
                          {
                            understandingResponse(detail.reply?.answers?.[q.id])
                              ?.correction
                          }
                        </q>
                      )}
                  </p>
                ))}
                {load &&
                  detail.content.understanding &&
                  detail.reply?.answers &&
                  Object.values(detail.reply.answers).some(
                    (value) => understandingResponse(value)?.correction,
                  ) && (
                    <Button
                      onClick={() =>
                        load(
                          Object.values(detail.reply!.answers!)
                            .flatMap(
                              (value) =>
                                understandingResponse(value)?.correction ?? [],
                            )
                            .join("\n"),
                        )
                      }
                    >
                      Review client corrections
                    </Button>
                  )}
                {!detail.content.understanding &&
                  apply &&
                  detail.status === "answered" &&
                  detail.reply?.answers && (
                    <Button
                      onClick={() =>
                        apply(detail.content.questions!, detail.reply!.answers!)
                      }
                    >
                      Review matching answers
                    </Button>
                  )}
              </>
            ))}
          {client &&
            detail.status === "pending" &&
            ["scope", "delivery", "assumption"].includes(detail.kind) && (
              <>
                <textarea
                  aria-label="Review comment"
                  value={draft}
                  onChange={(e) => write(e.target.value)}
                  placeholder="Comment (optional)"
                />
                <div className="reg-tools">
                  <CopyText text={draft} />
                  <SubmitFeedback
                    id={id}
                    title={"Feedback on #" + detail.number}
                    text={draft}
                  />
                  <Button
                    disabled={busy}
                    onClick={() => run(() => decide("approved"))}
                  >
                    Approve
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => run(() => decide("rejected"))}
                  >
                    Request changes
                  </Button>
                </div>
              </>
            )}
        </article>
      )}
      <p role="status">{busy ? "Loading…" : message}</p>
    </div>
  );
}
export function Sharing({
  demo,
  approve,
  session,
  state,
  claims,
  apply,
  copy,
}: {
  demo: string;
  approve: (v: string) => void;
  session: SessionProps;
  state: Snapshot;
  claims: Claim[];
  apply: (v: Answers, list: Ask[]) => void;
  copy: (s: string) => void;
}) {
  const [busy, lock] = useState(false),
    [msg, say] = useState(""),
    [link, setLink] = useState(""),
    [url, setUrl] = useState(""),
    [ids, pick] = useState<string[]>([]),
    [assumption, describe] = useState("");
  const questions = asks(claims.filter((c) => c.status !== "Confirmed")).filter(
    (q) => q.question.trim(),
  );
  if (session.isSample)
    return (
      <section className="surface share">
        <h2>Practice approval · Demo</h2>
        <p>
          Approve a simulated snapshot for the walkthrough. No client receives
          it.
        </p>
        <Button
          onClick={() => {
            if (confirm("Simulate approval of this draft?"))
              approve(JSON.stringify(state));
          }}
        >
          Simulate approval
        </Button>
        {demo && (
          <p role="status">
            {demo === JSON.stringify(state)
              ? "Demo approval recorded for this snapshot."
              : "Draft changed since demo approval."}
          </p>
        )}
      </section>
    );
  if (session.viewMode === "Client")
    return (
      <p>
        Client preview only. Use an invitation to respond to a shared brief.
      </p>
    );
  async function submit(kind: string) {
    if (
      !confirm(
        kind === "invite"
          ? "Create a one-use client invitation? Anyone with the link can read and respond to shared records."
          : kind === "save"
            ? "Save this draft and reviewed source text on the project server?"
            : "Save the draft and share a frozen record with this project’s clients? This may replace a pending review.",
      )
    )
      return;
    lock(true);
    say("");
    try {
      const project =
        kind === "invite" && session.saved
          ? session.saved
          : await saveProject(session.projectName, state, session.saved);
      session.onSaved(project);
      if (kind === "invite") {
        const r = await post("/" + project.id + "/invites", { role: "client" });
        setLink(location.origin + "/#invite=" + r.token);
        say("One-use invitation · expires in seven days.");
      } else if (kind === "save")
        say("Saved project version " + project.version);
      else {
        const r = await post("/" + project.id + "/records", {
          kind,
          title: project.name + " · " + kind,
          ...(kind === "questions" && ids.length ? { ids } : {}),
          ...(kind === "assumption"
            ? { note: assumption }
            : kind === "delivery"
              ? url.trim()
                ? { url: website(url) }
                : {}
              : { version: project.version }),
        });
        pick([]);
        describe("");
        say("Shared record #" + r.number + " · " + r.status);
      }
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section className="surface share">
      <h2>Client review</h2>
      <p>
        Save the draft or send a fixed copy to your project's clients. Sharing
        never approves a change.
      </p>
      <details>
        <summary>Choose questions · {ids.length || "Automatic"} / 5</summary>
        <p>
          Leave this empty for the suggested set. A new set replaces pending
          questions.
        </p>
        {questions.map((q) => (
          <label key={q.id}>
            <input
              type="checkbox"
              checked={ids.includes(q.id)}
              disabled={ids.length >= 5 && !ids.includes(q.id)}
              onChange={(e) =>
                pick(
                  e.target.checked
                    ? [...ids, q.id]
                    : ids.filter((v) => v !== q.id),
                )
              }
            />
            {q.question}
          </label>
        ))}
      </details>
      <details>
        <summary>Ask for a decision</summary>
        <textarea
          aria-label="Assumption to approve"
          value={assumption}
          maxLength={5000}
          placeholder="Describe one decision for the client to confirm"
          onChange={(e) => describe(e.target.value)}
        />
        <Button
          disabled={busy || !assumption.trim()}
          onClick={() => submit("assumption")}
        >
          Request decision
        </Button>
      </details>
      <label>
        Website for final acceptance (optional)
        <input
          type="url"
          value={url}
          placeholder="https://…"
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <div className="reg-tools">
        {[
          ["save", "Save draft"],
          ["questions", "Send questions"],
          ["scope", "Request approval"],
          ["delivery", "Request final acceptance"],
          ["invite", "Create client invitation"],
        ].map(([k, v]) => (
          <Button
            key={k}
            disabled={
              busy || (k === "invite" && session.saved?.role === "developer")
            }
            onClick={() => submit(k)}
          >
            {v}
          </Button>
        ))}
      </div>
      {link && (
        <Button onClick={() => copy(link)}>
          <Copy />
          Copy invitation
        </Button>
      )}
      <p role="status">{busy ? "Saving…" : msg}</p>
      {session.saved && <GuidancePanel id={session.saved.id} onShared={say} />}
      {session.saved && (
        <Rows
          id={session.saved.id}
          key={session.saved.version + msg}
          apply={(questions, answers) => {
            const fit = matchAnswers(questions, answers, claims);
            if (!Object.keys(fit.answers).length)
              return say("No answers match the current open questions.");
            if (
              confirm(
                "Add matching answers to this draft? " +
                  fit.left.length +
                  " unmatched answers will stay in the record.",
              )
            )
              apply(fit.answers, fit.list);
          }}
        />
      )}
    </section>
  );
}
export function ClientReview({ token, id }: { token?: string; id?: string }) {
  const [project, set] = useState(id ?? ""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false),
    [draft, write] = useState(""),
    [tick, bump] = useState(0),
    [topic, select] = useState("request");
  async function act() {
    lock(true);
    fail("");
    try {
      await api("");
      if (!project) {
        if (!token || !/^[-\w]{43}$/.test(token))
          throw Error("Invalid invitation. Ask the owner for a new link.");
        const r = await post("/join", { token });
        if (r.role === "developer") {
          location.replace("/#project=" + r.id);
          return;
        }
        history.replaceState(null, "", "#client=" + r.id);
        set(r.id);
      } else {
        await post("/" + project + "/records", {
          kind: "request",
          text: draft,
          topic,
        });
        write("");
        bump((v) => v + 1);
        fail("Request submitted.");
      }
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <main className="wrap clientReview">
      <h1>BriefReady · Client review</h1>
      <section className="surface">
        <p>
          Only shared records appear here. Your browser cookie keeps your
          access.
        </p>
        {project ? (
          <>
            <Rows key={tick} id={project} client />
            <label>
              Request type
              <select value={topic} onChange={(e) => select(e.target.value)}>
                {Object.entries({
                  request: "Project request",
                  feedback: "Feedback",
                  change: "Modification",
                  bug: "Bug report",
                  maintenance: "Maintenance",
                  feature: "New feature",
                }).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              aria-label="New request"
              placeholder="Describe a change or support request"
              value={draft}
              onChange={(e) => write(e.target.value)}
            />
          </>
        ) : null}
        {project && <CopyText text={draft} />}
        <Button disabled={busy || (!!project && !draft.trim())} onClick={act}>
          {project ? "Submit request" : "Accept invitation"}
        </Button>
        <p role="status">{error}</p>
      </section>
    </main>
  );
}

function website(value: string) {
  let u: URL;
  try {
    u = new URL(value.trim());
  } catch {
    throw Error("Enter a full website address starting with https://");
  }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password)
    throw Error("Use an HTTP or HTTPS address without embedded credentials.");
  return u.href;
}
export function ShareSite({
  id,
  preview,
  open,
}: {
  id?: string;
  preview: boolean;
  open: () => void;
}) {
  const [url, write] = useState(""),
    [status, say] = useState(""),
    [busy, lock] = useState(false),
    [tick, bump] = useState(0);
  if (preview)
    return (
      <p>
        Open your project invitation to review the shared website and submit
        feedback.
      </p>
    );
  if (!id)
    return (
      <>
        <p>
          Save the project brief and invite your client before sharing a
          website.
        </p>
        <Button onClick={open}>Go to project brief</Button>
      </>
    );
  async function share() {
    lock(true);
    try {
      const link = website(url);
      if (
        !confirm(
          "Share this website with project clients? This creates a separate delivery review.",
        )
      )
        return;
      const r = await post("/" + id + "/records", {
        kind: "delivery",
        title: "Website review",
        url: link,
      });
      say("Website shared · #" + r.number);
      bump((t) => t + 1);
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <label>
        Website address
        <input
          type="url"
          value={url}
          onChange={(e) => write(e.target.value)}
          placeholder="https://…"
        />
      </label>
      <p>
        Clients can pin comments or suggest moving elements. Sharing opens a
        delivery review.
      </p>
      <Button
        className="primary"
        disabled={busy || !url.trim()}
        onClick={share}
      >
        Share website
      </Button>
      <p role="status">{status}</p>
      <Rows key={tick} id={id} />
    </>
  );
}
