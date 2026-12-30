import { listProjects, restore, explain, type Saved } from "./projectApi";
import { juniper } from "./juniper";
import { join } from "./origin";
import { Account } from "./Account";
import type { SessionProps } from "./RoleViews";
import { useEffect, useState, type ComponentType } from "react";
import { LayoutDashboard, FolderOpen, FileText, Settings2 } from "lucide-react";
import {
  Dialog,
  Table,
  Tip,
  Progress,
  Badge,
  Tabs,
  Alert,
  Navigation,
  Button,
  Card,
  Field,
  Empty,
} from "./ui";
import "./product.css";
const destinations: Record<string, string> = {
  Insights: "Project insights",
  Client: "Client review and approvals require the shared project service.",
  Developer: "Developer handoff requires the task and readiness records.",
  PRE: "Start discovery by reviewing the client request and its sources.",
  MID: "To compare a follow-up, open Scope Replay from an analysed request.",
  POST: "Maintenance history requires a delivered project record.",
};
type Project = {
  name: string;
  saved?: Saved;
  demo?: boolean;
  parent?: number;
  seed?: string;
  openCount?: number;
  activity: string;
};
const initial: Project[] = [
  { name: "My project", activity: "New draft" },
  { name: "Juniper Studio", demo: true, activity: "Homepage review • Demo" },
];
export function Projects({
  Workspace,
}: {
  Workspace: ComponentType<
    SessionProps & {
      initialText: string;
      update: (count?: number) => void;
    }
  >;
}) {
  const [page, go] = useState("Requirements");
  const [projects, setProjects] = useState(initial);
  const [active, select] = useState(0);
  const [draft, setDraft] = useState("");
  const [filter, choose] = useState("All");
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
        if (!items.length)
          setProblem("No saved developer projects in this browser.");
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
  const name = projects[active].name;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [page, active]);
  function update(i: number, changes: Partial<Project>) {
    setProjects((list) =>
      list.map((p, j) => (j === i ? { ...p, ...changes } : p)),
    );
  }
  function open(i: number) {
    visit((list) => (list.includes(i) ? list : [...list, i]));
    select(i);
    go("Requirements");
  }
  const [visited, visit] = useState([0]);
  const inWorkspace =
    page === "Requirements" || page === "Dependencies" || page in destinations;
  const dashboard = page === "Dashboard" || page === "Projects";
  return (
    <>
      <div className="project-strip">
        <div className="wrap">
          <Navigation>
            {["Dashboard", "Projects", "Requirements"].map((x, i) => {
              const Icon = [LayoutDashboard, FolderOpen, FileText][i];
              return (
                <button
                  key={x}
                  aria-current={page === x ? "page" : undefined}
                  onClick={() => go(x)}
                >
                  <Icon />
                  {x}
                </button>
              );
            })}
            <select
              aria-label="Project views"
              value={
                page === "Dependencies"
                  ? "Insights"
                  : page in destinations
                    ? page
                    : ""
              }
              onChange={(e) => go(e.target.value)}
            >
              <option value="" disabled>
                Views & stages
              </option>
              {Object.keys(destinations).map((x) => (
                <option key={x} value={x}>
                  {x}
                  {x === "Client" || x === "Developer" ? " · Preview" : ""}
                </option>
              ))}
            </select>
            <button
              className="settings-link"
              aria-label="Project settings"
              aria-current={page === "Settings" ? "page" : undefined}
              title="Project, account and privacy settings"
              onClick={() => go("Settings")}
            >
              <Settings2 />
              {name}
              {projects[active].demo ? " · Demo" : ""}
            </button>
          </Navigation>
        </div>
      </div>
      {projects.map(
        (p, i) =>
          visited.includes(i) && (
            <div key={i} hidden={!inWorkspace || active !== i}>
              <Workspace
                saved={p.saved}
                onSaved={(saved) =>
                  update(i, { saved, activity: "Saved for scan" })
                }
                role={i === active ? page : "Inactive"}
                previous={
                  p.parent === undefined ? undefined : () => open(p.parent!)
                }
                history={projects.flatMap((child, j) =>
                  child.parent === i
                    ? [{ name: child.name, open: () => open(j) }]
                    : [],
                )}
                startCycle={(kind, text) => {
                  const count =
                    projects.filter((x) => x.parent === i).length + 1;
                  setProjects([
                    ...projects,
                    {
                      name: p.name.slice(0, 32) + " · " + kind + " " + count,
                      parent: i,
                      seed: text,
                      activity: "New maintenance cycle",
                    },
                  ]);
                  open(projects.length);
                }}
                navigate={go}
                projectName={p.name}
                isSample={!!p.demo}
                workspace={() => go("Requirements")}
                initialText={p.seed ?? (p.demo ? join(juniper) : "")}
                update={(openCount) =>
                  update(i, {
                    openCount,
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
      {!inWorkspace && (
        <main className="wrap project-page">
          <div className="project-title">
            <h1>{page}</h1>
            {dashboard && (
              <Button
                className="primary"
                disabled={loading}
                onClick={() => create(true)}
              >
                + New project
              </Button>
            )}
          </div>
          <Alert>
            Scanning saves a project snapshot on the server. Other edits stay in
            this tab until you scan again.
          </Alert>
          {dashboard ? (
            <Card>
              <div className="reg-tools">
                <Button disabled={loading} onClick={() => browse()}>
                  {loading ? "Loading…" : "Load saved projects"}
                </Button>
                {remote.map((p) => (
                  <Button
                    key={p.id}
                    disabled={loading}
                    onClick={() => browse(p.id)}
                  >
                    Open {p.name} · {p.id.slice(0, 8)}
                  </Button>
                ))}
              </div>
              {problem && <p role="status">{problem}</p>}
              <Tabs
                labels={["All", "Drafts", "Demo"]}
                value={filter}
                choose={choose}
              />
              <Table
                columns={[
                  "Project",
                  "Status",
                  "Unresolved",
                  "Development",
                  "Latest change",
                ]}
              >
                {projects.map((p, i) =>
                  filter === "All" ||
                  Boolean(p.demo) === (filter === "Demo") ? (
                    <tr key={i}>
                      <td>
                        <Button onClick={() => open(i)}>{p.name}</Button>
                        {p.demo && (
                          <Button
                            onClick={() => {
                              open(i);
                              go("Dependencies");
                            }}
                          >
                            View dependency graph
                          </Button>
                        )}
                      </td>
                      <td>
                        <Badge>
                          {p.demo
                            ? "Demo · MID"
                            : p.openCount === undefined
                              ? "Draft"
                              : "In review"}
                        </Badge>
                      </td>
                      <td>{p.openCount ?? (p.demo ? "2 · Demo" : "—")}</td>
                      <td>
                        {p.demo ? (
                          <Progress value={40} />
                        ) : (
                          <>
                            Unavailable{" "}
                            <Tip text="Development records require the project service." />
                          </>
                        )}
                      </td>
                      <td>
                        {p.activity}
                        {p.saved && " · " + p.saved.id.slice(0, 8)}
                      </td>
                    </tr>
                  ) : null,
                )}
              </Table>
            </Card>
          ) : (
            <>
              <Card>
                {page === "Settings" ? (
                  <Field
                    label="Session project name"
                    value={name}
                    maxLength={60}
                    onChange={(e) =>
                      update(active, { name: e.target.value || "Untitled" })
                    }
                  />
                ) : (
                  <Empty>{destinations[page] ?? name}</Empty>
                )}
                <Button onClick={() => go("Requirements")}>
                  Open requirements
                </Button>
              </Card>
              {page === "Settings" && <Account />}
            </>
          )}
          {creating && (
            <Dialog title="New project" close={() => create(false)}>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim()) return;
                  setProjects([
                    ...projects,
                    { name: draft.trim(), activity: "New draft" },
                  ]);
                  setDraft("");
                  create(false);
                  open(projects.length);
                }}
              >
                <Field
                  autoFocus
                  label="Project name"
                  maxLength={60}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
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
        </main>
      )}
    </>
  );
}
