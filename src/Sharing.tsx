import {
  GuidancePanel,
  UnderstandingFields,
  understandingResponse,
  type Guidance,
} from "./Guidance";
import { money } from "./facts";
import { SketchPreview, type Sketch } from "./DrawingSurface";
import { SiteReview } from "./SiteReview";
import { SubmitFeedback, CopyText } from "./Feedback";
import { Fragment, useState, useEffect, useRef } from "react";
import { api, saveProject, explain, type Snapshot } from "./projectApi";
import type { SessionProps } from "./RoleViews";
import { asks, matchAnswers, type Ask, type Answers } from "./answers";
import { Quiz, Catalogue, preference } from "./Discovery";
import { QuickReply } from "./ReviewDrafts";
import { JuniperPreview } from "./JuniperPreview";
import { juniper } from "./juniper";
import { join } from "./origin";
import type { Claim } from "./types";
import {
  CircleQuestionMark,
  Copy,
  FileCheck2,
  Lightbulb,
  MessageSquareText,
  PackageCheck,
  RefreshCw,
  UserPlus,
  type LucideIcon,
} from "lucide-react";
import { ask, Badge, Button, Questions } from "./ui";
import { Logo, ThemeButton } from "./WorkspaceChrome";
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
    sketches?: Sketch[];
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
const icons: Record<string, LucideIcon> = {
  questions: CircleQuestionMark,
  scope: FileCheck2,
  delivery: PackageCheck,
  assumption: Lightbulb,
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
  design,
  apply,
  load,
}: {
  load?: (t: string) => void;
  id: string;
  client?: boolean;
  design?: (note: string) => void;
  apply?: (a: Ask[], v: Answers) => void;
}) {
  const [rows, setRows] = useState<RecordView[]>([]),
    [detail, show] = useState<RecordView>(),
    [answers, fill] = useState<Answers>({}),
    [message, say] = useState(""),
    [busy, lock] = useState(false),
    [draft, write] = useState("");
  const [filter, choose] = useState("all");
  const selected = preference(detail?.content.text);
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
    if (
      !detail ||
      !(await ask("Submit this final response? It cannot be edited.", {
        yes: "Submit",
      }))
    )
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
  const mine = rows.filter((r) =>
    client
      ? r.status === "pending" && r.kind !== "request"
      : r.status === "answered" ||
        (r.status === "pending" && r.kind === "request"),
  ).length;
  const opened = detail && (
    <article>
      <h3>
        {detail.title} · {detail.status}
      </h3>
      <small>
        Record #{detail.number} · {detail.createdBy} ·{" "}
        {new Date(detail.createdAt).toLocaleString()}{" "}
        {detail.content.version && " · Saved version " + detail.content.version}
      </small>
      {detail.reply?.revoked && (
        <p>Approval revoked · {detail.reply.revoked.comment}</p>
      )}
      {!client && detail.status === "pending" && detail.kind !== "request" && (
        <Button disabled={busy} onClick={() => run(() => decide("withdrawn"))}>
          Withdraw review
        </Button>
      )}
      {client && detail.status === "approved" && (
        <Button disabled={busy} onClick={() => run(() => decide("revoked"))}>
          Revoke approval
        </Button>
      )}
      <p style={{ whiteSpace: "pre-wrap" }}>
        {selected ?? detail.content.text ?? detail.content.note}
      </p>
      <SketchPreview sketches={detail.content.sketches} />
      {selected &&
        design &&
        detail.kind === "request" &&
        detail.status !== "withdrawn" && (
          <Button
            onClick={() =>
              design("Design request #" + detail.number + " · " + selected)
            }
          >
            Include design in scope
          </Button>
        )}
      {client &&
        detail.kind === "delivery" &&
        ["Juniper · Collection", "Juniper · Payments"].includes(
          detail.title,
        ) && (
          <JuniperPreview
            id={id}
            record={detail.number}
            payments={detail.title === "Juniper · Payments"}
          />
        )}
      {!selected &&
        load &&
        detail.kind === "request" &&
        detail.content.text && (
          <Button onClick={() => load(detail.content.text!)}>
            Use request
          </Button>
        )}
      {!client &&
        (detail.kind === "request" || detail.status === "answered") &&
        (detail.status === "pending" || detail.status === "answered") && (
          <Button disabled={busy} onClick={() => run(() => decide("handled"))}>
            Mark handled
          </Button>
        )}
      <p>{detail.content.recommendation}</p>
      {detail.content.guidance && (
        <>
          <p>
            Technical option only · Any scope change requires separate approval.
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
          detail.content.understanding ? (
            <>
              <UnderstandingFields
                key={detail.number}
                checks={detail.content.understanding}
                answers={answers}
                onChange={fill}
              />
              <Button
                disabled={busy || !Object.values(answers).some((x) => x.trim())}
                onClick={() => run(() => decide("answered"))}
              >
                Submit answers
              </Button>
            </>
          ) : (
            <Quiz
              key={detail.number}
              budget={
                detail.content.note
                  ?.split("\n")
                  .find((x) => x.startsWith("Budget choices · "))
                  ?.slice(17)
                  .split(" / ") ?? []
              }
              list={detail.content.questions}
              answers={answers}
              fill={fill}
              busy={busy}
              submit={() => run(() => decide("answered"))}
            />
          )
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
            <QuickReply
              value={draft}
              pick={(v) => write((t) => (t ? t + "\n" + v : v))}
            />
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
  );
  return (
    <div className="recordRows">
      <div className="recordHead">
        <p>
          {client
            ? mine
              ? mine + (mine === 1 ? " item needs" : " items need") + " you"
              : "Nothing needs you right now"
            : mine +
              " in inbox · " +
              rows.filter((r) => r.status === "pending" && r.kind !== "request")
                .length +
              " waiting for client"}
        </p>
        <select
          aria-label="Activity filter"
          value={filter}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="all">All activity</option>
          <option value="inbox">Requests and answers to handle</option>
          <option value="pending">Awaiting response</option>
          <option value="history">Completed and archived</option>
        </select>
        <Button disabled={busy} onClick={() => run(refresh)}>
          <RefreshCw />
          Refresh activity
        </Button>
      </div>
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
        .map((r) => {
          const Icon = icons[r.kind] ?? MessageSquareText;
          const open = detail?.number === r.number;
          return (
            <Fragment key={r.number}>
              <button
                type="button"
                className="recordRow"
                aria-expanded={open}
                disabled={busy}
                onClick={() =>
                  open
                    ? show(undefined)
                    : run(async () => {
                        show(await api(path + "/" + r.number));
                        fill({});
                        write("");
                      })
                }
              >
                <Icon />
                <span>
                  <i>#{r.number}</i> {r.title}
                </span>
                <span className="sr"> · </span>
                <Badge>{r.status}</Badge>
                <small>{new Date(r.createdAt).toLocaleDateString()}</small>
              </button>
              {open && opened}
            </Fragment>
          );
        })}
      {!rows.length && !busy && <p>No shared records yet.</p>}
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
  const budgets = [
    ...new Set(
      claims
        .filter((c) => c.category === "Budget" && c.status !== "Missing")
        .flatMap((c) =>
          money(c.value)
            .filter((m) => m.currency && Number.isFinite(m.amount))
            .map((m) => m.currency + " " + m.amount),
        ),
    ),
  ].slice(0, 6);
  const [shareBudget, allow] = useState("");
  const options = budgets.join(" / ");
  const [design, include] = useState("");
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
          onClick={async () => {
            if (await ask("Simulate approval of this draft?"))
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
      !(await ask(
        kind === "invite"
          ? "Create a one-use client invitation? Anyone with the link can read and respond to shared records."
          : kind === "save"
            ? "Save this draft and reviewed source text on the project server?"
            : "Save the draft and share a frozen record with this project’s clients? This may replace a pending review.",
      ))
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
          ...(kind === "scope"
            ? { note: design }
            : kind === "questions"
              ? {
                  note: [
                    /website|web site|redesign|landing page/i.test(state.source)
                      ? "Explore website designs below and submit your preferences separately."
                      : "",
                    shareBudget && shareBudget === options
                      ? "Budget choices · " + options
                      : "",
                  ]
                    .filter(Boolean)
                    .join("\n"),
                }
              : {}),
          ...(kind === "questions" && ids.length ? { ids } : {}),
          ...(kind === "assumption"
            ? { note: assumption }
            : kind === "delivery"
              ? url.trim()
                ? { url: website(url) }
                : {}
              : { version: project.version }),
        });
        allow("");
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
      <div className="sharehead">
        <div>
          <h2>Client review</h2>
          <p>
            Each option saves the draft and sends the client a fixed copy.
            Sharing never approves a change.
          </p>
        </div>
        <div className="row">
          <Button disabled={busy} onClick={() => submit("save")}>
            Save draft
          </Button>
          <Button
            disabled={busy || session.saved?.role === "developer"}
            onClick={() => submit("invite")}
          >
            <UserPlus />
            Create client invitation
          </Button>
        </div>
      </div>
      <div className="shareways">
        <article>
          <CircleQuestionMark />
          <h3>Ask questions</h3>
          <p>
            The client answers in their browser. Replies arrive in your inbox.
          </p>
          {budgets.length > 1 &&
            questions.some((q) => q.category === "Budget") && (
              <label>
                <input
                  type="checkbox"
                  checked={shareBudget === options}
                  onChange={(e) => allow(e.target.checked ? options : "")}
                />
                Share budget choices · {options}
              </label>
            )}
          <details>
            <summary>
              Choose questions · {ids.length || "Automatic"} / 5
            </summary>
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
          <Button
            className={session.role === "Decisions" ? "primary" : ""}
            disabled={busy}
            onClick={() => submit("questions")}
          >
            Send questions
          </Button>
        </article>
        <article>
          <FileCheck2 />
          <h3>Get the scope approved</h3>
          <p>
            The client approves or requests changes to this version of the
            brief.
          </p>
          {design && (
            <p role="status">
              Next scope · {design}{" "}
              <Button onClick={() => include("")}>Remove design</Button>
            </p>
          )}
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
          <Button
            className={session.role === "Decisions" ? "" : "primary"}
            disabled={busy}
            onClick={() => submit("scope")}
          >
            Request approval
          </Button>
        </article>
        <article>
          <PackageCheck />
          <h3>Close the project</h3>
          <p>Ask the client to accept the finished work.</p>
          <label>
            Website for final acceptance (optional)
            <input
              type="url"
              value={url}
              placeholder="https://…"
              onChange={(e) => setUrl(e.target.value)}
            />
          </label>
          <Button disabled={busy} onClick={() => submit("delivery")}>
            Request final acceptance
          </Button>
        </article>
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
          design={include}
          apply={async (questions, answers) => {
            const fit = matchAnswers(questions, answers, claims);
            if (!Object.keys(fit.answers).length)
              return say("No answers match the current open questions.");
            if (
              await ask(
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
  const [example, enable] = useState(false);
  useEffect(() => {
    if (project)
      void api("/" + project)
        .then((p) => enable(p.name === "Juniper Studio · Live"))
        .catch((e) => fail(explain(e)));
  }, [project]);
  async function propose(text: string) {
    lock(true);
    try {
      await post("/" + project + "/records", {
        kind: "request",
        topic: "feedback",
        title: "Website design preferences",
        text,
      });
      fail("Design sent for review. Refresh activity to view it.");
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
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
      <div className="clienttop">
        <Logo />
        <b>BriefReady</b>
        <ThemeButton />
      </div>
      <Questions />
      <h1>{project ? "Your project" : "You’re invited to a project"}</h1>
      <section className="surface">
        <p>
          {project
            ? "Answer questions, approve the scope and ask for changes. Only what the team shared with you appears here."
            : "Accept to answer questions, review the scope and approve changes. No account needed: this browser keeps your access."}
        </p>
        {project ? (
          <>
            <h2>Shared with you</h2>
            <Rows key={tick} id={project} client />
            <Catalogue busy={busy} send={propose} />
            <h2>Ask for something</h2>
            {example && (
              <>
                <h3>Juniper Studio · Example requests</h3>
                <p>Choose a draft, then submit it to the real project inbox.</p>
                <div className="reg-tools">
                  {[
                    ["Clothing site", "request", join(juniper)],
                    [
                      "Online payments",
                      "change",
                      "Add online payments to the product gallery instead of enquiry only.",
                    ],
                    [
                      "Safari issue",
                      "bug",
                      "The contact form fails on Safari. Show a confirmation after sending an enquiry.",
                    ],
                  ].map(([label, k, t]) => (
                    <Button
                      key={k}
                      onClick={() => {
                        select(k);
                        write(t);
                      }}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </>
            )}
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
        <Button
          className="btn primary"
          disabled={busy || (!!project && !draft.trim())}
          onClick={act}
        >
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
  example,
  id,
  preview,
  open,
}: {
  id?: string;
  example: boolean;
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
        !(await ask(
          "Share this website with project clients? This creates a separate delivery review.",
        ))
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
      <ProgressLog
        id={id}
        example={example}
        refresh={() => bump((t) => t + 1)}
      />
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
        className="btn primary"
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

export function ProgressLog({
  id,
  example,
  refresh,
}: {
  id: string;
  example?: boolean;
  refresh?: () => void;
}) {
  const [rows, set] = useState<RecordView[]>([]),
    [status, say] = useState(""),
    [busy, lock] = useState(false);
  const editor = useRef<HTMLDetailsElement>(null);
  const [name, rename] = useState(""),
    [percent, change] = useState(0),
    [note, describe] = useState("");
  const path = "/" + id + "/records";
  async function read() {
    set(
      ((await api(path)) as RecordView[])
        .filter((r) => r.kind === "delivery")
        .sort((a, b) => b.number - a.number),
    );
  }
  useEffect(() => {
    void read().catch((e) => say(explain(e)));
  }, [id]);
  async function publish(preview?: string) {
    const title =
      preview ?? "Milestone · " + name.trim() + " · " + percent + "%";
    if (
      !(await ask("Send for client review?", {
        body: title + " · This creates a separate record.",
        yes: "Send",
      }))
    )
      return;
    lock(true);
    try {
      const r = await post(path, {
        kind: "delivery",
        title,
        note: preview
          ? "Fictional storefront and simulated checkout. Feedback and acceptance are recorded on this project."
          : note,
      });
      say("Shared #" + r.number);
      describe("");
      refresh?.();
      await read();
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <section>
      <h3>Delivery history</h3>
      <Button
        disabled={busy}
        onClick={() => {
          say("");
          void read().catch((e) => say(explain(e)));
        }}
      >
        Refresh deliveries
      </Button>
      <p>
        Progress is reported by the developer. Approval covers only the selected
        update.
      </p>
      {rows.map((r) => {
        const match = /^Milestone · (.+) · (\d+)%$/.exec(r.title);
        return (
          <p key={r.number}>
            <strong>
              #{r.number} {r.title}
            </strong>{" "}
            · {r.status} · {new Date(r.createdAt).toLocaleDateString()}
            {match && (
              <>
                <progress aria-label={match[1]} value={+match[2]} max={100} />
                {refresh && (
                  <Button
                    onClick={() => {
                      if (editor.current) {
                        editor.current.open = true;
                        editor.current.querySelector("input")?.focus();
                      }
                      rename(match[1]);
                      change(+match[2]);
                    }}
                  >
                    Update #{r.number}
                  </Button>
                )}
              </>
            )}
          </p>
        );
      })}
      {!rows.length && <p>No shared deliveries yet.</p>}
      {refresh && (
        <>
          <details ref={editor}>
            <summary>Share milestone update</summary>
            <label>
              Milestone name
              <input
                value={name}
                maxLength={100}
                onChange={(e) => rename(e.target.value)}
              />
            </label>
            <label>
              Progress · {percent}%
              <input
                type="range"
                min={0}
                max={100}
                value={percent}
                onChange={(e) => change(+e.target.value)}
              />
            </label>
            <label>
              What changed?
              <textarea
                value={note}
                maxLength={5000}
                onChange={(e) => describe(e.target.value)}
              />
            </label>
            <Button
              disabled={busy || !name.trim() || !note.trim()}
              onClick={() => publish()}
            >
              Send milestone for review
            </Button>
          </details>
          {example && (
            <div className="reg-tools">
              {["Collection", "Payments"].map((x) => (
                <Button
                  key={x}
                  disabled={busy}
                  onClick={() => publish("Juniper · " + x)}
                >
                  Share {x} preview
                </Button>
              ))}
            </div>
          )}
        </>
      )}
      <p role="status">{status}</p>
    </section>
  );
}
