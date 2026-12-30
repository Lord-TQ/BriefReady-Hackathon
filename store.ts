import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { vault, type KeySource, type Vault } from "./vault";

export type Role = "owner" | "developer" | "client";
export type Invited = Exclude<Role, "owner">;
export type Summary = {
  id: string;
  name: string;
  // What this browser may do with the project.
  role: Role;
  parentId: string | null;
  // Increases with every save. Send it back to detect a stale tab.
  version: number;
  // Findings still to settle. Null until a current analysis is saved.
  openCount: number | null;
  // The scope the client approved last, unless they took that back.
  approvedScope: number | null;
  // Records waiting for the client, and for a developer.
  pending: number;
  inbox: number;
  createdAt: string;
  updatedAt: string;
};
export type Kind =
  "scope" | "assumption" | "delivery" | "questions" | "request";
export type Decision =
  "approved" | "rejected" | "withdrawn" | "revoked" | "answered" | "handled";
export type Entry = {
  number: number;
  kind: Kind;
  title: string;
  // A newer scope or set of questions supersedes one that was still pending.
  status: "pending" | "superseded" | Decision;
  createdBy: Role;
  // The member who sent it. Null for the owner and for older records.
  sentBy: string | null;
  createdAt: string;
  decidedAt: string | null;
  // The client who decided or answered. Null when a developer closed it.
  decidedBy: string | null;
};
export type Changes = {
  name?: string;
  state?: string;
  openCount?: number | null;
};
export type Store = ReturnType<typeof openStore>;
type Row = Omit<Summary, "name"> & { name: Uint8Array };

// Append only. The position of a migration is its schema version. Names and
// states are encrypted. Counts, dates and links stay readable for queries.
const migrations = [
  `CREATE TABLE vault (proof BLOB NOT NULL) STRICT;
  CREATE TABLE projects (
    id TEXT PRIMARY KEY,
    workspace TEXT NOT NULL,
    name BLOB NOT NULL,
    parent_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
    version INTEGER NOT NULL DEFAULT 1,
    open_count INTEGER,
    state BLOB,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX projects_by_workspace ON projects(workspace, updated_at);
  CREATE INDEX projects_by_parent ON projects(parent_id);`,
  `CREATE TABLE members (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    workspace TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('developer', 'client')),
    joined_at TEXT NOT NULL,
    UNIQUE (project_id, workspace)
  ) STRICT;
  CREATE INDEX members_by_workspace ON members(workspace);
  CREATE TABLE invites (
    token TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('developer', 'client')),
    expires_at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX invites_by_project ON invites(project_id);`,
  `CREATE TABLE records (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('scope', 'assumption', 'delivery')),
    title BLOB NOT NULL,
    content BLOB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN
      ('pending', 'approved', 'rejected', 'withdrawn', 'superseded')),
    reply BLOB,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    PRIMARY KEY (project_id, number)
  ) STRICT;`,
  `CREATE TABLE scans (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    content BLOB NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (project_id, number)
  ) STRICT;`,
  // SQLite cannot change a CHECK, so the table is copied.
  `CREATE TABLE records_next (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN
      ('scope', 'assumption', 'delivery', 'questions', 'request')),
    title BLOB NOT NULL,
    content BLOB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending',
      'approved', 'rejected', 'withdrawn', 'superseded', 'answered',
      'handled')),
    reply BLOB,
    created_by TEXT NOT NULL,
    sent_by TEXT,
    created_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    PRIMARY KEY (project_id, number)
  ) STRICT;
  INSERT INTO records_next SELECT project_id, number, kind, title, content,
    status, reply, created_by, NULL, created_at, decided_by, decided_at
    FROM records;
  DROP TABLE records;
  ALTER TABLE records_next RENAME TO records;`,
  // A client can take back an approval.
  `CREATE TABLE records_next (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    number INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN
      ('scope', 'assumption', 'delivery', 'questions', 'request')),
    title BLOB NOT NULL,
    content BLOB NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending',
      'approved', 'rejected', 'withdrawn', 'superseded', 'answered',
      'handled', 'revoked')),
    reply BLOB,
    created_by TEXT NOT NULL,
    sent_by TEXT,
    created_at TEXT NOT NULL,
    decided_by TEXT,
    decided_at TEXT,
    PRIMARY KEY (project_id, number)
  ) STRICT;
  INSERT INTO records_next SELECT project_id, number, kind, title, content,
    status, reply, created_by, sent_by, created_at, decided_by, decided_at
    FROM records;
  DROP TABLE records;
  ALTER TABLE records_next RENAME TO records;`,
];
const entry = `number, kind, title, status, created_by AS createdBy,
  sent_by AS sentBy, created_at AS createdAt, decided_at AS decidedAt, decided_by AS decidedBy`;
