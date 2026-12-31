import { readFileSync } from "node:fs";
import { anchored, unparsed } from "../../src/extract";
import type { Claim, Result } from "../../src/types";

// Labels in an external prompt/completion CSV are model-written. Many add
// details the request never mentions. Only labels that can be traced to the
// request's own words are scored here, so every rate is an estimate and
// invented requirements never count against the parser.
export type Row = { id: number; text: string; labels: Record<string, unknown> };
export type Target = {
  from: number;
  to: number;
  words: string[];
  label: string;
};
export type Targets = {
  evidence: Target[];
  requirements: Target[];
  exclusions: Target[];
  ambiguities: Target[];
  // Every labelled word, for judging whether confirmed work was expected.
  known: Set<string>[];
};

export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [],
    cell = "",
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(cell), (cell = ""));
    else if (c === "\n") {
      row.push(cell.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows;
}

// A stable split: the same request always lands on the same side.
export const isHoldout = (text: string) => {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0) % 10 < 3;
};

export function loadRows(path: string) {
  const [header, ...body] = parseCsv(readFileSync(path, "utf8"));
  const prompt = header.indexOf("enhanced_prompt"),
    completion = header.indexOf("enhanced_completion");
  if (prompt < 0 || completion < 0)
    throw Error("Expected enhanced_prompt and enhanced_completion columns.");
  const rows: Row[] = [];
  let unusable = 0;
  for (const [id, cells] of body.entries()) {
    try {
      const labels = JSON.parse(cells[completion]);
      const text = cells[prompt];
      if (
        !text?.trim() ||
        text.length > 24_000 ||
        !Array.isArray(labels.requirements)
      )
        throw Error();
      rows.push({ id, text, labels });
    } catch {
      unusable++;
    }
  }
  return { rows, unusable };
}

const stop = new Set(
  "a an and any are as at be been but by can could do does for from has have if in into is it its may must no not of on or our shall should so such system that the their them then there these they this those to up use used using via was we were when which while will with without would you your all only also each per than ensure implement support provide include create develop build allow enable new user users project".split(
    " ",
  ),
);
const stem = (w: string) =>
  w.length > 4 ? w.replace(/(?:ations?|ings?|ed|es|s|e)$/, "") : w;
type Token = { word: string; from: number; to: number };
export const tokens = (text: string): Token[] =>
  [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)].map((m) => ({
    word: m[0].toLowerCase(),
    from: m.index!,
    to: m.index! + m[0].length,
  }));
export const content = (text: string) => [
  ...new Set(
    tokens(text)
      .map((t) => t.word)
      .filter((w) => !stop.has(w))
      .map(stem),
  ),
];
const strings = (value: unknown): string[] =>
  typeof value === "string"
    ? [value]
    : Array.isArray(value)
      ? value.flatMap(strings)
      : value && typeof value === "object"
        ? Object.values(value).flatMap(strings)
        : [];
