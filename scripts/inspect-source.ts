import { open, lstat } from "node:fs/promises";
import { inspectRepository } from "../src/understand/codebase";
import type { RepositoryInput } from "../src/understand/repository";

const args = process.argv.slice(2);
const options: string[] = [];
while (args[0]?.startsWith("--")) options.push(args.shift()!);
function flag(name: string) {
  const i = options.indexOf(name);
  if (i < 0) return false;
  options.splice(i, 1);
  return true;
}
const consent = flag("--consent-gemini"),
  privateRepo = flag("--private"),
  zip = flag("--zip"),
  github = flag("--github");
const [target, ...request] = args;
async function source(): Promise<RepositoryInput> {
  if (options.length || !target || (zip && github) || (privateRepo && !github))
    throw Error("Expected a local directory, --zip archive or --github URL");
  if (github) {
    const readToken = privateRepo
      ? process.env.BRIEFREADY_GITHUB_READ_TOKEN
      : undefined;
    if (privateRepo && !readToken) throw Error("Missing read token");
    return { kind: "github", url: target, readToken };
  }
  if (zip) {
    if (!(await lstat(target)).isFile())
      throw Error("Select a regular archive file");
    const h = await open(target, "r");
    try {
      const stat = await h.stat();
      if (!stat.isFile() || stat.size > 16 * 1024 ** 2)
        throw Error("Select a ZIP up to 16 MiB");
      const bytes = Buffer.alloc(stat.size);
      if ((await h.read(bytes, 0, bytes.length, 0)).bytesRead !== bytes.length)
        throw Error("Incomplete ZIP");
      return { kind: "zip", bytes };
    } finally {
      await h.close();
    }
  }
  return { kind: "local", path: target };
}
try {
  console.log(
    JSON.stringify(
      await inspectRepository(await source(), request.join(" "), { consent }),
      null,
      2,
    ),
  );
} catch (error) {
  console.error(
    error instanceof Error &&
      /^(?:Expected |Invalid |Cannot read |ZIP |Select |Missing read |Remove sensitive|Use a canonical)/.test(
        error.message,
      )
      ? error.message
      : "Scan failed. Check input, access and scan limits.",
  );
  process.exitCode = 1;
}