const summary = `id, name, parent_id AS parentId, version, open_count AS openCount,
  (SELECT CASE status WHEN 'approved' THEN number END FROM records
   WHERE project_id = projects.id AND kind = 'scope'
   AND status IN ('approved', 'revoked')
   ORDER BY number DESC LIMIT 1) AS approvedScope,
  (SELECT count(*) FROM records WHERE project_id = projects.id
   AND status = 'pending' AND kind <> 'request') AS pending,
  (SELECT count(*) FROM records WHERE project_id = projects.id
   AND (status = 'answered' OR status = 'pending' AND kind = 'request'))
   AS inbox,
  created_at AS createdAt, updated_at AS updatedAt`;
// Every read goes through these, so a browser finds only projects it owns or
// has joined.
const visible = `FROM projects WHERE (workspace = :workspace OR id IN
  (SELECT project_id FROM members WHERE workspace = :workspace))`;
const role = `CASE WHEN workspace = :workspace THEN 'owner' ELSE
  (SELECT role FROM members
   WHERE project_id = projects.id AND workspace = :workspace) END AS role`;
// Every encrypted column, and the SQL for the context that ties a value to its
// place. A key change goes through this list.
export const sealed = [
  ["vault", "proof", "'vault'"],
  ["projects", "name", "'name:' || id"],
  ["projects", "state", "'state:' || id"],
  ["records", "title", "'title:' || project_id || ':' || number"],
  ["records", "content", "'content:' || project_id || ':' || number"],
  ["records", "reply", "'reply:' || project_id || ':' || number"],
  ["scans", "content", "'scan:' || project_id || ':' || number"],
] as const;
export const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

function connect(path: string) {
  const db = new DatabaseSync(path);
  // Wait for another server's save. Node 22.13 ignores the timeout option.
  db.exec("PRAGMA busy_timeout = 2000");
  // Overwrite deleted data instead of leaving it in free pages.
  db.exec("PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;");
  return db;
}
// Encrypts everything again with another key, or changes nothing.
export function rekey(path: string, from: Buffer, to: Buffer) {
  const db = connect(path);
  const old = prepare(db, () => from);
  const next = vault(to);
  try {
    db.exec("BEGIN IMMEDIATE");
    for (const [table, column, context] of sealed) {
      const rows = db
        .prepare(
          `SELECT rowid AS row, ${context} AS context FROM ${table}
           WHERE ${column} IS NOT NULL`,
        )
        .all() as { row: number; context: string }[];
      const read = db.prepare(
        `SELECT ${column} AS value FROM ${table} WHERE rowid = ?`,
      );
      const write = db.prepare(
        `UPDATE ${table} SET ${column} = ? WHERE rowid = ?`,
      );
      for (const { row, context } of rows) {
        const { value } = read.get(row) as { value: Uint8Array };
        write.run(next.seal(old.open(value, context), context), row);
      }
    }
    db.exec("COMMIT");
  } finally {
    // Closing undoes an unfinished change.
    db.close();
  }
}
// Whether this key opens the database. Changes nothing.
export function unlocks(path: string, key: Buffer) {
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const { proof } = db.prepare("SELECT proof FROM vault").get() as {
      proof: Uint8Array;
    };
    vault(key).open(proof, "vault");
    return true;
  } catch {
    return false;
  } finally {
    db.close();
  }
}

