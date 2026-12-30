import { understand } from "./understand/workItems";
import { assessInput, requestLimit } from "./understand/inputQuality";
import { meetingEvents } from "./understand/meeting";
import { clashes, directions } from "./style";
import type { Claim, Result, Category } from "./types";
import {
  anchored,
  localExtract,
  span,
  injection,
  negative,
  tentative,
} from "./extract";
import { excludes, item } from "./facts";
export const tbc = "To be confirmed.";
export const conflicting =
  "Conflicting values. No explicit replacement was identified.";
const work = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";
export const tasks = (claims: Claim[]) =>
  claims.filter((c) => work(c) && c.status === "Confirmed");
const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}₹$€£]+/gu, " ");
function milestone(c: Claim) {
  const text = c.value.toLowerCase();
  if (c.category !== "Timeline") return "";
  return (
    text.match(
      /\b(?:prototype|(?:first|initial) draft|beta|phase \d+|milestone \d+|start date)\b/,
    )?.[0] || "delivery"
  );
}

// Preserve explicitly listed but unmeasured quality goals even if a model
// overlooks an adjective. Never turn a recovered term into confirmed scope.
function qualityClaims(source: string, claims: Claim[]) {
  const output = [...claims];
  for (const sentence of source.matchAll(/[^.!?;\n]+/g)) {
    const text = sentence[0];
    const predicate = /\b(?:should|must|needs? to|has to) be\s+/i.exec(text);
    if (
      !predicate ||
      injection.test(text) ||
      negative.test(text) ||
      tentative.test(text)
    )
      continue;
    const start = predicate.index + predicate[0].length;
    const description = text.slice(start);
    if (
      !/^(?:(?:extremely |very )?(?:fast|scalable|secure|easy to use|user-friendly)(?:,\s*(?:and\s+)?|\s+and\s+|$))+$/.test(
        description.toLowerCase().trim(),
      )
    )
      continue;
    const offset = sentence.index! + start;
    const first = Array.from(source.slice(0, sentence.index)).length;
    const end = first + Array.from(text).length;
    for (let i = output.length - 1; i >= 0; i--) {
      const c = output[i];
      if (
        c.evidence.every((e) => e.start >= first && e.end <= end) &&
        c.evidence.some((e) =>
          /\b(fast|scalable|secure|easy to use|user-friendly)\b/i.test(e.quote),
        ) &&
        !work(c)
      )
        output.splice(i, 1);
    }
    for (const match of description.matchAll(
      /(?:extremely |very )?(fast|scalable|secure|easy to use|user-friendly)/gi,
    )) {
      const term = match[1].toLowerCase();
      const performance = term === "fast" || term === "scalable";
      const question =
        term === "secure"
          ? "Which security requirements and checks must the product meet?"
          : performance
            ? "What " +
              [
                /\bfast\b/i.test(description) ? "response time" : "",
                /\bscalable\b/i.test(description) ? "peak user load" : "",
              ]
                .filter(Boolean)
                .join(" and ") +
              " should we target?"
            : "Which user tasks should we test, and what counts as easy to complete?";
      output.push({
        id: "",
        status: "Unclear",
        category: performance
          ? "Performance"
          : term === "secure"
            ? "Constraint"
            : "Design",
        value: match[0],
        reason: "The requested quality has no measurable acceptance criterion.",
        question,
        evidence: [span(source, offset + match.index!, match[0])],
        affects: performance
          ? ["Architecture", "Testing"]
          : term === "secure"
            ? ["Security", "Testing"]
            : ["Usability", "Testing"],
      });
    }
  }
  return output;
}
const wanted = (c: Claim) => directions(c.value, true).wanted;
// Evidence uses code points. Read the sentence around it, and what it styles.
function sentence(source: string, c: Claim) {
  const points = Array.from(source);
  let from = c.evidence[0].start,
    to = c.evidence[0].end;
  while (from && !/[.!?;\n]/.test(points[from - 1])) from--;
  while (to < points.length && !/[.!?;\n]/.test(points[to])) to++;
  return { text: points.slice(from, to).join(""), at: from };
}
const applied = (source: string, c: Claim) => {
  const target = directions(sentence(source, c).text, true).hits.find((h) =>
    wanted(c).includes(h.word),
  )?.target;
  return target ?? "product";
};
function reconcile(claims: Claim[], source: string) {
  const out: Claim[] = [];
  for (const c of claims) {
    const prior = out.find(
      (p) =>
        p.category === c.category &&
        p.status === c.status &&
        norm(p.value) === norm(c.value),
    );
    if (prior) {
      prior.evidence.push(...c.evidence);
      continue;
    }
    out.push(c);
  }
  const mark = (items: Claim[], reason: string, question: string) =>
    items.forEach((c) => {
      c.status = "Unclear";
      c.reason = reason;
      c.question = question;
    });
  // One side can clash with several others. Give the whole group one id.
  const link = (sides: Claim[], id: string) => {
    const known = new Set(sides.flatMap((c) => c.conflict ?? []));
    const [shared = id] = known;
    for (const c of out)
      if (sides.includes(c) || (c.conflict && known.has(c.conflict)))
        c.conflict = shared;
  };
  const budgets = out.filter((c) => c.category === "Budget");
  if (
    budgets.some(
      (c) =>
        c.status === "Unclear" &&
        /pending|not approved|hasn['’]t approved|unapproved/i.test(c.value),
    ) &&
    !budgets.some((c) => /correction|now approved/i.test(c.evidence[0].quote))
  ) {
    mark(
      budgets,
      "Budget approval is unresolved.",
      "What budget has been approved?",
    );
  }
  for (const cat of ["Timeline", "Budget"] as const) {
    const candidates = out.filter(
      (c) =>
        c.category === cat &&
        c.status === "Confirmed" &&
        !/deposit|advance|installment/i.test(c.value),
    );
    for (const key of new Set(candidates.map(milestone))) {
      const group = candidates
        .filter((c) => milestone(c) === key)
        .sort((a, b) => a.evidence[0].start - b.evidence[0].start);
      const distinct = new Set(
        group.map((c) =>
          cat === "Timeline"
            ? c.value
                .toLowerCase()
                .match(
                  /\d+|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/g,
                )
                ?.join(" ") || c.value
            : c.value.match(/\d+/g)?.join("") || c.value,
        ),
      );
      if (distinct.size < 2) continue;
      const last = group.at(-1)!;
      if (
        /correction|revised|replaces|updated|instead|actually|sorry|scratch that|i mean/i.test(
          last.evidence[0].quote,
        )
      ) {
        for (const old of group.slice(0, -1)) out.splice(out.indexOf(old), 1);
        last.evidence.push(
          ...group.slice(0, -1).flatMap((item) => item.evidence),
        );
      } else {
        mark(
          group,
          conflicting,
          cat === "Budget"
            ? "Which budget should we use?"
            : "Which " + key + " date should we use?",
        );
        link(
          group,
          cat === "Budget" ? "budget" : "timeline:" + key.replace(/\s+/g, "-"),
        );
      }
    }
  }
  // "Modern" and "vintage" in one brief is an open choice unless corrected.
  const styles = out
    .filter((c) => c.category === "Design" && wanted(c).length)
    .sort((a, b) => a.evidence[0].start - b.evidence[0].start);
  for (const [i, later] of styles.entries())
    for (const earlier of styles.slice(0, i)) {
      if (
        !out.includes(earlier) ||
        !clashes(wanted(earlier), wanted(later)) ||
        applied(source, earlier) !== applied(source, later)
      )
        continue;
      if (
        /\b(?:actually|correction|instead|sorry|scratch that|i mean)\b/i.test(
          sentence(source, later).text,
        ) &&
        sentence(source, later).at > earlier.evidence[0].start
      ) {
        out.splice(out.indexOf(earlier), 1);
        later.evidence.push(...earlier.evidence);
      } else {
        mark(
          [earlier, later],
          "The brief names two different visual directions.",
          "Should the design be “" +
            wanted(earlier).join(" and ") +
            "” or “" +
            wanted(later).join(" and ") +
            "”, or a mix of both?",
        );
        link([earlier, later], "design:" + applied(source, later));
      }
    }
  for (const c of out.filter(work)) {
    for (const e of out.filter((x) => x.category === "Exclusion")) {
      const payments = /payment|stripe|checkout|paypal|razorpay/i;
      const same =
        excludes(e.value, c.value) ||
        (payments.test(c.value) && payments.test(e.value));
      if (
        same &&
        /actually|correction|instead|sorry|scratch that/i.test(
          e.evidence[0].quote,
        ) &&
        e.evidence[0].start > c.evidence[0].start
      ) {
        out.splice(out.indexOf(c), 1);
        break;
      }
      if (same) {
        mark(
          [c, e],
          "The same work appears requested and excluded.",
          "Should “" + c.value + "” be in scope?",
        );
        const terms = [...item(c.value).terms].sort().join("-");
        link([c, e], "scope:" + (terms || norm(c.value).trim()));
      }
    }
  }
  return out;
}
export function analyse(
  source: string,
  extracted?: ReturnType<typeof localExtract>,
  mode = "Local rules",
): Result {
  if (!source.trim() || source.length > requestLimit)
    throw Error("Enter between 1 and 24,000 characters.");
  extracted ??= localExtract(source);
  const warnings = [...extracted.warnings];
  const claims = reconcile(
    qualityClaims(source, extracted.claims).filter((c) => {
      const ok =
        c.evidence.length > 0 && c.evidence.every((s) => anchored(source, s));
      if (!ok)
        warnings.push("A claim with invalid source evidence was withheld.");
      return ok;
    }),
    source,
  );
  const has = (cat: Category) => claims.some((c) => c.category === cat);
  // Use normalized English claims as additional routing hints for multilingual
  // requests. Evidence offsets always refer to the unmodified client source.
  const routing =
    /[^\u0000-\u007f]/.test(source.replace(/[₹£€’“”]/g, "")) ||
    /\b(chahiye|mujhe|nahi|hai)\b/i.test(source)
      ? [
          source,
          ...claims
            .filter(
              (c) => c.status === "Confirmed" && c.category !== "Exclusion",
            )
            .map((c) => c.value),
        ].join("\n")
      : source;
  const web =
    /\b(site|website|web app|landing page|webpage|store|e-?commerce)\b/i.test(
      routing,
    );
  const bug =
    /\b(bug|fix|repair|crash|error|fails?|broken|not working|instead of)\b/i.test(
      routing,
    );
  const design = /logo|brochure|brand kit|poster|illustration|flyer/i.test(
    routing,
  );
  const create = /build|create|develop|new |need a |design a /i.test(routing);
  const existing =
    /existing|already|currently|our current/i.test(routing) || bug;
  const adding = /\b(add|integrate|enable|implement)\b/i.test(routing);
  const labels = [
    web
      ? "Web development"
      : design
        ? "Graphic design"
        : /mobile|android|ios/i.test(routing)
          ? "Mobile app"
          : /api\b/i.test(routing)
            ? "API"
            : /article|copywriting|blog/i.test(routing)
              ? "Content"
              : "General project",
    existing ? "Existing project" : create ? "New project" : "State unknown",
  ];
  if (bug) labels.push("Fix");
  if (adding) labels.push("Feature addition");
  if (/redesign/i.test(routing)) labels.push("Redesign");
  if (/slow|optimis|optimiz/i.test(routing)) labels.push("Performance");
  if (create && !existing) labels.push("Build");
  const missing = (
    category: Category,
    value: string,
    reason: string,
    question: string,
    affects: string[],
  ) => {
    claims.push({
      id: "",
      category,
      value,
      status: "Missing",
      evidence: [],
      reason,
      question,
      affects,
    });
  };
  if (
    !claims.some(work) &&
    !claims.some((c) => c.category === "Scope" && c.status === "Unclear")
  )
    missing(
      "Scope",
      "Requested outcome",
      "The work cannot be estimated without a concrete outcome.",
      "What would you like delivered or changed?",
      ["Estimate", "Work plan", "Acceptance", "Timeline"],
    );
  if (bug) {
    if (!/steps|when |click|after |open |tap |press /i.test(source))
      missing(
        "Scope",
        "Reproduction steps",
        "The issue needs to be reproducible.",
        "What steps trigger the issue?",
        ["Diagnosis", "Estimate", "Testing"],
      );
    if (
      !/expected|instead of|should (?:show|open|display|redirect|load)|supposed/i.test(
        source,
      )
    )
      missing(
        "Acceptance",
        "Expected behaviour",
        "A fix needs a clear success condition.",
        "What should happen instead?",
        ["Diagnosis", "Fix", "Testing"],
      );
    if (!/safari|chrome|firefox|ios|android|edge\b|windows|macos/i.test(source))
      missing(
        "Constraint",
        "Affected environment",
        "The cause may depend on the environment.",
        "Which browser or device is affected?",
        ["Diagnosis", "Testing"],
      );
  }
  if (web && !bug && !adding && (!existing || create)) {
    if (
      !claims.some(
        (c) =>
          c.category === "Exclusion" &&
          /payment|checkout|sales|purchase/i.test(c.value),
      ) &&
      /brand|shop|clothing|product|fashion|catalog|bakery|retail|\bsell(?:s|ing)?\b/i.test(
        routing,
      ) &&
      !/checkout|purchase|buy online|payments?|online store|e-?commerce|sell online|showcase only|browse only/i.test(
        routing,
      )
    )
      missing(
        "Scope",
        "Online sales",
        "Selling online changes both effort and the checkout workflow.",
        "Should visitors be able to buy online or only browse?",
        ["Catalogue", "Checkout", "Estimate", "Timeline"],
      );
    // "Build a modern website" never says what the site is for.
    if (
      claims.filter(
        (c) =>
          ["Deliverable", "Feature", "Scope"].includes(c.category) &&
          c.evidence.length,
      ).length < 2
    )
      missing(
        "Scope",
        "Site features",
        "The required functions decide most of the build effort.",
        "What should visitors be able to do on the site?",
        ["Features", "Design", "Testing", "Estimate"],
      );
    if (!/pages?\b|one[- ]page|single[- ]page|home,|about us/i.test(routing))
      missing(
        "Scope",
        "Page list",
        "Page count affects layout and effort.",
        "Which pages should the website include?",
        ["Design", "Content", "Estimate"],
      );
    if (!/content|photos|copy|assets|text|branding/i.test(routing))
      missing(
        "Responsibility",
        "Content owner",
        "Missing content can delay launch.",
        "Who will provide the website copy and brand assets?",
        ["Content", "Launch"],
      );
  }
  if (
    tasks(claims).some((c) =>
      /payments?|checkout|online store|e-?commerce/i.test(c.value),
    ) &&
    !/stripe|razorpay|paypal|paytm|phonepe|cashfree|payu\b|ccavenue|adyen|braintree|\bsquare\b|provider/i.test(
      routing,
    )
  )
    missing(
      "Constraint",
      "Payment provider",
      "Provider choice changes integration work.",
      "Which payment provider should we integrate?",
      ["Integration", "Testing", "Cost"],
    );
  if (
    tasks(claims).some((c) => /google login|google sign/i.test(c.value)) &&
    !/link (?:the )?accounts|account linking/i.test(routing)
  )
    missing(
      "Scope",
      "Account linking",
      "Existing users may need account continuity.",
      "How should Google sign-in work for existing accounts?",
      ["Login", "Data", "Testing"],
    );
  if (design && !/png|svg|jpg|pdf|eps|format/i.test(routing))
    missing(
      "Deliverable",
      "File formats",
      "Handoff depends on the intended use.",
      "Which file formats do you need?",
      ["Handoff", "Design"],
    );
  if (!has("Timeline"))
    missing(
      "Timeline",
      "Delivery date",
      "The schedule needs a target.",
      "What is your target delivery date?",
      ["Schedule", "Staffing"],
    );
  if (!has("Budget"))
    missing(
      "Budget",
      "Budget",
      "The available budget affects feasible scope.",
      "What budget range is approved?",
      ["Estimate", "Scope"],
    );
  if (!has("Acceptance") && !bug)
    missing(
      "Acceptance",
      "Acceptance criteria",
      "Completion needs a shared definition.",
      "How will you decide the work is complete?",
      ["Review"],
    );
  for (const [i, c] of claims.entries()) {
    c.id = "R" + String(i + 1).padStart(2, "0");
    if (c.status === "Confirmed") continue;
    c.question ||= "Could you clarify “" + c.value.slice(0, 100) + "”?";
    if (work(c) && c.status === "Unclear")
      c.affects ||= ["Scope", "Estimate", "Timeline"];
    c.affects ||=
      c.category === "Timeline"
        ? ["Schedule", "Staffing"]
        : c.category === "Budget"
          ? ["Estimate", "Scope"]
          : c.category === "Design"
            ? ["Design", "Approval"]
            : ["Scope", "Review"];
    c.priority =
      c.affects.length * 10 +
      (c.status === "Unclear" ? 6 : 0) +
      (/conflict|excluded/i.test(c.reason) ? 50 : 0) +
      (/asap|urgent/i.test(c.value) ? 10 : 0);
  }
  const questions = prioritise(claims);
  const inputQuality = assessInput(source);
  if (
    !claims.some(work) &&
    claims.some(
      (claim) => claim.category === "Scope" && claim.status !== "Confirmed",
    )
  )
    inputQuality.push({
      code: "vague-request",
      kind: "interpretation",
      message:
        "The request needs a concrete deliverable or a change with a visible outcome.",
    });
  for (const issue of inputQuality) {
    if (
      issue.code !== "instruction-like-input" ||
      !warnings.some((message) => /instruction-like/i.test(message))
    )
      warnings.push(issue.message);
  }
  return {
    source,
    inputQuality,
    meetingEvents: meetingEvents(source),
    claims,
    labels,
    ...understand(source, claims),
    questions,
    mode,
    warnings: [...new Set(warnings)],
  };
}
// Conflicts still open, with every side of each. A settled or removed side
// closes its conflict.
export function conflictGroups(claims: Claim[]) {
  const groups = new Map<string, Claim[]>();
  for (const c of claims)
    if (c.conflict && c.status !== "Confirmed")
      groups.set(c.conflict, [...(groups.get(c.conflict) ?? []), c]);
  return [...groups]
    .filter(([, sides]) => sides.length > 1)
    .map(([id, sides]) => ({ id, sides }));
}
export function prioritise(claims: Claim[], limit = 5) {
  const seen = new Set<string>();
  return claims
    .filter((c) => c.status !== "Confirmed")
    .sort((a, b) => (b.priority ?? 26) - (a.priority ?? 26))
    .filter((c) => {
      const key = ["Timeline", "Design", "Budget", "Performance"].includes(
        c.category,
      )
        ? c.category
        : norm(c.question!);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}
export function sections(claims: Claim[]) {
  const sections: Record<string, Category[]> = {
    "Scope of work": ["Deliverable", "Feature"],
    "Existing context": ["Context"],
    "Constraints & exclusions": ["Constraint", "Exclusion"],
    Budget: ["Budget"],
    Timeline: ["Timeline"],
    Responsibilities: ["Responsibility"],
    "Acceptance criteria": ["Acceptance"],
    "Design & performance": ["Design", "Performance"],
    "Other scope": ["Scope"],
  };
  return Object.entries(sections)
    .map(([title, cats]) => {
      const list = claims.filter((c) => cats.includes(c.category));
      const confirmed = list.filter((c) => c.status === "Confirmed");
      return {
        title,
        body:
          confirmed
            .map((c) =>
              c.category === "Exclusion" &&
              !/^(?:no\b|do not\b|exclude|without\b|not\b|never\b)/i.test(
                c.value,
              )
                ? "Excluded: " + c.value
                : c.value,
            )
            .join("\n") || tbc,
        ids: confirmed.map((c) => c.id),
      };
    })
    .filter(
      (s) =>
        s.ids.length || !["Existing context", "Other scope"].includes(s.title),
    );
}
export function unresolved(claims: Claim[]) {
  return [
    ...new Set(
      claims
        .filter((c) => c.status !== "Confirmed")
        .map(
          (c) =>
            (c.status === "Missing" ? c.value : c.category + " · " + c.value) +
            " — " +
            tbc,
        ),
    ),
  ];
}
