import { useState, useRef } from "react";
import type { Props } from "./RoleViews";
import type { CodebaseContext } from "./understand/codeContract";
import { Badge, Button, Card, Empty } from "./ui";
import sample from "./sampleScan.json";
import "./insights.css";

export function Insights(props: Props) {
  const [tab, setTab] = useState(
    props.role === "Dependencies" ? "Dependencies" : "Codebase",
  );
  const panels: Record<string, React.ReactNode> = {
    Codebase: <Codebase {...props} />,
    Impact: (
      <Card>
        <h2>Decision impact</h2>
        <p>
          Compare a follow-up, then choose Propose, Ask client or Keep original.
          The preview updates as you change each decision.
        </p>
        {props.current ? (
          <Button className="primary" onClick={() => props.replay()}>
            Open impact simulator
          </Button>
        ) : (
          <Button onClick={() => props.go(0)}>Analyse a request first</Button>
        )}
      </Card>
    ),
    Dependencies: <Dependencies />,
    Readiness: <Readiness />,
    Timeline: <Timeline {...props} />,
  };
  return (
    <main className="wrap role-view insights">
      <div className="role-title">
        <div>
          <small>Project insights</small>
          <h1>{props.projectName}</h1>
        </div>
        <Button onClick={() => props.navigate("Developer")}>
          Developer view
        </Button>
      </div>
      <div className="reg-tools" role="group" aria-label="Insights">
        {Object.keys(panels).map((t) => (
          <Button key={t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </Button>
        ))}
      </div>
      {panels[tab]}
    </main>
  );
}
function Codebase({
  result,
  request,
  scanner: q,
  projectName,
  isSample,
  saved,
}: Props) {
  const live = q.scan;
  const stale = live && live.request !== (result?.source ?? request);
  const [example, setExample] = useState(false);
  const scan = example ? (sample.current as CodebaseContext) : live;
  return (
    <div className="role-layout">
      <div className="role-stack scan-input">
        <Card>
          <h2>Connect a repository</h2>
          {isSample ? (
            <Empty>Open a non-demo project to scan your source.</Empty>
          ) : (
            <>
              <p>
                <Badge>
                  {saved
                    ? "Server project · " + saved.id.slice(0, 8)
                    : "New server project"}
                </Badge>{" "}
                {projectName}
              </p>
              <p>
                Start scan saves the current request, reviewed text, analysis
                and draft notes on this server, then saves scan evidence. Only
                share authorized code. Remove secrets first. Gemini code review
                is off.
              </p>
              <fieldset disabled={!!q.busy}>
                <label>
                  Public GitHub repository
                  <input
                    type="url"
                    value={q.url}
                    onChange={(e) => q.setUrl(e.target.value)}
                    placeholder="https://github.com/owner/repo"
                  />
                </label>
                <small>
                  Private GitHub access is unavailable. Use an authorized ZIP
                  instead.
                </small>
                <label>
                  Source ZIP · 16 MiB maximum
                  <input
                    type="file"
                    accept=".zip"
                    onChange={(e) => {
                      const f = e.currentTarget.files?.[0];
                      if (f) q.setFile(f);
                      e.currentTarget.value = "";
                    }}
                  />
                </label>
                {q.file && (
                  <p>
                    {q.file.name} · {q.file.size.toLocaleString()} bytes{" "}
                    <Button onClick={() => q.setFile()}>Remove ZIP</Button>
                  </p>
                )}
                {q.invalid && <p role="alert">{q.invalid}</p>}
                <Button
                  className="primary"
                  disabled={!q.ready || !!q.busy}
                  onClick={() => {
                    setExample(false);
                    void q.start();
                  }}
                >
                  {q.error ? "Retry scan" : "Start scan"}
                </Button>
              </fieldset>
              <p role="status">
                {q.busy ||
                  q.notice ||
                  (!q.error && !q.ready
                    ? "Choose a ZIP or enter a public repository."
                    : "")}
              </p>
              {q.error && <p role="alert">{q.error}</p>}
              {q.busy.includes("inspecting") && (
                <Button onClick={q.cancel}>Stop waiting</Button>
              )}
              {saved && (
                <>
                  <Button
                    disabled={!!q.busy}
                    onClick={() => {
                      setExample(false);
                      void q.load(saved.id);
                    }}
                  >
                    Refresh saved scans
                  </Button>
                  {q.history.map((h) => (
                    <Button
                      key={h.number}
                      disabled={!!q.busy}
                      onClick={() => {
                        setExample(false);
                        void q.load(saved.id, h.number);
                      }}
                    >
                      Scan {h.number} · {h.repository.id} ·{" "}
                      {new Date(h.createdAt).toLocaleString()}
                    </Button>
                  ))}
                </>
              )}
            </>
          )}
        </Card>
      </div>
      <div className="role-stack">
        <Card>
          <h2>Repository evidence</h2>
          {!example && stale && (
            <p role="alert">
              Earlier request · Start a new scan to update matches. The findings
              below describe the saved request.
            </p>
          )}
          {!live && <p>No scan is attached to this request.</p>}
          <Button disabled={!!q.busy} onClick={() => setExample(!example)}>
            {example ? "Close demo scan" : "View demo scan"}
          </Button>
          {example && (
            <p>
              <Badge>Demo · Synthetic ZIP</Badge> Two snapshots analysed locally
            </p>
          )}
          {scan && <Scan scan={scan} />}
        </Card>
        {example && (
          <Card>
            <h2>Compare snapshots · Demo</h2>
            <p>
              {sample.delta.from.slice(0, 12)} → {sample.delta.to.slice(0, 12)}
            </p>
            {[
              ["Added", sample.delta.onlyAfter],
              ["Modified", sample.delta.modified],
              ["Removed", sample.delta.onlyBefore],
            ].map(([label, list]) => (
              <p key={String(label)}>
                {label} ·{" "}
                {Array.isArray(list) && list.length ? list.join(", ") : "None"}
              </p>
            ))}
            {sample.delta.observedAfterOnly
              .filter((x) => x.kind === "api" || x.kind === "component")
              .map((x) => (
                <p key={x.id}>
                  {x.value} · {x.file} line {x.line}
                </p>
              ))}
          </Card>
        )}
      </div>
    </div>
  );
}
function Scan({ scan: s }: { scan: CodebaseContext }) {
  const refs = new Map(s.observed.map((f) => [f.id, f]));
  const languages: Record<string, string> = {
    ts: "TypeScript",
    tsx: "TypeScript",
    js: "JavaScript",
    jsx: "JavaScript",
    mjs: "JavaScript",
    cjs: "JavaScript",
    py: "Python",
    java: "Java",
    php: "PHP",
    sql: "SQL",
    dart: "Dart",
    vue: "Vue",
    svelte: "Svelte",
  };
  const detected = [
    ...new Set(
      s.inventory
        .map((x) => languages[x.file.split(".").pop()!.toLowerCase()])
        .filter(Boolean),
    ),
  ];
  const groups: [string, string[]][] = [
    ["Technologies", s.technology],
    ["Architecture", s.architecture],
    ["API routes", s.api],
    ["Database", s.database],
    ["Constraints", s.constraints],
  ];
  return (
    <div className="scan">
      <h3>{s.repository.id}</h3>
      <small>Snapshot · {s.repository.snapshot}</small>
      <p>
        {s.bounded ? "Partial scan" : "Scan returned"} · {s.inspectedFiles} of{" "}
        {s.coverage.eligible} eligible files inspected · {s.coverage.limited}{" "}
        limited · {s.coverage.unreadable} unreadable
      </p>
      <p>Languages by extension · {detected.join(", ") || "Undetermined"}</p>
      <p>
        Excluded · {s.coverage.excluded} · Unsupported ·{" "}
        {s.coverage.unsupported} · Partial · {s.coverage.partial}
      </p>
      <h3>Requested changes</h3>
      <p>{s.request || "No request at scan time"}</p>
      <p>
        {s.scope} · {s.intents.join(" · ")}
      </p>
      <h3>Observed source</h3>
      {groups.map(([title, ids]) => (
        <details key={title}>
          <summary>
            {title} · {ids.length}
          </summary>
          {ids.map((id) => {
            const f = refs.get(id);
            return (
              f && (
                <article key={id}>
                  <strong>{f.value}</strong> · {f.method} · {f.strength}
                  <small>
                    {f.file}
                    {f.line ? " · Line " + f.line : " · Path"}
                  </small>
                  <code>{f.excerpt}</code>
                </article>
              )
            );
          })}
        </details>
      ))}
      <details>
        <summary>Feature evidence</summary>
        {s.features.map((x) => (
          <p key={x.topic}>
            {x.topic} · {x.status.replaceAll("-", " ")}{" "}
            {x.evidence
              .map((id) => refs.get(id)?.file)
              .filter((file, i, list) => list.indexOf(file) === i)
              .join(", ")}
          </p>
        ))}
      </details>
      <details open>
        <summary>Potential matches</summary>
        {s.mappings.map((m) => (
          <article key={m.topic}>
            <strong>{m.topic}</strong>
            {!m.matches.length && <p>No matching evidence.</p>}
            {m.matches.map((r) => (
              <p key={r.file}>
                {r.file} · Rank score {r.score} / 100
                <br />
                {r.evidence
                  .map((id) => refs.get(id))
                  .filter(Boolean)
                  .map((f) => f!.value + " · line " + f!.line)
                  .join(", ")}
                <br />
                {r.reason}
              </p>
            ))}
          </article>
        ))}
      </details>
      <p>Gemini review · {s.review.status}</p>
      {s.review.interpretations.map((x, i) => (
        <p key={i}>
          Interpretation · {x.topic} · {x.quote}
        </p>
      ))}
      {s.warnings.map((x) => (
        <p key={x}>{x}</p>
      ))}
    </div>
  );
}
const demoWork = [
  {
    id: "R1",
    kind: "Requirement",
    title: "Collection photos",
    module: "Gallery",
    state: "Completed",
    reason: "Client delivered the selected images.",
  },
  {
    id: "T1",
    kind: "Task",
    title: "Collection grid",
    module: "Gallery",
    state: "In progress",
    reason: "Layout implementation has started.",
  },
  {
    id: "T2",
    kind: "Task",
    title: "Image captions",
    module: "Gallery",
    state: "Ready for development",
    reason: "Approved copy can be added independently.",
  },
  {
    id: "R2",
    kind: "Requirement",
    title: "Enquiry destination",
    module: "Contact",
    state: "Awaiting clarification",
    reason: "The client needs to confirm the recipient.",
  },
  {
    id: "T3",
    kind: "Task",
    title: "Send enquiries",
    module: "Contact",
    state: "Blocked by dependency",
    reason: "Waiting for the destination address.",
  },
  {
    id: "T4",
    kind: "Task",
    title: "Email template",
    module: "Contact",
    state: "Awaiting approval",
    reason: "The response wording needs client approval.",
  },
  {
    id: "T5",
    kind: "Task",
    title: "Footer links",
    module: "Navigation",
    state: "Verification failed",
    reason: "The source quote does not identify the links.",
  },
];
function Readiness() {
  const [state, setState] = useState("");
  return (
    <Card>
      <h2>Development readiness</h2>
      <p>
        Demo · Fictional status records. The project service has supplied no
        readiness decisions.
      </p>
      <label>
        Filter by status
        <select value={state} onChange={(e) => setState(e.target.value)}>
          <option value="">All states</option>
          {demoWork.map((x) => (
            <option key={x.id}>{x.state}</option>
          ))}
        </select>
      </label>
      {demoWork
        .filter((x) => !state || x.state === state)
        .map((x) => (
          <article key={x.id} className="reg-row">
            <div>
              <small>
                {x.id} · {x.module}
              </small>
              <strong>{x.title}</strong>
              <p>{x.reason}</p>
            </div>
            <Badge>{x.state}</Badge>
          </article>
        ))}
    </Card>
  );
}
const edges = [
  { from: "R1", to: "T1", why: "The grid uses the selected photos." },
  { from: "R1", to: "T2", why: "Captions need the final image set." },
  { from: "R2", to: "T3", why: "Routing needs a recipient." },
];
const positions: Record<string, [number, number]> = {
  R1: [18, 92],
  T1: [380, 20],
  T2: [380, 164],
  R2: [18, 300],
  T3: [380, 300],
  T4: [380, 440],
  T5: [18, 440],
};
function Dependencies() {
  const [selected, select] = useState("R2");
  const [module, filter] = useState("");
  const [zoom, scale] = useState(1);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const nodes = demoWork.filter((n) => !module || n.module === module);
  const links = edges.filter(
    (e) =>
      nodes.some((n) => n.id === e.from) && nodes.some((n) => n.id === e.to),
  );
  const relevant = links.filter(
    (e) => e.from === selected || e.to === selected,
  );
  const node = nodes.find((n) => n.id === selected);
  return (
    <Card>
      <h2>Dependency graph</h2>
      <p>
        Demo · Fictional requirements and tasks. Arrows run from prerequisite to
        dependent work. Drag the background to pan.
      </p>
      <div className="reg-tools">
        <select
          aria-label="Graph module"
          value={module}
          onChange={(e) => {
            filter(e.target.value);
            select(
              demoWork.find(
                (n) => !e.target.value || n.module === e.target.value,
              )!.id,
            );
          }}
        >
          <option value="">All modules</option>
          {[...new Set(demoWork.map((x) => x.module))].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
        <Button disabled={zoom <= 0.5} onClick={() => scale(zoom - 0.25)}>
          Zoom out
        </Button>
        <Button onClick={() => scale(1)}>{zoom * 100}%</Button>
        <Button disabled={zoom >= 2} onClick={() => scale(zoom + 0.25)}>
          Zoom in
        </Button>
      </div>
      <div
        className="graph-frame"
        tabIndex={0}
        aria-label="Scrollable dependency diagram"
        onPointerDown={(e) => {
          if (
            e.pointerType === "touch" ||
            (e.target as Element).closest("button")
          )
            return;
          const frame = e.currentTarget;
          frame.setPointerCapture(e.pointerId);
          drag.current = {
            x: e.clientX + frame.scrollLeft,
            y: e.clientY + frame.scrollTop,
          };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          e.currentTarget.scrollTo(
            drag.current.x - e.clientX,
            drag.current.y - e.clientY,
          );
        }}
        onLostPointerCapture={() => (drag.current = undefined)}
      >
        <div
          style={{
            width: 660 * zoom,
            height: 580 * zoom,
            overflow: "hidden",
            margin: "auto",
          }}
        >
          <div
            className="graph-plane"
            style={{ transform: "scale(" + zoom + ")" }}
          >
            <svg width="660" height="580" aria-hidden="true">
              {links.map((e) => {
                const [x, y] = positions[e.from],
                  [u, v] = positions[e.to];
                return (
                  <g
                    key={e.to}
                    style={{
                      color: relevant.includes(e) ? "#136c53" : "#8a9c95",
                    }}
                  >
                    <path
                      d={
                        "M" +
                        (x + 248) +
                        " " +
                        (y + 57) +
                        " L" +
                        (u - 10) +
                        " " +
                        (v + 57)
                      }
                      stroke="currentColor"
                      strokeWidth="3"
                    />
                    <path
                      d={"M" + (u - 12) + " " + (v + 50) + " l12 7 -12 7Z"}
                      fill="currentColor"
                    />
                  </g>
                );
              })}
            </svg>
            {nodes.map((n) => (
              <button
                key={n.id}
                style={{ left: positions[n.id][0], top: positions[n.id][1] }}
                aria-pressed={n.id === selected}
                className={
                  relevant.some((e) => e.from === n.id || e.to === n.id)
                    ? "related"
                    : ""
                }
                onClick={() => select(n.id)}
              >
                <small>
                  {n.kind} · {n.id}
                </small>
                {n.title}
                <small>{n.state}</small>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div aria-live="polite">
        <h3>{node?.title}</h3>
        <p>{node?.reason}</p>
        {relevant.map((e) => (
          <p key={e.to}>
            {e.from} → {e.to} · {e.why}
          </p>
        ))}
      </div>
      <details>
        <summary>Dependency list</summary>
        {nodes.map((n) => (
          <article key={n.id}>
            <Button onClick={() => select(n.id)}>
              {n.id} · {n.title}
            </Button>
            <p>
              {n.state} · {n.reason}
            </p>
            {links
              .filter((e) => e.to === n.id)
              .map((e) => (
                <p key={e.from}>
                  Requires {e.from} · {e.why}
                </p>
              ))}
          </article>
        ))}
      </details>
    </Card>
  );
}
function Timeline({ claims, inspect }: Props) {
  const dates = claims.filter((c) => c.category === "Timeline");
  const milestones = [
    [
      "Discovery",
      "Completed",
      "Client approved the gallery brief",
      "Confirmed demo milestone · 4 Feb 2027",
    ],
    [
      "Homepage review",
      "In progress",
      "Collection grid · 40% demo progress",
      "Review target · 12 Feb 2027",
    ],
    [
      "Contact form",
      "Blocked",
      "Recipient confirmation pending",
      "No deadline supplied",
    ],
    [
      "Payment change",
      "Awaiting review",
      "Client requested online checkout",
      "Delivery estimate unavailable",
    ],
  ];
  return (
    <div className="role-layout">
      <Card>
        <h2>Client timing</h2>
        <p>
          Request evidence only. The project service has supplied no approved
          schedule.
        </p>
        {dates.length ? (
          dates.map((c) => (
            <article key={c.id}>
              <Badge>{c.status}</Badge>
              <h3>{c.value}</h3>
              {c.evidence.map((x, i) => (
                <q key={i}>{x.quote}</q>
              ))}
              <Button onClick={() => inspect(c)}>Inspect {c.id}</Button>
            </article>
          ))
        ) : (
          <Empty>No current timing findings.</Empty>
        )}
      </Card>
      <Card>
        <h2>Milestone timeline · Demo</h2>
        <p>Fictional Juniper Studio records</p>
        <ol className="milestones">
          {milestones.map(([title, state, description, date]) => (
            <li key={title}>
              <Badge>{state}</Badge>
              <h3>{title}</h3>
              <p>{description}</p>
              <small>{date}</small>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}
