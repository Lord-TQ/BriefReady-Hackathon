import { useEffect, useState, type ComponentType } from "react";
import {
  Bug,
  LifeBuoy,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import { Chrome } from "./WorkspaceChrome";
import { Home } from "./Home";
import {
  api,
  listProjects,
  restore,
  explain,
  type Listed,
  type Saved,
} from "./projectApi";
import { juniper } from "./juniper";
import { join, type Part } from "./origin";
import { Settings } from "./Account";
import type { SessionProps } from "./RoleViews";
import { ask, Dialog, Button, Field, Questions, useTheme } from "./ui";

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
  // Attachments behind the seed text, and whether to analyse it on opening.
  origin?: Part[];
  run?: boolean;
  openCount?: number;
  activity: string;
  // Where this project was left, so reopening it carries on from there.
  page?: string;
};
const blank = "New draft";
const initial: Project[] = [
  { name: "My project", activity: blank },
  { name: "Juniper Studio", demo: true, activity: "Homepage review" },
];
const outside = ["Dashboard", "Projects", "Settings"];

// "Hi! Build a website for my salon, with…" becomes "Build a website for my salon".
function nameFrom(text: string) {
  const line =
    text
      .split(/[\n.!?,;:]+/)
      .map((s) => s.trim())
      .find((s) => s.split(/\s+/).length > 2) ?? text.trim();
  const words = line.split(/\s+/);
  let name = "";
  for (const word of words) {
    if ((name + " " + word).length > 42) break;
    name += (name ? " " : "") + word;
  }
  name = name.replace(
    /(?:\s(?:a|an|the|for|with|and|to|of|my|our|in|on))+$/i,
    "",
  );
  return name ? name[0].toUpperCase() + name.slice(1) : "New request";
}

type Place = { page: string; active: number };
const intents = [
  ["New product", Sparkles],
  ["Update an app", RefreshCw],
  ["Fix bugs", Bug],
  ["Add features", Plus],
  ["Redesign", Palette],
  ["Maintenance", LifeBuoy],
] as const;

