import { posix } from "node:path";
import { codebaseSchema } from "./codeContract";
import type { Result } from "../types";
import { architecture } from "./architecture";
import {
  digest,
  sensitive,
  ingest,
  type Limits,
  type RepositoryInput,
} from "./repository";
import { features } from "./features";
import { changePlan } from "./changeHints";
import { mapMultilingual } from "./relevance";
import { reviewCode, type ReviewOptions } from "./codeReview";
import type { Claim } from "../types";
import type { Signal } from "./technology";
type Parsed = ReturnType<typeof architecture>;
export class ParseCache {
  #rows = new Map<string, Parsed>();
  parse(file: string, text: string, hash: string) {
    const name = file.split("/").at(-1)!;
    const key = name + ":" + hash;
    let row = this.#rows.get(key);
    const cached = !!row;
    if (!row) {
      row = architecture(name, text);
      if (this.#rows.size >= 500)
        this.#rows.delete(this.#rows.keys().next().value!);
      this.#rows.set(key, row);
    }
    const dirs = file.includes("/")
      ? architecture(file, "").facts.filter(
          (f) => f.method === "path" && f.value !== name,
        )
      : [];
    return { ...row, cached, facts: [...dirs, ...row.facts] };
  }
}
export type ScanOptions = ReviewOptions & {
  limits?: Partial<Limits>;
  claims?: Claim[];
  cache?: ParseCache;
};

export function anchored(file: string, lines: string[], fact: Signal) {
  return (
    fact.excerpt.length > 0 &&
    (fact.method === "path"
      ? file.split("/").includes(fact.excerpt)
      : !!lines[fact.line - 1]?.includes(fact.excerpt))
  );
}
function locate(fact: Signal, file: string, id: string) {
  const path = fact.method === "path";
  return {
    ...fact,
    file,
    id,
    line: path ? 0 : fact.line,
    endLine: path ? 0 : fact.line,
    origin: "observed" as const,
    strength: path
      ? ("weak" as const)
      : fact.method === "ast" || fact.method === "manifest"
        ? ("strong" as const)
        : ("medium" as const),
    explanation: path
      ? "Repository path only"
      : fact.method === "ast"
        ? "Syntax node in source"
        : fact.method === "source"
          ? "Static source pattern"
          : "Declared in " + fact.method,
  };
}
export async function inspectRepository(
  input: RepositoryInput,
  request = "",
  options: ScanOptions = {},
) {
  if (typeof request !== "string" || request.length > 24000)
    throw Error("Expected a request up to 24,000 characters");
  if (
    /(?:api[-_ ]?key|token|secret|password)\s*[:=]|BEGIN [A-Z ]*PRIVATE KEY|ghp_|github_pat_|AIza|AQ\.[\w-]{20,}|Bearer\s+\S{8,}/i.test(
      request,
    )
  )
    throw Error("Remove sensitive data from the request");
  const { id, files, coverage, limits, testDirs } = await ingest(
    input,
    options.limits,
  );
  const observed: ReturnType<typeof locate>[] = [];
  const inventory = [...files.keys()]
    .sort()
    .map((file) => ({ file, hash: digest(files.get(file)!) }));
  testDirs.sort();
  const snapshot = digest(JSON.stringify({ inventory, testDirs }));
  let rejected = 0,
    partial = 0;
  const cache = options.cache ?? new ParseCache();
  let reused = 0,
    batches = 0;
  for (let i = 0; i < inventory.length; i += 32) {
    batches++;
    await new Promise<void>((done) => setImmediate(done));
    for (const { file, hash } of inventory.slice(i, i + 32)) {
      const text = files.get(file)!,
        lines = text.split("\n");
      const result = cache.parse(file, text, hash);
      if (result.cached) reused++;
      if (result.partial) partial++;
      const seen = new Set<string>();
      for (const f of result.facts) {
        if (observed.length >= 10000) {
          partial++;
          break;
        }
        const key = JSON.stringify(f);
        if (seen.has(key)) continue;
        seen.add(key);
        if (
          sensitive.test(f.value) ||
          sensitive.test(f.excerpt) ||
          !anchored(file, lines, f)
        ) {
          rejected++;
          continue;
        }
        observed.push(locate(f, file, "E" + (observed.length + 1)));
      }
    }
  }
  const bounded = !!(
    coverage.limited ||
    coverage.unreadable ||
    coverage.unsafe ||
    partial ||
    rejected
  );
  const mapping = mapMultilingual(request, observed, options.claims);
  const { changes, hints } = changePlan(
    request,
    mapping,
    observed,
    bounded || !files.size,
    snapshot,
    options.claims,
  );
  const imports = observed
    .flatMap((f) => {
      if (f.kind !== "module" || f.method !== "ast" || !f.value.startsWith("."))
        return [];
      const base = posix.join(posix.dirname(f.file), f.value);
      const to = [
        "",
        ".ts",
        ".tsx",
        ".js",
        ".jsx",
        "/index.ts",
        "/index.tsx",
        "/index.js",
        "/index.jsx",
      ]
        .map((ext) => base + ext)
        .find((v) => files.has(v));
      return to && to !== f.file
        ? [{ from: f.file, to, line: f.line, evidence: f.id }]
        : [];
    })
    .slice(0, 2000);
  const review = await reviewCode(mapping, observed, options);
  const warnings = [
    ...hints,
    "Static evidence only. Runtime functionality and deployed configuration are unverified.",
    "Only selected production file types are inspected. Tests and private paths are excluded.",
  ];
  if (bounded || !files.size)
    warnings.push(
      "Incomplete scan. Check coverage before interpreting missing evidence.",
    );
  if (!["reviewed", "local"].includes(review.status))
    warnings.push(
      "Gemini review unavailable or withheld. Local mappings retained.",
    );
  const ids = (...kinds: Signal["kind"][]) =>
    observed.filter((x) => kinds.includes(x.kind)).map((x) => x.id);
  return codebaseSchema.parse({
    version: 2 as const,
    repository: { id, snapshot, kind: input.kind },
    inventory,
    changes,
    imports,
    testDirs,
    coverage: { ...coverage, reused, batches, partial, rejected, limits },
    inspectedFiles: files.size,
    bounded,
    observed,
    technology: ids("stack"),
    api: ids("api"),
    database: ids("schema", "model"),
    constraints: ids("constraint"),
    architecture: ids(
      "module",
      "package",
      "configuration",
      "controller",
      "page",
      "service",
      "component",
      "function",
      "authorization",
      "integration",
      "authentication-reference",
    ),
    features: features(observed, bounded || !files.size),
    ...mapping,
    review,
    warnings,
  });
}
export type RepositoryContext = Awaited<ReturnType<typeof inspectRepository>>;
export type RepositoryFact = RepositoryContext["observed"][number];
export function inspectCodebase(path: string, request = "") {
  return inspectRepository({ kind: "local", path }, request);
}

export async function attachCodebase(
  result: Result,
  input: RepositoryInput,
  options: Omit<ScanOptions, "claims"> = {},
) {
  const codebaseContext = await inspectRepository(input, result.source, {
    ...options,
    claims: result.claims,
  });
  return { ...result, codebaseContext };
}
