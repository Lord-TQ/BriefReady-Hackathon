// Compares the local rules with the Gemini path on a few holdout requests.
// It sends the chosen requests to Google and uses quota.
// node --env-file=.env --import tsx tests/dataset-live.bench.ts <file.csv> <answers.json> [requests] [most calls]
// Finished requests are kept in answers.json, so a second run resumes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { requestGemini, geminiMetrics, semantic } from "../gemini";
import { analyse } from "../src/pipeline";
import type { Result } from "../src/types";
import {
  isHoldout,
  loadRows,
  scoreRow,
  type DatasetScore,
} from "./bench/dataset";

const [path, saved, count = "40", most = "130"] = process.argv.slice(2);
if (!path || !saved) throw Error("Give the CSV and a file for the answers.");
const order = (text: string) => {
  let hash = 5381;
  for (const c of text) hash = (Math.imul(hash, 33) ^ c.codePointAt(0)!) >>> 0;
  return hash;
};
const rows = loadRows(path)
  .rows.filter((r) => isHoldout(r.text) && r.text.length <= 6_000)
  .sort((a, b) => order(a.text) - order(b.text))
  .slice(0, Number(count));

type Saved = {
  results: Record<string, Result>;
  failures: Record<string, string>;
};
const answers: Saved = existsSync(saved)
  ? JSON.parse(readFileSync(saved, "utf8"))
  : { results: {}, failures: {} };
answers.failures = {};
const metrics = geminiMetrics();
let next = 0,
  stopped = "";
// Twelve calls a minute stays below the free limit of fifteen.
async function paced(...args: Parameters<typeof requestGemini>) {
  if (metrics.attempts >= Number(most))
    stopped ||= "The call limit was reached.";
  if (stopped) throw Error(stopped);
  const wait = Math.max(0, next - Date.now());
  next = Math.max(next, Date.now()) + 5_000;
  await new Promise((resolve) => setTimeout(resolve, wait));
  if (stopped) throw Error(stopped);
  args[4] = metrics;
  return requestGemini(...args);
}
const queue = process.env.GEMINI_API_KEY
  ? rows.filter((r) => !answers.results[r.id])
  : [];
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let row = queue.shift(); row && !stopped; row = queue.shift())
      try {
        answers.results[row.id] = await semantic(row.text, paced);
        writeFileSync(saved, JSON.stringify(answers));
      } catch (error) {
        const message = (error as Error).message;
        answers.failures[row.id] = message;
        if (/status 429/.test(message))
          stopped = "Gemini reported that the quota is used up.";
      }
  }),
);
// Gemini rewords findings, so its quotes count as well as its values.
const quoted = (result: Result): Result => ({
  ...result,
  claims: result.claims.map((c) => ({
    ...c,
    value: [c.value, ...c.evidence.map((e) => e.quote)].join(" "),
  })),
});
export function score(
  kept: typeof rows,
  read: (row: (typeof rows)[number]) => Result,
) {
  const total = {} as DatasetScore;
  for (const row of kept) {
    const result = read(row);
    const { confirmedWorkExpected, quotesExact } = scoreRow(row, result);
    const parts = {
      ...scoreRow(row, quoted(result)),
      confirmedWorkExpected,
      quotesExact,
    };
    for (const [key, [n, of]] of Object.entries(parts)) {
      const sum = (total[key as keyof DatasetScore] ??= [0, 0]);
      sum[0] += n;
      sum[1] += of;
    }
  }
  return total;
}
const kept = rows.filter((r) => answers.results[r.id]);
const local = score(kept, (r) => analyse(r.text));
const gemini = score(kept, (r) => answers.results[r.id]);
const show = ([n, of]: [number, number]) =>
  `${n}/${of} (${((100 * n) / (of || 1)).toFixed(1)}%)`;
console.log({
  compared: kept.length,
  stopped,
  failures: answers.failures,
  usage: metrics,
});
console.table(
  Object.fromEntries(
    (Object.keys(local) as (keyof DatasetScore)[]).map((key) => [
      key,
      { local: show(local[key]), gemini: show(gemini[key]) },
    ]),
  ),
);