export function Projects({
  Workspace,
}: {
  Workspace: ComponentType<
    SessionProps & {
      initialText: string;
      initialOrigin?: Part[];
      run?: boolean;
      update: (count?: number, ready?: number, blocked?: number) => void;
    }
  >;
}) {
  const [theme, setTheme] = useTheme();
  const [{ page, active }, move] = useState<Place>({
    page: location.search.includes("view=request")
      ? "Requirements"
      : "Dashboard",
    active: 0,
  });
  const [mode, setMode] = useState("Developer"),
    [intent, setIntent] = useState<string>("New product"),
    [connect, setConnect] = useState(false),
    [restart, reset] = useState(0);
  const [projects, setProjects] = useState(initial);
  const [visited, addVisit] = useState([0]);
  const [draft, setDraft] = useState("");
  const [creating, create] = useState(false);
  const [remote, setRemote] = useState<Listed[]>([]),
    [loading, setLoading] = useState(false),
    [problem, setProblem] = useState("");
  const inWorkspace = !outside.includes(page);

  // Every screen is a history entry, so Back returns to the previous one.
  function go(next: string, i = active) {
    if (next !== page || i !== active)
      history.pushState({ briefready: { page: next, active: i } }, "");
    move({ page: next, active: i });
    setProblem("");
    if (!outside.includes(next)) update(i, { page: next });
  }
  useEffect(() => {
    const back = (e: PopStateEvent) => {
      if (e.state?.briefready) move(e.state.briefready);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  const id = projects[active]?.saved?.id;
  useEffect(() => {
    // An invitation or project link in the address is read before this runs.
    const path = location.pathname + location.search;
    history.replaceState(
      { briefready: { page, active } },
      "",
      id && inWorkspace ? path + "#project=" + id : path,
    );
  }, [active, page, id]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, active]);

  function update(i: number, changes: Partial<Project>) {
    setProjects((list) =>
      list.map((p, j) => (j === i ? { ...p, ...changes } : p)),
    );
  }
  function open(i: number, target?: string) {
    addVisit((list) => (list.includes(i) ? list : [...list, i]));
    go(target ?? projects[i]?.page ?? "Requirements", i);
  }
  function add(project: Project, target?: string) {
    setProjects((list) => [...list, project]);
    open(projects.length, target);
  }
  function visit(v: string) {
    if (v === "Developer" || v === "Client") setMode(v);
    if (["Insights", "Dependencies", "Readiness"].includes(v))
      setMode("Developer");
    go(v);
  }

  async function load() {
    setLoading(true);
    setProblem("");
    try {
      setRemote(await listProjects());
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setLoading(false);
    }
  }
  async function browse(id: string) {
    const existing = projects.findIndex((p) => p.saved?.id === id);
    if (existing >= 0) return open(existing);
    setLoading(true);
    setProblem("");
    try {
      const saved = await restore(id);
      add(
        { saved, name: saved.name, activity: "Saved on server" },
        saved.state?.result ? "Analysis" : "Requirements",
      );
    } catch (e) {
      setProblem(explain(e));
    } finally {
      setLoading(false);
    }
  }
  const [linked] = useState(
    () => location.hash.match(/^#project=([a-f0-9-]{36})$/)?.[1],
  );
  useEffect(() => {
    if (linked) void browse(linked);
  }, []);
  useEffect(() => {
    const saved = projects[active].saved;
    if (page === "Dashboard" || page === "Projects") {
      // Offline drafts do not need the service, so Home stays quiet about it.
      if (page === "Projects") void load();
      else void listProjects().then(setRemote, () => {});
    } else if (page === "POST" && saved)
      void listProjects()
        .then(setRemote)
        .catch((e) => setProblem(explain(e)));
  }, [page, active]);

  async function createSaved(name: string, source = "", parentId?: string) {
    if (loading) return;
    const agreed = await (parentId
      ? ask("Start a linked project?", {
          body: "This saves the support request as its own project. Invite the client to it separately.",
          yes: "Start project",
        })
      : ask("Create a live Juniper project?", {
          body: "This saves a real project on the server. Use Share to invite a client in another browser, then open Inbox for their request.",
          yes: "Create project",
        }));
    if (!agreed) return;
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
  function begin(text: string, origin: Part[] | undefined, run: boolean) {
    const project: Project = {
      name: nameFrom(text),
      seed: text,
      origin,
      run,
      activity: blank,
    };
    // Reuse the empty starter project instead of leaving it behind.
    const [first] = projects;
    if (first.activity === blank && !first.saved && !first.seed) {
      update(0, { ...project, generation: (first.generation ?? 0) + 1 });
      open(0, "Requirements");
    } else add(project, "Requirements");
  }
  const start = () => {
    setIntent("New product");
    setConnect(false);
    setDraft("");
    create(true);
  };
  const p = projects[active];
  const shell = {
    page,
    active,
    go: visit,
    mode,
    setMode,
    projects,
    open,
    start,
  };
  return (
    <div className="app">
      <Chrome {...shell} />
      <div
        className={"canvas" + (active === 1 && inWorkspace ? " touring" : "")}
      >
        {inWorkspace && problem && (
          <div className="wrap banner">
            <p className="note miss" role="alert">
              {problem}
              <button
                type="button"
                className="link"
                onClick={() => setProblem("")}
              >
                Dismiss
              </button>
            </p>
          </div>
        )}
        {loading && inWorkspace && (
          <div className="loadline" role="status">
            <span className="sr">Opening project…</span>
            <progress aria-label="Opening project" />
          </div>
        )}
        {(page === "Dashboard" || page === "Projects") && (
          <Home
            key={page}
            {...shell}
            remote={remote}
            loading={loading}
            load={load}
            problem={problem}
            browse={browse}
            begin={begin}
            live={() => createSaved("Juniper Studio · Live")}
            showGraph={() => {
              setMode("Developer");
              open(1, "Dependencies");
            }}
          />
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
                  run={p.run}
                  rename={(name) => update(i, { name })}
                  reload={async () => {
                    if (
                      !p.saved ||
                      !(await ask("Reload the saved version?", {
                        body: "Your unsaved edits in this tab will be discarded.",
                        yes: "Discard and reload",
                        danger: true,
                      }))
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
                      setProblem(explain(e));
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
                      const count = remote.filter(
                        (x) => x.parentId === p.saved!.id,
                      ).length;
                      void createSaved(
                        p.name.slice(0, 32) + " · " + kind + " " + (count + 1),
                        text,
                        p.saved.id,
                      );
                      return;
                    }
                    const count =
                      projects.filter((x) => x.parent === i).length + 1;
                    add({
                      demoChild: p.demo || p.demoChild,
                      name: p.name.slice(0, 32) + " · " + kind + " " + count,
                      parent: i,
                      seed: text,
                      activity: "New maintenance cycle",
                    });
                  }}
                  navigate={visit}
                  projectName={p.name}
                  isSample={!!(p.demo || p.demoChild)}
                  initialText={p.seed ?? (p.demo ? join(juniper) : "")}
                  initialOrigin={p.origin}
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
          <Settings
            name={p.name}
            rename={(name) => update(active, { name })}
            theme={theme}
            setTheme={setTheme}
            back={() => open(active)}
          />
        )}
        {active === 1 && inWorkspace && (
          <Tour
            page={page}
            go={visit}
            restart={async () => {
              if (
                !(await ask("Restart the demo?", {
                  body: "Your demo edits will be discarded. Linked support drafts stay available.",
                  yes: "Restart demo",
                }))
              )
                return;
              reset((v) => v + 1);
              update(1, {
                ...initial[1],
                openCount: undefined,
                ready: undefined,
                blocked: undefined,
              });
              go("Requirements");
            }}
          />
        )}
        {creating && (
          <Dialog title="New project" close={() => create(false)}>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                if (!draft.trim()) return;
                create(false);
                if (connect && intent !== "New product") setMode("Developer");
                add(
                  { name: draft.trim(), activity: intent, intent },
                  connect && intent !== "New product"
                    ? "Insights"
                    : "Requirements",
                );
              }}
            >
              <Field
                autoFocus
                label="Project name"
                maxLength={60}
                placeholder="Bakery website"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
              <fieldset className="stack tight">
                <legend className="legendtext">What kind of work is it?</legend>
                <div className="intents">
                  {intents.map(([label, Icon]) => (
                    <button
                      type="button"
                      key={label}
                      aria-pressed={intent === label}
                      onClick={() => setIntent(label)}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>
              {intent !== "New product" && (
                <label>
                  <input
                    type="checkbox"
                    checked={connect}
                    onChange={(e) => setConnect(e.target.checked)}
                  />
                  Start by scanning the existing code from GitHub or a ZIP
                </label>
              )}
              <div className="row end">
                <Button
                  className="btn primary"
                  type="submit"
                  disabled={!draft.trim()}
                >
                  Create project
                </Button>
              </div>
            </form>
          </Dialog>
        )}
      </div>
      <Questions />
    </div>
  );
}

const tour: [string, string, string[], string][] = [
  [
    "Request",
    "Requirements",
    ["Requirements", "Analysis"],
    "Two messages, two budgets. Analyse them and see what is marked.",
  ],
  [
    "Clarify",
    "Decisions",
    ["Decisions"],
    "Pick the budget the client meant, or answer the next question.",
  ],
  [
    "Brief",
    "Brief",
    ["Brief", "PRE"],
    "Every line links to its source. Simulate the client’s approval below.",
  ],
  [
    "Handoff",
    "Developer",
    ["Developer", "Client", "Insights", "Dependencies", "Readiness"],
    "What the developer receives: evidence, exclusions and blockers.",
  ],
  [
    "Review",
    "MID",
    ["MID", "Replay"],
    "The client sees the homepage and asks for payments. Compare the change.",
  ],
  [
    "Support",
    "POST",
    ["POST"],
    "A bug after launch becomes its own linked project.",
  ],
];
function Tour({
  page,
  go,
  restart,
}: {
  page: string;
  go: (page: string) => void;
  restart: () => void;
}) {
  const [hidden, hide] = useState(false);
  const at = tour.findIndex(([, , covers]) => covers.includes(page));
  if (hidden)
    return (
      <button type="button" className="tour closed" onClick={() => hide(false)}>
        Show demo steps
      </button>
    );
  return (
    <aside className="tour" aria-label="Demo steps">
      <p>{tour[at]?.[3] ?? "Pick a step to continue the demo."}</p>
      <div className="toursteps">
        {tour.map(([label, target], i) => (
          <button
            type="button"
            key={label}
            aria-current={i === at ? "step" : undefined}
            className={i < at ? "done" : ""}
            onClick={() => go(target)}
          >
            <i>{i + 1}</i> {label}
          </button>
        ))}
        <button type="button" className="again" onClick={restart}>
          <RotateCcw />
          Restart
        </button>
        <button
          type="button"
          className="again"
          aria-label="Hide demo steps"
          onClick={() => hide(true)}
        >
          <X />
        </button>
      </div>
    </aside>
  );
}
