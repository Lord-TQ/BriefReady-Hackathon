import { categories, type Result, type Claim } from "./types";
import { requestLimit } from "./understand/inputQuality";

export class ServiceError extends Error {
  constructor(
    message: string,
    readonly diagnostics?: Result["extractionDiagnostics"],
  ) {
    super(message);
  }
}
export async function request(
  path: "config" | "analyse" | "transcribe",
  init: RequestInit,
  timeout: number,
) {
  const limit = AbortSignal.timeout(timeout);
  try {
    const response = await fetch("/api/" + path, {
      ...init,
      signal: init.signal ? AbortSignal.any([limit, init.signal]) : limit,
    });
    if ([401, 403].includes(response.status))
      throw new ServiceError(
        "Access denied. Check your account permissions or use local rules.",
      );
    return response;
  } catch (error) {
    if (error instanceof ServiceError || init.signal?.aborted) throw error;
    throw new ServiceError(
      limit.aborted
        ? "Request timed out. Retry or use local rules."
        : "Connection failed. Check your network and retry.",
    );
  }
}
export async function configuration(signal: AbortSignal): Promise<boolean> {
  const r = await request("config", { signal }, 8000);
  const data = r.ok ? await r.json() : null;
  if (typeof data?.gemini !== "boolean")
    throw new ServiceError("Configuration unavailable.");
  return data.gemini;
}
function claim(c: Claim) {
  return (
    c &&
    typeof c.id === "string" &&
    categories.includes(c.category) &&
    typeof c.value === "string" &&
    typeof c.reason === "string" &&
    ["Confirmed", "Unclear", "Missing"].includes(c.status) &&
    (c.question === undefined || typeof c.question === "string") &&
    Array.isArray(c.evidence) &&
    c.evidence.every(
      (e) =>
        e &&
        typeof e.quote === "string" &&
        Number.isInteger(e.start) &&
        Number.isInteger(e.end) &&
        e.start >= 0 &&
        e.end >= e.start,
    )
  );
}
export async function review(
  source: string,
  consent: boolean,
  signal: AbortSignal,
): Promise<Result> {
  if (!consent || !source.trim() || source.length > requestLimit)
    throw new ServiceError("Check your request and Gemini consent.");
  const r = await request(
    "analyse",
    {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ source, consent }),
    },
    260000,
  );
  const data = await r.json().catch(() => null);
  signal.throwIfAborted();
  const coverage = data?.processing;
  const diagnostics = data?.extractionDiagnostics;
  const validDiagnostics =
    Array.isArray(diagnostics) &&
    diagnostics.every(
      (d) =>
        typeof d?.issue?.message === "string" &&
        Array.isArray(d.sourceLocations) &&
        typeof d.stage === "string" &&
        (!d.candidate || typeof d.candidate.value === "string"),
    );
  if (!r.ok) {
    const message =
      typeof data?.error === "string"
        ? data.error
        : r.status === 429
          ? "Review limit reached. Retry in a minute."
          : "Review failed. Retry or use local rules.";
    throw new ServiceError(
      message +
        (Number.isInteger(coverage?.completed) &&
        Number.isInteger(coverage?.total)
          ? " Reviewed " +
            coverage.completed +
            " of " +
            coverage.total +
            " sections. Retry or split the request."
          : ""),
      validDiagnostics ? diagnostics : undefined,
    );
  }
  if (
    data?.source !== source ||
    typeof data.mode !== "string" ||
    ![data.labels, data.warnings].every(
      (a) => Array.isArray(a) && a.every((x) => typeof x === "string"),
    ) ||
    ![data.claims, data.questions].every(
      (a) => Array.isArray(a) && a.every(claim),
    ) ||
    (diagnostics !== undefined && !validDiagnostics) ||
    (coverage && coverage.completed !== coverage.total)
  )
    throw new ServiceError("Incomplete analysis. Retry or use local rules.");
  return data;
}
