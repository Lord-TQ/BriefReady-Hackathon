import type { Claim, Result, Category } from "./types";
import { anchored, localExtract } from "./extract";
export const tbc = "To be confirmed.";
const work = (c: Claim) =>
  c.category === "Deliverable" || c.category === "Feature";
export const tasks = (claims: Claim[]) =>
  claims.filter((c) => work(c) && c.status === "Confirmed");
const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}₹$€£]+/gu, " ");
function reconcile(claims: Claim[]) {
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
  const budgets = out.filter((c) => c.category === "Budget");
  if (
    budgets.some(
      (c) =>
        c.status === "Unclear" &&
        /pending|not approved|hasn['’]t approved|unapproved/i.test(c.value),
    ) &&
    !budgets.some((c) => /correction|now approved/i.test(c.value))
  ) {
    mark(
      budgets,
      "Budget approval is unresolved.",
      "What budget has been approved?",
    );
  }
  for (const cat of ["Timeline", "Budget"] as const) {
    const group = out.filter(
      (c) =>
        c.category === cat &&
        c.status === "Confirmed" &&
        !/deposit|advance|installment|milestone|first draft|prototype|phase|start date/i.test(
          c.value,
        ),
    );
    const distinct = new Set(
      group.map((c) => c.value.match(/\d+/g)?.join("") || c.value),
    );
    if (distinct.size < 2) continue;
    const last = group.at(-1)!;
    if (
      /correction|revised|replaces|updated|instead/i.test(
        last.evidence[0].quote,
      )
    ) {
      for (const old of group.slice(0, -1)) out.splice(out.indexOf(old), 1);
      last.evidence.push(
        ...group.slice(0, -1).flatMap((item) => item.evidence),
      );
    } else
      mark(
        group,
        "Conflicting values. No explicit replacement was identified.",
        cat === "Budget"
          ? "Which budget should we use?"
          : "Which delivery date should we use?",
      );
  }
  for (const c of out.filter(work)) {
    const words = norm(c.value)
      .split(" ")
      .filter(
        (w) =>
          w.length > 2 &&
          !/^(add|implement|the|build|include|create|and|please|with|for|chahiye)$/.test(
            w,
          ),
      );
    for (const e of out.filter((x) => x.category === "Exclusion")) {
      const payments = /payment|stripe|checkout|paypal|razorpay/i;
      const same =
        words.some((w) => norm(e.value).split(" ").includes(w)) ||
        (payments.test(c.value) && payments.test(e.value));
      if (
        same &&
        /actually|correction|instead/i.test(e.value) &&
        e.evidence[0].start > c.evidence[0].start
      ) {
        out.splice(out.indexOf(c), 1);
        break;
      }
      if (same)
        mark(
          [c, e],
          "The same work appears requested and excluded.",
          "Should “" + c.value + "” be in scope?",
        );
    }
  }
  return out;
}
export function analyse(
  source: string,
  extracted = localExtract(source),
  mode = "Local rules",
): Result {
  if (!source.trim() || source.length > 12000)
    throw Error("Enter between 1 and 12,000 characters.");
  const warnings = [...extracted.warnings];
  const claims = reconcile(
    extracted.claims.filter((c) => {
      const ok =
        c.evidence.length > 0 && c.evidence.every((s) => anchored(source, s));
      if (!ok)
        warnings.push("A claim with invalid source evidence was withheld.");
      return ok;
    }),
  );
  const has = (cat: Category) => claims.some((c) => c.category === cat);
  const web =
    /\b(site|website|web app|landing page|webpage|store|e-?commerce)\b/i.test(
      source,
    );
  const bug =
    /\b(bug|fix|repair|crash|error|fails?|broken|not working|instead of)\b/i.test(
      source,
    );
  const design = /logo|brochure|brand kit|poster|illustration|flyer/i.test(
    source,
  );
  const create = /build|create|develop|new |need a |design a /i.test(source);
  const existing =
    /existing|already|currently|our current/i.test(source) || bug;
  const adding = /\b(add|integrate|enable|implement)\b/i.test(source);
  const labels = [
    web
      ? "Web development"
      : design
        ? "Graphic design"
        : /mobile|android|ios/i.test(source)
          ? "Mobile app"
          : /api\b/i.test(source)
            ? "API"
            : /article|copywriting|blog/i.test(source)
              ? "Content"
              : "General project",
    existing ? "Existing project" : create ? "New project" : "State unknown",
  ];
  if (bug) labels.push("Fix");
  if (adding) labels.push("Feature addition");
  if (/redesign/i.test(source)) labels.push("Redesign");
  if (/slow|optimis|optimiz/i.test(source)) labels.push("Performance");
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
      /brand|shop|clothing|product|fashion|catalog|bakery|retail/i.test(
        source,
      ) &&
      !/checkout|purchase|buy online|payments?|online store|e-?commerce|sell online|showcase only|browse only/i.test(
        source,
      )
    )
      missing(
        "Scope",
        "Online sales",
        "Selling online changes both effort and the checkout workflow.",
        "Should visitors be able to buy online or only browse?",
        ["Catalogue", "Checkout", "Estimate", "Timeline"],
      );
    if (!/pages?\b|one[- ]page|single[- ]page|home,|about us/i.test(source))
      missing(
        "Scope",
        "Page list",
        "Page count affects layout and effort.",
        "Which pages should the website include?",
        ["Design", "Content", "Estimate"],
      );
    if (!/content|photos|copy|assets|text|branding/i.test(source))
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
    !/stripe|razorpay|paypal|gateway|provider/i.test(source)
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
    !/link (?:the )?accounts|account linking/i.test(source)
  )
    missing(
      "Scope",
      "Account linking",
      "Existing users may need account continuity.",
      "How should Google sign-in work for existing accounts?",
      ["Login", "Data", "Testing"],
    );
  if (design && !/png|svg|jpg|pdf|eps|format/i.test(source))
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
  const seen = new Set<string>();
  for (const [i, c] of claims.entries()) {
    c.id = "R" + String(i + 1).padStart(2, "0");
    if (c.status === "Confirmed") continue;
    c.question ||= "Could you clarify “" + c.value.slice(0, 100) + "”?";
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
  const questions = claims
    .filter((c) => c.status !== "Confirmed")
    .sort((a, b) => b.priority! - a.priority!)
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
    .slice(0, 5);
  return {
    source,
    claims,
    labels,
    questions,
    mode,
    warnings: [...new Set(warnings)],
  };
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
        body: confirmed.map((c) => c.value).join("\n") || tbc,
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
            (c.status === "Missing" ? c.value : c.category + " clarification") +
            " — " +
            tbc,
        ),
    ),
  ];
}
