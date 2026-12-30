import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { existsSync } from "node:fs";
import { validateFile, transcribe } from "./media";
import { semantic } from "./gemini";
import { ExtractionOutputError } from "./src/understand/diagnostics";
if (existsSync(".env")) process.loadEnvFile(".env");
const app = express();
app.disable("x-powered-by");
app.use("/api", (_, res, next) => {
  res.set({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  next();
});
app.get("/api/config", (_, res) =>
  res.json({ gemini: !!process.env.GEMINI_API_KEY }),
);
app.post(
  "/api/transcribe",
  rateLimit({ windowMs: 60000, limit: 10 }),
  express.raw({ type: () => true, limit: "8mb" }),
  async (req, res) => {
    const mime = req.get("content-type")?.split(";")[0] || "";
    if (!process.env.GEMINI_API_KEY) return res.sendStatus(503);
    if (
      req.get("X-Upload-Consent") !== "yes" ||
      !Buffer.isBuffer(req.body) ||
      !validateFile(mime, req.body)
    )
      return res.sendStatus(400);
    try {
      const segments = await transcribe(mime, req.body);
      if (!segments.length)
        return res.status(422).json({
          error:
            "No words found in this file. Describe what it shows in the request instead.",
        });
      res.json(segments);
    } catch {
      res.status(502).json({
        error:
          "No usable transcript. Check the format, recording and provider availability.",
      });
    }
  },
);
app.post(
  "/api/analyse",
  rateLimit({ windowMs: 60000, limit: 10 }),
  express.json({ limit: "64kb" }),
  async (req, res) => {
    const parsed = z
      .object({
        source: z
          .string()
          .max(12000)
          .refine((s) => s.trim().length > 0),
        consent: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success)
      return res
        .status(400)
        .json({ error: "Invalid request or missing consent." });
    if (!process.env.GEMINI_API_KEY) return res.sendStatus(503);
    try {
      res.json(await semantic(parsed.data.source));
    } catch (error) {
      if (error instanceof ExtractionOutputError)
        return res.status(502).json({
          error: error.message,
          extractionDiagnostics: error.diagnostics,
        });
      res.status(502).json({
        error:
          error instanceof Error && error.message === "Provider status 429"
            ? "Gemini usage limit reached. Retry later or use local rules."
            : "Gemini could not complete verification. Retry or use local rules.",
      });
    }
  },
);
app.use("/api", ((_err, _req, res, _next) => {
  res.status(400).json({ error: "Invalid input." });
}) as express.ErrorRequestHandler);
if (process.argv.includes("--production")) app.use(express.static("dist"));
else {
  const vite = await import("vite");
  app.use(
    (
      await vite.createServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
      })
    ).middlewares,
  );
}
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
app.listen(port, host, () =>
  console.log("BriefReady listening on http://" + host + ":" + port),
);
