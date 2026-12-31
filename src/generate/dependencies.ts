import type { Claim } from "../types";
import { excludes, item, quoted, releases } from "../facts";
import { decision as known, decisionsAbout, decisionsOf } from "../ontology";
import type { DependencyBoost } from "./questions";
import {
  isAccountLinkingClaim,
  isOnlineSalesClaim,
  isPaymentProviderClaim,
} from "./questions";

export type WorkItemLike = {
  id: string;
  claimId: string;
  task: string;
  status: Claim["status"];
};

export type DependencyEdge = {
  from: string;
  to: string;
  kind: "decision-to-decision" | "decision-to-task";
  why: string;
  hard: boolean;
};

export type DecisionImpact = {
  decisionId: string;
  directTasks: string[];
  blockedTasks: string[];
  blockedDecisions: string[];
  hasCycle: boolean;
  reason: string;
};

export type TaskBlockers = {
  taskId: string;
  claimId: string;
  // Open decisions about this task itself.
  directBlockers: string[];
  // Open decisions that a direct blocker is waiting for.
  indirectBlockers: string[];
  // Everything that must be settled before work starts, direct or indirect.
  hardBlockers: string[];
  // Open details that can be settled while the work goes on.
  softBlockers: string[];
  reason: string;
};

export type DependencyGraph = {
  edges: DependencyEdge[];
  byDecision: Record<string, DecisionImpact>;
  byTask: Record<string, TaskBlockers>;
  cycles: string[][];
  // Edges that name something this project does not have.
  invalid: DependencyEdge[];
  boosts: Map<string, DependencyBoost>;
};

const isWorkClaim = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";

const paymentTaskRe =
  /\b(?:payments?|checkout|cart|online store|e-?commerce|buy online|sell online)\b/i;
const designTaskRe =
  /\b(?:logo|brochure|poster|flyer|illustration|brand kit|website|site|landing page|redesign)\b/i;
const performanceTaskRe =
  /\b(?:slow|dashboard|performance|optimi[sz]e|speed|load(?:ing)?)\b/i;

// One edge for each pair. When two disagree, the stricter one counts, whichever
// came first.
function addEdge(edges: Map<string, DependencyEdge>, edge: DependencyEdge) {
  const key = JSON.stringify([edge.from, edge.to]);
  const same = edges.get(key);
  if (edge.from !== edge.to && (!same || (edge.hard && !same.hard)))
    edges.set(key, edge);
}

const positiveTasks = (claims: Claim[], workItems: WorkItemLike[]) =>
  workItems.length
    ? workItems
    : claims
        .filter((c) => isWorkClaim(c) && c.status !== "Missing")
        .map((c) => ({
          id: `W-${c.id}`,
          claimId: c.id,
          task: c.value,
          status: c.status,
        }));

// The words around a quote, up to the ends of its sentence. A hundred characters
// each way are enough to see what "fast" describes.
export function around(points: string[], { evidence }: Claim) {
  if (!evidence.length) return "";
  const { start, end } = evidence[0];
  let from = start;
  let to = end;
  const stop = /[.!?;\n]/;
  while (from > 0 && start - from < 100 && !stop.test(points[from - 1])) from--;
  while (to < points.length && to - end < 100 && !stop.test(points[to])) to++;
  return points.slice(from, Math.min(to, from + 400)).join("");
}
const vague = /^(?:website|app|page|form|section|feature|system|slow|fast)$/;
export const nouns = (text: string) =>
  [...item(text).terms].filter((term) => !vague.test(term));

/**
 * Derive explicit, inspectable decision-to-decision and decision-to-task
 * dependency edges from claims and work items. Never links unrelated work
 * (e.g., an unresolved checkout decision never blocks a contact form).
 */
