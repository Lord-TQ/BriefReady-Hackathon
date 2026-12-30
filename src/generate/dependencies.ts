import type { Claim } from "../types";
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
  directBlockers: string[];
  hardBlockers: string[];
  softBlockers: string[];
  reason: string;
};

export type DependencyGraph = {
  edges: DependencyEdge[];
  byDecision: Record<string, DecisionImpact>;
  byTask: Record<string, TaskBlockers>;
  cycles: string[][];
  boosts: Map<string, DependencyBoost>;
};

const isWorkClaim = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";

const paymentTaskRe =
  /\b(?:payments?|checkout|cart|online store|e-?commerce|buy online|sell online)\b/i;
const loginTaskRe = /\b(?:google login|google sign[- ]?in|oauth)\b/i;
const designTaskRe =
  /\b(?:logo|brochure|poster|flyer|illustration|brand kit|website|site|landing page|redesign)\b/i;
const fileFormatTaskRe =
  /\b(?:logo|brochure|poster|flyer|illustration|brand kit|svg|png|pdf)\b/i;
const performanceTaskRe =
  /\b(?:slow|dashboard|performance|optimi[sz]e|speed|load(?:ing)?)\b/i;

function addEdge(
  edges: DependencyEdge[],
  seen: Set<string>,
  edge: DependencyEdge,
) {
  const key = `${edge.from}::${edge.to}`;
  if (edge.from === edge.to || seen.has(key)) return;
  seen.add(key);
  edges.push(edge);
}

/**
 * Derive explicit, inspectable decision-to-decision and decision-to-task
 * dependency edges from claims and work items. Never links unrelated work
 * (e.g., an unresolved checkout decision never blocks a contact form).
 */
export function inferDependencyEdges(
  claims: Claim[],
  workItems: WorkItemLike[] = [],
): DependencyEdge[] {
  const edges: DependencyEdge[] = [];
  const seen = new Set<string>();

  const tasks: WorkItemLike[] = workItems.length
    ? workItems
    : claims
        .filter((c) => isWorkClaim(c) && c.status !== "Missing")
        .map((c) => ({
          id: `W-${c.id}`,
          claimId: c.id,
          task: c.value,
          status: c.status,
        }));

  const openDecisions = claims.filter((c) => c.status !== "Confirmed");
  const onlineSalesDecisions = openDecisions.filter(isOnlineSalesClaim);
  const paymentProviderDecisions = openDecisions.filter(isPaymentProviderClaim);

  // Decision-to-decision prerequisites
  for (const sales of onlineSalesDecisions) {
    for (const provider of paymentProviderDecisions) {
      addEdge(edges, seen, {
        from: sales.id,
        to: provider.id,
        kind: "decision-to-decision",
        why: "Choose online sales vs browse-only before selecting a payment provider.",
        hard: true,
      });
    }
  }

  for (const decision of openDecisions) {
    // Handle file-format deliverables before generic work-claim matching,
    // because analyse() emits "File formats" as a Missing Deliverable.
    if (/file formats/i.test(decision.value)) {
      for (const item of tasks) {
        if (fileFormatTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Deliverable export depends on the required file formats.",
            hard: true,
          });
        }
      }
      continue;
    }

    // An unclear work claim directly blocks its own derived work items.
    if (isWorkClaim(decision)) {
      for (const item of tasks) {
        if (item.claimId === decision.id) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why:
              decision.reason ||
              "This task needs clarification before implementation.",
            hard: true,
          });
        }
      }
      continue;
    }

    if (isOnlineSalesClaim(decision)) {
      for (const item of tasks) {
        if (paymentTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Checkout and payment tasks depend on whether visitors buy online.",
            hard: true,
          });
        }
      }
      continue;
    }

    if (isPaymentProviderClaim(decision)) {
      for (const item of tasks) {
        if (paymentTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Payment integration depends on the chosen provider.",
            hard: true,
          });
        }
      }
      continue;
    }

    if (isAccountLinkingClaim(decision)) {
      for (const item of tasks) {
        if (loginTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Google login must define how existing accounts link.",
            hard: true,
          });
        }
      }
      continue;
    }

    if (
      decision.category === "Deliverable" ||
      /file formats/i.test(decision.value)
    ) {
      for (const item of tasks) {
        if (fileFormatTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Deliverable export depends on the required file formats.",
            hard: true,
          });
        }
      }
      continue;
    }

    if (decision.category === "Design") {
      for (const item of tasks) {
        if (designTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Visual direction affects this design/site deliverable.",
            hard: false,
          });
        }
      }
      continue;
    }

    if (decision.category === "Performance") {
      for (const item of tasks) {
        if (performanceTaskRe.test(item.task)) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Measurable target required to accept performance work.",
            hard: true,
          });
        }
      }
      continue;
    }

    // Explicit conflicts on a category apply softly unless directly on a work item.
    if (
      /conflict|excluded/i.test(decision.reason) &&
      decision.category === "Exclusion"
    ) {
      for (const item of tasks) {
        if (
          paymentTaskRe.test(decision.value) &&
          paymentTaskRe.test(item.task)
        ) {
          addEdge(edges, seen, {
            from: decision.id,
            to: item.id,
            kind: "decision-to-task",
            why: "Conflicting exclusion must be resolved before building this task.",
            hard: true,
          });
        }
      }
    }
  }

  return edges;
}

