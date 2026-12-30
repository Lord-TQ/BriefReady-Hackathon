import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  ChevronRight,
  Inbox,
  Play,
  Plus,
  Search,
  UsersRound,
} from "lucide-react";
import type { Project } from "./Projects";
import type { Listed } from "./projectApi";
import { configuration } from "./api";
import { Importer } from "./import";
import { join, typed, type Part } from "./origin";
import { analyse } from "./pipeline";
import { examples, sample } from "./types";
import { requestLimit } from "./understand/inputQuality";
import { MarkedText, Tally } from "./MarkedText";
import { Badge, Button, Empty } from "./ui";

type Props = {
  page: string;
  projects: Project[];
  remote: Listed[];
  loading: boolean;
  problem: string;
  open: (i: number, page?: string) => void;
  go: (page: string) => void;
  browse: (id: string) => void;
  load: () => void;
  start: () => void;
  live: () => void;
  showGraph: () => void;
  begin: (text: string, origin: Part[] | undefined, run: boolean) => void;
};

// Longer messages are read once, on Analyse, instead of on every pause.
const liveLimit = 3000;
function useReading(text: string) {
  const [settled, settle] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => settle(text), 220);
    return () => clearTimeout(timer);
  }, [text]);
  return useMemo(() => {
    const own = settled.trim().length > 0;
    if (settled.length > liveLimit) return { own };
    return { own, result: analyse(own ? settled : sample) };
  }, [settled]);
}

