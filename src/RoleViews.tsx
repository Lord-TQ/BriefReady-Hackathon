import { Copy } from "lucide-react";
import { SubmitFeedback } from "./Feedback";
import type { Saved } from "./projectApi";
import type { Scanner } from "./useScanner";
import { useState } from "react";
import {
  ArrowUpRight,
  NotebookPen,
  MessagesSquare,
  FileText,
} from "lucide-react";
import { Button, Card, Empty, Badge } from "./ui";
import {
  Findings,
  Work,
  Exclusions,
  Decisions,
  type ReviewProps,
} from "./Register";
import { lazy, Suspense } from "react";
const Insights = lazy(() =>
  import("./Insights").then((module) => ({ default: module.Insights })),
);
import { Lifecycle } from "./Lifecycle";
export type SessionProps = {
  maintenance: boolean;
  run?: boolean;
  intent?: string;
  viewMode: string;
  saved?: Saved;
  rename: (name: string) => void;
  reload: () => void;
  remove: () => void;
  onSaved: (s: Saved) => void;
  projectName: string;
  previous?: () => void;
  history: { name: string; open: () => void }[];
  startCycle: (kind: string, text: string) => void;
  role: string;
  isSample: boolean;
  navigate: (page: string) => void;
};
export type Props = Omit<ReviewProps, "result"> & {
  result?: ReviewProps["result"];
} & SessionProps & {
    available: boolean;
    standing: ReturnType<typeof import("./useStanding").useStanding>;
    readiness: import("./generate/readiness").TaskReadiness[];
    dependencies: import("./generate/dependencies").DependencyGraph;
    scanner: Scanner;
    demoPlan?: import("./InsightPlan").Plan;
    setDemoPlan: (plan: import("./InsightPlan").Plan) => void;
    savedScopeCurrent: boolean;
    plan?: import("./InsightPlan").Plan;
    setPlan: (plan: import("./InsightPlan").Plan) => void;
    current: boolean;
    request: string;
    brief: React.ReactNode;
    go: (step: number) => void;
    replay: (message?: string) => void;
  };