export function openStore(path: string, key: KeySource) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = connect(path);
  const { seal: encrypt, open } = prepare(db, key);
  // A server left running through a key change must not write with the old key.
  const opened = (
    db.prepare("SELECT proof FROM vault").get() as { proof: Uint8Array }
  ).proof;
  const same = db.prepare("SELECT 1 FROM vault WHERE proof = ?");
  const seal = (text: string, context: string) => {
    if (!same.get(opened))
      // The code is what the server log shows.
      throw Object.assign(Error("The database key was changed."), {
        code: "KEY_CHANGED_RESTART_SERVER",
      });
    return encrypt(text, context);
  };
  const list = db.prepare(
    `SELECT ${summary}, ${role} ${visible}
     ORDER BY updated_at DESC, rowid DESC`,
  );
  const one = db.prepare(
    `SELECT ${summary}, ${role}, state ${visible} AND id = :id`,
  );
  const access = db.prepare(`SELECT ${role} ${visible} AND id = :id`);
  const insert = db.prepare(
    `INSERT INTO projects
     (id, workspace, name, parent_id, open_count, state, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING ${summary}, 'owner' AS role`,
  );
  const save = db.prepare(
    `UPDATE projects SET name = ?, open_count = ?, state = ?,
     updated_at = ?, version = version + 1
     WHERE id = ? AND version = ? RETURNING ${summary}`,
  );
  const erase = db.prepare(
    "DELETE FROM projects WHERE workspace = ? AND id = ?",
  );
  // Several statements that must all happen, or none. Encrypt inside one, so a
  // key change cannot land between encrypting and writing.
  function atomic<T>(run: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const value = run();
      db.exec("COMMIT");
      return value;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  const named = (row: unknown): Summary => {
    const { name, ...rest } = row as Row;
    return { ...rest, name: open(name, "name:" + rest.id) };
  };
  const titled = (id: string, row: unknown): Entry => {
    const { title, ...rest } = row as Omit<Entry, "title"> & {
      title: Uint8Array;
    };
    return { ...rest, title: open(title, "title:" + id + ":" + rest.number) };
  };
  const get = (workspace: string, id: string) => {
    const row = one.get({ workspace, id }) as
      (Row & { state: Uint8Array | null }) | undefined;
    if (!row) return;
    const { state, ...rest } = row;
    return { ...named(rest), state: state && open(state, "state:" + id) };
  };
  return {
    get,
    list: (workspace: string) => list.all({ workspace }).map(named),
    role: (workspace: string, id: string) =>
      (access.get({ workspace, id }) as { role: Role } | undefined)?.role,
    create(
      workspace: string,
      {
        name,
        parentId,
        state,
        openCount,
      }: Changes & {
        name: string;
        parentId?: string;
      },
    ) {
      const now = new Date().toISOString();
      const id = randomUUID();
      return atomic(() =>
        named(
          insert.get(
            id,
            workspace,
            seal(name, "name:" + id),
            parentId ?? null,
            openCount ?? null,
            state === undefined ? null : seal(state, "state:" + id),
            now,
            now,
          ),
        ),
      );
    },
    // Undefined when the project is gone or a newer version is already saved.
    // Check the role first.
    update: (
      workspace: string,
      id: string,
      version: number,
      changes: Changes,
    ) =>
      atomic(() => {
        const saved = get(workspace, id);
        if (!saved) return;
        const next = changes.state === undefined ? saved : changes;
        const row = save.get(
          seal(changes.name ?? saved.name, "name:" + id),
          next.openCount ?? null,
          next.state == null ? null : seal(next.state, "state:" + id),
          new Date().toISOString(),
          id,
          version,
        );
        return row && named({ ...row, role: saved.role });
      }),
    remove: (workspace: string, id: string) =>
      erase.run(workspace, id).changes > 0,
    member: (workspace: string, id: string) =>
      (
        db
          .prepare(
            "SELECT id FROM members WHERE project_id = ? AND workspace = ?",
          )
          .get(id, workspace) as { id: string } | undefined
      )?.id ?? null,
    // Records are frozen once sent. Only their decision is added later.
    submit(
      id: string,
      { kind, title, content }: { kind: Kind; title: string; content: string },
      by: Role,
      sender: string | null,
    ) {
      return atomic(() => {
        const now = new Date().toISOString();
        const { number } = db
          .prepare(
            `SELECT coalesce(max(number), 0) + 1 AS number FROM records
             WHERE project_id = ?`,
          )
          .get(id) as { number: number };
        if (kind === "scope" || kind === "questions")
          db.prepare(
            `UPDATE records SET status = 'superseded', decided_at = ?
             WHERE project_id = ? AND kind = ? AND status = 'pending'`,
          ).run(now, id, kind);
        const at = id + ":" + number;
        return titled(
          id,
          db
            .prepare(
              `INSERT INTO records (project_id, number, kind, title, content,
               created_by, sent_by, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)
               RETURNING ${entry}`,
            )
            .get(
              id,
              number,
              kind,
              seal(title, "title:" + at),
              seal(content, "content:" + at),
              by,
              sender,
              now,
            ),
        );
      });
    },
    // Undefined when the record is missing or no longer in the "from" status.
    // Handling an answer keeps the client's words, name and time.
    decide(
      id: string,
      number: number,
      from: Entry["status"],
      status: Decision,
      reply: string | undefined,
      workspace: string,
    ) {
      return atomic(() => {
        const row = db
          .prepare(
            `UPDATE records SET status = ?, reply = coalesce(?, reply),
           decided_at = coalesce(decided_at, ?),
           decided_by = coalesce(decided_by, (SELECT id FROM members
             WHERE project_id = records.project_id AND workspace = ?
             AND role = 'client'))
           WHERE project_id = ? AND number = ? AND status = ?
           RETURNING ${entry}`,
          )
          .get(
            status,
            reply === undefined
              ? null
              : seal(reply, "reply:" + id + ":" + number),
            new Date().toISOString(),
            workspace,
            id,
            number,
            from,
          );
        return row && titled(id, row);
      });
    },
    records: (id: string) =>
      db
        .prepare(
          `SELECT ${entry} FROM records WHERE project_id = ?
           ORDER BY number DESC`,
        )
        .all(id)
        .map((row) => titled(id, row)),
    record(id: string, number: number) {
      const row = db
        .prepare(
          `SELECT ${entry}, content, reply FROM records
           WHERE project_id = ? AND number = ?`,
        )
        .get(id, number);
      if (!row) return;
      const { content, reply, ...rest } = row;
      const at = id + ":" + number;
      return {
        ...titled(id, rest),
        content: JSON.parse(open(content as Uint8Array, "content:" + at)),
        reply: reply && JSON.parse(open(reply as Uint8Array, "reply:" + at)),
      };
    },
    // Keeps the newest ten. A scan can be repeated from its source.
    addScan: (id: string, content: string) =>
      atomic(() => {
        const { number } = db
          .prepare(
            `SELECT coalesce(max(number), 0) + 1 AS number FROM scans
             WHERE project_id = ?`,
          )
          .get(id) as { number: number };
        db.prepare("INSERT INTO scans VALUES (?, ?, ?, ?)").run(
          id,
          number,
          seal(content, "scan:" + id + ":" + number),
          new Date().toISOString(),
        );
        db.prepare(
          "DELETE FROM scans WHERE project_id = ? AND number <= ?",
        ).run(id, number - 10);
        return number;
      }),
    scans: (id: string) =>
      db
        .prepare(
          `SELECT number, content, created_at AS createdAt FROM scans
           WHERE project_id = ? ORDER BY number DESC`,
        )
        .all(id)
        .map((row) => ({
          number: row.number as number,
          createdAt: row.createdAt as string,
          content: open(
            row.content as Uint8Array,
            "scan:" + id + ":" + row.number,
          ),
        })),
    scan(id: string, number: number) {
      const row = db
        .prepare(
          "SELECT content FROM scans WHERE project_id = ? AND number = ?",
        )
        .get(id, number);
      return (
        row && open(row.content as Uint8Array, "scan:" + id + ":" + number)
      );
    },
    // The link works once. Only a hash of its token is stored.
    invite(id: string, role: Invited, days = 7) {
      const token = randomBytes(32).toString("base64url");
      const now = Date.now();
      const expiresAt = new Date(now + days * 86400000).toISOString();
      db.prepare("DELETE FROM invites WHERE expires_at <= ?").run(
        new Date(now).toISOString(),
      );
      db.prepare("INSERT INTO invites VALUES (?, ?, ?, ?)").run(
        digest(token),
        id,
        role,
        expiresAt,
      );
      return { token, role, expiresAt };
    },
    // Returns the project, "member" for someone who already has access, or
    // undefined for a link that is wrong, used, revoked or expired.
    join: (workspace: string, token: string) =>
      atomic(() => {
        const invite = db
          .prepare(
            `SELECT project_id AS id, role FROM invites
             WHERE token = ? AND expires_at > ?`,
          )
          .get(digest(token), new Date().toISOString()) as
          { id: string; role: Invited } | undefined;
        if (!invite) return;
        if (access.get({ workspace, id: invite.id })) return "member" as const;
        db.prepare("INSERT INTO members VALUES (?, ?, ?, ?, ?)").run(
          randomUUID(),
          invite.id,
          workspace,
          invite.role,
          new Date().toISOString(),
        );
        db.prepare("DELETE FROM invites WHERE token = ?").run(digest(token));
        return invite;
      }),
    people: (id: string) => ({
      members: db
        .prepare(
          `SELECT id, role, joined_at AS joinedAt FROM members
           WHERE project_id = ? ORDER BY joined_at, rowid`,
        )
        .all(id) as { id: string; role: Invited; joinedAt: string }[],
      invites: db
        .prepare(
          `SELECT role, expires_at AS expiresAt FROM invites
           WHERE project_id = ? AND expires_at > ? ORDER BY expires_at`,
        )
        .all(id, new Date().toISOString()) as {
        role: Invited;
        expiresAt: string;
      }[],
    }),
    expel: (id: string, member: string) =>
      db
        .prepare("DELETE FROM members WHERE project_id = ? AND id = ?")
        .run(id, member).changes > 0,
    revokeInvites: (id: string) =>
      void db.prepare("DELETE FROM invites WHERE project_id = ?").run(id),
    close: () => db.close(),
  };
}

// Creates or upgrades the tables and proves the key fits them. The write lock
// comes first, so two servers cannot both create the tables or a key.
function prepare(db: DatabaseSync, key: KeySource): Vault {
  db.exec("BEGIN IMMEDIATE");
  try {
    const { user_version } = db.prepare("PRAGMA user_version").get() as {
      user_version: number;
    };
    if (user_version > migrations.length)
      throw Error(
        "This database was created by a newer version of BriefReady. Update the app or set DATABASE_PATH to another file.",
      );
    for (const step of migrations.slice(user_version)) db.exec(step);
    const row = db.prepare("SELECT proof FROM vault").get() as
      { proof: Uint8Array } | undefined;
    const safe = vault(key(!row));
    if (row)
      try {
        safe.open(row.proof, "vault");
      } catch {
        throw Error(
          "The database key does not match this database. Restore the original key or set DATABASE_PATH to another file.",
        );
      }
    else
      db.prepare("INSERT INTO vault VALUES (?)").run(
        safe.seal("BriefReady", "vault"),
      );
    db.exec("PRAGMA user_version = " + migrations.length + "; COMMIT");
    return safe;
  } catch (error) {
    db.exec("ROLLBACK");
    db.close();
    throw error;
  }
}
