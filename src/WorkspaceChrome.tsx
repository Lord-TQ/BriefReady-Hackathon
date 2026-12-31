import { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronRight,
  ChevronsUpDown,
  CodeXml,
  FileText,
  FolderKanban,
  GitCompareArrows,
  Hammer,
  House,
  LayoutDashboard,
  LifeBuoy,
  ListChecks,
  MessagesSquare,
  Moon,
  PanelLeft,
  Plus,
  Settings2,
  Sun,
  type LucideIcon,
} from "lucide-react";
import type { Project } from "./Projects";
import { Button, Dialog } from "./ui";
import { NavigationTour } from "./NavigationTour";

export const pages: Record<string, [string, LucideIcon]> = {
  Dashboard: ["Dashboard", House],
  Projects: ["Projects", FolderKanban],
  PRE: ["Overview", LayoutDashboard],
  Requirements: ["Requirements", ListChecks],
  Decisions: ["Decisions", MessagesSquare],
  Brief: ["Project brief", FileText],
  MID: ["Development", Hammer],
  Insights: ["Codebase", CodeXml],
  Replay: ["Change requests", GitCompareArrows],
  POST: ["Maintenance", LifeBuoy],
  Settings: ["Project settings", Settings2],
};
// The project lifecycle is the menu, so it needs no second navigation bar.
const stages: [string, string, string[]][] = [
  ["PRE", "Plan", ["PRE", "Requirements", "Decisions", "Brief"]],
  ["MID", "Build", ["MID", "Insights", "Replay"]],
  ["POST", "Support", ["POST"]],
];
const titles: Record<string, string> = {
  Dependencies: "Codebase",
  Readiness: "Codebase",
  Developer: "Developer workspace",
  Client: "Client workspace",
};

