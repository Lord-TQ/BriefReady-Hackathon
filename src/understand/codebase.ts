import { lstat, open, opendir, realpath } from "node:fs/promises";
import { basename, extname, join, relative, resolve, sep } from "node:path";

export type RepositoryFact = {
  kind: "stack" | "module" | "component" | "api" | "authentication-reference";
  value: string;
  file: string;
  line?: number;
};
export type RepositoryContext = {
  observed: RepositoryFact[];
  candidates: { file: string; reason: string }[];
  inspectedFiles: number;
  bounded: boolean;
};

const skipped =
  /^(?:node_modules|vendor|dist|build|coverage|tests?|test-results|__tests__|fixtures?|docs?|scripts|examples?|venv|__pycache__|secrets?|credentials?|private)$/i;
const protectedName =
  /(?:^|[._-])(?:secrets?|credentials?|env|private[-_]?key)(?:[._-]|$)/i;
const modules =
  /^(?:src|server|client|app|apps|backend|frontend|api|routes|components|packages|services|models|controllers|auth|features|pages|screens)$/i;
const sourceKinds = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".py"]);
const dependencies: Record<string, string> = {
  react: "React",
  "react-native": "React Native",
  next: "Next.js",
  vue: "Vue",
  express: "Express",
  fastify: "Fastify",
  vite: "Vite",
  typescript: "TypeScript",
  "@supabase/supabase-js": "Supabase client",
  "next-auth": "Auth.js",
  passport: "Passport",
};
const maxBytes = 128 * 1024;
const maxEntries = 3_000;
const maxRead = 120;

async function boundedText(path: string, root: string) {
  if (!(await lstat(path)).isFile()) return;
  const resolved = await realpath(path);
  const within = relative(root, resolved);
  if (
    !within ||
    within === ".." ||
    within.startsWith(".." + sep) ||
    resolve(root, within) !== resolved
  )
    return;
  const handle = await open(resolved, "r");
  try {
    const buffer = Buffer.alloc(maxBytes + 1);
    const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
    if (bytesRead <= maxBytes && !buffer.subarray(0, bytesRead).includes(0))
      return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await handle.close();
  }
}

function facts(file: string, text: string): RepositoryFact[] {
  if (basename(file) === "package.json") {
    try {
      const pkg = JSON.parse(text);
      return Object.entries(dependencies).flatMap(([name, value]) =>
        Object.hasOwn(pkg.dependencies ?? {}, name) ||
        Object.hasOwn(pkg.devDependencies ?? {}, name)
          ? [{ kind: "stack" as const, value, file }]
          : [],
      );
    } catch {
      return [];
    }
  }
  if (basename(file) === "requirements.txt") {
    return ["FastAPI", "Django", "Flask"].flatMap((value) =>
      new RegExp("^\\s*" + value + "\\b", "im").test(text)
        ? [{ kind: "stack" as const, value, file }]
        : [],
    );
  }
  const line = (index: number) => text.slice(0, index).split("\n").length;
  const results: RepositoryFact[] = [];
  for (const match of text.matchAll(
    /^[^\S\r\n]*@?(?:app|router)\.(get|post|put|patch|delete)\(\s*["'](\/[a-z0-9_/:{}.-]{0,120})["']/gim,
  ))
    results.push({
      kind: "api",
      value: match[1].toUpperCase() + " " + match[2],
      file,
      line: line(match.index!),
    });
  for (const match of text.matchAll(
    /\b(?:auth\.(?:signInWithOAuth|signInWithPassword|getSession)|passport\.authenticate|getServerSession)\s*\(/g,
  ))
    results.push({
      kind: "authentication-reference",
      value: match[0].replace(/\s*\($/, ""),
      file,
      line: line(match.index!),
    });
  if (/\.[jt]sx$/.test(file))
    for (const match of text.matchAll(
      /\bexport\s+(?:default\s+)?(?:function|class|const)\s+([A-Z][\w$]*)/g,
    ))
      results.push({
        kind: "component",
        value: match[1],
        file,
        line: line(match.index!),
      });
  return results;
}

export async function inspectCodebase(
  path: string,
  request = "",
): Promise<RepositoryContext> {
  const root = await realpath(path);
  const directories = [root];
  const observed: RepositoryFact[] = [];
  let entries = 0,
    inspectedFiles = 0,
    bounded = false;
  for (const directory of directories) {
    if (!(await lstat(directory)).isDirectory()) continue;
    const physical = await realpath(directory);
    const within = relative(root, physical);
    if (
      within === ".." ||
      within.startsWith(".." + sep) ||
      resolve(root, within) !== physical
    )
      continue;
    const folder = await opendir(physical);
    for await (const entry of folder) {
      if (++entries > maxEntries) {
        bounded = true;
        break;
      }
      if (
        entry.name.startsWith(".") ||
        skipped.test(entry.name) ||
        protectedName.test(entry.name) ||
        /\.(?:test|spec)\.[^.]+$/i.test(entry.name) ||
        entry.isSymbolicLink()
      )
        continue;
      const absolute = join(directory, entry.name);
      const file = relative(root, absolute).split(sep).join("/");
      if (entry.isDirectory()) {
        if (modules.test(entry.name))
          observed.push({ kind: "module", value: entry.name, file });
        if (file.split("/").length < 8) directories.push(absolute);
        else bounded = true;
      } else if (
        entry.isFile() &&
        (entry.name === "package.json" ||
          entry.name === "requirements.txt" ||
          sourceKinds.has(extname(entry.name)))
      ) {
        if (inspectedFiles >= maxRead) {
          bounded = true;
          continue;
        }
        inspectedFiles++;
        const text = await boundedText(absolute, root);
        if (text === undefined) bounded = true;
        else observed.push(...facts(file, text));
      }
    }
    if (entries > maxEntries) break;
  }
  const auth =
    /\b(?:login|sign[- ]?in|authentication|oauth|google login)\b/i.test(
      request,
    );
  const topics = [
    ...request
      .toLowerCase()
      .matchAll(
        /\b(?:dashboard|checkout|payment|search|notification|report|invoice|booking|profile)s?\b/g,
      ),
  ].map(([topic]) => topic.replace(/s$/, ""));
  const matches = new Map<string, string>();
  for (const fact of observed) {
    if (
      auth &&
      (fact.kind === "authentication-reference" ||
        /\/(?:auth|login|sign[- ]?in)\b/i.test("/" + fact.file))
    ) {
      matches.set(
        fact.file,
        "Observed authentication evidence may relate to the requested sign-in change.",
      );
      continue;
    }
    const tokens = (fact.file + " " + fact.value)
      .toLowerCase()
      .split(/[^a-z]+/);
    const topic = topics.find(
      (word) => tokens.includes(word) || tokens.includes(word + "s"),
    );
    if (topic)
      matches.set(
        fact.file,
        "The observed path or symbol mentions " + topic + " from the request.",
      );
  }
  const candidates = [...matches].map(([file, reason]) => ({ file, reason }));
  return { observed, candidates, inspectedFiles, bounded };
}