const quotes = (text: string) =>
  [
    ...text.matchAll(/(?<![\p{L}\p{N}])['"‘“](.+?)['"’”](?![\p{L}\p{N}])/gu),
  ].map((m) => m[1]);
const negated =
  /\b(?:no|not|never|without|cannot|can't|don't|won't|exclude[sd]?|avoid|skip|out of scope|cut|drop|remove)\b/i;

export function targets({ text, labels }: Row): Targets {
  const words = tokens(text);
  const locate = (phrase: string) => {
    const wanted = tokens(phrase).map((t) => t.word);
    for (let i = 0; wanted.length && i + wanted.length <= words.length; i++)
      if (wanted.every((w, n) => words[i + n].word === w))
        return { from: words[i].from, to: words[i + wanted.length - 1].to };
  };
  const clauses = [...text.matchAll(/(?:[^.!?;\n।]|\.(?=\p{L}|\p{N}))+/gu)].map(
    (m) => ({
      from: m.index!,
      to: m.index! + m[0].length,
      text: m[0],
      words: new Set(content(m[0])),
    }),
  );
  const trace = (label: string, share: number) => {
    const wanted = content(label);
    if (wanted.length < 3) return;
    let best: (typeof clauses)[number] | undefined,
      score = 0;
    for (const clause of clauses) {
      const hits =
        wanted.filter((w) => clause.words.has(w)).length / wanted.length;
      if (hits > score) [best, score] = [clause, hits];
    }
    if (!best || score < share) return;
    if (wanted.some((w) => /\d/.test(w) && !best!.words.has(w))) return;
    return { ...best, wanted: wanted.filter((w) => best!.words.has(w)) };
  };
  const evidence: Target[] = [];
  for (const label of strings(labels.source_evidence))
    for (const phrase of [
      ...quotes(label),
      label.replace(/^[^:]{1,40}:\s*/, ""),
      label,
    ]) {
      if (tokens(phrase).length < 3) continue;
      const at = locate(phrase);
      if (!at) continue;
      if (!evidence.some((e) => e.from < at.to && at.from < e.to))
        evidence.push({ ...at, words: content(phrase), label });
    }
  const collect = (
    fields: string[],
    share: number,
    keep = (_: string) => true,
  ) => {
    const found: Target[] = [];
    for (const label of fields.flatMap((f) => strings(labels[f]))) {
      const at = trace(label, share);
      if (at && keep(at.text))
        found.push({ from: at.from, to: at.to, words: at.wanted, label });
    }
    return found;
  };
  const ambiguities: Target[] = [];
  for (const label of strings(labels.ambiguities))
    for (const phrase of quotes(label)) {
      const at = tokens(phrase).length <= 4 ? locate(phrase) : undefined;
      if (at && !ambiguities.some((a) => a.from === at.from))
        ambiguities.push({ ...at, words: content(phrase), label });
    }
  return {
    evidence,
    requirements: collect(
      ["requirements", "atomic_work_items"],
      0.75,
      (t) => !negated.test(t),
    ),
    exclusions: collect(["negative_requirements"], 0.75, (t) =>
      negated.test(t),
    ),
    ambiguities,
    known: [
      "requirements",
      "atomic_work_items",
      "deliverables",
      "constraints",
      "developer_checklist",
      "project_brief",
      "scope_changes",
    ]
      .flatMap((f) => strings(labels[f]))
      .map((s) => new Set(content(s))),
  };
}

export type Count = [number, number];
export type DatasetScore = Record<
  | "evidenceRead"
  | "requirementsConfirmed"
  | "exclusionsKept"
  | "ambiguitiesFlagged"
  | "confirmedWorkExpected"
  | "quotesExact",
  Count
>;
export type Misses = {
  kind: string;
  id: number;
  label: string;
  quote: string;
}[];

export function scoreRow(
  row: Row,
  result: Result,
  misses?: Misses,
): DatasetScore {
  const wanted = targets(row);
  // Evidence uses code points. The labels were located with UTF-16 indices.
  const units: number[] = [0];
  for (const point of row.text) units.push(units.at(-1)! + point.length);
  const found = result.claims
    .filter((c) => c.status !== "Missing")
    .map((claim) => ({
      claim,
      spans: claim.evidence.map((e) => [units[e.start], units[e.end]]),
    }));
  const covers = (f: (typeof found)[number], t: Target, share = 0.5) =>
    f.spans.reduce(
      (n, [a, b]) => n + Math.max(0, Math.min(b, t.to) - Math.max(a, t.from)),
      0,
    ) >=
    share * (t.to - t.from);
  const touches = (f: (typeof found)[number], t: Target) =>
    f.spans.some(([a, b]) => a < t.to && t.from < b);
  const says = (claims: Claim[], t: Target) => {
    const said = new Set(claims.flatMap((c) => content(c.value)));
    return t.words.filter((w) => said.has(w)).length >= 0.7 * t.words.length;
  };
  const rate = (
    kind: string,
    list: Target[],
    hit: (t: Target) => boolean,
  ): Count => {
    let n = 0;
    for (const t of list)
      if (hit(t)) n++;
      else
        misses?.push({
          kind,
          id: row.id,
          label: t.label,
          quote: row.text.slice(t.from, t.to),
        });
    return [n, list.length];
  };
  const work = result.claims.filter(
    (c) =>
      c.status === "Confirmed" &&
      (c.category === "Deliverable" || c.category === "Feature"),
  );
  const expected = work.filter((c) => {
    const said = content(c.value);
    const ok =
      said.length > 0 &&
      wanted.known.some(
        (k) => said.filter((w) => k.has(w)).length >= 0.6 * said.length,
      );
    if (!ok)
      misses?.push({
        kind: "confirmedWorkExpected",
        id: row.id,
        label: c.value,
        quote: c.evidence[0].quote,
      });
    return ok;
  });
  const all = result.claims.flatMap((c) => c.evidence);
  return {
    evidenceRead: rate("evidenceRead", wanted.evidence, (t) => {
      const near = found.filter(
        (f) => f.claim.reason !== unparsed && touches(f, t),
      );
      return (
        near.some((f) => covers(f, t)) ||
        says(
          near.map((f) => f.claim),
          t,
        )
      );
    }),
    requirementsConfirmed: rate(
      "requirementsConfirmed",
      wanted.requirements,
      (t) =>
        says(
          found
            .filter(
              (f) =>
                f.claim.status === "Confirmed" &&
                f.claim.category !== "Exclusion" &&
                touches(f, t),
            )
            .map((f) => f.claim),
          t,
        ),
    ),
    exclusionsKept: rate("exclusionsKept", wanted.exclusions, (t) =>
      says(
        found
          .filter(
            (f) =>
              ["Exclusion", "Constraint"].includes(f.claim.category) &&
              touches(f, t),
          )
          .map((f) => f.claim),
        t,
      ),
    ),
    ambiguitiesFlagged: rate("ambiguitiesFlagged", wanted.ambiguities, (t) =>
      found.some(
        (f) =>
          f.claim.status === "Unclear" &&
          f.claim.reason !== unparsed &&
          touches(f, t),
      ),
    ),
    confirmedWorkExpected: [expected.length, work.length],
    quotesExact: [all.filter((e) => anchored(row.text, e)).length, all.length],
  };
}