export function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="logo" aria-hidden="true">
      <rect x="3" y="5" width="26" height="6" rx="1.4" fill="var(--ok)" />
      <rect x="3" y="13" width="19" height="6" rx="1.4" fill="var(--warn)" />
      <rect x="3" y="21" width="12" height="6" rx="1.4" fill="var(--miss)" />
    </svg>
  );
}
export function ThemeButton() {
  // The attribute is the truth. Settings can change it too.
  return (
    <Button
      className="ghost icon theme-button"
      aria-label="Switch between light and dark"
      onClick={() => {
        const dark = document.documentElement.dataset.theme !== "light";
        window.dispatchEvent(
          new CustomEvent("briefready-theme", {
            detail: dark ? "Light" : "Dark",
          }),
        );
      }}
    >
      <Sun className="sun" />
      <Moon className="moon" />
    </Button>
  );
}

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
    [folded, fold] = useState(false),
    [tour, setTour] = useState(() => {
      try {
        return !localStorage.getItem("briefready-navigation-tour-v1");
      } catch {
        return false;
      }
    });
  const p = projects[active];
  const home = page === "Dashboard" || page === "Projects";
  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") toggle(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [menu]);
  const visit = (k: string) => {
    toggle(false);
    // An analysed request opens on its findings.
    go(k === "Requirements" && p.openCount !== undefined ? "Analysis" : k);
  };
  const current = (k: string) =>
    page === k ||
    (k === "Requirements" && page === "Analysis") ||
    (k === "Insights" && ["Dependencies", "Readiness"].includes(page));
  function item(k: string) {
    if (mode === "Client" && k === "Insights") return null;
    const [label, Icon] = pages[k];
    return (
      <button
        key={k}
        type="button"
        className="navitem"
        data-tour={k}
        aria-current={current(k) ? "page" : undefined}
        aria-label={label}
        title={folded ? label : undefined}
        onClick={() => visit(k)}
      >
        <Icon />
        <span>{label}</span>
        {k === "Decisions" && !!p.openCount && (
          <em className="count amber">{p.openCount}</em>
        )}
      </button>
    );
  }
  return (
    <>
      <div
        className={
          "chrome" + (folded ? " folded" : "") + (menu ? " revealed" : "")
        }
      >
        {menu && (
          <button
            type="button"
            aria-label="Close navigation"
            className="veil"
            onClick={() => toggle(false)}
          />
        )}
        <div className="rail" role="navigation" aria-label="Project navigation">
          <button
            type="button"
            className="wordmark"
            onClick={() => visit("Dashboard")}
          >
            <Logo />
            <span>BriefReady</span>
          </button>
          <div className="navgroup">
            {item("Dashboard")}
            {item("Projects")}
          </div>
          <div className="navgroup project">
            <div className="switcher">
              <label title="Switch project">
                <span className="initial">
                  {p.name.slice(0, 1).toUpperCase()}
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
              <button
                type="button"
                aria-label="Create a project"
                data-tour="create"
                title="Create a project"
                onClick={() => {
                  toggle(false);
                  start();
                }}
              >
                <Plus />
              </button>
            </div>
            {stages.map(([code, name, keys]) => (
              <div className="navstage" key={code}>
                <div className="navcap">
                  <span>{name}</span>
                  <i>{code}</i>
                </div>
                {keys.map(item)}
              </div>
            ))}
          </div>
          <div className="navgroup foot">
            {item("Settings")}
            <button
              type="button"
              className="navitem"
              aria-label="Quick guide"
              title={folded ? "Quick guide" : undefined}
              onClick={() => {
                toggle(false);
                guide(true);
              }}
            >
              <BookOpen />
              <span>Quick guide</span>
            </button>
          </div>
        </div>
        <div className="topline">
          <Button
            className="ghost icon"
            aria-label="Toggle navigation"
            onClick={() =>
              matchMedia("(max-width: 60rem)").matches
                ? toggle(!menu)
                : fold(!folded)
            }
          >
            <PanelLeft />
          </Button>
          <div className="crumbs">
            {!home && (
              <>
                <span>{p.name}</span>
                <ChevronRight />
              </>
            )}
            <b>{titles[page] ?? pages[page]?.[0] ?? page}</b>
            {!home && (p.demo || p.demoChild) && (
              <span className="tag info">Demo</span>
            )}
          </div>
          <div id="project-actions" />
          <label className="viewpick">
            <span>{mode} view</span>
            <ChevronsUpDown />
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
          <ThemeButton />
        </div>
      </div>
      {help && (
        <Dialog
          title="Quick guide"
          close={() => guide(false)}
          footer={
            <>
              <Button
                onClick={() => {
                  guide(false);
                  setTour(true);
                }}
              >
                Start navigation tour
              </Button>
              <Button
                className="primary"
                onClick={() => {
                  guide(false);
                  start();
                }}
              >
                New project
              </Button>
            </>
          }
        >
          <ol className="guide">
            <li>
              <b>Paste what the client said.</b>
              <p>
                Text, a document, a screenshot or a voice note.{" "}
                <span className="cue ok">Green</span> is confirmed,{" "}
                <span className="cue amber">yellow</span> is unclear and{" "}
                <span className="cue miss">pink</span> is missing.
              </p>
            </li>
            <li>
              <b>Settle the open decisions.</b>
              <p>
                Answer one question at a time, or send them to the client. The
                brief updates as you go.
              </p>
            </li>
            <li>
              <b>Share the brief for approval.</b>
              <p>
                The client reviews a fixed copy. Later messages go through
                Change requests, which shows what they alter.
              </p>
            </li>
            <li>
              <b>Build, then support.</b>
              <p>
                Share milestones in Development. Maintenance opens a linked
                project for work after delivery.
              </p>
            </li>
          </ol>
          <small>
            Saved work belongs to this browser. Clearing its cookies removes
            your access.
          </small>
        </Dialog>
      )}
      {tour && (
        <NavigationTour
          hasAnalysis={p.openCount !== undefined}
          prepare={(destination, sidebar) => {
            fold(false);
            if (destination && destination !== page) go(destination);
            if (matchMedia("(max-width: 60rem)").matches) toggle(sidebar);
          }}
          close={(finished) => {
            try {
              localStorage.setItem("briefready-navigation-tour-v1", "done");
            } catch {
              // The tour still closes if browser storage is unavailable.
            }
            toggle(false);
            setTour(false);
            if (finished) go("Requirements");
          }}
        />
      )}
    </>
  );
}
