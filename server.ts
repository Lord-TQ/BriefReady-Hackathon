import express from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { existsSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
import { validateFile, transcribe } from "./media";
import { semantic } from "./gemini";
import { projectRoutes } from "./projects";
import { openStore } from "./store";
import { databaseKey } from "./vault";
import { ExtractionOutputError } from "./src/understand/diagnostics";
import {
  assessInput,
  fileLimit,
  requestLimit,
} from "./src/understand/inputQuality";
import {
  InputSegmentationError,
  SegmentedAnalysisError,
} from "./src/understand/segmentation";
import { videoLimitSeconds } from "./src/understand/video";
if (existsSync(".env")) process.loadEnvFile(".env");
const app = express();
app.disable("x-powered-by");
// Without this, Express shows error details to visitors.
if (process.argv.includes("--production")) app.set("env", "production");
// Hosted behind an HTTPS proxy: believe what it says about each visitor, so the
// cookie is Secure and limits count people instead of the proxy.
const proxies = process.env.TRUST_PROXY;
if (proxies) {
  if (!/^[1-9]$/.test(proxies))
    throw Error(
      "TRUST_PROXY must be the number of proxies in front of the server, usually 1.",
    );
  app.set("trust proxy", Number(proxies));
  app.use((req, res, next) => {
    if (req.secure) res.set("Strict-Transport-Security", "max-age=31536000");
    else if (req.path.startsWith("/api"))
      return res.status(403).json({ error: "Open this site over HTTPS." });
    next();
  });
}
// Optional shared gate for temporary hosted demonstrations. Configure it on
// the server only; it protects the page and both Gemini endpoints together.
const demoPassword = process.env.DEMO_PASSWORD;
if (demoPassword) {
  if (Buffer.byteLength(demoPassword, "utf8") < 16 || demoPassword.includes(":"))
    throw Error("DEMO_PASSWORD must be at least 16 bytes and contain no colon.");
  const expected = Buffer.from(`demo:${demoPassword}`, "utf8");
  const limitAttempts = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use((req, res, next) => {
    if (proxies && !req.secure)
      return res.status(403).send("Open this site over HTTPS.");
    const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(req.get("authorization") ?? "");
    const submitted = match ? Buffer.from(match[1], "base64") : Buffer.alloc(0);
    if (submitted.length === expected.length && timingSafeEqual(submitted, expected))
      return next();
    return limitAttempts(req, res, () => {
      res.set("Cache-Control", "no-store");
      res.set("WWW-Authenticate", 'Basic realm="BriefReady demo", charset="UTF-8"');
      return res.status(401).send("Demo sign-in required.");
    });
  });
}
app.use((_, res, next) => {
  // Other sites cannot show this one in a frame, or learn its addresses.
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  });
  next();
});
app.use("/api", (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/api/config", (_, res) =>
  res.json({ gemini: !!process.env.GEMINI_API_KEY }),
);
// Each file is held in memory while Gemini reads it.
let transcribing = 0;
app.post(
  "/api/transcribe",
  rateLimit({ windowMs: 60000, limit: 10 }),
  // Refuse before reading a large body that will not be used.
  (req, res, next) => {
    if (!process.env.GEMINI_API_KEY) return res.sendStatus(503);
    if (req.get("X-Upload-Consent") !== "yes")
      return res
        .status(400)
        .json({ error: "Consent is required before sending files to Gemini." });
    next();
  },
  express.raw({ type: () => true, limit: fileLimit("video/mp4") + "mb" }),
  async (req, res) => {
    const mime = req.get("content-type")?.split(";")[0] || "";
    if (!Buffer.isBuffer(req.body) || !validateFile(mime, req.body))
      return res.status(400).json({
        error:
          mime === "video/mp4"
            ? `Choose a playable MP4 with duration metadata, up to ${videoLimitSeconds / 60} minutes and ${fileLimit(mime)} MB.`
            : "The file could not be read. Check its format and size, then attach a valid copy.",
      });
    if (transcribing >= 4)
      return res.status(503).json({
        error: "Other files are being transcribed. Try again in a minute.",
      });
    transcribing++;
    try {
      const segments = await transcribe(mime, req.body);
      if (!segments.length)
        return res.status(422).json({
          error: mime.startsWith("audio/")
            ? "No speech could be read. Try a clearer recording or type the request."
            : "No words found in this file. Attach a clearer copy or paste the original text.",
        });
      res.json(segments);
    } catch {
      res.status(502).json({
        error:
          "No usable transcript. Check the format, recording and provider availability.",
      });
    } finally {
      transcribing--;
    }
  },
);
app.post(
  "/api/analyse",
  rateLimit({ windowMs: 60000, limit: 10 }),
  express.json({ limit: "160kb" }),
  async (req, res) => {
    const parsed = z
      .object({
        source: z
          .string()
          .max(requestLimit)
          .refine((s) => s.trim().length > 0),
        consent: z.literal(true),
      })
      .strict()
      .safeParse(req.body);
    if (!parsed.success) {
      const source =
        req.body?.consent === true && typeof req.body?.source === "string"
          ? req.body.source
          : undefined;
      return res.status(400).json({
        error: "Invalid request or missing consent.",
        ...(source !== undefined && { inputQuality: assessInput(source) }),
      });
    }
    if (!process.env.GEMINI_API_KEY) return res.sendStatus(503);
    try {
      res.json(await semantic(parsed.data.source));
    } catch (error) {
      if (error instanceof InputSegmentationError)
        return res.status(400).json({ error: error.message });
      if (error instanceof SegmentedAnalysisError)
        return res.status(502).json({
          error: error.message,
          processing: { completed: error.completed, total: error.total },
        });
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
app.use(
  "/api/projects",
  projectRoutes(
    openStore(
      process.env.DATABASE_PATH || "data.local/briefready.db",
      databaseKey(process.env.DATABASE_KEY, "keys.local/database.key"),
    ),
  ),
);
app.use("/api", ((error, _req, res, _next) => {
  if (error?.status === 413)
    return res.status(413).json({
      error: `This is too large. MP4 clips can be up to ${fileLimit("video/mp4")} MB and other files up to ${fileLimit("")} MB.`,
    });
  res.status(400).json({ error: "Invalid input." });
}) as express.ErrorRequestHandler);
if (process.argv.includes("--production")) app.use(express.static("dist"));
else {
  const vite = await import("vite");
  // Setting deny replaces the defaults that protect .env, so extend them.
  const { deny } = (await vite.resolveConfig({}, "serve")).server.fs;
  app.use(
    (
      await vite.createServer({
        server: {
          middlewareMode: true,
          hmr: false,
          // Vite serves files from this folder. Keep saved projects out of it.
          fs: { deny: [...deny, "*.db", "*.db-journal"] },
          watch: { ignored: ["**/*.db", "**/*.db-journal"] },
        },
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
