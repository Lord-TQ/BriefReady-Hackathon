import {
  CodeXml,
  GitCompareArrows,
  ListChecks,
  CircleCheck,
  CalendarDays,
  ChevronDown,
} from "lucide-react";

import type { Props } from "./RoleViews";
import type { CodebaseContext } from "./understand/codeContract";
import sample from "./sampleScan.json";
import "./insightPlan.css";

export const stages = [
  "Codebase",
  "Impact",
  "Dependencies",
  "Readiness",
  "Timeline",
] as const;
export type Stage = (typeof stages)[number];
type Choice = "propose" | "ask" | "keep";
type Decision = {
  choice: Choice;
  checks: string[];
  target?: string;
};
export type Plan = {
  context: string;
  index: number;
  items: Record<string, Decision>;
};
type Change = {
  title: string;
  request: string;
  finding: string;
  files: string[];
  ids: string[];
  needs: string[];
};

function juniperChanges(scan: CodebaseContext): Change[] {
  const gallery = scan.observed.filter(
    (e) => e.line && /gallery/i.test(e.value),
  );
  const payments = scan.features.find((f) => f.topic === "payment");
  const files = [...new Set(gallery.map((e) => e.file))];
  return [
    {
      title: "Add online checkout",
      request: "Can customers pay directly from the collection page?",
      finding:
        gallery.length && payments?.status === "no-evidence"
          ? "The scan found a product gallery, but no checkout code."
          : "Check the demo scan for gallery and payment code.",
      files,
      ids: [],
      needs: ["Client approval", "Payment provider", "Test account"],
    },
    {
      title: "Add gallery captions",
      request: "Can we put a short caption under each photo?",
      finding: gallery.length
        ? "The scan found a gallery for collection photos."
        : "Check the gallery code first.",
      files,
      ids: [],
      needs: ["Final photo selection", "Approved captions"],
    },
  ];
}

function scanChanges(scan: CodebaseContext): Change[] {
  const changes = scan.changes?.map((c) => ({
    title: c.action + " " + c.feature,
    request: c.source.quote,
    finding: c.reason,
    files: c.files,
    ids: c.requirementIds,
    needs: c.files.length
      ? c.files.map((file) => "Review " + file)
      : ["Locate the affected code manually"],
  }));
  if (changes?.length) return changes;
  return scan.candidates.map((c) => ({
    title: "Review " + c.file,
    request: scan.request,
    finding: c.reason,
    files: [c.file],
    ids: [],
    needs: ["Verify the match in " + c.file],
  }));
}

