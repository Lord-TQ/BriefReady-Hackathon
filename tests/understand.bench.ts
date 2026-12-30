// Synthetic development checks. Freeze a separately reviewed holdout before reporting accuracy.
import { analyse } from "../src/pipeline";
import { anchored } from "../src/extract";
type Case = [string, string, string[], RegExp[]];
const cases: Case[] = [
  [
    "Build a website for a florist.",
    "Web development",
    ["Build"],
    [/website/i],
  ],
  [
    "Add a contact form to our existing site.",
    "Web development",
    ["Feature addition"],
    [/contact form/i],
  ],
  ["Build an Android app.", "Mobile app", ["Build"], [/android app/i]],
  ["Design a logo for the cafe.", "Graphic design", ["Build"], [/logo/i]],
  ["Fix login on the web app.", "Web development", ["Fix"], [/login/i]],
  [
    "Build a website with a booking form. No payments.",
    "Web development",
    ["Build"],
    [/website/i, /booking form/i],
  ],
  [
    "Build a website. Add login and fix search.",
    "Web development",
    ["Build", "Feature addition", "Fix"],
    [/website/i, /login/i, /search/i],
  ],
  [
    "🚀 Create a website. Budget capped at ₹30,000.",
    "Web development",
    ["Build"],
    [/website/i],
  ],
  ["My current website has a blog. No checkout.", "Web development", [], []],
  ["Could you help?", "Unknown", [], []],
  [
    "Redesign our existing website.",
    "Web development",
    ["Redesign"],
    [/website/i],
  ],
  ["Build an API for invoices.", "API", ["Build"], [/api/i]],
  ["मला वेबसाइट हवी पण ऑनलाइन पेमेंट नको.", "Web development", [], [/website/i]],
  [
    "Mujhe website chahiye aur login chahiye.",
    "Web development",
    [],
    [/website/i, /login/i],
  ],
  [
    "Add login to our existing mobile app.",
    "Mobile app",
    ["Feature addition"],
    [/login/i],
  ],
  [
    "Build a website. Maybe add checkout later.",
    "Web development",
    ["Build"],
    [/website/i],
  ],
];
let domain = 0,
  intent = 0,
  exact = 0,
  correct = 0,
  total = 0,
  expected = 0,
  quotes = 0,
  valid = 0;
for (const [source, d, i, targets] of cases) {
  const r = analyse(source),
    c = r.classification!;
  const found = c.domains[0]?.label ?? "Unknown";
  const intents = c.intents.map((x) => x.label).sort();
  const ok = JSON.stringify(intents) === JSON.stringify([...i].sort());
  domain += Number(found === d);
  intent += Number(ok);
  const tasks = r
    .workItems!.filter((w) => w.status === "Confirmed")
    .map((w) => w.task);
  const left = [...targets];
  let hits = 0;
  for (const task of tasks) {
    const k = left.findIndex((re) => re.test(task));
    if (k >= 0) {
      hits++;
      left.splice(k, 1);
    }
  }
  const all = hits === targets.length && hits === tasks.length;
  exact += Number(all);
  correct += hits;
  expected += targets.length;
  total += tasks.length;
  for (const e of r.claims.flatMap((c) => c.evidence)) {
    quotes++;
    valid += Number(anchored(source, e));
  }
  if (!all || !ok || found !== d)
    console.log("Review", { source, found, intents, tasks });
}
console.table({
  domain: [domain, cases.length],
  exactIntentSet: [intent, cases.length],
  exactTaskSet: [exact, cases.length],
  taskPrecision: [correct, total],
  taskRecall: [correct, expected],
  exactQuoteOffsets: [valid, quotes],
});
