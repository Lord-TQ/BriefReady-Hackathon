import { recommend } from "./src/generate/recommendations";
import {
  understandingChecks,
  respondToUnderstanding,
  type UnderstandingCheck,
} from "./src/generate/understanding";
import type express from "express";
import { z } from "zod";
import {
  claim,
  grounded,
  invalid,
  openCount,
  quotes,
  spans,
  whole,
  type ProjectState,
} from "./projectState";
import type { Decision, Entry, Kind, Store } from "./store";
import { quizLanguage } from "./src/quizLanguage";
import { asks, type Ask } from "./src/answers";
import { sections, unresolved } from "./src/pipeline";
import type { Claim } from "./src/types";
import { requestLimit } from "./src/understand/inputQuality";
import { enforce, enforcer } from "./src/verify/eligibility";
import { byGemini, verifyClaims } from "./src/verify/qualityGate";

const title = z.string().trim().min(1).max(300);
const note = z.string().trim().max(5000).default("");
const submission = z.discriminatedUnion("kind", [
  // The scope as saved at this version, or with a reviewed Scope Replay draft.
  z.strictObject({
    kind: z.literal("scope"),
    title,
    note,
    version: whole,
    followup: z
      .strictObject({
        source: z.string().min(1).max(24000),
        claims: z.array(claim).max(2000),
      })
      .optional(),
  }),
  // Something the client has not said, with the words that prompted it.
  z.strictObject({
    kind: z.literal("assumption"),
    title,
    note,
    recommendation: z.string().trim().max(2000).default(""),
    option: z
      .strictObject({
        id: z.string().max(220),
        index: z.number().int().nonnegative(),
        version: whole,
      })
      .optional(),
    evidence: spans.max(20).default([]),
  }),
  z.strictObject({
    kind: z.literal("delivery"),
    title,
    note,
    url: z
      .url({ protocol: /^https?$/ })
      .max(2000)
      .optional(),
  }),
  // The open questions saved at this version, or the ones named in ids.
  z.strictObject({
    kind: z.literal("questions"),
    title: title.default("Questions about your project"),
    note,
    version: whole,
    ids: z.array(z.string().max(200)).min(1).max(5).optional(),
    understanding: z.literal(true).optional(),
  }),
  // What a client wants, kept exactly as typed.
  z.strictObject({
    kind: z.literal("request"),
    sketches: z
      .array(
        z.strictObject({
          number: whole.positive(),
          width: whole.positive().max(32768),
          height: whole.positive().max(32768),
          points: z
            .array(
              z.strictObject({
                x: z.number().min(0).max(100),
                y: z.number().min(0).max(100),
              }),
            )
            .min(2)
            .max(512),
        }),
      )
      .min(1)
      .max(64)
      .optional(),
    title: title.optional(),
    topic: z
      .enum(["request", "change", "feedback", "bug", "maintenance", "feature"])
      .default("request"),
    text: z
      .string()
      .max(requestLimit)
      .refine((text) => text.trim(), { message: "Write a request first." }),
  }),
]);
const decision = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.enum(["approved", "rejected", "withdrawn"]),
    comment: z.string().trim().max(5000).default(""),
    // Replies to single findings, by id.
    notes: z.record(z.string().max(200), z.string().max(2000)).default({}),
  }),
  z.strictObject({
    status: z.literal("answered"),
    // By question id. Unanswered questions stay open.
    answers: z.record(z.string().max(200), z.string().max(5000)),
  }),
  z.strictObject({ status: z.literal("handled") }),
  // Takes an approval back. The original reply and its time stay.
  z.strictObject({
    status: z.literal("revoked"),
    comment: z.string().trim().max(5000).default(""),
  }),
]);
const kinds = z.enum([
  "scope",
  "assumption",
  "delivery",
  "questions",
  "request",
]);

// Who may move each kind of record on, and from which status.
type Move = { by: "client" | "developer"; from: Entry["status"] };
const byClient: Move = { by: "client", from: "pending" };
const byDeveloper: Move = { by: "developer", from: "pending" };
const review = {
  approved: byClient,
  rejected: byClient,
  withdrawn: byDeveloper,
  revoked: { by: "client", from: "approved" } as Move,
};
const moves: Record<Kind, Partial<Record<Decision, Move>>> = {
  scope: review,
  assumption: review,
  delivery: review,
  questions: {
    answered: byClient,
    withdrawn: byDeveloper,
    handled: { by: "developer", from: "answered" },
  },
  request: { withdrawn: byClient, handled: byDeveloper },
};
const titles = {
  request: "Client request",
  change: "Modification request",
  feedback: "Feedback",
  bug: "Bug report",
  maintenance: "Maintenance request",
  feature: "New feature",
};
// Unread requests one project can hold.
const waiting = 20;

