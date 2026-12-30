import { useState } from "react";
import type { Props } from "./RoleViews";
import type { CodebaseContext } from "./understand/codeContract";
import { Badge, Button, Card, Empty } from "./ui";
import sample from "./sampleScan.json";
import "./insights.css";

export function Insights(props: Props) {
  const [tab, setTab] = useState("Codebase");
  const panels: Record<string, React.ReactNode> = {
    Codebase: <Codebase {...props} />,
    Readiness: <Readiness />,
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
function Codebase({ result }: Props) {
  const [problem, setProblem] = useState("");
  const context = result?.codebaseContext;
  const live = context?.request === result?.source ? context : undefined;
  const [example, setExample] = useState(false);
  const scan = example ? (sample.current as CodebaseContext) : live;
  return (
    <div className="role-layout">
      <div className="role-stack">
        <Card>
          <h2>Repository evidence</h2>
          {!live && <p>No scan is attached to this request.</p>}
          <Button onClick={() => setExample(!example)}>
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
      <Card>
        <h2>Connect a repository</h2>
        <Empty>
          Secure ingestion is awaiting the project API. Inputs stay on this
          device. No scan will run.
        </Empty>
        <label>
          Public GitHub repository
          <input type="url" placeholder="https://github.com/owner/repo" />
        </label>
        <Button disabled>Authorize private GitHub</Button>
        <label>
          Source ZIP · 16 MiB maximum
          <input
            type="file"
            accept=".zip"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setProblem(
                file &&
                  (!file.name.toLowerCase().endsWith(".zip") ||
                    file.size > 16777216 ||
                    !file.size)
                  ? "Choose a nonempty ZIP up to 16 MiB."
                  : "",
              );
            }}
          />
        </label>
        {problem && <p role="alert">{problem}</p>}
        <label className="scan-consent">
          <input disabled type="checkbox" />
          Allow selected source fragments to go to Gemini
        </label>
        <Button disabled>Start scan</Button>
      </Card>
    </div>
  );
}
function Scan({ scan: s }: { scan: CodebaseContext }) {
  const refs = new Map(s.observed.map((f) => [f.id, f]));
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
      <p>{s.request}</p>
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
                  <strong>{f.value}</strong> · {f.method}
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
                {r.file} · {r.score} / 100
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
