import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export type KeySource = (create: boolean) => Buffer;

// DATABASE_KEY wins. Otherwise a key file is made with a new database. It sits
// outside the database folder, so copying one does not reveal the other.
export const databaseKey =
  (env: string | undefined, file: string): KeySource =>
  (create) => {
    if (env) return decode(env, "DATABASE_KEY");
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      if (!create)
        throw Error(
          "Saved projects are encrypted and their key is missing. Restore " +
            file +
            " or set DATABASE_KEY.",
        );
      const key = randomBytes(32);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, key.toString("base64") + "\n", {
        flag: "wx",
        mode: 0o600,
      });
      return key;
    }
    return decode(text, file);
  };
export function decode(text: string, name: string) {
  const key = Buffer.from(text.trim(), "base64");
  if (key.length !== 32)
    throw Error(name + " must hold 32 random bytes in base64.");
  return key;
}

// AES-256-GCM. The context ties a value to its row and column, so stored values
// cannot be swapped between projects without failing to open.
export function vault(key: Buffer) {
  return {
    seal(text: string, context: string) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(context));
      const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), data]);
    },
    open(sealed: Uint8Array, context: string) {
      const bytes = Buffer.from(sealed);
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        bytes.subarray(0, 12),
        { authTagLength: 16 },
      );
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return Buffer.concat([
        decipher.update(bytes.subarray(28)),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}
export type Vault = ReturnType<typeof vault>;