export function inferDependencyEdges(
  claims: Claim[],
  workItems: WorkItemLike[] = [],
  source = "",
): DependencyEdge[] {
  const edges = new Map<string, DependencyEdge>();
  const points = Array.from(source);
  const claimOf = new Map(claims.map((c) => [c.id, c]));
  const tasks = positiveTasks(claims, workItems).map((task) => {
    const claim = claimOf.get(task.claimId);
    const named = releases(task.task.slice(0, 500));
    return {
      ...task,
      claim,
      decisions: decisionsAbout(task.task),
      nouns: new Set(nouns(task.task.slice(0, 500))),
      releases: named.length
        ? named
        : releases(claim ? quoted(claim).slice(0, 500) : ""),
    };
  });
  type Task = (typeof tasks)[number];

  // Every open finding, with the ontology decisions it stands for. Reading the
  // question as well covers findings that carry no decision id.
  const open = claims
    .filter((c) => c.status !== "Confirmed")
    .map((claim) => {
      const ids = new Set(decisionsOf(claim));
      if (isOnlineSalesClaim(claim)) ids.add("site.sales");
      if (isPaymentProviderClaim(claim)) ids.add("store.provider");
      if (isAccountLinkingClaim(claim)) ids.add("login.linking");
      return { claim, ids };
    });

  // Decision-to-decision prerequisites
  for (const { claim, ids } of open)
    for (const id of ids)
      for (const first of known(id)?.after ?? [])
        for (const earlier of open)
          if (earlier.ids.has(first))
            addEdge(edges, {
              from: earlier.claim.id,
              to: claim.id,
              kind: "decision-to-decision",
              why: `Settle “${known(first)!.value}” before “${known(id)!.value}”.`,
              hard: true,
            });

  // Text without full stops can hold hundreds of qualities. Real requests name a
  // few, so later ones fall back to the kind of work.
  let read = 0;
  for (const { claim: decision, ids } of open) {
    const quality = ["Design", "Performance"].includes(decision.category);
    const sentence = quality && read++ < 40 ? around(points, decision) : "";
    const own = releases(
      [
        decision.value.slice(0, 500),
        quoted(decision).slice(0, 500),
        sentence,
      ].join("\n"),
    );
    // A detail of the second release does not hold up the first.
    const sameRelease = (task: Task) =>
      !own.length ||
      !task.releases.length ||
      own.some((release) => task.releases.includes(release));
    const block = (task: Task, why: string, hard: boolean) =>
      addEdge(edges, {
        from: decision.id,
        to: task.id,
        kind: "decision-to-task",
        why,
        hard,
      });

    // Related evidence can identify a task even when the ontology has no
    // decision for this domain. These are advisory links, not hard blocks.
    const text = quoted(decision).slice(0, 500);
    const prerequisite =
      decision.category === "Constraint" &&
      /\b(?:depends? on|dependenc(?:y|ies) on|requires access to)\s+\S/i.test(
        text,
      ) &&
      !/\b(?:no|not|without|never|removed|resolved|already|doesn['’]t)\b/i.test(
        text,
      );
    const disputed = decision.conflict?.startsWith("review:");
    if (prerequisite || disputed) {
      const words = new Set(
        nouns(text).filter(
          (w) =>
            w.length >= 4 &&
            !/^(?:need|want|have|should|must|will|require|implement|build|make|using|current|existing|project|only|with|from|that|this|their|about|also|into|than)$/.test(
              w,
            ),
        ),
      );
      const relevant = tasks.filter(
        (t) => sameRelease(t) && t.claimId !== decision.id,
      );
      for (const task of relevant) {
        const common = [...task.nouns].filter((w) => words.has(w));
        // Full-release validation needs a settled acceptance standard.
        if (disputed && /\b(?:specifications?|standards?)\b/i.test(text) &&
            /\b(?:validation|validate|verify|test)\s+(?:for\s+)?(?:all|every|entire)\b/i.test(task.task) &&
            tasks.length === 1)
          block(task, "Review the disputed standard before validating the full release.", false);
        const implicitSubject =
          /^\s*dependenc(?:y|ies) on\b/i.test(text) && tasks.length === 1;
        if (
          common.length >= 2 ||
          (prerequisite && (implicitSubject || common.length > 0))
        )
          block(
            task,
            prerequisite
              ? "Check this stated prerequisite before delivery."
              : "Review the conflicting evidence for this task.",
            false,
          );
      }
    }
    for (const task of tasks) {
      // An unclear work claim directly blocks its own derived work items.
      if (task.claimId === decision.id)
        block(
          task,
          decision.reason ||
            "This task needs clarification before implementation.",
          true,
        );
      // So does every side of a conflict about that work.
      else if (
        (decision.conflict && decision.conflict === task.claim?.conflict) ||
        (decision.category === "Exclusion" &&
          /conflict|excluded/i.test(decision.reason) &&
          sameRelease(task) &&
          (excludes(decision.value, task.task) ||
            (paymentTaskRe.test(decision.value) &&
              paymentTaskRe.test(task.task))))
      )
        block(
          task,
          "Conflicting exclusion must be resolved before building this task.",
          true,
        );
      if (!sameRelease(task)) continue;
      for (const id of ids)
        if (task.decisions.has(id))
          block(task, known(id)!.reason, !known(id)!.canWait);
    }

    // The client named a quality, not a decision from the ontology. It belongs
    // to the work in the same sentence. Otherwise use the kind of work.
    if (quality) {
      const design = decision.category === "Design";
      const kind = design ? designTaskRe : performanceTaskRe;
      const words = nouns(sentence);
      const current = tasks.filter(sameRelease);
      const named = current.filter((t) => words.some((w) => t.nouns.has(w)));
      for (const task of named.length
        ? named
        : current.filter((t) => kind.test(t.task)))
        block(
          task,
          design
            ? "Visual direction affects this design/site deliverable."
            : "Measurable target required to accept performance work.",
          !design && kind.test(task.task),
        );
    }
  }

  return [...edges.values()];
}

/**
 * Build a cycle-safe dependency graph from inferred and/or caller-supplied
 * edges, deduplicating edges and counting each transitively blocked task once.
 * Pass the source so qualities such as "fast" reach the work they describe.
 */
export function buildDependencyGraph(
  claims: Claim[],
  workItems: WorkItemLike[] = [],
  extraEdges: DependencyEdge[] = [],
  source = "",
): DependencyGraph {
  const tasks = positiveTasks(claims, workItems);
  const taskIds = new Set(tasks.map((t) => t.id));
  const claimMap = new Map(claims.map((c) => [c.id, c]));
  const openIds = new Set(
    claims.filter((c) => c.status !== "Confirmed").map((c) => c.id),
  );

  // Deduplicate inferred + caller-supplied edges safely. An edge must start at a
  // decision and end at a decision or a task that this project has.
  const valid = new Map<string, DependencyEdge>();
  const invalid: DependencyEdge[] = [];
  const unknown = new Map<string, Set<string>>();
  for (const e of [
    ...inferDependencyEdges(claims, tasks, source),
    ...extraEdges,
  ]) {
    const isTask = taskIds.has(e.to);
    if (claimMap.has(e.from) && (isTask || claimMap.has(e.to))) {
      const kind = isTask ? "decision-to-task" : "decision-to-decision";
      addEdge(valid, { ...e, kind });
      continue;
    }
    invalid.push(e);
    // Nobody can settle a decision that is not there, so the task must wait.
    if (isTask && e.hard)
      unknown.set(e.to, (unknown.get(e.to) ?? new Set()).add(e.from));
  }
  const edges = [...valid.values()];

  const outgoing = new Map<string, DependencyEdge[]>();
  const incomingTasks = new Map<string, DependencyEdge[]>();
  for (const e of edges) {
    const list = outgoing.get(e.from) ?? [];
    list.push(e);
    outgoing.set(e.from, list);
    if (taskIds.has(e.to)) {
      const inc = incomingTasks.get(e.to) ?? [];
      inc.push(e);
      incomingTasks.set(e.to, inc);
    }
  }

  // Detect every node belonging to a cycle via Tarjan's strongly connected components.
  const cycles: string[][] = [];
  const cycleNodes = new Set<string>();
  const indexMap = new Map<string, number>();
  const lowLink = new Map<string, number>();
  const onStack = new Set<string>();
  const tarjanStack: string[] = [];
  let nextIndex = 0;

  const strongConnect = (node: string): void => {
    const idx = nextIndex++;
    indexMap.set(node, idx);
    lowLink.set(node, idx);
    tarjanStack.push(node);
    onStack.add(node);

    for (const e of outgoing.get(node) ?? []) {
      if (e.kind !== "decision-to-decision" || !openIds.has(e.to)) continue;
      if (!indexMap.has(e.to)) {
        strongConnect(e.to);
        lowLink.set(node, Math.min(lowLink.get(node)!, lowLink.get(e.to)!));
      } else if (onStack.has(e.to)) {
        lowLink.set(node, Math.min(lowLink.get(node)!, indexMap.get(e.to)!));
      }
    }

    if (lowLink.get(node) === indexMap.get(node)) {
      const scc: string[] = [];
      while (true) {
        const w = tarjanStack.pop()!;
        onStack.delete(w);
        scc.push(w);
        if (w === node) break;
      }
      if (scc.length > 1) {
        scc.sort();
        cycles.push(scc);
        for (const member of scc) cycleNodes.add(member);
      }
    }
  };

  for (const id of openIds) {
    if (!indexMap.has(id)) strongConnect(id);
  }

  // Transitive closure from each open decision — counts unique blocked tasks once,
  // allowing a hard path to revisit a node previously reached via a soft path.
  const byDecision: Record<string, DecisionImpact> = {};
  const boosts = new Map<string, DependencyBoost>();

  for (const id of openIds) {
    const directTasks = new Set<string>();
    const blockedTasks = new Set<string>();
    const blockedDecisions = new Set<string>();
    const seenHard = new Set<string>([id]);
    const seenSoft = new Set<string>([id]);
    const queue: Array<{ node: string; hard: boolean }> = [
      { node: id, hard: true },
    ];

    while (queue.length) {
      const { node: curr, hard: pathHard } = queue.shift()!;
      for (const e of outgoing.get(curr) ?? []) {
        const edgeHard = pathHard && e.hard;
        if (taskIds.has(e.to)) {
          if (edgeHard) {
            blockedTasks.add(e.to);
            if (curr === id) directTasks.add(e.to);
          }
        } else if (e.kind === "decision-to-decision" && openIds.has(e.to)) {
          const seenSet = edgeHard ? seenHard : seenSoft;
          if (seenSet.has(e.to)) continue;
          seenSet.add(e.to);
          if (edgeHard) blockedDecisions.add(e.to);
          queue.push({ node: e.to, hard: edgeHard });
        }
      }
    }

    const taskList = [...blockedTasks].sort();
    const decList = [...blockedDecisions].sort();
    const isCycle = cycleNodes.has(id);
    const claim = claimMap.get(id);
    const conflictBonus =
      claim && /conflict|excluded/i.test(claim.reason) ? 25 : 0;
    const score = taskList.length * 15 + decList.length * 8 + conflictBonus;

    const reasonParts: string[] = [];
    if (taskList.length) {
      reasonParts.push(
        `Blocks ${taskList.length} unique ${taskList.length === 1 ? "task" : "tasks"} (${taskList.join(", ")})`,
      );
    }
    if (decList.length) {
      reasonParts.push(`Unblocks ${decList.join(", ")}`);
    }
    if (isCycle) {
      reasonParts.push("Part of a dependency cycle — resolve manually");
    }
    const reason = reasonParts.length
      ? reasonParts.join(". ") + "."
      : "No downstream task directly blocked.";

    byDecision[id] = {
      decisionId: id,
      directTasks: [...directTasks].sort(),
      blockedTasks: taskList,
      blockedDecisions: decList,
      hasCycle: isCycle,
      reason,
    };

    if (score > 0) {
      boosts.set(id, { score, blockedTasks: taskList, reason });
    }
  }

  const blockedBy = new Map<string, string[]>();
  for (const { decisionId, blockedTasks } of Object.values(byDecision))
    for (const id of blockedTasks)
      blockedBy.set(id, [...(blockedBy.get(id) ?? []), decisionId]);

  // Per-task blocker summary (only unresolved blockers count!).
  const byTask: Record<string, TaskBlockers> = {};
  for (const t of tasks) {
    const direct = (incomingTasks.get(t.id) ?? []).filter((e) =>
      openIds.has(e.from),
    );
    const decisions = blockedBy.get(t.id) ?? [];
    const own = [...new Set(direct.map((e) => e.from))].sort();
    const hardBlockers = [
      ...new Set([...decisions, ...(unknown.get(t.id) ?? [])]),
    ].sort();
    byTask[t.id] = {
      taskId: t.id,
      claimId: t.claimId,
      directBlockers: own,
      indirectBlockers: decisions.filter((id) => !own.includes(id)).sort(),
      hardBlockers,
      softBlockers: own.filter((id) => !hardBlockers.includes(id)),
      reason: hardBlockers.length
        ? `Blocked by unresolved decision${hardBlockers.length === 1 ? "" : "s"}: ${hardBlockers.join(", ")}.`
        : own.length
          ? `Has open preference decision${own.length === 1 ? "" : "s"}: ${own.join(", ")}.`
          : "No unresolved blockers.",
    };
  }

  return { edges, byDecision, byTask, cycles, invalid, boosts };
}
