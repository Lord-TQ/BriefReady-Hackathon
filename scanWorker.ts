// Runs in its own process, started by scans.ts. It reads untrusted archives, so
// it holds no database key, and a Gemini key only for a scan with consent.
import { inspectRepository, type ScanOptions } from "./src/understand/codebase";
import type { RepositoryInput } from "./src/understand/repository";

export type Job = {
  // Never a local path, which would expose this computer's files.
  input: Exclude<RepositoryInput, { kind: "local" }>;
  request: string;
  claims: ScanOptions["claims"];
  consent: boolean;
};
process.once("message", async ({ input, request, claims, consent }: Job) => {
  let reply;
  try {
    // A Buffer can arrive as a plain byte array.
    if (input.kind === "zip") input.bytes = Buffer.from(input.bytes);
    reply = {
      context: await inspectRepository(input, request, { claims, consent }),
    };
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : "" };
  }
  process.send!(reply, () => process.exit(0));
});
