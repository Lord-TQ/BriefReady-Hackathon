import { useState } from "react";
import { Search, ListFilter } from "lucide-react";
import type { Claim, Result } from "./types";
import { Badge, Button, Empty } from "./ui";
import { sections, conflicting } from "./pipeline";
import "./register.css";
import {
  ProposalEditor,
  ConflictReview,
  type ReviewDrafts,
} from "./ReviewDrafts";

export type ReviewProps = {
  result: Result;
  drafts: ReviewDrafts;
  copy: (text: string) => void;
  claims: Claim[];
  inspect: (c: Claim) => void;
};
const conflictReasons = new Set([
  conflicting,
  "The brief names two different visual directions.",
  "The same work appears requested and excluded.",
]);
export function conflicts(claims: Claim[]) {
  return claims.filter((c) => conflictReasons.has(c.reason));
}
const groups = [
  "All",
  "Confirmed",
  "Unclear",
  "Missing",
  "Conflicts",
  "Context",
  "Constraint",
  "Exclusion",
];
export function Findings({
  claims,
  inspect,
}: Pick<ReviewProps, "claims" | "inspect">) {
  const [query, search] = useState("");
  const [group, filter] = useState("All");
  const [order, sort] = useState("Source order");
  const visible = claims.filter(
    (c) =>
      (group === "All" ||
        group === c.category ||
        group === c.status ||
        (group === "Conflicts" && conflictReasons.has(c.reason))) &&
      [c.id, c.value, c.category, c.reason, ...c.evidence.map((e) => e.quote)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (order === "Priority")
    visible.sort((a, b) => (b.priority ?? -1) - (a.priority ?? -1));
  else if (order === "Category")
    visible.sort((a, b) => a.category.localeCompare(b.category));
  else
    visible.sort(
      (a, b) =>
        (a.evidence[0]?.start ?? Infinity) - (b.evidence[0]?.start ?? Infinity),
    );
  return (
    <>
      <div className="reg-tools">
        <label>
          <Search />
          <input
            aria-label="Search requirements"
            placeholder="Search requirements or quotes"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter requirements"
          value={group}
          onChange={(e) => filter(e.target.value)}
        >
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <select
          aria-label="Sort requirements"
          value={order}
          onChange={(e) => sort(e.target.value)}
        >
          {["Source order", "Priority", "Category"].map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
      </div>
      {visible.map((c) => (
        <article className="reg-row" key={c.id}>
          <div>
            <small>
              {c.id} · {c.category}{" "}
              {c.priority != null && " · Priority " + c.priority}
            </small>
            <strong dir="auto">{c.value}</strong>
          </div>
          <Badge>{c.status}</Badge>
          <Button onClick={() => inspect(c)}>Inspect {c.id}</Button>
        </article>
      ))}
      {!visible.length && (
        <Empty>No matching findings. Change the filter or search terms.</Empty>
      )}
    </>
  );
}
export function Register(props: ReviewProps & { replay: () => void }) {
  const [panel, show] = useState("");
  const panels: Record<string, React.ReactNode> = {
    "All findings": <Findings {...props} />,
    Trace: <Trace {...props} />,
    Revisions: <Revisions replay={props.replay} />,
    Decisions: <Decisions {...props} />,
    Assumptions: <Ledger result={props.result} />,
    Conflicts: <ConflictReview items={conflicts(props.claims)} {...props} />,
    Exclusions: <Exclusions {...props} />,
    "Work items": <Work {...props} />,
  };
  return (
    <section className="register" aria-label="Requirement register">
      <div className="reg-tools">
        <ListFilter />
        <strong>Requirements</strong>
        {Object.keys(panels).map((label) => (
          <button
            key={label}
            aria-expanded={panel === label}
            onClick={() => show(panel === label ? "" : label)}
          >
            {label}
          </button>
        ))}
      </div>
      {panel && <div className="reg-content">{panels[panel]}</div>}
    </section>
  );
}
export function Work({ result, claims, inspect }: ReviewProps) {
  const items = result.workItems ?? [];
  const shared = claims.filter((c) => result.constraintIds?.includes(c.id));
  return (
    <>
      <h2>Provisional work · {items.length}</h2>
      {result.classification && (
        <p>
          {[
            result.classification.state,
            ...result.classification.domains.map((x) => x.label),
          ].join(" · ")}
        </p>
      )}
      {!items.length && <Empty>No work items supplied for this request.</Empty>}
      <div className="reg-grid">
        {items.map((w) => {
          const claim = claims.find((c) => c.id === w.claimId);
          return (
            <article key={w.id}>
              <small>
                {w.id} · {[w.scope, ...w.intents].join(" · ")}
              </small>
              <h3>{w.task}</h3>
              <Badge>{claim?.status ?? w.status}</Badge>
              {w.evidence.map((x, i) => (
                <q key={i} dir="auto">
                  {x.quote}
                </q>
              ))}
              {claim && (
                <Button onClick={() => inspect(claim)}>
                  Source {claim.id}
                </Button>
              )}
            </article>
          );
        })}
      </div>
      {shared.length > 0 && (
        <details>
          <summary>Project constraints · {shared.length}</summary>
          {shared.map((c) => (
            <p key={c.id}>
              {c.value} · {c.status}
            </p>
          ))}
        </details>
      )}
    </>
  );
}
export function Exclusions({
  claims,
  inspect,
}: Pick<ReviewProps, "claims" | "inspect">) {
  const out = claims.filter(
    (c) => c.category === "Exclusion" && c.status !== "Missing",
  );
  return (
    <>
      <h2>Excluded scope</h2>
      {!out.length && <Empty>No explicit exclusions found.</Empty>}
      {out.map((c) => (
        <article className="reg-row" key={c.id}>
          <div>
            <strong>{c.value}</strong>
            {c.evidence.map((e, i) => (
              <q key={i}>{e.quote}</q>
            ))}
          </div>
          <Badge>{c.status}</Badge>
          <Button onClick={() => inspect(c)}>Source {c.id}</Button>
        </article>
      ))}
    </>
  );
}
type Assumption = {
  text: string;
  source: string;
  reason: string;
  recommendation: string;
  status: "Pending" | "Approved" | "Rejected";
  correction?: string;
};
const exampleAssumptions: Assumption[] = [
  {
    text: "The gallery needs a shopping cart.",
    source: "Show our new collection online.",
    reason: "The client mentioned displaying products.",
    recommendation: "Ask if visitors can purchase.",
    status: "Rejected",
    correction: "Display only. Customers order by phone.",
  },
  {
    text: "The client supplies all photos.",
    source: "We have product photos.",
    reason: "Ownership of delivery is unclear.",
    recommendation: "Confirm who sends the files.",
    status: "Pending",
  },
];
function Ledger({ result }: { result: Result }) {
  const proposals =
    result.meetingEvents?.filter((e) => e.kind === "proposal") ?? [];
  return (
    <>
      <h2>Assumption ledger</h2>
      <Empty>
        The analysis service has supplied no assumption records or approvals.
      </Empty>
      {proposals.length > 0 && (
        <>
          <h3>Meeting proposals</h3>
          {proposals.map((e, i) => (
            <q key={i}>
              {e.speaker} · {e.evidence.quote}
            </q>
          ))}
        </>
      )}
      <details>
        <summary>Preview a fictional ledger · Demo</summary>
        <div className="reg-grid">
          {exampleAssumptions.map((a) => (
            <article key={a.text}>
              <Badge>{a.status}</Badge>
              <h3>{a.text}</h3>
              <q>{a.source}</q>
              <p>{a.reason}</p>
              <p>{a.recommendation}</p>
              {a.correction && <p>Client correction · {a.correction}</p>}
            </article>
          ))}
        </div>
      </details>
    </>
  );
}
export function Decisions({
  claims,
  copy,
  drafts,
}: Pick<ReviewProps, "claims" | "copy" | "drafts">) {
  return (
    <>
      <h2>Review decisions</h2>
      <p>
        Session drafts only. Copy comments before changing the analysis. Client
        approval, developer acknowledgement, readiness and approval history
        require project records.
      </p>
      {claims.map((c) => {
        const subject = c.id + " · " + c.value;
        return (
          <details key={c.id}>
            <summary>
              {subject}{" "}
              <Badge>
                {drafts.notes[subject]?.choice
                  ? "Draft · " + drafts.notes[subject].choice
                  : "Pending review"}
              </Badge>
            </summary>
            <small>
              Extraction · {c.status} · {c.evidence.length} source references
            </small>
            {c.evidence.map((e, i) => (
              <q key={i}>{e.quote}</q>
            ))}
            <ProposalEditor
              subject={subject}
              options={[
                ...(c.status === "Confirmed" ? ["Propose approval"] : []),
                "Reject",
                "Request correction",
                "Request review",
                "Defer decision",
              ]}
              drafts={drafts}
              copy={copy}
            />
          </details>
        );
      })}
    </>
  );
}
function Revisions({ replay }: { replay: () => void }) {
  const example = [
    ["Added", "—", "Size guide"],
    ["Modified", "12 images", "20 images"],
    ["Removed", "Blog", "—"],
    ["Constraint", "Launch 1 May", "Launch 14 May"],
    ["Reversal", "No payments", "Payments requested"],
    ["Approval", "Approved", "Review reopened"],
  ];
  return (
    <>
      <h2>Revision comparison</h2>
      <p>
        No recorded project revisions are available. Compare your current brief
        with a follow-up in Scope Replay.
      </p>
      <Button onClick={replay}>Compare a follow-up</Button>
      <details>
        <summary>Example revision history · Demo</summary>
        {example.map(([kind, a, b]) => (
          <div key={kind} className="reg-row">
            <Badge>{kind}</Badge>
            <div>Previous · {a}</div>
            <div>Revised · {b}</div>
          </div>
        ))}
      </details>
    </>
  );
}
function Trace({ claims, result, inspect }: ReviewProps) {
  const rows = sections(claims);
  return (
    <>
      <h2>Source trace</h2>
      <p>Only links provided by this analysis appear here.</p>
      {claims.map((c) => {
        const linked =
          result.workItems?.filter((w) => w.claimId === c.id) ?? [];
        return (
          <details key={c.id}>
            <summary>
              {c.id} · {c.value}
            </summary>
            {!c.evidence.length && <p>Missing source evidence</p>}
            {c.evidence.map((e, i) => (
              <q key={i}>
                {e.quote}{" "}
                <small>
                  Characters {e.start + 1}–{e.end}
                </small>
              </q>
            ))}
            {linked.map((w) => (
              <p key={w.id}>
                ↳ Work item {w.id} · {w.task}
              </p>
            ))}
            {rows
              .filter((s) => s.ids.includes(c.id))
              .map((s) => (
                <p key={s.title}>↳ Generated brief · {s.title}</p>
              ))}
            <Button onClick={() => inspect(c)}>Inspect original</Button>
          </details>
        );
      })}
    </>
  );
}
