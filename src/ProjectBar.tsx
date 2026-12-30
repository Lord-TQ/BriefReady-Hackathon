import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Save, Settings2, Users, Inbox, Trash2 } from "lucide-react";
import { api, saveProject, explain, type Snapshot } from "./projectApi";
import type { SessionProps } from "./RoleViews";
import { ask, Button, Dialog } from "./ui";
import { Rows } from "./Sharing";
export function ProjectBar({
  session: s,
  state,
  load,
}: {
  session: SessionProps;
  state: Snapshot;
  load: (t: string) => void;
}) {
  const saved = s.saved,
    id = saved?.id;
  const [msg, say] = useState(""),
    [busy, lock] = useState(false),
    [panel, open] = useState(""),
    [name, rename] = useState(s.projectName);
  const serialized = JSON.stringify([s.projectName, state]);
  const [last, mark] = useState(serialized);
  const dirty = last !== serialized;
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (saved?.state) mark(JSON.stringify([saved.name, saved.state]));
  }, [id, saved?.version]);
  async function run(task: () => Promise<void>) {
    lock(true);
    say("");
    try {
      await task();
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  function save(fork = false) {
    return run(async () => {
      const next = await saveProject(
        fork ? s.projectName.slice(0, 50) + " · Copy" : s.projectName,
        state,
        fork ? undefined : saved,
      );
      mark(JSON.stringify([next.name, state]));
      s.onSaved({ ...next, state });
      s.rename(next.name);
    });
  }
  const [slot, place] = useState<HTMLElement | null>(null);
  useEffect(() => place(document.getElementById("project-actions")), []);
  const away = ["Inactive", "Dashboard", "Projects", "Settings"];
  if (s.isSample || s.viewMode === "Client" || !slot || away.includes(s.role))
    return null;
  return createPortal(
    <div className="projectActions">
      <span className="savestate" data-dirty={dirty || undefined}>
        {busy
          ? "Working…"
          : dirty
            ? "Unsaved changes"
            : saved
              ? "Saved · v" + saved.version
              : "Local draft"}{" "}
        {saved && " · " + saved.role}
      </span>
      <Button disabled={busy} onClick={() => save()}>
        <Save />
        Save project
      </Button>
      <Button
        onClick={() => {
          rename(s.projectName);
          open("Project details");
        }}
      >
        <Settings2 />
        Manage
      </Button>
      {id && (
        <>
          <Button onClick={() => open("Developer inbox")}>
            <Inbox />
            Inbox
          </Button>
          {saved.role === "owner" && (
            <Button onClick={() => open("People and invitations")}>
              <Users />
              Share
            </Button>
          )}
        </>
      )}
      {msg && <p role="alert">{msg}</p>}
      {msg.includes("another tab") && (
        <>
          <Button disabled={busy} onClick={() => save(true)}>
            Save as new project
          </Button>
          <Button onClick={() => s.reload()}>Reload saved version</Button>
        </>
      )}
      {panel && (
        <Dialog title={panel} close={() => open("")}>
          {panel === "Project details" ? (
            <>
              <label>
                Project name
                <input
                  maxLength={60}
                  value={name}
                  onChange={(e) => rename(e.target.value)}
                />
              </label>
              <Button
                disabled={!name.trim() || busy}
                onClick={() => {
                  s.rename(name.trim());
                  open("");
                }}
              >
                Rename draft
              </Button>
              <p>Choose Save project to keep your edits on the server.</p>
              {id && (
                <>
                  <Button
                    onClick={() => {
                      open("");
                      s.reload();
                    }}
                  >
                    Reload saved version
                  </Button>
                  {saved.role === "owner" && (
                    <Button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          if (
                            !(await ask("Delete " + s.projectName + "?", {
                              body: "This permanently deletes the project and its records for everyone. It cannot be undone.",
                              yes: "Delete project",
                              danger: true,
                            }))
                          )
                            return;
                          await api("/" + id, { method: "DELETE" });
                          open("");
                          s.remove();
                        })
                      }
                    >
                      <Trash2 />
                      Delete project
                    </Button>
                  )}
                </>
              )}
              {msg && <p role="alert">{msg}</p>}
            </>
          ) : panel === "Developer inbox" ? (
            <Rows
              id={id!}
              load={(text) => {
                open("");
                load(text);
              }}
            />
          ) : (
            <People id={id!} />
          )}
        </Dialog>
      )}
    </div>,
    slot,
  );
}
function People({ id }: { id: string }) {
  const [data, set] = useState<{
      members: { id: string; role: string }[];
      invites: { role: string; expiresAt: string }[];
    }>(),
    [url, link] = useState(""),
    [msg, say] = useState(""),
    [busy, lock] = useState(false);
  const base = "/" + id;
  async function manage(role = "", remove = "") {
    lock(true);
    say("");
    try {
      if (role) {
        const r = await api(base + "/invites", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role }),
        });
        link(location.origin + "/#invite=" + r.token);
        say(
          role +
            " invitation · expires " +
            new Date(r.expiresAt).toLocaleString(),
        );
      }
      if (
        remove &&
        (await ask("Revoke this access?", { yes: "Revoke", danger: true }))
      ) {
        await api(base + remove, { method: "DELETE" });
        if (remove === "/invites") link("");
      }
      set(await api(base + "/people"));
    } catch (e) {
      say(explain(e));
    } finally {
      lock(false);
    }
  }
  useEffect(() => {
    void manage();
  }, [id]);
  return (
    <>
      <p>
        As owner you control access. Developers edit drafts and scan code.
        Clients can read shared records, send requests and make decisions.
      </p>
      {["developer", "client"].map((r) => (
        <Button key={r} disabled={busy} onClick={() => manage(r)}>
          Invite {r}
        </Button>
      ))}
      <p>Each link works once for seven days. Share it privately.</p>
      {url && (
        <>
          <input
            readOnly
            aria-label="Invitation link"
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <Button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                say("Invitation copied.");
              } catch {
                say("Select and copy the link above.");
              }
            }}
          >
            <Copy />
            Copy invitation
          </Button>
        </>
      )}
      <p role="status">{busy ? "Loading…" : msg}</p>
      <h3>Participants</h3>
      <p>Owner · You</p>
      {data?.members.map((m) => (
        <p key={m.id}>
          {m.role} · {m.id.slice(0, 8)}{" "}
          <Button
            disabled={busy}
            onClick={() => manage("", "/members/" + m.id)}
          >
            Remove
          </Button>
        </p>
      ))}
      <p>{data?.invites.length ?? 0} unused links</p>
      <Button
        disabled={busy || !data?.invites.length}
        onClick={() => manage("", "/invites")}
      >
        Cancel unused invitations
      </Button>
      <Button disabled={busy} onClick={() => manage()}>
        Refresh people
      </Button>
    </>
  );
}
