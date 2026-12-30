import { useEffect, useState } from "react";
import {
  PanelLeft,
  ChevronRight,
  ChevronsUpDown,
  FolderKanban,
  LayoutDashboard,
  ListChecks,
  MessagesSquare,
  FileText,
  PanelsTopLeft,
  CodeXml,
  GitCompareArrows,
  LifeBuoy,
  Settings2,
  ArrowUpRight,
  Plus,
  ArrowRight,
  Clock3,
  CircleCheckBig,
  LockKeyhole,
  BookOpen,
  Play,
  CalendarDays,
  SquareStack,
  UsersRound,
  ArrowDownToLine,
  Search,
  Flower2,
  Box,
  ChevronDown,
  Route,
  Menu,
  X,
  TriangleAlert,
} from "lucide-react";
import type { Project } from "./Projects";
import { Landscape } from "./Landscape";
import { Dialog } from "./ui";
const links = [
  ["Dashboard", "Dashboard", LayoutDashboard],
  ["Projects", "Projects", FolderKanban],
  ["PRE", "Overview", PanelsTopLeft],
  ["Requirements", "Requirements", ListChecks],
  ["Decisions", "Decisions", MessagesSquare],
  ["Brief", "Project brief", FileText],
  ["MID", "Development", SquareStack],
  ["Insights", "Codebase", CodeXml],
  ["Replay", "Change requests", GitCompareArrows],
  ["POST", "Maintenance", LifeBuoy],
  ["Settings", "Project settings", Settings2],
] as const;
type Shell = {
  projects: Project[];
  active: number;
  page: string;
  go: (v: string) => void;
  open: (n: number) => void;
  start: () => void;
  mode: string;
  setMode: (s: string) => void;
};
export function Chrome({
  page,
  projects,
  active,
  go,
  open,
  start,
  mode,
  setMode,
}: Shell) {
  const [menu, toggle] = useState(false),
    [help, guide] = useState(false),
    [compact, fold] = useState(false);
  const p = projects[active];
  const title = links.find((x) => x[0] === page)?.[1] ?? page;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const visit = (k: string) => {
    toggle(false);
    go(k);
  };
  const items = (a: number, b: number) =>
    links.slice(a, b).map(([k, t, I]) =>
      mode === "Client" && k === "Insights" ? null : (
        <button
          key={k}
          aria-current={page === k ? "page" : undefined}
          aria-label={t}
          onClick={() => visit(k)}
        >
          <I />
          {t}
          {k === "Decisions" && !!p.openCount && <em>{p.openCount}</em>}
        </button>
      ),
    );
  return (
    <>
      <div
        className={
          "chrome " + (compact ? "fold " : "") + (menu ? "revealed" : "")
        }
      >
        {menu && (
          <button
            aria-label="Close navigation"
            className="veil"
            onClick={() => toggle(false)}
          />
        )}
        <div className="rail" role="navigation" aria-label="Project navigation">
          <button className="wordmark" onClick={() => visit("Dashboard")}>
            <svg viewBox="0 0 36 36" fill="none">
              <rect width="36" height="36" rx="10" fill="#315af4" />
              <path
                fill="white"
                d="M9 9h13l5 5H14zm0 8h18l-5 5H9zm0 8h11l-4 4H9z"
              />
            </svg>
            BriefReady
          </button>
          <div className="railgroup">{items(0, 2)}</div>
          <div className="railgroup projectLinks">
            <div className="railcap">Current project</div>
            <label className="switchProject">
              <span className={"monogram " + (p.demo ? "demoIcon" : "")}>
                {p.demo ? <Flower2 /> : p.name.slice(0, 1).toUpperCase()}
              </span>
              <b>{p.name}</b>
              <ChevronsUpDown />
              <select
                aria-label="Switch project"
                value={active}
                onChange={(e) => {
                  open(+e.target.value);
                  toggle(false);
                }}
              >
                {projects.map((x, i) => (
                  <option value={i} key={i}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            {items(2, 10)}
          </div>
          <div className="railgroup foot">
            {items(10, 11)}
            <button onClick={() => guide(true)}>
              <BookOpen />
              Quick guide
            </button>
          </div>
        </div>
        <div className="topline">
          <button
            aria-label="Toggle navigation"
            onClick={() =>
              matchMedia("(max-width: 940px)").matches
                ? toggle(!menu)
                : fold(!compact)
            }
          >
            <PanelLeft />
          </button>
          <i />
          <span>
            {page === "Dashboard" || page === "Projects" ? "Workspace" : p.name}
          </span>
          <ChevronRight />
          <b>{title}</b>
          <div className="spacer" />
          <label className="viewpick">
            <UsersRound />
            {mode} view
            <ChevronDown />
            <select
              aria-label="Workspace view"
              value={page === mode ? mode : ""}
              onChange={(e) => {
                setMode(e.target.value);
                visit(e.target.value);
              }}
            >
              <option value="" disabled>
                Open workspace
              </option>
              <option>Developer</option>
              <option>Client</option>
            </select>
          </label>
          <button
            className="guest"
            aria-label="Guest settings"
            onClick={() => visit("Settings")}
          >
            G
          </button>
        </div>
      </div>
      {help && (
        <Dialog title="A quick guide" close={() => guide(false)}>
          <p>
            Start with a project and describe the work in Requirements. After
            analysis, use Decisions to resolve questions and Project brief to
            review the draft.
          </p>
          <p>
            Development holds milestone feedback. Change requests compares a
            follow-up with your current findings. Maintenance opens a linked
            request after delivery.
          </p>
          <p>
            Switch views in the top bar to preview the client or developer
            experience. Access to saved work depends on this browser’s project
            cookie.
          </p>
          <button
            className="primary"
            onClick={() => {
              guide(false);
              toggle(false);
              start();
            }}
          >
            New project
          </button>
        </Dialog>
      )}
    </>
  );
}
export function Dashboard({
  projects,
  active,
  page,
  go,
  open,
  start,
  load,
  loading,
  problem,
  remote,
  browse,
  live,
  showGraph,
}: Shell & {
  load: () => void;
  loading: boolean;
  problem: string;
  remote: { id: string; name: string; role?: string; inbox?: number }[];
  browse: (id: string) => void;
  live: () => void;
  showGraph: () => void;
}) {
  const [query, search] = useState("");
  const real = projects.filter((p) => !p.demo && !p.demoChild);
  const total = (k: "openCount" | "ready" | "blocked") =>
    real.reduce((a, p) => a + (p[k] ?? 0), 0);
  const dash = page === "Dashboard";
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  return (
    <main className="board wrap">
      <div className="boardTitle">
        <div>
          <h1>{page}</h1>
          <p>{dash ? today : "Open a draft or restore a saved project."}</p>
        </div>
        <button className="primary" aria-label="+ New project" onClick={start}>
          <Plus />
          New project
        </button>
      </div>
      {dash && (
        <>
          <section className="heroArt">
            <Landscape />
            <div className="heroText">
              <span>
                <Route />
                Guided demo
              </span>
              <h2>Juniper Studio</h2>
              <p>
                Follow a clothing website from the first client request to
                launch and beyond.
              </p>
              <button
                onClick={() => {
                  open(1);
                  go("Requirements");
                }}
              >
                Start walkthrough <ArrowRight />
              </button>
              <button disabled={loading} onClick={live}>
                Start live Juniper
              </button>
            </div>
          </section>
          <div className="metrics">
            {(
              [
                ["Projects", real.length, FolderKanban, "Projects"],
                ["Open decisions", total("openCount"), Clock3, "Decisions"],
                [
                  "Ready for development",
                  total("ready"),
                  CircleCheckBig,
                  "Readiness",
                ],
                ["Blocked tasks", total("blocked"), TriangleAlert, "Readiness"],
              ] as const
            ).map(([t, v, I, k], i) => (
              <button
                key={t}
                onClick={() => {
                  const id = projects.findIndex(
                    (p) =>
                      !p.demo &&
                      !p.demoChild &&
                      (i === 1 ? p.openCount : i === 2 ? p.ready : p.blocked),
                  );
                  if (i && id >= 0) {
                    open(id);
                    go(k);
                  } else go("Projects");
                }}
              >
                <span>
                  <I />
                </span>
                <div>
                  <small>{t}</small>
                  <b>{v}</b>
                </div>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="sectionTitle">
        <h2>{dash ? "Recent projects" : "All projects"}</h2>
        {dash ? (
          <button onClick={() => go("Projects")}>
            View all <ArrowRight />
          </button>
        ) : (
          <button onClick={load} disabled={loading}>
            <ArrowDownToLine />
            {loading ? "Loading…" : "Load saved projects"}
          </button>
        )}
      </div>
      {!dash && (
        <>
          <label className="projectSearch">
            <Search />
            <input
              placeholder="Search projects"
              aria-label="Search projects"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          {problem && <p role="status">{problem}</p>}
          {remote.map((p) => (
            <button
              className="product-button"
              key={p.id}
              onClick={() =>
                p.role === "client"
                  ? location.assign("/#client=" + p.id)
                  : browse(p.id)
              }
              disabled={loading}
            >
              Open {p.name} · {p.id.slice(0, 8)} · {p.role}{" "}
              {p.inbox ? " · " + p.inbox + " in inbox" : ""}
            </button>
          ))}
        </>
      )}
      <div className="projectList">
        <div className="tableHead">
          <span>Project name</span>
          <span>Stage</span>
          <span>Open decisions</span>
          <span>Last activity</span>
          <span />
        </div>
        {projects
          .map((p, i) => ({ p, i }))
          .reverse()
          .filter(
            ({ p }) =>
              dash || p.name.toLowerCase().includes(query.toLowerCase()),
          )
          .slice(0, dash ? 5 : undefined)
          .map(({ p, i }) => (
            <div className="projectRow" key={i}>
              <button onClick={() => open(i)} aria-label={p.name}>
                <span className={"monogram " + (p.demo ? "demoIcon" : "")}>
                  {p.demo ? <Flower2 /> : <Box />}
                </span>
                <b>{p.name}</b>
                {(p.demo || p.demoChild) && <em>Demo</em>}
              </button>
              <span>
                <b className={p.demo ? "midStage" : "preStage"}>
                  {p.parent !== undefined ? "POST" : p.demo ? "MID" : "PRE"}
                </b>
                {p.parent !== undefined
                  ? "Support"
                  : p.demo
                    ? "Development"
                    : "Planning"}
              </span>
              <span>{p.openCount ?? "—"}</span>
              <span>{p.activity}</span>
              <button
                aria-label={"Open " + p.name + " workspace"}
                onClick={() => open(i)}
              >
                <ChevronRight />
              </button>
            </div>
          ))}
        {!dash &&
          !projects.some((p) =>
            p.name.toLowerCase().includes(query.toLowerCase()),
          ) && <p>No matching projects.</p>}
      </div>
      {!dash && (
        <div className="reg-tools">
          <button onClick={showGraph}>
            View dependency graph <ArrowUpRight />
          </button>
          <p>
            Scanning saves a project snapshot on the server. You can also save
            drafts from Decisions or Project brief.
          </p>
        </div>
      )}
      {dash && real.some((p) => p.openCount || p.parent !== undefined) && (
        <>
          <div className="sectionTitle">
            <h2>Needs attention</h2>
          </div>
          {projects.map((p, i) =>
            !p.demo &&
            !p.demoChild &&
            (p.openCount || p.parent !== undefined) ? (
              <button
                className="attention"
                key={i}
                onClick={() => {
                  open(i);
                  if (p.openCount) go("Decisions");
                }}
              >
                {p.name} ·{" "}
                {p.openCount
                  ? p.openCount + " open decisions"
                  : "Support request"}
                <ArrowRight />
              </button>
            ) : null,
          )}
        </>
      )}
    </main>
  );
}
