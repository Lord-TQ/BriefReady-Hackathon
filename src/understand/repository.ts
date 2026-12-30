import { lstat, open, opendir, realpath } from "node:fs/promises";
import { join, relative, resolve, sep, isAbsolute } from "node:path";
import { fromBufferPromise } from "yauzl";
import { crc32 } from "node:zlib";
import { createHash } from "node:crypto";

export type RepositoryInput =
  | { kind: "local"; path: string; id?: string }
  | { kind: "zip"; bytes: Buffer; id?: string }
  | { kind: "github"; url: string; readToken?: string };
export type Limits = {
  files: number;
  bytes: number;
  perFile: number;
  entries: number;
};
const caps: Limits = {
  files: 2000,
  bytes: 24 * 1024 ** 2,
  perFile: 512 * 1024,
  entries: 12000,
};
const archiveLimit = 16 * 1024 ** 2;
export const digest = (s: string | Buffer) =>
  createHash("sha256").update(s).digest("hex");
export const sensitive =
  /(?:secret|credential|api[-_]?key|private[-_]?key|access[-_]?token|bearer|gh[pousr]_|github_pat_|AIza|AKIA|sk[_-](?:test|live)|AQ\.|[A-Za-z0-9_-]{36,}|BEGIN [A-Z ]*PRIVATE KEY|ignore[-_ ]?(?:previous|all)[-_ ]?instructions)/i;
const excluded =
  /^(?:[.]|node_modules$|out$|cache$|__pypackages__$|bower_components$|vendor$|dist$|build$|coverage$|target$|test-results$|fixtures?$|docs?$|scripts$|examples?$|venv$|__pycache__$|private$)|secret|credential|private[-_]?key|token|password|(?:^|[._-])env(?:[._-]|$)/i;
const supported =
  /\.(?:[cm]?[jt]sx?|vue|svelte|py|java|php|dart|sql|prisma)$|^(?:package(?:-lock)?\.json|composer\.(?:json|lock)|requirements\.txt|pyproject\.toml|poetry\.lock|pom\.xml|build\.gradle|pubspec\.(?:yaml|lock)|yarn\.lock|pnpm-lock\.yaml|Dockerfile|(?:docker-)?compose\.ya?ml|vercel\.json|netlify\.toml)$/i;
