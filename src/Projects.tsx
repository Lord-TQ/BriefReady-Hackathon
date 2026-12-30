import { Chrome, Dashboard } from "./WorkspaceChrome";
import { api, listProjects, restore, explain, type Saved } from "./projectApi";
import { juniper } from "./juniper";
import { join } from "./origin";
import { Account } from "./Account";
import type { SessionProps } from "./RoleViews";
import { useEffect, useState, type ComponentType } from "react";
import { Dialog, Button, Card, Field } from "./ui";
import "./product.css";

export type Project = {
  intent?: string;
  generation?: number;
  ready?: number;
  blocked?: number;
  name: string;
  saved?: Saved;
  demo?: boolean;
  demoChild?: boolean;
  parent?: number;
  seed?: string;
  openCount?: number;
  activity: string;
};
const initial: Project[] = [
  { name: "My project", activity: "New draft" },
  { name: "Juniper Studio", demo: true, activity: "Homepage review" },
];
export function Projects({
  Workspace,
}: {
  Workspace: ComponentType<
    SessionProps & {
      initialText: string;
      update: (count?: number, ready?: number, blocked?: number) => void;
    }
  >;
}) {
  const [page, go] = useState(
      location.search.includes("view=request") ? "Requirements" : "Dashboard",
    ),
    [mode, setMode] = useState("Developer"),
    [intent, setIntent] = useState("New product"),
    [connect, setConnect] = useState(false),
    [restart, reset] = useState(0);
  const [projects, setProjects] = useState(initial);
  const [active, select] = useState(0);
  const [draft, setDraft] = useState("");

  const [creating, create] = useState(false);
  const [remote, setRemote] = useState<Saved[]>([]),
    [loading, setLoading] = useState(false),
    [problem, setProblem] = useState("");
  async function browse(id?: string) {
    setLoading(true);
    setProblem("");
    try {
      if (!id) {
        const items = await listProjects();
        setRemote(items);
        if (!items.length) setProblem("No saved projects in this browser.");
        return;
      }
      const existing = projects.findIndex((p) => p.saved?.id === id);
      if (existing >= 0) {
        open(existing);
        return;
      }
      const saved = await restore(id);
      setProjects((list) => [
        ...list,
        { saved, name: saved.name, activity: "Saved on server" },
      ]);
      open(projects.length);
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    const id = location.hash.match(/^#project=([a-f0-9-]{36})$/)?.[1];
    if (id) void browse(id);
  }, []);
  useEffect(() => {
    if (page === "POST" && projects[active].saved)
      void listProjects()
        .then(setRemote)
        .catch((e) => setProblem(explain(e)));
  }, [page, active]);
  async function createSaved(name: string, source = "", parentId?: string) {
    if (
      loading ||
      !confirm(
        parentId
          ? "Save this support request as a linked project? Invite clients separately."
          : "Create a saved Juniper project? Use Share to invite a client in another browser, then open Inbox for the clothing request.",
      )
    )
      return;
    setLoading(true);
    setProblem("");
    try {
      await listProjects();
      const child = await api("", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          parentId,
          state: { source, sourceRevision: 1 },
        }),
      });
      await browse(child.id);
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setLoading(false);
    }
  }
  const name = projects[active].name;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, active]);
  useEffect(() => {
    const id = projects[active]?.saved?.id;
    if (id && page !== "Dashboard" && page !== "Projects")
      history.replaceState(null, "", "#project=" + id);
    else if (location.hash.startsWith("#project="))
      history.replaceState(null, "", location.pathname + location.search);
  }, [active, page, projects[active]?.saved?.id]);
  function update(i: number, changes: Partial<Project>) {
    setProjects((list) =>
      list.map((p, j) => (j === i ? { ...p, ...changes } : p)),
    );
  }
  function open(i: number) {
    addVisit((list) => (list.includes(i) ? list : [...list, i]));
    select(i);
    go("Requirements");
  }
  const [visited, addVisit] = useState([0]);

  const dashboard = page === "Dashboard" || page === "Projects";
  const inWorkspace = !dashboard && page !== "Settings";
  const [intake, jump] = useState(0);
  function visit(v: string) {
    if (v === "Requirements") jump((x) => x + 1);
    if (v === "Developer" || v === "Client") setMode(v);
    if (v === "Insights" || v === "Dependencies") setMode("Developer");
    go(v);
  }
  const shell = {
    page,
    active,
    go: visit,
    mode,
    setMode,
    projects,
    open,
    start: () => {
      setIntent("New product");
      setConnect(false);
      create(true);
    },
  };
  return (
    <div className="studioShell">
      <Chrome {...shell} />
      <div className="canvas">
        {!dashboard && problem && <p role="alert">{problem}</p>}
        {loading && <p role="status">Opening projects…</p>}
        {dashboard && (
          <Dashboard
            {...shell}
            remote={remote}
            loading={loading}
            load={() => browse()}
            problem={problem}
            browse={browse}
            live={() => createSaved("Juniper Studio · Live")}
            showGraph={() => {
              open(1);
              visit("Dependencies");
            }}
          />
        )}
        {inWorkspace && (
          <div className="stagebar wrap">
            <div>
              {[
                ["PRE", "Planning"],
                ["MID", "Development"],
                ["POST", "Maintenance"],
              ].map(([k, t]) => (
                <button
                  key={k}
                  aria-current={
                    k ===
                    (page === "POST"
                      ? "POST"
                      : ["MID", "Replay"].includes(page)
                        ? "MID"
                        : "PRE")
                      ? "step"
                      : undefined
                  }
                  onClick={() => go(k)}
                >
                  <b>{k}</b>
                  {t}
                </button>
              ))}
            </div>
            <small>
              {projects[active].demo
                ? "Fictional demo"
                : projects[active].saved
                  ? "Server project"
                  : "Session draft"}
            </small>
          </div>
        )}
        {active === 1 && inWorkspace && (
          <div className="walk wrap">
            <strong>Juniper Studio · Demo</strong>
            <button onClick={() => visit("Requirements")}>1 Request</button>
            <button onClick={() => go("Decisions")}>2 Clarify</button>
            <button onClick={() => go("Brief")}>3 Brief</button>
            <button onClick={() => visit("Developer")}>4 Handoff</button>
            <button onClick={() => go("MID")}>5 Review</button>
            <button onClick={() => go("POST")}>6 Support</button>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Restart the fictional demo? Demo edits will be discarded. Linked support drafts stay available.",
                  )
                ) {
                  reset((v) => v + 1);
                  update(1, { ...initial[1], openCount: undefined });
                  go("Requirements");
                }
              }}
            >
              Restart
            </button>
          </div>
        )}
        {projects.map(
          (p, i) =>
            visited.includes(i) && (
              <div
                key={i === 1 ? "demo" + restart : i + "-" + (p.generation ?? 0)}
                hidden={!inWorkspace || active !== i}
              >
                <Workspace
                  saved={p.saved}
                  rename={(name) => update(i, { name })}
                  reload={async () => {
                    if (
                      !p.saved ||
                      !confirm(
                        "Discard local edits and reopen the saved version?",
                      )
                    )
                      return;
                    try {
                      const saved = await restore(p.saved.id);
                      update(i, {
                        name: saved.name,
                        saved,
                        generation: (p.generation ?? 0) + 1,
                      });
                      open(i);
                    } catch (e) {
                      alert(explain(e));
                    }
                  }}
                  remove={() => {
                    setRemote((old) => old.filter((r) => r.id !== p.saved?.id));
                    setProjects((old) =>
                      old.map((v, j) =>
                        j === i
                          ? {
                              ...initial[0],
                              generation: (p.generation ?? 0) + 1,
                            }
                          : v,
                      ),
                    );
                    go("Projects");
                  }}
                  onSaved={(saved) =>
                    update(i, { saved, activity: "Saved snapshot" })
                  }
                  intake={intake}
                  maintenance={!!p.saved?.parentId || p.parent !== undefined}
                  intent={p.intent}
                  viewMode={mode}
                  role={i === active ? page : "Inactive"}
                  previous={
                    p.saved?.parentId
                      ? () => browse(p.saved!.parentId!)
                      : p.parent === undefined
                        ? undefined
                        : () => open(p.parent!)
                  }
                  history={
                    p.saved
                      ? remote
                          .filter((x) => x.parentId === p.saved!.id)
                          .map((x) => ({
                            name: x.name,
                            open: () => browse(x.id),
                          }))
                      : projects.flatMap((child, j) =>
                          child.parent === i
                            ? [{ name: child.name, open: () => open(j) }]
                            : [],
                        )
                  }
                  startCycle={(kind, text) => {
                    if (p.saved) {
                      void createSaved(
                        p.name.slice(0, 32) +
                          " · " +
                          kind +
                          " " +
                          (remote.filter((x) => x.parentId === p.saved!.id)
                            .length +
                            1),
                        text,
                        p.saved.id,
                      );
                      return;
                    }
                    const count =
                      projects.filter((x) => x.parent === i).length + 1;
                    setProjects([
                      ...projects,
                      {
                        demoChild: p.demo || p.demoChild,
                        name: p.name.slice(0, 32) + " · " + kind + " " + count,
                        parent: i,
                        seed: text,
                        activity: "New maintenance cycle",
                      },
                    ]);
                    open(projects.length);
                  }}
                  navigate={visit}
                  projectName={p.name}
                  isSample={!!(p.demo || p.demoChild)}
                  workspace={() => go("Requirements")}
                  initialText={p.seed ?? (p.demo ? join(juniper) : "")}
                  update={(openCount, ready, blocked) =>
                    update(i, {
                      openCount,
                      ready,
                      blocked,
                      activity:
                        openCount === undefined
                          ? "Request edited"
                          : "Analysis reviewed",
                    })
                  }
                />
              </div>
            ),
        )}
        {page === "Settings" && (
          <main className="wrap project-page">
            <h1>Project settings</h1>
            <Card>
              <Field
                label="Session project name"
                value={name}
                maxLength={60}
                onChange={(e) =>
                  update(active, { name: e.target.value || "Untitled" })
                }
              />
              <Button onClick={() => go("Requirements")}>
                Open requirements
              </Button>
            </Card>
            <Account />
          </main>
        )}
        {creating && (
          <Dialog title="New project" close={() => create(false)}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!draft.trim()) return;
                setProjects([
                  ...projects,
                  { name: draft.trim(), activity: intent, intent },
                ]);
                setDraft("");
                create(false);
                open(projects.length);
                if (connect && intent !== "New product") visit("Insights");
              }}
            >
              <Field
                autoFocus
                label="Project name"
                maxLength={60}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <h3>What do you need?</h3>
              <div className="intentGrid">
                {[
                  "New product",
                  "Update an app",
                  "Fix bugs",
                  "Add features",
                  "Redesign",
                  "Maintenance",
                ].map((x) => (
                  <Button
                    key={x}
                    aria-pressed={intent === x}
                    onClick={() => setIntent(x)}
                  >
                    {x}
                  </Button>
                ))}
              </div>
              {intent !== "New product" && (
                <label className="connectCheck">
                  <input
                    type="checkbox"
                    checked={connect}
                    onChange={(e) => setConnect(e.target.checked)}
                  />
                  Start with a GitHub repository or ZIP
                </label>
              )}
              <Button
                className="primary"
                type="submit"
                disabled={!draft.trim()}
              >
                Create project
              </Button>
            </form>
          </Dialog>
        )}
      </div>
    </div>
  );
}
