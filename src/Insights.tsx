import { InsightPlan, stages } from "./InsightPlan";
import { CodebaseGuidance } from "./CodebaseGuidance";
import { ProgressLog } from "./Sharing";
import { api, explain } from "./projectApi";
import { useState, useRef } from "react";
import type { Props } from "./RoleViews";
import type { CodebaseContext } from "./understand/codeContract";
import { Badge, Button, Card, Empty } from "./ui";
import sample from "./sampleScan.json";

const insightGuides = {
  Codebase:
    "Scan a repository to see what already exists and which files might need changes.",
  Impact:
    "Compare a new request with the agreed work before deciding what to change.",
  Dependencies: "See which decisions or tasks must come first.",
  Readiness: "Check what can start now and what is still waiting.",
  Timeline: "Review the dates the client mentioned and track project progress.",
};

type InsightTab = keyof typeof insightGuides;

export function Insights(props: Props) {
  const [tab, setTab] = useState<InsightTab>(
    props.role === "Readiness"
      ? "Readiness"
      : props.role === "Dependencies"
        ? "Dependencies"
        : "Codebase",
  );
  const [exampleReadiness, showReady] = useState(false),
    [exampleGraph, showGraph] = useState(false);
  const [expanded, expand] = useState<InsightTab | undefined>(
    props.isSample ||
      (props.current && !props.scanner.scan && !props.scanner.busy)
      ? undefined
      : "Codebase",
  );
  const guide = insightGuides[tab];
  const [example, setExample] = useState(false);
  const demo = props.isSample || example;
  const project = demo
    ? {
        ...props,
        isSample: true,
        plan: props.demoPlan,
        setPlan: props.setDemoPlan,
      }
    : props;
  const go = (t: InsightTab) => {
    setTab(t);
    document.querySelector(".insights")?.scrollIntoView({ block: "start" });
  };
  const panels: Record<InsightTab, React.ReactNode> = {
    Codebase:
      props.viewMode === "Developer" ? (
        <Codebase
          {...props}
          example={example}
          setExample={(value) => {
            setExample(value);
            expand("Codebase");
          }}
        />
      ) : (
        <Empty>
          Switch to the developer workspace to view authorized scans.
        </Empty>
      ),
    Impact: (
      <Card>
        <h2>Decision impact</h2>
        <p>
          Compare a follow-up, then choose Propose, Ask client or Keep original.
          The preview updates as you change each decision.
        </p>
        {props.current ? (
          <Button className="btn primary" onClick={() => props.replay()}>
            Open impact simulator
          </Button>
        ) : (
          <Button onClick={() => props.go(0)}>Analyse a request first</Button>
        )}
      </Card>
    ),
    Dependencies:
      props.isSample || exampleGraph ? (
        <>
          <Dependencies />
          {!props.isSample && (
            <Button onClick={() => showGraph(false)}>Back to project</Button>
          )}
        </>
      ) : (
        <>
          <ReadinessPanel {...props} links />
          <Button onClick={() => showGraph(true)}>Explore demo graph</Button>
        </>
      ),
    Readiness:
      props.isSample || exampleReadiness ? (
        <>
          <Readiness />
          {!props.isSample && (
            <Button onClick={() => showReady(false)}>Back to project</Button>
          )}
        </>
      ) : (
        <>
          <ReadinessPanel {...props} />
          <Button onClick={() => showReady(true)}>
            Explore demo readiness
          </Button>
        </>
      ),
    Timeline: <Timeline {...props} />,
  };
  const connected =
    props.viewMode === "Developer" &&
    props.role === "Insights" &&
    (demo ||
      (props.current &&
        props.claims.some(
          (c) => c.category === "Deliverable" || c.category === "Feature",
        )) ||
      (props.scanner.scan &&
        !props.scanner.busy &&
        props.scanner.scan.request ===
          (props.result?.source ?? props.request) &&
        (props.scanner.scan.changes?.length ||
          props.scanner.scan.candidates.length)));
  return (
    <main className="wrap role-view insights">
      <div className="role-title">
        <div>
          <small>Project insights</small>
          <h1>{props.projectName}</h1>
        </div>
        {example && !props.isSample ? (
          <Button
            onClick={() => {
              setExample(false);
              expand("Codebase");
              setTab("Codebase");
            }}
          >
            Back to my project
          </Button>
        ) : (
          <Button onClick={() => props.navigate("Developer")}>
            Developer view
          </Button>
        )}
      </div>
      {connected ? (
        <InsightPlan
          project={project}
          panels={panels}
          expanded={expanded}
          toggle={(stage) => expand(expanded === stage ? undefined : stage)}
        />
      ) : (
        <>
          <div className="reg-tools" role="group" aria-label="Insights">
            {stages.map((t) => (
              <Button key={t} aria-pressed={tab === t} onClick={() => go(t)}>
                {t}
              </Button>
            ))}
          </div>
          <div className="insight-guide">
            <p>{guide}</p>
            {props.role === "Insights" && props.viewMode === "Developer" && (
              <Button
                onClick={() => {
                  setExample(true);
                  expand(undefined);
                }}
              >
                Try Juniper example
              </Button>
            )}
          </div>
          {panels[tab]}
        </>
      )}
    </main>
  );
}
function Codebase({
  result,
  request,
  scanner: q,
  available,
  projectName,
  isSample,
  saved,
  example,
  setExample,
}: Props & { example: boolean; setExample: (value: boolean) => void }) {
  const [consent, allow] = useState(false);
  const live = q.scan;
  const stale = live && live.request !== (result?.source ?? request);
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
                share authorized code. Remove secrets first. Use a ZIP for
                private projects.
              </p>
              <fieldset disabled={!!q.busy}>
                <label>
                  Public GitHub repository
                  <input
                    type="url"
                    value={q.url}
                    onChange={(e) => {
                      allow(false);
                      q.setUrl(e.target.value);
                    }}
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
                      if (f) {
                        allow(false);
                        q.setFile(f);
                      }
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
                {available && (
                  <label className="scan-consent">
                    <input
                      type="checkbox"
                      checked={consent}
                      onChange={(e) => allow(e.target.checked)}
                    />
                    Allow Google Gemini to review selected code excerpts for
                    this scan only.
                  </label>
                )}
                {q.invalid && <p role="alert">{q.invalid}</p>}
                <Button
                  className="btn primary"
                  disabled={!q.ready || !!q.busy}
                  onClick={() => {
                    setExample(false);
                    void q.start(consent && available);
                    allow(false);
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
                  {q.history.length >= 2 && (
                    <Compare
                      key={q.history[0].number}
                      id={saved.id}
                      history={q.history}
                    />
                  )}{" "}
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
          {!live && !example && (
            <p>
              {isSample
                ? "The plan uses the Juniper sample scan. Open the evidence to inspect its files and routes."
                : "No scan is attached to this request."}
            </p>
          )}
          <Button disabled={!!q.busy} onClick={() => setExample(!example)}>
            {example ? "Close demo scan" : "View demo scan"}
          </Button>
          {example && (
            <p>
              <Badge>Demo · Synthetic ZIP</Badge> Two snapshots analysed locally
            </p>
          )}
          {scan && <Scan scan={scan} />}
          {saved && live && q.scanNumber && !example && !stale && (
            <CodebaseGuidance
              key={q.scanNumber}
              selection={{
                id: saved.id,
                number: q.scanNumber,
                snapshot: live.repository.snapshot,
              }}
            />
          )}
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
      <details className="changeGroups">
        <summary>Potential changes · review before acting</summary>
        <p>
          Local analysis · Human review required. Import links indicate possible
          impact.
        </p>
        {!s.changes && (
          <p>Rescan to see structured changes for this snapshot.</p>
        )}
        {["Add", "Modify", "Remove", "Preserve"].map((label) => (
          <section key={label}>
            <h3>{label}</h3>
            {!s.changes?.some((c) => c.action === label) && (
              <p>No explicit suggestion.</p>
            )}
            {s.changes
              ?.filter((c) => c.action === label)
              .map((c, i) => (
                <article key={i}>
                  <strong>{c.feature}</strong> · {c.grade} ·{" "}
                  {c.requirementIds.join(", ") || "No linked requirement"}
                  <p>
                    <q>{c.source.quote}</q> · {c.reason}
                  </p>
                  <small>Snapshot {c.snapshot.slice(0, 12)}</small>
                  {c.files.map((f) => (
                    <p key={f}>{f}</p>
                  ))}
                  {c.evidence.map((id) => {
                    const fact = refs.get(id);
                    return (
                      fact && (
                        <details key={id}>
                          <summary>
                            {id} · {fact.file} · {fact.line || "path"}
                          </summary>
                          <code>{fact.excerpt}</code>
                        </details>
                      )
                    );
                  })}
                  {s.imports
                    ?.filter(
                      (x) => c.files.includes(x.from) || c.files.includes(x.to),
                    )
                    .map((x, j) => (
                      <p key={j}>
                        Import · {x.from} line {x.line} → {x.to}
                      </p>
                    ))}
                </article>
              ))}
          </section>
        ))}
      </details>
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
const demoEdges = [
  { from: "R1", to: "T1", why: "The grid uses the selected photos." },
  { from: "R1", to: "T2", why: "Captions need the final image set." },
  { from: "R2", to: "T3", why: "Routing needs a recipient." },
];
const demoPositions: Record<string, [number, number]> = {
  R1: [18, 92],
  T1: [380, 20],
  T2: [380, 164],
  R2: [18, 300],
  T3: [380, 300],
  T4: [380, 440],
  T5: [18, 440],
};
function Dependencies({
  live,
}: {
  live?: NonNullable<Props["standing"]["data"]>;
}) {
  const categories = new Map(live?.requirements.map((r) => [r.id, r.category]));
  const work = live
    ? [
        ...live.requirements.map((r) => ({
          id: r.id,
          title: r.value,
          kind: "Requirement",
          module: r.category,
          state: r.ready
            ? "Ready for development"
            : r.approved
              ? "Approved"
              : r.confirmed
                ? "Awaiting approval"
                : "Awaiting clarification",
          reason: r.reason,
        })),
        ...live.tasks.map((t) => ({
          ...t,
          module: categories.get(t.claimId) ?? "Other",
        })),
      ]
    : demoWork;
  const edges = live
    ? live.dependencies.edges
    : demoEdges.map((e) => ({ ...e, hard: true }));
  const [selected, select] = useState(live ? work[0]?.id : "R2");
  const [module, filter] = useState("");
  const [zoom, scale] = useState(1);
  const drag = useRef<{ x: number; y: number } | undefined>(undefined);
  const nodes = work.filter((n) => !module || n.module === module);
  const positions: Record<string, [number, number]> = live ? {} : demoPositions;
  let left = 0,
    right = 0;
  if (live)
    for (const n of nodes)
      positions[n.id] =
        n.kind === "Task" ? [380, 20 + 144 * right++] : [18, 20 + 144 * left++];
  const height = live ? Math.max(300, 40 + 144 * Math.max(left, right)) : 580;
  const visible = new Set(nodes.map((n) => n.id));
  const links = edges.filter((e) => visible.has(e.from) && visible.has(e.to));
  const relevant = links.filter(
    (e) => e.from === selected || e.to === selected,
  );
  const node = nodes.find((n) => n.id === selected);
  return (
    <Card>
      <h2>Dependency graph</h2>
      <p>
        {live
          ? "Saved project · Solid lines show hard dependencies, dashed lines show related work."
          : "Demo · Fictional requirements and tasks."}{" "}
        Arrows run from prerequisite to dependent work. Drag the background to
        pan.
      </p>
      <div className="reg-tools">
        <select
          aria-label="Graph module"
          value={module}
          onChange={(e) => {
            filter(e.target.value);
            select(
              work.find((n) => !e.target.value || n.module === e.target.value)!
                .id,
            );
          }}
        >
          <option value="">All modules</option>
          {[...new Set(work.map((x) => x.module))].map((m) => (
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
            height: height * zoom,
            overflow: "hidden",
            margin: "auto",
          }}
        >
          <div
            className="graph-plane"
            style={{ height, transform: "scale(" + zoom + ")" }}
          >
            <svg
              style={{ height }}
              width="660"
              height={height}
              aria-hidden="true"
            >
              {links.map((e) => {
                const [x, y] = positions[e.from],
                  [u, v] = positions[e.to];
                return (
                  <g
                    key={e.from + "-" + e.to}
                    style={{
                      color: relevant.includes(e) ? "#136c53" : "#8a9c95",
                    }}
                  >
                    <path
                      strokeDasharray={e.hard ? undefined : "6 5"}
                      d={
                        x === u
                          ? "M" +
                            x +
                            " " +
                            (y + 57) +
                            " C" +
                            (x - 17) +
                            " " +
                            (y + 57) +
                            " " +
                            (x - 17) +
                            " " +
                            (v + 57) +
                            " " +
                            (u - 10) +
                            " " +
                            (v + 57)
                          : "M" +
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
                <span
                  style={{
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {n.title}
                </span>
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
          <p key={e.from + "-" + e.to}>
            {e.from} → {e.to} · {e.hard ? "Hard" : "Soft"} · {e.why}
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
function Timeline({ claims, inspect, saved, isSample }: Props) {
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
        {!isSample ? (
          saved ? (
            <ProgressLog id={saved.id} />
          ) : (
            <p>Save this project to track milestones.</p>
          )
        ) : (
          <>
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
          </>
        )}
      </Card>
    </div>
  );
}

function ReadinessPanel(props: Props & { links?: boolean }) {
  const [filter, choose] = useState("");
  const { data, error, refresh } = props.standing;
  const rows = data?.tasks ?? [];
  if (!data)
    return (
      <Card>
        <h2>Saved project readiness</h2>
        <p role="status">{error || "Checking approvals…"}</p>
        <Button onClick={refresh}>Refresh readiness</Button>
      </Card>
    );
  const next: Record<string, string> = {
    "Awaiting clarification": "Resolve the open questions.",
    "Awaiting approval": "Share the current scope for approval.",
    "Verification failed":
      "Check the requirement against the original request.",
    "Blocked by dependency": "Complete the prerequisites below.",
    "Ready for development": "Start implementation.",
  };
  const label = (id: string) =>
    data.requirements.find((x) => x.id === id)?.value ??
    rows.find((t) => t.id === id)?.title ??
    id;
  return (
    <Card>
      <h2>{props.links ? "Dependencies" : "Development readiness"}</h2>
      <p>
        Saved v{data.version} · Source revision {data.sourceRevision} ·{" "}
        {data.approvedScope
          ? "Approved scope #" + data.approvedScope
          : "No approved scope"}{" "}
        · Save local edits to update.
      </p>
      <Button onClick={refresh}>Refresh readiness</Button>
      {props.links ? (
        <>
          <Dependencies live={data} key={data.version} />
          {data.dependencies.edges.map((e, i) => (
            <article className="dependencyLine" key={i}>
              <strong>
                {label(e.from)} → {label(e.to)}
              </strong>
              <p>
                {e.hard ? "Hard dependency" : "Related"} · {e.why}
              </p>
            </article>
          ))}
          {!data.dependencies.edges.length && (
            <Empty>No dependencies detected for these requirements.</Empty>
          )}
        </>
      ) : (
        <>
          <details>
            <summary>
              Requirements ·{" "}
              {data.requirements.filter((r) => r.approved).length} approved of{" "}
              {data.requirements.length}
            </summary>
            {data.requirements.map((r) => (
              <p key={r.id}>
                <strong>{r.value}</strong> ·{" "}
                {r.ready
                  ? "Ready for development"
                  : r.approved
                    ? "Approved"
                    : !r.confirmed
                      ? "Awaiting clarification"
                      : !r.verified
                        ? "Check evidence"
                        : "Awaiting approval"}{" "}
                · {r.reason}
              </p>
            ))}
          </details>
          <label>
            Filter by status
            <select value={filter} onChange={(e) => choose(e.target.value)}>
              <option value="">All tasks</option>
              {[...new Set(rows.map((x) => x.state))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          {rows
            .filter((t) => !filter || t.state === filter)
            .map((t) => (
              <article className="dependencyLine" key={t.id}>
                <Badge>{t.state}</Badge>
                <h3>{t.title}</h3>
                <p>
                  {t.reason} {next[t.state]}
                </p>
                {t.hardBlockers.map((k) => (
                  <small key={k}>Requires {label(k)} </small>
                ))}
              </article>
            ))}
          {!rows.length && <Empty>No development tasks in this request.</Empty>}
        </>
      )}
    </Card>
  );
}
type Diff = {
  changedEvidenceGrades?: { topic: string; before: string; after: string }[];
  provisional: boolean;
  onlyBefore: string[];
  onlyAfter: string[];
  modified: string[];
  affectedCandidates?: string[];
  observedAfterOnly: { file: string; value: string }[];
  observedBeforeOnly: { file: string; value: string }[];
};
function Compare({
  id,
  history,
}: {
  id: string;
  history: Props["scanner"]["history"];
}) {
  const [before, setBefore] = useState(history[1].number),
    [after, setAfter] = useState(history[0].number),
    [diff, set] = useState<Diff>(),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const compatible =
    history.find((h) => h.number === before)?.repository.id ===
    history.find((h) => h.number === after)?.repository.id;
  async function compare() {
    lock(true);
    fail("");
    set(undefined);
    try {
      const value = await api(
        "/" + id + "/scans/compare?before=" + before + "&after=" + after,
      );
      if (
        ![
          value.modified,
          value.onlyBefore,
          value.onlyAfter,
          value.observedAfterOnly,
          value.observedBeforeOnly,
        ].every(Array.isArray)
      )
        throw Error("Incomplete comparison.");
      set(value);
    } catch (e) {
      fail(explain(e));
    } finally {
      lock(false);
    }
  }
  return (
    <details className="comparison">
      <summary>Compare saved snapshots</summary>
      {["Before", "After"].map((k, i) => (
        <label key={k}>
          {k}
          <select
            value={i ? after : before}
            disabled={busy}
            onChange={(e) => {
              set(undefined);
              fail("");
              (i ? setAfter : setBefore)(+e.target.value);
            }}
          >
            {history.map((h) => (
              <option key={h.number} value={h.number}>
                #{h.number} · {h.repository.id}
              </option>
            ))}
          </select>
        </label>
      ))}
      {!compatible && <p>Choose snapshots from the same repository.</p>}
      <Button
        disabled={busy || !compatible || before === after}
        onClick={compare}
      >
        {busy ? "Comparing…" : "Compare scans"}
      </Button>
      {error && <p role="alert">{error}</p>}
      {diff && (
        <div role="status">
          <b>
            {diff.provisional
              ? "Limited coverage · provisional"
              : "Snapshot differences"}
          </b>
          {Object.entries({
            [diff.provisional ? "Seen only after" : "Added"]: diff.onlyAfter,
            Modified: diff.modified,
            [diff.provisional
              ? "Seen only before · deletion unconfirmed"
              : "Removed"]: diff.onlyBefore,
            "Affected candidates": diff.affectedCandidates ?? [],
          }).map(([k, v]) => (
            <p key={k}>
              {k} · {v.join(", ") || "None"}
            </p>
          ))}
          {diff.changedEvidenceGrades?.map((g) => (
            <p key={g.topic}>
              {g.topic} · {g.before} → {g.after}
            </p>
          ))}
          {[diff.observedBeforeOnly, diff.observedAfterOnly].map((list, i) => (
            <details key={i}>
              <summary>
                {i ? "New evidence" : "Previous evidence"} · {list.length}
              </summary>
              {list.map((v, j) => (
                <p key={j}>
                  {v.file} · {v.value}
                </p>
              ))}
            </details>
          ))}
        </div>
      )}
    </details>
  );
}