// The findings as they stand now. A flagged finding stays open, and so does one
// that its quote does not support, whatever status the browser saved.
export const current = ({ result, flagged }: ProjectState) =>
  enforce(
    result!.source,
    result!.claims.map((c) =>
      flagged.includes(c.id)
        ? {
            ...c,
            status: "Unclear",
            reason: "Flagged for client confirmation.",
            question: "Can you confirm “" + c.value + "”?",
            localizedQuestion: undefined,
          }
        : c,
    ) as Claim[],
    { reviewed: byGemini(result!.mode) },
  );
const words = (claims: Claim[]) =>
  claims.flatMap((c) => c.evidence.map((e) => e.quote)).join("\n");
// A Scope Replay draft. Findings marked F quote the follow-up, and may build on
// the findings they replace: "vintage website" needs both messages.
function revised(
  state: ProjectState,
  followup: { source: string; claims: Claim[] },
) {
  const reviewed = byGemini(state.result!.mode);
  const before = new Map(state.result!.claims.map((c) => [c.id, c as Claim]));
  const isNew = (c: Claim) => c.id.startsWith("F");
  const added = words(followup.claims.filter(isNew));
  const ids = new Set(followup.claims.map((c) => c.id));
  const replaced = words([...before.values()].filter((c) => !ids.has(c.id)));
  const checkNew = enforcer(followup.source, {
    reviewed,
    context: () => replaced,
  });
  const checkKept = enforcer(state.result!.source, {
    reviewed,
    context: (c) => (before.get(c.id)?.value === c.value ? undefined : added),
  });
  return followup.claims.map((c) => (isNew(c) ? checkNew(c) : checkKept(c)));
}
// Undefined when a named question is not open in this analysis.
function questions(state: ProjectState, ids?: string[]) {
  const { clean } = quizLanguage(
    state.source,
    typeof state.result?.language === "string"
      ? state.result.language
      : undefined,
  );
  const open = asks(
    current(state)
      .filter((c) => c.status !== "Confirmed")
      .map(clean),
  ).filter((ask) => ask.question.trim());
  const wanted =
    ids ??
    [...state.result!.questions.map((c) => c.id), ...state.flagged].filter(
      (id) => open.some((ask) => ask.id === id),
    );
  const list = [...new Set(wanted)]
    .slice(0, 5)
    .flatMap((id) => open.find((ask) => ask.id === id) ?? []);
  return ids && list.length < new Set(ids).size ? undefined : list;
}
// Freeze what the client will read, so later edits cannot change what was
// approved.
function scope(
  state: ProjectState,
  followup?: { source: string; claims: z.infer<typeof claim>[] },
) {
  const { source, result, edits } = state;
  const claims = followup
    ? revised(state, followup as { source: string; claims: Claim[] })
    : current(state);
  return {
    request: source,
    // Findings quote this text: the request, then any client answers.
    source: result!.source,
    ...(followup && { followup: followup.source }),
    claims,
    brief: sections(claims),
    unresolved: unresolved(claims),
    // The developer's own wording, kept apart from sourced findings.
    edits: followup ? {} : edits,
  };
}

