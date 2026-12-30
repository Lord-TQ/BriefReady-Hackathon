import { analyse } from "../src/pipeline";
import { development, holdout } from "./bench/cases";
import { scoreCase, summarize } from "./bench/score";

const split = process.argv[2] ?? "development";
if (split !== "development" && split !== "holdout")
  throw new Error("Choose the development or holdout split.");
const cases = split === "development" ? development : holdout;
if (process.argv.includes("--live")) {
  if (!process.env.GEMINI_API_KEY)
    throw new Error(
      "Set GEMINI_API_KEY in the server environment before the live synthetic benchmark.",
    );
  const { compare } = await import("./bench/compare");
  console.log(
    JSON.stringify({ split, comparison: await compare(cases) }, null, 2),
  );
} else {
  const rows = cases.map((example) => {
    const before = performance.now();
    const result = analyse(example.text);
    return scoreCase(example, result, performance.now() - before);
  });
  console.log(
    JSON.stringify(
      { split, method: "local", summary: summarize(rows), rows },
      null,
      2,
    ),
  );
}
