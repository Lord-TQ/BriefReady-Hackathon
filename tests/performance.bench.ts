import { semantic } from "../gemini";
import { transcribe } from "../media";
import { analyse } from "../src/pipeline";
import { mergePdfPages } from "../src/understand/documents";

const source =
  "Build a website. Add a contact form. No checkout. Budget ₹40,000. " +
  Array.from(
    { length: 30 },
    (_, i) => "The client will provide the assets for module " + i + ".",
  ).join(" ");
const candidate = (category: string, value: string, quote: string) => ({
  category,
  value,
  quote,
  status: "Confirmed",
  reason: "",
  question: "",
});
const output = [
  candidate("Deliverable", "Build a website", "Build a website"),
  candidate("Feature", "Contact form", "Add a contact form"),
  candidate("Exclusion", "No checkout", "No checkout"),
];
const cases = {
  local: () => analyse(source),
  mockGemini: () => {
    let call = 0;
    return semantic(source, async () =>
      ++call === 1 ? output : { reject: [], omitted: false },
    );
  },
  pdfMerge: () =>
    mergePdfPages(
      { pageCount: 30, textPages: [{ location: 1, text: "Budget ₹40,000." }] },
      Array.from({ length: 29 }, (_, i) => ({
        location: i + 2,
        text: "Page " + (i + 2) + " requirement.",
      })),
    ),
  mockAudio: () =>
    transcribe("audio/wav", Buffer.alloc(400_000), async () => [
      { location: 0, text: "Add Google login." },
      { location: 2.5, text: "No online payments." },
    ]),
};
for (const [name, run] of Object.entries(cases)) {
  for (let i = 0; i < 5; i++) await run();
  const times = [];
  for (let i = 0; i < 40; i++) {
    const start = performance.now();
    await run();
    times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(
    JSON.stringify({
      name,
      p50Ms: times[19],
      p95Ms: times[37],
      throughputPerSecond: 40_000 / times.reduce((a, b) => a + b, 0),
      rssAfterBytes: process.memoryUsage().rss,
    }),
  );
}