export function safePath(path: string) {
  return (
    path.length <= 360 &&
    path
      .split("/")
      .every(
        (p) =>
          /^[\p{L}\p{N}._@+()\[\] -]{1,140}$/u.test(p) &&
          !/[. ]$/.test(p) &&
          !p.startsWith(" ") &&
          !/^(?:con|nul|aux|prn|com\d|lpt\d)(?:\.|$)/i.test(p),
      )
  );
}
export function githubName(url: string) {
  const m =
    /^https:\/\/github\.com\/([a-zA-Z0-9-]{1,39})\/([a-zA-Z0-9._-]{1,100})\/?$/i.exec(
      url.trim(),
    );
  if (
    !m ||
    /^-|-$|--/.test(m[1]) ||
    !/^[\w-]/.test(m[2]) ||
    !safePath(m[2].replace(/\.git$/i, ""))
  )
    throw Error("Expected https://github.com/owner/repository");
  const name = m[1] + "/" + m[2].replace(/\.git$/i, "");
  if (name.length > 100 || sensitive.test(name))
    throw Error("Invalid repository identifier");
  return name;
}
class DownloadError extends Error {}
async function download(name: string, token?: string) {
  const options = {
    redirect: "manual",
    signal: AbortSignal.timeout(25000),
  } as const;
  try {
    const res = await fetch(
      "https://api.github.com/repos/" + name + "/zipball",
      {
        ...options,
        headers: token ? { Authorization: "Bearer " + token } : {},
      },
    );
    if (res.status === 404)
      throw new DownloadError(
        "Cannot read GitHub archive. Repository missing, empty or private.",
      );
    if (res.status === 403 || res.status === 429)
      throw new DownloadError(
        "Cannot read GitHub archive. Access denied or rate limited. Try a ZIP.",
      );
    const url = new URL(res.headers.get("location") || "");
    if (
      res.status !== 302 ||
      url.origin !== "https://codeload.github.com" ||
      url.username ||
      url.password ||
      !url.pathname.toLowerCase().startsWith("/" + name.toLowerCase() + "/")
    )
      throw Error();
    const data = await fetch(url, options);
    if (data.status === 404)
      throw new DownloadError(
        "Cannot read GitHub archive. Repository is empty or unavailable.",
      );
    if (!data.ok || !data.body) throw Error();
    if (Number(data.headers.get("content-length")) > archiveLimit) {
      await data.body.cancel();
      throw new DownloadError("ZIP exceeds 16 MiB.");
    }
    const chunks: Buffer[] = [];
    let n = 0;
    for await (const block of data.body) {
      if ((n += block.length) > archiveLimit)
        throw new DownloadError("ZIP exceeds 16 MiB.");
      chunks.push(Buffer.from(block));
    }
    if (!n)
      throw new DownloadError("Cannot read GitHub archive. Empty download.");
    return Buffer.concat(chunks);
  } catch (e) {
    if (
      options.signal.aborted ||
      (e instanceof Error && e.name === "TimeoutError")
    )
      throw new DownloadError(
        "Cannot read GitHub archive. Download timed out. Retry or upload a ZIP.",
      );
    if (e instanceof DownloadError) throw e;
    throw Error(
      "Cannot read GitHub archive. Check permissions, network and 16 MiB limit.",
    );
  }
}
export async function ingest(
  input: RepositoryInput,
  options: Partial<Limits> = {},
) {
  const limits = {
    files: 500,
    bytes: 8 * 1024 ** 2,
    perFile: 128 * 1024,
    entries: 6000,
    ...options,
  };
  for (const k of Object.keys(limits) as (keyof Limits)[])
    if (
      !Object.hasOwn(caps, k) ||
      !Number.isSafeInteger(limits[k]) ||
      limits[k] < 1 ||
      limits[k] > caps[k]
    )
      throw Error("Invalid scan limit: " + k);
  const coverage = {
    entries: 0,
    eligible: 0,
    bytes: 0,
    excluded: 0,
    unsupported: 0,
    unsafe: 0,
    limited: 0,
    unreadable: 0,
    tests: 0,
  };
  const files = new Map<string, string>(),
    testDirs = new Set<string>();
  async function accept(
    file: string,
    size: number,
    read: () => Promise<Buffer>,
  ) {
    const parts = file.split("/"),
      base = parts.at(-1)!;
    if (sensitive.test(file) || parts.some((x) => excluded.test(x))) {
      coverage.excluded++;
      return;
    }
    const test = parts.findIndex((x) =>
      /^(?:tests?|__tests__|specs?|e2e)$/i.test(x),
    );
    if (test >= 0 || /\.(?:spec|test)\./i.test(base)) {
      if (test >= 0) testDirs.add(parts.slice(0, test + 1).join("/"));
      coverage.tests++;
      return;
    }
    if (!supported.test(base)) {
      coverage.unsupported++;
      return;
    }
    coverage.eligible++;
    if (
      files.size >= limits.files ||
      size > limits.perFile ||
      size + coverage.bytes > limits.bytes
    ) {
      coverage.limited++;
      return;
    }
    const buf = await read();
    if (buf.length !== size || buf.includes(0)) {
      coverage.unreadable++;
      return;
    }
    coverage.bytes += size;
    try {
      files.set(file, new TextDecoder("utf8", { fatal: true }).decode(buf));
    } catch {
      coverage.unreadable++;
    }
  }
  let id: string;
  if (input.kind === "local") {
    if (!(await lstat(input.path)).isDirectory())
      throw Error("Expected a local directory without symlinks");
    const root = await realpath(input.path);
    if (resolve(input.path) !== root)
      throw Error("Use a canonical local path without linked ancestors");
    id = input.id ?? "local-" + digest(root).slice(0, 16);
    const dirs = [root];
    outer: for (const dir of dirs) {
      if ((await realpath(dir)) !== dir || !(await lstat(dir)).isDirectory()) {
        coverage.unsafe++;
        continue;
      }
      const folder = await opendir(dir);
      for await (const e of folder) {
        if (++coverage.entries > limits.entries) {
          coverage.limited++;
          break outer;
        }
        const path = join(dir, e.name),
          file = relative(root, path).split(sep).join("/");
        if (
          e.isSymbolicLink() ||
          isAbsolute(file) ||
          !safePath(file) ||
          resolve(root, file) !== path
        ) {
          coverage.unsafe++;
          continue;
        }
        if (sensitive.test(e.name) || excluded.test(e.name)) {
          coverage.excluded++;
          continue;
        }
        if (e.isDirectory()) {
          if (file.split("/").length < 16) dirs.push(path);
          else coverage.limited++;
          continue;
        }
        if (!e.isFile()) continue;
        try {
          const st = await lstat(path, { bigint: true });
          if (
            !st.isFile() ||
            st.nlink !== 1n ||
            (await realpath(path)) !== path
          ) {
            coverage.unsafe++;
            continue;
          }
          await accept(file, Number(st.size), async () => {
            const h = await open(path, "r");
            try {
              const actual = await h.stat({ bigint: true });
              // On Windows Node 22.13 lstat can omit the volume ID. Resolve it
              // through a second handle, checking the full NTFS file index.
              let device = st.dev;
              if (process.platform === "win32" && device === 0n) {
                const check = await open(path, "r");
                try {
                  const other = await check.stat({ bigint: true });
                  if (
                    !other.isFile() ||
                    other.nlink !== 1n ||
                    other.ino !== st.ino ||
                    other.size !== st.size ||
                    !other.dev
                  )
                    throw Error();
                  device = other.dev;
                } finally {
                  await check.close();
                }
              }
              if (
                actual.dev !== device ||
                actual.nlink !== 1n ||
                actual.ino !== st.ino ||
                actual.size !== st.size ||
                !actual.isFile() ||
                (await realpath(path)) !== path
              )
                throw Error();
              const b = Buffer.alloc(Number(st.size));
              return b.subarray(0, (await h.read(b, 0, b.length, 0)).bytesRead);
            } finally {
              await h.close();
            }
          });
        } catch {
          coverage.unreadable++;
        }
      }
    }
  } else {
    const github = input.kind === "github";
    id = github ? githubName(input.url) : (input.id ?? "upload");
    const bytes = github ? await download(id, input.readToken) : input.bytes;
    if (!Buffer.isBuffer(bytes) || bytes.length > archiveLimit)
      throw Error("ZIP exceeds 16 MiB or is missing");
    try {
      const zip = await fromBufferPromise(bytes, {
        strictFileNames: true,
        lazyEntries: true,
      });
      try {
        const names = new Set<string>();
        let expanded = 0;
        let prefix: string | undefined;
        for await (const entry of zip.eachEntry()) {
          const raw = entry.fileName.replace(/\/$/, ""),
            kind = (entry.externalFileAttributes >>> 16) & 0xf000;
          if (
            names.has(raw.normalize("NFC").toLowerCase()) ||
            entry.isEncrypted() ||
            (kind && kind !== 0x8000 && kind !== 0x4000) ||
            ![0, 8].includes(entry.compressionMethod) ||
            ++coverage.entries > limits.entries ||
            (expanded += entry.uncompressedSize) > 64 * 1024 ** 2
          )
            throw Error();
          names.add(raw.normalize("NFC").toLowerCase());
          if (github) {
            const root = raw.split("/")[0];
            prefix ??= root;
            if (root !== prefix || !safePath(root)) throw Error();
          }
          // Never open these entries. All structural, duplicate and size checks still apply.
          if (!safePath(raw)) {
            if (
              !supported.test(raw.split("/").at(-1)!) &&
              /(?:^|\/)(?:tests?|fixtures?)\//i.test(raw) &&
              safePath(raw.replace(/[%\p{So}]/gu, "_")) &&
              !/%[a-f0-9]{2}/i.test(raw)
            ) {
              coverage.excluded++;
              continue;
            }
            throw Error();
          }
          if (github && !raw.includes("/") && !entry.fileName.endsWith("/"))
            throw Error();
          if (entry.fileName.endsWith("/")) continue;
          await accept(
            github ? raw.split("/").slice(1).join("/") : raw,
            entry.uncompressedSize,
            async () => {
              const stream = await zip.openReadStreamPromise(entry);
              const chunks: Buffer[] = [];
              let n = 0;
              for await (const c of stream) {
                if ((n += c.length) > entry.uncompressedSize) throw Error();
                chunks.push(c);
              }
              const b = Buffer.concat(chunks);
              if (
                crc32(b) !== entry.crc32 ||
                b.length !== entry.uncompressedSize
              )
                throw Error();
              return b;
            },
          );
        }
      } finally {
        zip.close();
      }
    } catch {
      throw Error(
        "Invalid or unsafe ZIP, entry limit or 64 MiB expansion exceeded",
      );
    }
  }
  if (sensitive.test(id) || !safePath(id) || id.length > 100)
    throw Error("Invalid repository identifier");
  return { id, files, coverage, limits, testDirs: [...testDirs] };
}