export function RoleViews(props: Props) {
  const {
    projectName,
    role,
    go,
    isSample,
    request,
    current,
    claims,
    result,
    copy,
    brief,
  } = props;
  const [type, setType] = useState("Feedback");
  const [messages, setMessages] = useState<Record<string, string>>({});
  const message = messages[type] ?? "";
  if (["Insights", "Dependencies", "Readiness"].includes(role))
    return (
      <Suspense fallback={<p role="status">Loading project insights…</p>}>
        <Insights key={role} {...props} />
      </Suspense>
    );
  if (["PRE", "MID", "POST"].includes(role))
    return (
      <Lifecycle
        {...props}
        messages={messages}
        write={(key, text) => setMessages((m) => ({ ...m, [key]: text }))}
      />
    );
  if (role !== "Client" && role !== "Developer") return null;
  return (
    <main className="wrap role-view">
      <div className="role-title">
        <div>
          <small>
            {role} workspace {isSample ? "· Demo project" : ""}
          </small>
          <h1>{projectName}</h1>
        </div>
        <Button className="btn primary" onClick={() => go(0)}>
          <NotebookPen />
          {request ? "Edit request" : "Start request"}
        </Button>
      </div>
      {role === "Developer" ? (
        result ? (
          <Developer {...props} result={result} messages={messages} />
        ) : (
          <Empty>
            Analyse the current request to prepare a developer handoff.
          </Empty>
        )
      ) : (
        <div className="role-layout">
          <div className="role-stack">
            <Card>
              <h2>What you asked for</h2>
              {request ? (
                <p dir="auto" className="request-summary">
                  {request}
                </p>
              ) : (
                <Empty>
                  Add a message or attach a recording, document or screenshot to
                  get started.
                </Empty>
              )}
              <div className="reg-tools">
                <Button onClick={() => go(0)}>
                  Request & attachments <ArrowUpRight />
                </Button>
                {current && (
                  <Button onClick={() => go(1)}>
                    Review findings <ArrowUpRight />
                  </Button>
                )}
              </div>
            </Card>
            {current ? (
              <>
                <Card>
                  <h2>
                    <FileText />
                    Project brief
                  </h2>
                  {brief}
                  <Button onClick={() => props.navigate("Readiness")}>
                    Check readiness
                  </Button>
                  <Button onClick={() => props.navigate("Brief")}>
                    Open editable brief
                  </Button>
                </Card>
                <Card>
                  <Decisions {...props} />
                </Card>
              </>
            ) : (
              <Empty>
                Analyse the current request to see its brief and review
                decisions.
              </Empty>
            )}
          </div>
          <div className="role-stack">
            <Card>
              <h2>Project status</h2>
              {current ? (
                <>
                  <p>
                    <Badge>
                      {claims.filter((c) => c.status !== "Confirmed").length}{" "}
                      open questions and findings
                    </Badge>
                  </p>
                  <p>{result?.mode}</p>
                </>
              ) : (
                <p>Awaiting analysis</p>
              )}
              {isSample ? (
                <>
                  <p>Demo milestone · Homepage review</p>
                  <DemoHandoff />
                  <progress
                    aria-label="Demo progress"
                    value={40}
                    max={100}
                  />{" "}
                  40%
                </>
              ) : (
                <p>
                  Open your client invitation to review progress and shared
                  previews.
                </p>
              )}
            </Card>
            <Card>
              <h2>
                <MessagesSquare />
                Contact the team
              </h2>
              <label>
                Request type
                <select value={type} onChange={(e) => setType(e.target.value)}>
                  {[
                    "Feedback",
                    "Modification request",
                    "Maintenance request",
                  ].map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                Message draft
                <textarea
                  value={message}
                  rows={5}
                  placeholder="Describe what you would like to change"
                  onChange={(e) =>
                    setMessages({ ...messages, [type]: e.target.value })
                  }
                />
              </label>
              <Button
                disabled={!message.trim()}
                onClick={() => copy([projectName, type, message].join("\n"))}
              >
                <Copy />
                Copy message
              </Button>
              <SubmitFeedback title={type} text={message} />
              {current && (
                <Button onClick={() => props.replay()}>
                  Compare a follow-up
                </Button>
              )}
            </Card>
          </div>
        </div>
      )}
    </main>
  );
}
function Developer(
  props: Props & {
    result: ReviewProps["result"];
    messages: Record<string, string>;
  },
) {
  const { claims, inspect, drafts, brief, result, go, messages } = props;
  const [priority, setPriority] = useState("");
  const [category, setCategory] = useState("");
  const values = [
    ...new Set(claims.flatMap((c) => (c.priority == null ? [] : [c.priority]))),
  ].sort((a, b) => b - a);
  const filtered = claims.filter(
    (c) =>
      (!priority || String(c.priority) === priority) &&
      (!category || category === c.category),
  );
  const context =
    props.viewMode === "Developer" ? props.scanner.scan : undefined;
  const notes = Object.entries(drafts.notes).filter(
    ([, note]) => note.choice || note.comment,
  );
  const changes = Object.entries(messages).filter(([, text]) => text.trim());
  return (
    <div className="role-layout">
      <div className="role-stack">
        <Card>
          <h2>Requirements & evidence</h2>
          <div className="reg-tools">
            <select
              aria-label="Requirement category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">All categories</option>
              {[...new Set(claims.map((c) => c.category))].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Requirement priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              <option value="">All priorities</option>
              {values.map((v) => (
                <option key={v} value={v}>
                  Priority {v}
                </option>
              ))}
            </select>
          </div>
          <Findings claims={filtered} inspect={inspect} />
        </Card>
        <Card>
          <Work {...props} />
        </Card>
        <Card>
          <Exclusions claims={claims} inspect={inspect} />
        </Card>
        <Card>
          <h2>Acceptance criteria</h2>
          {claims.some((c) => c.category === "Acceptance") ? (
            claims
              .filter((c) => c.category === "Acceptance")
              .map((c) => (
                <div key={c.id}>
                  <p>
                    {c.value} · {c.status}
                  </p>
                  <Button onClick={() => inspect(c)}>Inspect {c.id}</Button>
                </div>
              ))
          ) : (
            <Empty>No criteria supplied.</Empty>
          )}
        </Card>
      </div>
      <div className="role-stack">
        <Card>
          <h2>Handoff status</h2>
          <p>
            Check current blockers and verified work before assigning tasks.
          </p>
          {props.isSample ? (
            <DemoHandoff />
          ) : (
            <small>
              Open Development to share milestones and review delivery history.
            </small>
          )}
          <Button onClick={() => go(2)}>Open editable brief</Button>
        </Card>
        <Card>
          <h2>Brief preview</h2>
          {brief}
        </Card>
        <Card>
          <h2>Review drafts</h2>
          {!notes.length && !changes.length && (
            <Empty>No requests drafted in this session.</Empty>
          )}
          {notes.map(([subject, n]) => (
            <article key={subject}>
              <strong>{subject}</strong>
              <p>
                {n.choice} {n.comment}
              </p>
            </article>
          ))}
          {changes.map(([subject, text]) => (
            <article key={subject}>
              <strong>{subject}</strong>
              <p>{text}</p>
            </article>
          ))}
          <Button onClick={() => props.replay()}>Compare a follow-up</Button>
        </Card>
        <Card>
          <h2>Codebase references</h2>
          <Button onClick={() => props.navigate("Insights")}>
            Inspect repository evidence
          </Button>
          {context && context.request === result.source ? (
            <>
              <p>
                {context.repository.id} · {context.inspectedFiles} files
                inspected
              </p>
              {context.candidates.map((x) => (
                <p key={x.file}>
                  {x.file} · {x.reason}
                </p>
              ))}
              {context.warnings.map((w) => (
                <small key={w}>{w}</small>
              ))}
            </>
          ) : (
            <Empty>No repository context attached to this analysis.</Empty>
          )}
        </Card>
      </div>
    </div>
  );
}
const demoRecords = [
  {
    module: "Gallery",
    item: "Collection grid",
    priority: "High",
    approval: "Approved",
    status: "In progress",
    history: "Client approved · Developer acknowledged",
    details: "Show six product photos on the homepage.",
  },
  {
    module: "Contact",
    item: "Send enquiries",
    priority: "Normal",
    approval: "Pending",
    status: "Blocked",
    history: "Correction requested · Awaiting client review",
    details: "Waiting for the client to confirm the destination address.",
  },
];
function DemoHandoff() {
  const [filters, change] = useState<Record<string, string>>({});
  const keys = ["module", "status", "priority", "approval"] as const;
  const visible = demoRecords.filter((row) =>
    keys.every((k) => !filters[k] || filters[k] === row[k]),
  );
  return (
    <details>
      <summary>Example approval history · Demo</summary>
      <p>Fictional handoff records, independent of your request.</p>
      <div className="reg-tools">
        {keys.map((key) => (
          <select
            key={key}
            aria-label={"Demo " + key}
            value={filters[key] ?? ""}
            onChange={(e) => change({ ...filters, [key]: e.target.value })}
          >
            <option value="">Any {key}</option>
            {[...new Set(demoRecords.map((r) => r[key]))].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        ))}
      </div>
      {visible.map((row) => (
        <article key={row.module}>
          <strong>
            {row.module} · {row.item}
          </strong>
          <p>
            {row.status} · {row.priority} priority
          </p>
          <p>{row.details}</p>
          <small>{row.history}</small>
        </article>
      ))}
      {!visible.length && <Empty>No demo records match these filters.</Empty>}
    </details>
  );
}