export function InsightPlan({
  project,
  panels,
  expanded,
  toggle,
}: {
  project: Props;
  panels: Record<Stage, React.ReactNode>;
  expanded?: Stage;
  toggle: (stage: Stage) => void;
}) {
  const { isSample, scanner, standing, plan, setPlan } = project;
  const scan = isSample
    ? (sample.current as CodebaseContext)
    : !scanner.busy &&
        scanner.scan?.request === (project.result?.source ?? project.request)
      ? scanner.scan
      : undefined;
  const linked = isSample
    ? juniperChanges(sample.current as CodebaseContext)
    : scan
      ? scanChanges(scan)
      : [];
  const fromBrief = !linked.length;
  const changes: Change[] = fromBrief
    ? project.claims
        .filter((c) => c.category === "Feature" || c.category === "Deliverable")
        .map((c) => ({
          title: c.value,
          request: c.evidence[0]?.quote || c.value,
          finding: scan
            ? "No matching code found. Review scan coverage."
            : "Planning from the brief. A code scan is optional.",
          ids: [c.id],
          files: [],
          needs: [],
        }))
    : linked;
  if (!changes.length) return <>{panels.Codebase}</>;
  const context = JSON.stringify([
    project.result?.sourceRevision,
    scan?.repository.snapshot,
    scan && !isSample ? scanner.scanNumber : null,
  ]);
  const active =
    plan?.context === context && changes[plan.index]
      ? plan
      : { context, index: 0, items: {} };
  const index = active.index;
  const draft: Decision = active.items[index] ?? {
    checks: isSample && index === 0 ? ["Client approval", "Test account"] : [],
    choice: "propose",
  };
  const change = changes[index];
  const update = (patch: Partial<Decision>) =>
    setPlan({
      ...active,
      items: { ...active.items, [index]: { ...draft, ...patch } },
    });
  const imports = [
    ...new Set(
      scan?.imports
        ?.filter((edge) => change.files.includes(edge.to))
        .map((edge) => edge.from),
    ),
  ];
  const requirements =
    standing.data?.requirements.filter((r) => change.ids.includes(r.id)) ?? [];
  const tasks =
    standing.data?.tasks.filter((t) => change.ids.includes(t.claimId)) ?? [];
  const gates: string[] = [];
  if (!isSample && standing.data) {
    const report = standing.data;
    const label = (id: string) =>
      report.requirements.find((r) => r.id === id)?.value ??
      report.tasks.find((t) => t.id === id)?.title ??
      id;
    for (const r of requirements) {
      if (
        !r.ready &&
        !tasks.some(
          (t) => t.claimId === r.id && t.state !== "Ready for development",
        )
      ) {
        const reason = !r.confirmed
          ? "Clarify the requirement"
          : !r.verified
            ? "Verify the evidence"
            : "Get client approval";
        gates.push(reason + " for " + r.value);
      }
    }
    for (const task of tasks) {
      if (task.state === "Ready for development") continue;
      const detail = task.hardBlockers.length
        ? "Waiting for " + task.hardBlockers.map(label).join(", ")
        : task.reason || task.state;
      gates.push(task.title + " - " + detail);
    }
  }
  if (
    !isSample &&
    (!project.savedScopeCurrent ||
      project.saved?.state?.result?.source !== project.result?.source ||
      !standing.data ||
      !tasks.length ||
      change.ids.some((id) => !requirements.some((r) => r.id === id)))
  ) {
    gates.push(
      "Save the current analysis and check the linked task in Readiness.",
    );
  }
  const proposed = draft.choice === "propose";
  const asking = draft.choice === "ask";
  const needs = proposed
    ? [
        ...change.needs,
        ...imports.map((file) => "Check the importing file " + file),
      ]
    : [];
  const remaining = needs.filter((n) => !draft.checks.includes(n));
  const blockers = proposed
    ? [...remaining, ...gates]
    : asking
      ? ["Get the client’s answer, then revisit Impact."]
      : [];
  const ready = proposed && !blockers.length;
  const target = ready ? draft.target : undefined;
  const checkout = isSample && index === 0;
  const impact = checkout
    ? "Juniper originally ruled out online payments. Now the gallery needs a way to take payments."
    : isSample
      ? "Show a caption under each photo and include the text in the gallery data."
      : change.title +
        (imports.length ? ". Also check " + imports.join(", ") : "");
  const questions = [
    fromBrief ? "What are we starting from?" : "What’s already built?",
    fromBrief ? "What are we building?" : "What needs to change?",
    "What do we need first?",
    "Can we start?",
    "When can we review it?",
  ];
  const icons = [
    CodeXml,
    GitCompareArrows,
    ListChecks,
    CircleCheck,
    CalendarDays,
  ];
  const rows = [
    <p>
      {change.finding}
      {scan?.bounded && " This scan covers only part of the repository."}
    </p>,
    <>
      <p>{impact}</p>
      {fromBrief && project.dependencies.byDecision[change.ids[0]]?.reason && (
        <p>{project.dependencies.byDecision[change.ids[0]].reason}</p>
      )}
      <select
        className="plan-choice"
        aria-label="Scope decision"
        value={draft.choice}
        onChange={(e) => {
          const choice = e.target.value as Choice;
          update({ choice, checks: [], target: undefined });
        }}
      >
        <option value="propose">Plan this change</option>
        <option value="ask">Ask the client first</option>
        <option value="keep">Keep original scope</option>
      </select>
    </>,
    proposed ? (
      <div className="plan-checks">
        {!needs.length && !gates.length && (
          <p>All required decisions are complete.</p>
        )}
        {needs.map((n) => (
          <label key={n}>
            <input
              type="checkbox"
              checked={draft.checks.includes(n)}
              onChange={(e) =>
                update({
                  checks: e.target.checked
                    ? [...draft.checks, n]
                    : draft.checks.filter((x) => x !== n),
                  target: undefined,
                })
              }
            />
            {n}
          </label>
        ))}
        {gates.map((g, i) => (
          <p key={i}>{g}</p>
        ))}
      </div>
    ) : (
      <p>
        {asking
          ? "Confirm the request with the client, then choose Plan this change."
          : "No extra work is needed."}
      </p>
    ),
    <div
      role="status"
      className={
        "plan-result " + (ready ? "clear" : blockers.length ? "waiting" : "")
      }
    >
      {ready
        ? "Yes. Everything needed to start is in place."
        : asking
          ? "Waiting for the client’s answer."
          : !proposed
            ? "The change is off the plan."
            : blockers.length === 1 && isSample
              ? "Waiting for " +
                (blockers[0] === "Payment provider"
                  ? "a payment provider"
                  : blockers[0].toLowerCase()) +
                "."
              : blockers.length === 1
                ? "One item is still open."
                : blockers.length + " items are still open."}
    </div>,
    ready ? (
      <label className="plan-date">
        Proposed review date
        <input
          aria-label="Proposed review date"
          type="date"
          value={target ?? ""}
          onChange={(e) => update({ target: e.target.value })}
        />
      </label>
    ) : (
      <p>
        {asking
          ? "Choose a date once the client confirms."
          : proposed
            ? "Resolve the open items above to pick a date."
            : "No review needed for this change."}
      </p>
    ),
  ];
  return (
    <section className="insight-plan" aria-label="Change plan">
      <header>
        <div>
          <small>
            {isSample ? "Juniper Studio · Example request" : "Client request"}
          </small>
          <h2>
            <q>{change.request}</q>
          </h2>
        </div>
        {changes.length > 1 && (
          <select
            aria-label="Choose a change"
            value={index}
            onChange={(e) =>
              setPlan({ ...active, index: Number(e.target.value) })
            }
          >
            {changes.map((c, i) => (
              <option key={i} value={i}>
                {c.title}
              </option>
            ))}
          </select>
        )}
      </header>
      <div role="group" aria-label="Insights">
        {stages.map((stage, i) => {
          const Icon = icons[i];
          return (
            <div className="plan-row" key={stage}>
              <span className="plan-icon">
                <Icon size={18} />
              </span>
              <div className="plan-question">
                <strong>{questions[i]}</strong>
                <button
                  type="button"
                  aria-label={stage}
                  aria-expanded={expanded === stage}
                  onClick={() => toggle(stage)}
                >
                  {stage}
                  <ChevronDown size={14} />
                </button>
              </div>
              <div className="plan-answer">{rows[i]}</div>
              {expanded === stage && (
                <div className="plan-detail">{panels[stage]}</div>
              )}
            </div>
          );
        })}
      </div>
      <footer>
        {isSample
          ? "Demo only. Tick or untick an item to see the plan update."
          : "Use Save project to keep your plan. Client approvals are recorded separately."}
      </footer>
    </section>
  );
}