function guidance(state: ProjectState) {
  const claims = current(state);
  const source = state.result!.source;
  const verified = verifyClaims(source, claims, [], {
    reviewed: byGemini(state.result!.mode),
  });
  return {
    claims,
    checks: understandingChecks(source, claims, verified),
    ...recommend(claims, verified),
  };
}
const response = z.strictObject({
  outcome: z.enum([
    "correct",
    "correct_with_changes",
    "incorrect",
    "undecided",
  ]),
  correction: z.string().max(2000).optional(),
});
export function recordRoutes(router: express.Router, store: Store) {
  const none = { error: "Record not found." };
  router.get("/:id/guidance", (req, res) => {
    if (res.locals.role === "client")
      return res
        .status(403)
        .json({ error: "Only the project team can view technical guidance." });
    const project = store.get(res.locals.workspace, req.params.id)!;
    const state = project.state && (JSON.parse(project.state) as ProjectState);
    if (!state || openCount(state) === null)
      return res
        .status(409)
        .json({ error: "Analyse and save the current request first." });
    const { checks, recommendations, assumptions } = guidance(state);
    res.json({
      version: project.version,
      sourceRevision: state.sourceRevision,
      recommendations,
      assumptions,
      checks: checks.map(({ basis, history, ...check }) => check),
    });
  });
  router.get("/:id/records", (req, res) => {
    const kind = kinds.optional().safeParse(req.query.kind);
    if (!kind.success) return invalid(res, kind.error);
    const list = store.records(req.params.id);
    res.json(kind.data ? list.filter((r) => r.kind === kind.data) : list);
  });
  router.get("/:id/records/:number", (req, res) => {
    const record = store.record(req.params.id, Number(req.params.number));
    if (!record) return res.status(404).json(none);
    res.json(record);
  });
  router.post("/:id/records", (req, res) => {
    // Clients send requests. Developers send everything else.
    if ((res.locals.role === "client") !== (req.body?.kind === "request"))
      return res.status(403).json({
        error: "Your access to this project does not allow that.",
      });
    const parsed = submission.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const { id } = req.params;
    const { kind, ...rest } = parsed.data;
    const { title = "topic" in rest ? titles[rest.topic] : "", ...content } =
      rest;
    const submit = (content: object) =>
      res
        .status(201)
        .json(
          store.submit(
            id,
            { kind, title, content: JSON.stringify(content) },
            res.locals.role,
            store.member(res.locals.workspace, id),
          ),
        );
    if (kind === "request") {
      const unread = store
        .records(id)
        .filter((r) => r.kind === "request" && r.status === "pending");
      if (unread.length >= waiting)
        return res.status(409).json({
          error:
            "The developer has not handled your earlier requests yet. Try again later.",
        });
      return submit(content);
    }
    const saved = store.get(res.locals.workspace, id)!;
    const state = saved.state && (JSON.parse(saved.state) as ProjectState);
    if (kind === "assumption" && "option" in content && content.option) {
      const option = content.option;
      if (
        !state ||
        openCount(state) === null ||
        option.version !== saved.version
      )
        return res
          .status(409)
          .json({ error: "Refresh guidance from the current saved analysis." });
      const advice = guidance(state);
      const suggestion = advice.recommendations.find((r) => r.id === option.id);
      const selected = suggestion?.alternatives[option.index];
      const assumption = advice.assumptions.find(
        (a) => a.recommendationId === suggestion?.id,
      );
      if (!suggestion || !selected || !assumption)
        return res
          .status(400)
          .json({ error: "Choose an option from current guidance." });
      return submit({
        note: assumption.statement + "\n" + suggestion.requiredDecision,
        recommendation: [
          selected.solution,
          selected.benefit,
          selected.limitation,
        ].join(" · "),
        evidence: suggestion.evidence.map((e) => e.span),
        sourceRevision: state.sourceRevision,
        version: saved.version,
        guidance: true,
      });
    }
    if ("evidence" in content && content.evidence.length) {
      const source = state ? (state.result?.source ?? state.source) : "";
      if (!content.evidence.every(quotes(source)))
        return res.status(400).json({
          error: "The quote does not match the saved request.",
          field: "evidence",
        });
    }
    if (!("version" in content)) return submit(content);
    // Scopes and questions come from the saved analysis at this version.
    const { note, version } = content;
    if (version !== saved.version)
      return res.status(409).json({
        error:
          "This project was changed in another tab. Reload it before sharing.",
        version: saved.version,
      });
    if (!state || openCount(state) === null)
      return res.status(409).json({
        error: "Analyse and save the current request before sharing it.",
      });
    if (kind === "questions") {
      const { ids, understanding } = content as {
        ids?: string[];
        understanding?: true;
      };
      if (understanding) {
        const { checks } = guidance(state);
        const selected = ids
          ? checks.filter((c) => ids.includes(c.id))
          : checks.slice(0, 5);
        if (!selected.length || (ids && selected.length !== new Set(ids).size))
          return res
            .status(400)
            .json({ error: "Choose current understanding checks." });
        return submit({
          note: "Confirm what this request means. Your response is feedback.",
          version,
          sourceRevision: state.sourceRevision,
          understanding: selected,
          questions: selected.map((c) => ({
            id: c.id,
            category: c.category,
            question: c.statement,
            affects: [],
          })),
        });
      }
      const list = questions(state, ids);
      if (!list)
        return res.status(400).json({
          error: "Choose questions that are still open.",
          field: "ids",
        });
      if (!list.length)
        return res
          .status(409)
          .json({ error: "There are no open questions to send." });
      return submit({ note, version, questions: list });
    }
    const { followup } = content as {
      followup?: Parameters<typeof scope>[1];
    };
    // Scope Replay marks findings from the follow-up with an F.
    if (
      followup &&
      !grounded(followup.claims, (id) =>
        id.startsWith("F") ? followup.source : state.result!.source,
      )
    )
      return res.status(400).json({
        error: "A finding does not match its source text.",
        field: "followup.claims",
      });
    submit({
      note,
      // Two different counters: saves of the project, and analyses of its text.
      version,
      sourceRevision: state.sourceRevision,
      ...scope(state, followup),
    });
  });
  router.patch("/:id/records/:number", (req, res) => {
    const parsed = decision.safeParse(req.body);
    if (!parsed.success) return invalid(res, parsed.error);
    const { status, ...reply } = parsed.data;
    const { id } = req.params;
    const { role, workspace } = res.locals;
    const number = Number(req.params.number);
    const record = store.record(id, number);
    if (!record) return res.status(404).json(none);
    const move = moves[record.kind][status];
    if (!move)
      return res.status(400).json({
        error: "This kind of record cannot be marked as " + status + ".",
        field: "status",
      });
    if ((role === "client") !== (move.by === "client"))
      return res.status(403).json({
        error: "Only the " + move.by + " can do that.",
      });
    // With several clients, each takes back only their own words.
    if (
      record.kind === "request" &&
      status === "withdrawn" &&
      record.sentBy !== store.member(workspace, id)
    )
      return res.status(403).json({
        error: "Only the person who sent this can withdraw it.",
      });
    if (
      record.content.guidance &&
      ["approved", "rejected"].includes(status) &&
      store.get(workspace, id)?.version !== record.content.version
    )
      return res
        .status(409)
        .json({
          error:
            "This technical proposal was based on an earlier project version. Ask the developer for a fresh proposal.",
        });
    if ("answers" in reply) {
      const asked: Ask[] = record.content.questions;
      const given = Object.entries(reply.answers).filter(([, a]) => a.trim());
      if (
        !given.length ||
        !given.every(([id]) => asked.some((ask) => ask.id === id))
      )
        return res.status(400).json({
          error: "Answer at least one of these questions.",
          field: "answers",
        });
      if (record.content.understanding) {
        // Draft state stays on the server during response validation.
        const currentProject = store.get(workspace, id);
        const state =
          currentProject?.state &&
          (JSON.parse(currentProject.state) as ProjectState);
        if (
          !state ||
          openCount(state) === null ||
          state.sourceRevision !== record.content.sourceRevision
        )
          return res
            .status(409)
            .json({
              error:
                "The source changed. Ask the developer to share current checks.",
            });
        const checks = record.content.understanding as UnderstandingCheck[];
        const claims = current(state);
        try {
          for (const [check, value] of given)
            respondToUnderstanding(
              checks,
              check,
              response.parse(JSON.parse(value)),
              claims,
            );
        } catch {
          return res
            .status(400)
            .json({
              error:
                "The response or interpretation is out of date. Ask for current checks or review your answer.",
            });
        }
      }
      reply.answers = Object.fromEntries(given);
    }
    const decided = store.decide(
      id,
      number,
      move.from,
      status,
      status === "handled"
        ? undefined
        : JSON.stringify(
            status === "revoked"
              ? {
                  ...record.reply,
                  revoked: { ...reply, at: new Date().toISOString() },
                }
              : reply,
          ),
      workspace,
    );
    if (decided) return res.json(decided);
    const now = store.record(id, number);
    if (!now) return res.status(404).json(none);
    res.status(409).json({
      error:
        now.status === "pending"
          ? "The client has not answered this yet."
          : "This was already " + now.status + ". Reload to see it.",
      status: now.status,
    });
  });
}
