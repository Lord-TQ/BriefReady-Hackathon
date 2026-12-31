// node --import tsx tests/dataset.bench.ts <file.csv> [development|holdout] [--misses kind n]
import { availableParallelism } from "node:os";
import {
  Worker,
  isMainThread,
  parentPort,
  workerData,
} from "node:worker_threads";
import { analyse } from "../src/pipeline";
import {
  isHoldout,
  loadRows,
  scoreRow,
  type DatasetScore,
  type Misses,
} from "./bench/dataset";

type Job = {
  path: string;
  split: string;
  part: number;
  of: number;
  misses: boolean;
};
type Done = {
  total: DatasetScore;
  rows: number;
  unusable: number;
  failed: number[];
  slowest: number;
  misses: Misses;
};

function run({ path, split, part, of, misses }: Job): Done {
  const { rows, unusable } = loadRows(path);
  const mine = rows
    .filter((r) => isHoldout(r.text) === (split === "holdout"))
    .filter((_, i) => i % of === part);
  const total = {} as DatasetScore;
  const missed: Misses = [];
  const failed: number[] = [];
  let slowest = 0;
  for (const row of mine) {
    const before = performance.now();
    try {
      const result = analyse(row.text);
      slowest = Math.max(slowest, performance.now() - before);
      for (const [key, [n, of]] of Object.entries(
        scoreRow(row, result, misses ? missed : undefined),
      )) {
        const sum = (total[key as keyof DatasetScore] ??= [0, 0]);
        sum[0] += n;
        sum[1] += of;
      }
    } catch {
      failed.push(row.id);
    }
  }
  return {
    total,
    rows: mine.length,
    unusable,
    failed,
    slowest,
    misses: missed,
  };
}

if (!isMainThread) parentPort!.postMessage(run(workerData));
else {
  const [path, split = "development"] = process.argv.slice(2);
  if (!path || !["development", "holdout"].includes(split))
    throw Error(
      "Usage: tests/dataset.bench.ts <file.csv> [development|holdout]",
    );
  const at = process.argv.indexOf("--misses");
  const of = Math.max(1, Math.min(6, availableParallelism() - 2));
  const parts = await Promise.all(
    Array.from(
      { length: of },
      (_, part) =>
        new Promise<Done>((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), {
            workerData: { path, split, part, of, misses: at > 0 },
          });
          worker.once("message", resolve);
          worker.once("error", reject);
        }),
    ),
  );
  const table: Record<
    string,
    { matched: number; of: number; percent: string }
  > = {};
  for (const { total } of parts)
    for (const [key, [n, of]] of Object.entries(total)) {
      const cell = (table[key] ??= { matched: 0, of: 0, percent: "" });
      cell.matched += n;
      cell.of += of;
      cell.percent = ((100 * cell.matched) / (cell.of || 1)).toFixed(1);
    }
  console.log(split, {
    requests: parts.reduce((n, p) => n + p.rows, 0),
    unusableRows: parts[0].unusable,
    failed: parts.flatMap((p) => p.failed),
    slowestMs: Math.round(Math.max(...parts.map((p) => p.slowest))),
  });
  console.table(table);
  if (at > 0) {
    const wanted = process.argv[at + 1];
    const n = Number(process.argv[at + 2] ?? 40);
    const all = parts.flatMap((p) => p.misses);
    for (const kind of wanted === "all" ? Object.keys(table) : [wanted]) {
      const list = all.filter((m) => m.kind === kind);
      const shown = Math.min(n, list.length);
      console.log("## " + kind);
      for (let i = 0; i < shown; i++) {
        const m = list[Math.floor((i * list.length) / shown)];
        console.log(
          `#${m.id} ${JSON.stringify(m.label.slice(0, 160))}\n     ${JSON.stringify(m.quote.slice(0, 240))}`,
        );
      }
    }
  }
}
