import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  writeFile,
  mkdir,
  link,
  symlink,
  rm,
  realpath,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { semantic } from "../gemini";
import { tasks } from "../src/pipeline";
import { ingest } from "../src/understand/repository";
import { inspectRepository } from "../src/understand/codebase";
import type { Candidate } from "../src/types";
const evaluate = (
  source: string,
  first: Candidate[] = [],
  reject: number[] = [],
) =>
  semantic(source, async (_, input) =>
    Object.hasOwn(input as object, "claims")
      ? { reject, omitted: false }
      : first,
  );
test("a timeline alone does not replace a requested prototype", async () => {
  const quote = "a working prototype by 10 February 2027";
  const source =
    "We need " + quote + " and the final application by 28 February 2027.";
  const c: Candidate = {
    quote,
    value: quote,
    status: "Confirmed",
    reason: "",
    question: "",
    category: "Timeline",
  };
  const r = await evaluate(source, [c]);
  assert.ok(
    r.claims.some(
      (x) => x.category === "Timeline" && x.value.includes("10 February"),
    ),
  );
  const work = tasks(r.claims).filter((x) => /prototype/i.test(x.value));
  assert.equal(work.length, 1);
  assert.equal(work[0].evidence[0].quote, "We need a working prototype");
  const existing = {
    ...c,
    category: "Deliverable" as const,
    value: "Working prototype",
    quote: "working prototype",
  };
  assert.equal(tasks((await evaluate(source, [existing])).claims).length, 1);
  assert.equal(tasks((await evaluate(source, [c], [1])).claims).length, 0);
});
test("prototype paraphrases preserve original evidence", async () => {
  for (const source of [
    "Please build an interactive prototype.",
    "Deliver a functional prototype.",
    "We want a clickable prototype.",
    "हमें एक कार्यशील प्रोटोटाइप चाहिए।",
    "Necesitamos un prototipo funcional.",
  ]) {
    const work = tasks((await evaluate(source)).claims);
    assert.equal(work.length, 1, source);
    const { start, end, quote } = work[0].evidence[0];
    assert.equal(source.slice(start, end), quote);
    assert.equal(quote, source.slice(0, -1));
  }
});
test("no inferred prototypes from negatives, speculation, past work or questions", async () => {
  for (const s of [
    "No prototype is required.",
    "We might need a working prototype.",
    "We have a prototype.",
    "We need a prototype?",
    "We need a prototype only if approved.",
    "Build a website.",
  ]) {
    assert.deepEqual(tasks((await evaluate(s)).claims), [], s);
  }
  const quote = "No prototype is required";
  const r = await evaluate(quote + ".", [
    {
      category: "Exclusion",
      value: quote,
      quote,
      status: "Confirmed",
      question: "",
      reason: "",
    },
  ]);
  assert.ok(
    r.claims.some(
      (c) => c.category === "Exclusion" && c.status === "Confirmed",
    ),
  );
  assert.equal(tasks(r.claims).length, 0);
});
test("native local traversal handles spaces and nested paths without following linked sources", async (t) => {
  const dir = await mkdtemp(join(await realpath(tmpdir()), "brief ready "));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, "nested project"),
    src = join(root, "src");
  await mkdir(src, { recursive: true });
  await writeFile(
    join(src, "api.ts"),
    "export function Login(){}\napp.post('/login', handler)",
  );
  await writeFile(join(dir, "outside.ts"), "export const hidden=true");
  await link(join(dir, "outside.ts"), join(src, "hard.ts"));
  await mkdir(join(dir, "outside"));
  await symlink(
    join(dir, "outside"),
    join(src, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await writeFile(join(src, ".env"), "TEST=private");
  const input = { kind: "local" as const, path: root };
  const r = await ingest(input);
  assert.deepEqual([...r.files.keys()], ["src/api.ts"]);
  assert.ok(r.coverage.unsafe >= 2);
  assert.equal(r.coverage.unreadable, 0);
  const result = await inspectRepository(input, "Add login");
  assert.ok(
    result.observed.some(
      (x) =>
        x.file === "src/api.ts" && x.line === 2 && x.value.includes("/login"),
    ),
  );
  await assert.rejects(ingest({ kind: "local", path: join(src, "linked") }));
});