/**
 * Build a cycle-safe dependency graph from inferred and/or caller-supplied
 * edges, deduplicating edges and counting each transitively blocked task once.
 */
export function buildDependencyGraph(
  claims: Claim[],
  workItems: WorkItemLike[] = [],
  extraEdges: DependencyEdge[] = [],
): DependencyGraph {
  const tasks: WorkItemLike[] = workItems.length
    ? workItems
    : claims
        .filter((c) => isWorkClaim(c) && c.status !== "Missing")
        .map((c) => ({
          id: `W-${c.id}`,
          claimId: c.id,
          task: c.value,
          status: c.status,
        }));

  const taskIds = new Set(tasks.map((t) => t.id));
  const claimMap = new Map(claims.map((c) => [c.id, c]));
  const openIds = new Set(
    claims.filter((c) => c.status !== "Confirmed").map((c) => c.id),
  );

  // Deduplicate inferred + caller-supplied edges safely.
  const edges: DependencyEdge[] = [];
  const seenEdge = new Set<string>();
  for (const e of [...inferDependencyEdges(claims, tasks), ...extraEdges]) {
    addEdge(edges, seenEdge, e);
  }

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

  // Per-task blocker summary (only unresolved blockers count!).
  const byTask: Record<string, TaskBlockers> = {};
  for (const t of tasks) {
    const direct = (incomingTasks.get(t.id) ?? []).filter((e) =>
      openIds.has(e.from),
    );
    const hardBlockers = [
      ...new Set(direct.filter((e) => e.hard).map((e) => e.from)),
    ].sort();
    const softBlockers = [
      ...new Set(direct.filter((e) => !e.hard).map((e) => e.from)),
    ].sort();
    const directBlockers = [
      ...new Set([...hardBlockers, ...softBlockers]),
    ].sort();
    byTask[t.id] = {
      taskId: t.id,
      claimId: t.claimId,
      directBlockers,
      hardBlockers,
      softBlockers,
      reason: hardBlockers.length
        ? `Blocked by unresolved decision${hardBlockers.length === 1 ? "" : "s"}: ${hardBlockers.join(", ")}.`
        : softBlockers.length
          ? `Has open preference decision${softBlockers.length === 1 ? "" : "s"}: ${softBlockers.join(", ")}.`
          : "No unresolved blockers.",
    };
  }

  return { edges, byDecision, byTask, cycles, boosts };
}