function when(iso?: string) {
  if (!iso) return "";
  const minutes = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (!Number.isFinite(minutes)) return "";
  if (minutes < 1) return "Just now";
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, "minute"],
    [24, "hour"],
    [7, "day"],
  ];
  let value = minutes;
  for (const [size, unit] of units) {
    if (value < size)
      return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(
        -value,
        unit,
      );
    value = Math.round(value / size);
  }
  return new Date(iso).toLocaleDateString("en", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function Home(props: Props) {
  const { page, projects, loading, problem, open, start } = props;
  const [query, search] = useState("");
  const home = page === "Dashboard";
  const known = new Set(projects.map((p) => p.saved?.id));
  const remote = props.remote.filter((r) => !known.has(r.id));
  const match = (name: string) =>
    home || name.toLowerCase().includes(query.trim().toLowerCase());
  const local = projects
    .map((p, i) => ({ p, i }))
    .filter(({ p }) => match(p.name))
    .reverse();
  const saved = remote.filter((r) => match(r.name));
  const limit = home ? 6 : Infinity;
  const own = projects.filter((p) => !p.demo && !p.demoChild);
  const total = (k: "openCount" | "ready" | "blocked") =>
    own.reduce((sum, p) => sum + (p[k] ?? 0), 0);
  const list = (
    <div className="projects">
      {local.slice(0, limit).map(({ p, i }) => (
        <LocalRow key={"local" + i} project={p} open={() => open(i)} />
      ))}
      {saved.slice(0, Math.max(0, limit - local.length)).map((r) => (
        <Row
          key={r.id}
          label={"Open " + r.name + " · " + r.id.slice(0, 8) + " · " + r.role}
          name={r.name}
          disabled={loading}
          tag={
            r.role === "client" ? (
              <Badge tone="info">You are the client</Badge>
            ) : r.approvedScope ? (
              <Badge>Approved scope</Badge>
            ) : (
              <Badge>
                {r.role === "developer" ? "Shared with you" : "Saved"}
              </Badge>
            )
          }
          detail={
            <>
              {!!r.inbox && (
                <span className="tag amber">
                  <Inbox />
                  {r.inbox} in inbox
                </span>
              )}
              {!!r.openCount && <span>{r.openCount} open</span>}
              {!!r.pending && <span>{r.pending} with client</span>}
            </>
          }
          activity={when(r.updatedAt)}
          open={() =>
            r.role === "client"
              ? location.assign("/#client=" + r.id)
              : props.browse(r.id)
          }
        />
      ))}
      {!local.length && !saved.length && <Empty>No matching projects.</Empty>}
    </div>
  );
  if (!home)
    return (
      <main className="wrap page board">
        <div className="pagehead">
          <div>
            <h1>Projects</h1>
            <p>Drafts from this session and projects saved in this browser.</p>
          </div>
          <Button
            className="primary"
            aria-label="+ New project"
            onClick={start}
          >
            <Plus />
            New project
          </Button>
        </div>
        <div className="row apart">
          <label className="searchbox">
            <Search />
            <input
              placeholder="Search projects"
              aria-label="Search projects"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <Button
            className="ghost"
            aria-label="Load saved projects"
            disabled={loading}
            onClick={props.load}
          >
            {loading ? "Loading…" : "Refresh"}
          </Button>
        </div>
        {problem && (
          <p className="note miss" role="alert">
            {problem}
          </p>
        )}
        {list}
        <p className="footnote">
          Curious how requirements block each other?{" "}
          <button type="button" className="link" onClick={props.showGraph}>
            View dependency graph
          </button>
        </p>
      </main>
    );
  return (
    <main className="page board home">
      <Composer {...props} />
      <div className="wrap homelists">
        {own.some((p) => p.openCount !== undefined) && (
          <div className="glance">
            {(
              [
                ["Open decisions", "openCount", "Decisions"],
                ["Ready for development", "ready", "Readiness"],
                ["Blocked tasks", "blocked", "Readiness"],
              ] as const
            ).map(([label, key, target]) => (
              <button
                type="button"
                key={key}
                disabled={!total(key)}
                onClick={() =>
                  open(
                    projects.findIndex(
                      (p) => !p.demo && !p.demoChild && !!p[key],
                    ),
                    target,
                  )
                }
              >
                <b>{total(key)}</b>
                {label}
              </button>
            ))}
          </div>
        )}
        <section className="stack">
          <div className="row apart">
            <h2>Recent projects</h2>
            <div className="row">
              <Button className="ghost" onClick={() => props.go("Projects")}>
                View all
              </Button>
              <Button aria-label="+ New project" onClick={start}>
                <Plus />
                New project
              </Button>
            </div>
          </div>
          {list}
        </section>
        <section className="stack">
          <h2>See it work</h2>
          <div className="demos">
            <article>
              <h3>Walk through a finished project</h3>
              <p>
                Juniper Studio wants a clothing website, then changes its mind.
                Six short steps, entirely fictional.
              </p>
              <Button
                className="primary"
                onClick={() => open(1, "Requirements")}
              >
                <Play />
                Start walkthrough
              </Button>
            </article>
            <article>
              <h3>Try it with a second browser</h3>
              <p>
                Creates a real saved project. Invite yourself as the client,
                send questions and approve the scope.
              </p>
              <Button disabled={loading} onClick={props.live}>
                <UsersRound />
                Start live Juniper
              </Button>
            </article>
          </div>
        </section>
      </div>
    </main>
  );
}

function Composer({ begin }: Pick<Props, "begin">) {
  const [text, write] = useState("");
  const [parts, attach] = useState<Part[]>();
  const [available, set] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    configuration(controller.signal)
      .then((v) => !controller.signal.aborted && set(v))
      // Documents still work without the service. The request page can retry.
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const { own, result } = useReading(text);
  const over = text.length > requestLimit;
  const ready = !!text.trim() && !over;
  const count = (status: string) =>
    result?.claims.filter((c) => c.status === status) ?? [];
  const missing = count("Missing");
  return (
    <section className="hero wrap">
      <div className="ask">
        <h1>What did the client say?</h1>
        <p>
          Paste the message. BriefReady marks what they confirmed, what they
          left vague and what nobody mentioned.
        </p>
        <div className="composerbox">
          <textarea
            aria-label="Client message"
            className="voice"
            dir="auto"
            value={text}
            placeholder="Hi! We need a website for our bakery. Something modern, ready by March…"
            onChange={(e) => {
              write(e.target.value);
              attach(undefined);
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && ready)
                begin(text, parts, true);
            }}
          />
          <div className="row apart">
            <div className="row imports">
              <Importer
                compact
                available={available}
                used={text.length}
                onUse={(added) => {
                  const all = [
                    ...(parts ?? (text.trim() ? [typed(text)] : [])),
                    ...added,
                  ];
                  attach(all);
                  write(join(all));
                }}
              />
            </div>
            <Button
              className="primary big"
              disabled={!ready}
              onClick={() => begin(text, parts, true)}
            >
              Analyse message
              <ArrowRight />
            </Button>
          </div>
        </div>
        {over && (
          <p className="note miss" role="alert">
            {text.length.toLocaleString()} of {requestLimit.toLocaleString()}{" "}
            characters. Shorten the message to continue.
          </p>
        )}
        <div className="row tries">
          <small>Try</small>
          {examples.map(([name, content]) => (
            <button
              type="button"
              key={name}
              onClick={() => {
                write(content);
                attach(undefined);
              }}
            >
              {name}
            </button>
          ))}
          {ready && (
            <button type="button" onClick={() => begin(text, parts, false)}>
              Review before analysing
            </button>
          )}
        </div>
      </div>
      <div className="reading" aria-live="off">
        <div className="row apart">
          <small>{own ? "Reading as you type" : "Example"}</small>
          <small>On this device</small>
        </div>
        {result ? (
          <>
            <p className="voice" dir="auto" key={own ? "own" : "sample"}>
              <MarkedText text={result.source} claims={result.claims} />
            </p>
            <Tally claims={result.claims} />
            <div className="legend">
              <span className="ok">
                <b>{count("Confirmed").length}</b> confirmed
              </span>
              <span className="amber">
                <b>{count("Unclear").length}</b> unclear
              </span>
              <span className="miss">
                <b>{missing.length}</b> not mentioned
              </span>
            </div>
            {missing.length > 0 && (
              <ul className="gaps">
                {missing.slice(0, 4).map((c) => (
                  <li key={c.id}>{c.question ?? c.value}</li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p>Long message. Select Analyse message to read it in full.</p>
        )}
      </div>
    </section>
  );
}

function LocalRow({
  project: p,
  open,
}: {
  project: Project;
  open: () => void;
}) {
  const [code, stage] =
    p.parent !== undefined || p.saved?.parentId
      ? ["POST", "Support"]
      : p.demo
        ? ["MID", "Build"]
        : ["PRE", "Plan"];
  return (
    <Row
      label={p.name}
      name={p.name}
      open={open}
      tag={
        <>
          {(p.demo || p.demoChild) && <Badge tone="info">Demo</Badge>}
          <span className="stagecode" title={code}>
            {stage}
          </span>
        </>
      }
      detail={
        p.openCount === undefined ? null : p.openCount ? (
          <Badge tone="amber">{p.openCount + " open"}</Badge>
        ) : (
          <Badge tone="ok">Nothing open</Badge>
        )
      }
      activity={p.activity}
    />
  );
}

function Row({
  label,
  name,
  tag,
  detail,
  activity,
  open,
  disabled,
}: {
  label: string;
  name: string;
  tag: ReactNode;
  detail: ReactNode;
  activity: string;
  open: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="projectrow"
      aria-label={label}
      disabled={disabled}
      onClick={open}
    >
      <span className="initial">{name.slice(0, 1).toUpperCase()}</span>
      <b>{name}</b>
      <span className="row">{tag}</span>
      <span className="row">{detail}</span>
      <small>{activity}</small>
      <ChevronRight />
    </button>
  );
}
