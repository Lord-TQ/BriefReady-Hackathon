import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { rekey, unlocks } from "./store";
import { decode } from "./vault";

// Changes the database key. Stopping at any point is safe: run it again and it
// carries on. The old key file is kept for older backups.
export function rotateKey(
  path: string,
  file: string,
  env: string | undefined,
  next: string | undefined,
) {
  if (!existsSync(path)) throw Error("There is no database at " + path + ".");
  if (env) {
    if (!next)
      throw Error(
        "DATABASE_KEY is set. Put the new key in NEXT_DATABASE_KEY first.",
      );
    const to = decode(next, "NEXT_DATABASE_KEY");
    if (!unlocks(path, to)) rekey(path, decode(env, "DATABASE_KEY"), to);
    return "Done. Set DATABASE_KEY to the new key and remove NEXT_DATABASE_KEY, then start the server.";
  }
  // The new key is on disk before anything is encrypted with it.
  const waiting = join(dirname(file), "next.key");
  if (!existsSync(waiting))
    writeFileSync(waiting, randomBytes(32).toString("base64") + "\n", {
      flag: "wx",
      mode: 0o600,
    });
  const to = decode(readFileSync(waiting, "utf8"), waiting);
  if (!unlocks(path, to))
    rekey(path, decode(readFileSync(file, "utf8"), file), to);
  const old = join(dirname(file), "old-" + Date.now() + ".key");
  if (existsSync(file)) renameSync(file, old);
  renameSync(waiting, file);
  return (
    "Done. " +
    file +
    " holds the new key. Back it up, then start the server. " +
    "The old key is beside it and only opens older backups."
  );
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  try {
    console.log(
      rotateKey(
        process.env.DATABASE_PATH || "data.local/briefready.db",
        "keys.local/database.key",
        process.env.DATABASE_KEY,
        process.env.NEXT_DATABASE_KEY,
      ),
    );
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
