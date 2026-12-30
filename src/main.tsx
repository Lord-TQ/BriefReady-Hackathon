import { useStanding } from "./useStanding";
import { ProjectBar } from "./ProjectBar";
import { FeedbackProvider } from "./Feedback";
import { api as projectApi, saveProject, explain } from "./projectApi";
import { buildDependencyGraph } from "./generate/dependencies";
import { selectQuestions } from "./generate/questions";
import { evaluateReadiness } from "./generate/readiness";
import { verifyClaims } from "./verify/qualityGate";
import { Sharing, ClientReview } from "./Sharing";
import { Decisions } from "./Register";
import { useScanner } from "./useScanner";
import { juniper } from "./juniper";
import { configuration, review, ServiceError } from "./api";
import { Skeleton, ErrorMessage } from "./ui";
import { Diagnostics, Meeting } from "./SourceReview";
import { Artwork } from "./Artwork";
import { Importer } from "./import";
import { join, locate, typed, type Part } from "./origin";
import { about, saveMarkdown, ProjectExports } from "./ProjectExports";
import { Replay } from "./ReplayPanel";
import { baseline } from "./replay";
import { AnswerPanel, ClientPage, NextQuestion } from "./AnswerForm";
import {
  applyAnswers,
  asks,
  pack,
  readReply,
  unpack,
  type Answers,
} from "./answers";
import { GitCompareArrows } from "lucide-react";
import React, { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import {
  ClipboardCheck,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  HelpCircle,
  Plus,
  LockKeyhole,
  Globe2,
  Palette,
  Bug,
  Layers3,
  ChevronRight,
  FileText,
  ListChecks,
  MessagesSquare,
  ScanText,
  Copy,
  Download,
  Printer,
  RotateCcw,
  Sparkles,
  X,
  Quote,
  ShieldCheck,
  Loader2,
  PencilLine,
  ClipboardPaste,
  Info,
  CornerDownRight,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./style.css";
import { examples, type Result, type Claim, type Status } from "./types";
import { analyse, prioritise, tasks, sections, unresolved } from "./pipeline";
import { assessInput, requestLimit } from "./understand/inputQuality";
import { singlePassLimit } from "./understand/segmentation";

const steps = ["Request", "Analysis", "Brief"];
const statuses: Status[] = ["Confirmed", "Unclear", "Missing"];
const icons = [Globe2, Bug, Layers3, Palette];
const captions = [
  "New build · Deadline & style",
  "Bug fix · Existing website",
  "Features · Performance",
  "Logo · File formats",
];
import { useReviewDrafts } from "./ReviewDrafts";
import { Register } from "./Register";
import { RoleViews, type SessionProps } from "./RoleViews";
function App({
  initialText,
  update,
  ...session
}: SessionProps & {
  initialText: string;
  update: (count?: number, ready?: number, blocked?: number) => void;
}) {
  const standing = useStanding(session.saved, session.role);
  const stored = session.saved?.state;
  const drafts = useReviewDrafts(stored?.drafts);
  const reviewGrid = useRef<HTMLDivElement>(null);
  const [demoApproval, approveDemo] = useState("");
  const [demo, setDemo] = useState(false);
  const [followupDraft, setFollowupDraft] = useState(stored?.followup ?? "");
  const [replayOpen, setReplayOpen] = useState(false);
  function openReplay() {
    setStep(3);
    setReplayOpen(true);
  }
  const [version, setVersion] = useState(0);
  const [flagged, setFlagged] = useState<string[]>(stored?.flagged ?? []);
  const [skipped, setSkipped] = useState<string[]>(stored?.skipped ?? []),
    [fresh, setFresh] = useState<string[]>(stored?.fresh ?? []),
    [past, setPast] = useState<
      { result: Result; flagged: string[]; edits: Record<string, string> }[]
    >(stored?.past ?? []);
  function restart() {
    setSkipped([]);
    setFresh([]);
    setPast([]);
  }
  // Set while the request still matches its attachments.
  const [origin, setOrigin] = useState<Part[] | undefined>(
      session.isSample && !session.maintenance ? juniper : stored?.origin,
    ),
    [previousOrigin, setPreviousOrigin] = useState<Part[] | undefined>(
      stored?.previousOrigin,
    );
  const names = (parts: Part[]) => parts.map((p) => p.name).join(", ");
  const [source, setSource] = useState(stored?.source ?? initialText),
    [sourceRevision, setSourceRevision] = useState(stored?.sourceRevision ?? 0),
    [result, setResult] = useState<Result | undefined>(stored?.result),
    [step, setStep] = useState(0);
  const [ai, setAI] = useState(false),
    [available, setAvailable] = useState(false),
    [busy, setBusy] = useState(false);
  const reviewRequest = useRef<AbortController | null>(null);
  function cancelReview() {
    run.current++;
    reviewRequest.current?.abort();
    setBusy(false);
    setError("Review interrupted. Your request is available to retry.");
  }
  const [failure, setFailure] = useState<Result["extractionDiagnostics"]>();
  const [error, setError] = useState(""),
    [help, setHelp] = useState(false),
    [focus, setFocus] = useState<Claim>(),
    [filter, setFilter] = useState<Status>();
  const [edits, setEdits] = useState<Record<string, string>>(
      stored?.edits ?? {},
    ),
    [checked, setChecked] = useState<string[]>(stored?.checked ?? []);
  const [notice, setNotice] = useState(""),
    [manual, setManual] = useState(""),
    [tab, setTab] = useState(0);
  const box = useRef<HTMLTextAreaElement>(null),
    run = useRef(
      Math.max(
        stored?.sourceRevision ?? 0,
        stored?.result?.sourceRevision ?? 0,
      ),
    ),
    timer = useRef<number>(0);
  const [configFailed, setConfigFailed] = useState(false);
  const [attempt, retryConfig] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    configuration(controller.signal)
      .then((value) => {
        if (!controller.signal.aborted) setAvailable(value);
      })
      .catch(() => {
        if (!controller.signal.aborted) setConfigFailed(true);
      });
    return () => {
      controller.abort();
      reviewRequest.current?.abort();
    };
  }, [attempt]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);
  const current =
    result?.sourceRevision === sourceRevision &&
    (result.request ?? result.source) === source;
  useEffect(() => {
    if (sourceRevision || result)
      update(
        current ? adaptive.questions.length : undefined,
        current
          ? ready.filter((t) => t.state === "Ready for development").length
          : 0,
        current
          ? ready.filter((t) => t.state === "Blocked by dependency").length
          : 0,
      );
  }, [sourceRevision, result, flagged, current, standing.data]);
  const issues = assessInput(source, !!origin?.length);
  function change(s: string, from?: Part[], restoredRevision?: number) {
    reviewRequest.current?.abort();
    const revision = restoredRevision ?? run.current + 1;
    setOrigin(from);
    setSource(s);
    setSourceRevision(revision);
    setFailure(undefined);
    setError("");
    run.current++;
    setBusy(false);
    return revision;
  }
  function reset() {
    if (
      (source || result) &&
      !confirm("Start over? This clears the request, edits and checklist.")
    )
      return;
    change("");
    setPreviousOrigin(undefined);
    drafts.clear();
    setResult(undefined);
    restart();
    setDemo(false);
    setStep(0);
    setEdits({});
    setChecked([]);
    setAI(false);
    setTab(0);
  }
  function toast(s: string) {
    clearTimeout(timer.current);
    setNotice(s);
    timer.current = window.setTimeout(() => setNotice(""), 2800);
  }
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied to clipboard");
    } catch {
      setManual(text);
    }
  }
  async function submit() {
    if (!source.trim() || source.length > requestLimit || busy) return;
    if (
      result &&
      (Object.keys(edits).length || checked.length || replayOpen) &&
      !confirm(
        "A new analysis replaces your edits, checklist and any Scope Replay decisions. Copy them first if needed.",
      )
    )
      return;
    const id = ++run.current;
    const controller = new AbortController();
    reviewRequest.current = controller;
    setBusy(true);
    setFailure(undefined);
    setError("");
    try {
      let data: Result;
      if (ai) {
        data = await review(source, ai, controller.signal);
      } else data = analyse(source);
      if (id !== run.current) return;
      drafts.clear();
      setVersion((v) => v + 1);
      setFollowupDraft("");
      setReplayOpen(false);
      setDemo(false);
      setFlagged([]);
      restart();
      setPreviousOrigin(origin);
      setResult({ ...data, sourceRevision });
      setFilter(undefined);
      setFocus(undefined);
      setChecked([]);
      setEdits({});
      setStep(1);
      setTab(0);
    } catch (e) {
      if (id === run.current && e instanceof ServiceError)
        setFailure(e.diagnostics);
      if (id === run.current)
        setError(
          e instanceof Error && e.name === "TimeoutError"
            ? "Review timed out. Retry or use local rules."
            : e instanceof Error
              ? e.message
              : "Please retry.",
        );
    } finally {
      if (id === run.current) setBusy(false);
    }
  }
  function highlight() {
    if (!result || !focus?.evidence.length) return result?.source;
    const chars = Array.from(result.source),
      bits: React.ReactNode[] = [];
    let pos = 0;
    for (const s of [...focus.evidence].sort((a, b) => a.start - b.start)) {
      if (
        !Number.isInteger(s.start) ||
        !Number.isInteger(s.end) ||
        s.start < pos ||
        s.end <= s.start ||
        s.end > chars.length ||
        chars.slice(s.start, s.end).join("") !== s.quote
      )
        continue;
      bits.push(
        chars.slice(pos, s.start).join(""),
        <mark
          key={s.start}
          ref={(el) => {
            if (el) el.scrollIntoView({ block: "nearest" });
          }}
        >
          {s.quote}
        </mark>,
      );
      pos = s.end;
    }
    return (
      <>
        {bits}
        {chars.slice(pos).join("")}
      </>
    );
  }
  const claims = (result?.claims || []).map((c) =>
    flagged.includes(c.id)
      ? {
          ...c,
          status: "Unclear" as const,
          reason: "Flagged by you for client confirmation.",
          question: "Can you confirm “" + c.value + "”?",
          affects: ["Review", "Scope"],
        }
      : c,
  );
  function flag(c: Claim) {
    if (
      (Object.keys(edits).length || replayOpen) &&
      !confirm(
        "Changing the analysis resets your draft edits and Scope Replay. Copy them before continuing.",
      )
    )
      return;
    setEdits({});
    drafts.clear();
    setVersion((v) => v + 1);
    setFollowupDraft("");
    setReplayOpen(false);
    setDemo(false);
    setChecked(checked.filter((id) => id !== c.id));
    setFlagged(
      flagged.includes(c.id)
        ? flagged.filter((id) => id !== c.id)
        : [...flagged, c.id],
    );
    setFocus(undefined);
    setFilter(undefined);
  }
  const rows = sections(claims),
    pending = unresolved(claims);
  const list = tasks(claims),
    questions = [
      ...(result?.questions || []),
      ...claims.filter((c) => flagged.includes(c.id)),
    ].slice(0, 5);
  const brief = [
    "# Project brief · " + session.projectName,
    ...rows.map(
      (s) =>
        "## " +
        s.title +
        (s.title in edits ? " (user edited)" : "") +
        "\n" +
        (edits[s.title] ?? s.body),
    ),
    ...(pending.length
      ? ["## Unresolved decisions\n" + pending.join("\n")]
      : []),
  ].join("\n\n");
  const checklist = list
    .map((c) => "- [" + (checked.includes(c.id) ? "x" : " ") + "] " + c.value)
    .join("\n");
  const qs = questions
    .map((c, i) => i + 1 + ". " + (c.localizedQuestion ?? c.question))
    .join("\n");
  const outputs = [brief, checklist, qs];
  function download() {
    saveMarkdown(
      "BriefReady",
      [
        about(session.projectName, result!),
        brief,
        "## Deliverables\n" + checklist,
        "## Questions\n" + qs,
      ].join("\n\n"),
    );
  }
  const asked = asks(questions);
  const graph = buildDependencyGraph(claims, result?.workItems);
  const ready = session.isSample
    ? evaluateReadiness(
        claims,
        result?.workItems ?? [],
        verifyClaims(result?.source ?? "", claims, result?.warnings),
        graph,
      )
    : (standing.data?.tasks ?? []);
  const adaptive = selectQuestions(claims, {
    dependencyBoosts: graph.boosts,
    limit: claims.length,
  });
  const queue = (
    session.role === "Decisions"
      ? adaptive.questions
      : prioritise(claims, claims.length)
  ).filter((c) => !skipped.includes(c.id));
  function answer(given: Answers, list = asked) {
    if (
      replayOpen &&
      !confirm(
        "Adding answers resets Scope Replay. Copy its draft before continuing.",
      )
    )
      return;
    const next = applyAnswers(result!, claims, list, given);
    // Keep the user's edits and add the new lines to them.
    const kept = { ...edits };
    const changed: string[] = [];
    for (const s of sections(next.claims)) {
      const old = rows.find((r) => r.title === s.title)?.body.split("\n") ?? [];
      const lines = s.body.split("\n").filter((l) => !old.includes(l));
      if (!lines.length) continue;
      changed.push(s.title);
      if (s.title in kept) kept[s.title] += "\n" + lines.join("\n");
    }
    setPast([...past, { result: result!, flagged, edits }]);
    setEdits(kept);
    setFresh(changed);
    setResult(next);
    setFlagged(flagged.filter((id) => !given[id]?.trim()));
    drafts.clear();
    setVersion((v) => v + 1);
    setFollowupDraft("");
    setReplayOpen(false);
    setDemo(false);
    setFocus(undefined);
  }
  function undo() {
    const last = past.at(-1)!;
    setResult(last.result);
    setFlagged(last.flagged);
    setEdits(last.edits);
    setPast(past.slice(0, -1));
    setFresh([]);
    drafts.clear();
    setVersion((v) => v + 1);
    setFollowupDraft("");
    setReplayOpen(false);
  }
  const snapshot = {
    source,
    sourceRevision,
    origin,
    previousOrigin,
    result: current ? result : undefined,
    flagged,
    checked,
    skipped,
    fresh,
    edits,
    past,
    drafts: drafts.notes,
    followup: followupDraft,
  };
  const scanner = useScanner(
    session.projectName,
    snapshot,
    session.saved,
    session.onSaved,
  );
  useEffect(() => {
    if (!current) return;
    if (session.role === "Brief") {
      setTab(0);
      setStep(2);
    }
    if (session.role === "Replay") openReplay();
  }, [session.role, current]);
  const sharing = (
    <Sharing
      demo={demoApproval}
      approve={approveDemo}
      session={session}
      state={snapshot}
      claims={claims}
      apply={answer}
      copy={copy}
    />
  );
  useEffect(() => {
    if (session.role === "Requirements" && session.intake) setStep(0);
  }, [session.intake]);
  function inspect(c: Claim) {
    setFilter(undefined);
    setFocus(c);
    setStep(1);
  }
  return (
    <FeedbackProvider>
      <ProjectBar
        session={session}
        state={snapshot}
        load={(t) => {
          if (current) {
            setVersion((v) => v + 1);
            setFollowupDraft(t);
            session.navigate("Replay");
          } else if (
            !source ||
            confirm("Replace the current request with this message?")
          ) {
            change(t);
            session.workspace();
            setStep(0);
          }
        }}
      />
      {["Brief", "Replay", "Decisions"].includes(session.role) && !current && (
        <main className="wrap welcome surface">
          <h1>Start with a request</h1>
          <p>
            Analyse your latest request to review decisions, prepare the brief
            and compare future changes.
          </p>
          <button
            className="primary"
            onClick={() => {
              setStep(0);
              session.workspace();
            }}
          >
            Open requirements <ArrowRight />
          </button>
        </main>
      )}
      {session.role === "Decisions" && current && (
        <main className="wrap decisionsPage">
          <h1>Decisions</h1>
          <p>
            Answer one question at a time. Your answers update the draft, not
            the approved scope.
          </p>
          <div className="decisionLayout">
            <div>
              <NextQuestion
                key={past.length + "-" + (queue[0]?.id ?? "")}
                ask={asks(queue.slice(0, 1))[0]}
                alternatives={
                  queue[0]?.category === "Budget"
                    ? claims
                        .filter(
                          (c) =>
                            c.category === "Budget" && c.status !== "Missing",
                        )
                        .map((c) => c.value)
                    : undefined
                }
                note={
                  adaptive.questions.find((x) => x.id === queue[0]?.id)
                    ?.priorityReason ??
                  (queue[0] &&
                  past
                    .at(-1)
                    ?.result.claims.some(
                      (c) =>
                        c.id === queue[0].id &&
                        c.evidence.length < queue[0].evidence.length,
                    )
                    ? queue[0].reason
                    : undefined)
                }
                left={queue.length}
                skipped={skipped.length}
                onAnswer={(text) =>
                  answer({ [queue[0].id]: text }, asks(queue.slice(0, 1)))
                }
                onSkip={() => setSkipped([...skipped, queue[0].id])}
                onRevisit={() => setSkipped([])}
                onUndo={past.length ? undo : undefined}
              />

              {queue[0] && (
                <details className="surface why">
                  <summary>Why this question?</summary>
                  <p>{queue[0].reason}</p>
                  {queue[0].evidence.map((x, i) => (
                    <blockquote key={i}>{x.quote}</blockquote>
                  ))}
                </details>
              )}
              <button
                className="primary"
                onClick={() => session.navigate("Brief")}
              >
                Review project brief <ArrowRight />
              </button>
            </div>
            <section className="surface decisionList">
              <h2>Coming up</h2>
              {queue.map((c, i) => (
                <p key={c.id}>
                  <b>{i + 1}</b>
                  {c.question ?? c.value}
                </p>
              ))}
              {!queue.length && (
                <p>Check the remaining findings below before sharing.</p>
              )}
              <details>
                <summary>Review each finding</summary>
                <Decisions claims={claims} drafts={drafts} copy={copy} />
              </details>
            </section>
          </div>
          {sharing}
        </main>
      )}
      <div
        className={"editorPage step" + step}
        hidden={
          session.role !== "Requirements" &&
          !(current && ["Brief", "Replay"].includes(session.role))
        }
      >
        <header>
          <div className="bar wrap">
            <button className="brand" onClick={() => setStep(0)}>
              <span>
                <ClipboardCheck size={23} />
              </span>
              Brief<span className="green">Ready</span>
            </button>
            <nav>
              {steps.map((s, i) => (
                <React.Fragment key={s}>
                  {i > 0 && <i />}
                  <button
                    className={step === i ? "active" : ""}
                    disabled={i > 0 && !current}
                    onClick={() => {
                      setStep(i);
                      session.workspace();
                    }}
                  >
                    <b>{i < step ? <Check size={14} /> : i + 1}</b>
                    {s}
                  </button>
                </React.Fragment>
              ))}
            </nav>
            <button className="quiet" onClick={() => setHelp(true)}>
              <HelpCircle />
              How it works
            </button>
          </div>
        </header>
        <main className="wrap">
          {!session.isSample &&
            session.viewMode === "Developer" &&
            step === 0 && (
              <button
                className="quiet"
                onClick={() => session.navigate("Insights")}
              >
                {scanner.scan
                  ? scanner.scan.request === (current ? result?.source : source)
                    ? "View codebase evidence"
                    : "Request changed · Rescan codebase"
                  : "Scan existing codebase"}
              </button>
            )}
          {session.previous && (
            <button className="quiet parent-cycle" onClick={session.previous}>
              <ArrowLeft />
              Previous project
            </button>
          )}
          {result && replayOpen && (
            <div hidden={step !== 3 || !current}>
              <Replay
                authorizedScan={
                  session.saved &&
                  session.viewMode === "Developer" &&
                  scanner.scanNumber &&
                  scanner.scan?.request === result.source
                    ? {
                        id: session.saved.id,
                        number: scanner.scanNumber,
                        snapshot: scanner.scan.repository.snapshot,
                      }
                    : undefined
                }
                shareRevision={
                  session.isSample || demo || session.viewMode !== "Developer"
                    ? undefined
                    : async (source, claims) => {
                        try {
                          const project = await saveProject(
                            session.projectName,
                            snapshot,
                            session.saved,
                          );
                          session.onSaved(project);
                          const records = "/" + project.id + "/records";
                          const prior = (
                            (await projectApi(records)) as {
                              number: number;
                              kind: string;
                              status: string;
                            }[]
                          )
                            .filter(
                              (r) =>
                                r.kind === "scope" && r.status === "approved",
                            )
                            .sort((a, b) => b.number - a.number)[0];
                          const previous = prior
                            ? (await projectApi(records + "/" + prior.number))
                                .content.note
                            : "";
                          const note =
                            previous?.startsWith("Design request #") &&
                            confirm(
                              "Include the previous design in this revision? " +
                                previous,
                            )
                              ? previous
                              : "";
                          const record = await projectApi(
                            "/" + project.id + "/records",
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                kind: "scope",
                                note,
                                title: session.projectName + " · revision",
                                version: project.version,
                                followup: { source, claims },
                              }),
                            },
                          );
                          return (
                            "Revision #" + record.number + " · " + record.status
                          );
                        } catch (e) {
                          return explain(e);
                        }
                      }
                }
                suggested={followupDraft}
                key={version}
                projectName={session.projectName}
                base={claims}
                result={result}
                demo={demo}
                back={() => {
                  setStep(2);
                  session.navigate("Brief");
                }}
                edited={!!Object.keys(edits).length}
                available={available}
                copy={copy}
              />
            </div>
          )}
          {step !== 3 &&
            (step === 0 ? (
              <>
                <div className="intro">
                  <div>
                    <div className="eyebrow">
                      <span />
                      {session.intent || "Project intake"}
                    </div>
                    <h1>
                      {session.intent
                        ? (
                            {
                              "Fix bugs": "What went wrong?",
                              "Update an app": "What should change?",
                              Redesign: "What would you like to redesign?",
                              Maintenance: "What needs attention?",
                              "Add features": "What should we add?",
                              "New product": "What would you like to build?",
                            } as Record<string, string>
                          )[session.intent]
                        : "What do you need?"}
                    </h1>
                    <p>Describe the work in your own words or attach a file.</p>
                  </div>
                </div>
                {!result && !source && (
                  <button
                    className="demo-strip"
                    onClick={() => {
                      const revision = change(baseline);
                      setResult({
                        ...analyse(baseline),
                        sourceRevision: revision,
                      });
                      restart();
                      setDemo(true);
                      drafts.clear();
                      setVersion((v) => v + 1);
                      openReplay();
                      setAI(false);
                    }}
                  >
                    <GitCompareArrows />
                    <span>
                      <strong>What if the client changes their mind?</strong>
                      <small>
                        See what changes when payments go from excluded to
                        requested.
                      </small>
                    </span>
                    <b>
                      Try Scope Replay <ArrowRight />
                    </b>
                  </button>
                )}
                {current && (
                  <button className="replay-link" onClick={openReplay}>
                    <GitCompareArrows />
                    Scope Replay
                  </button>
                )}
                <div className="grid entry">
                  <section className="panel input">
                    <div className="row">
                      <h2>
                        <FileText />
                        Client request
                      </h2>
                      {source ? (
                        <button
                          className="quiet"
                          disabled={busy}
                          onClick={() => change("")}
                        >
                          Clear
                        </button>
                      ) : (
                        <button
                          className="quiet green"
                          onClick={async () => {
                            try {
                              change(await navigator.clipboard.readText());
                            } catch {
                              box.current?.focus();
                              toast("Paste with Ctrl+V or ⌘V");
                            }
                          }}
                        >
                          <ClipboardPaste />
                          Paste
                        </button>
                      )}
                    </div>
                    <div className="editor">
                      <textarea
                        ref={box}
                        aria-label="Client request"
                        disabled={busy}
                        dir="auto"
                        value={source}
                        onChange={(e) => change(e.target.value)}
                        placeholder={
                          "Paste a client email, chat message or project description here…"
                        }
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter")
                            submit();
                        }}
                      />
                      <div className="row">
                        <div className="imports">
                          {!busy && (
                            <Importer
                              available={available}
                              used={source.length}
                              onUse={(added) => {
                                const parts = [
                                  ...(origin ??
                                    (source.trim() ? [typed(source)] : [])),
                                  ...added,
                                ];
                                change(join(parts), parts);
                              }}
                            />
                          )}{" "}
                        </div>
                        <small
                          className={source.length > requestLimit ? "red" : ""}
                        >
                          {source.length.toLocaleString()} /{" "}
                          {requestLimit.toLocaleString()}
                        </small>
                      </div>
                    </div>
                    {origin && (
                      <small>
                        Reviewed text from {names(origin)} · Further changes
                        remove location references.
                      </small>
                    )}
                    {configFailed && (
                      <div role="alert">
                        Local analysis available.{" "}
                        <button
                          onClick={() => {
                            setConfigFailed(false);
                            retryConfig((n) => n + 1);
                          }}
                        >
                          Retry service check
                        </button>
                      </div>
                    )}
                    {available && (
                      <label className="toggle">
                        <input
                          type="checkbox"
                          checked={ai}
                          disabled={busy}
                          onChange={(e) => {
                            setAI(e.target.checked);
                            setFailure(undefined);
                            setError("");
                          }}
                        />
                        <span>
                          <Sparkles /> Gemini review
                        </span>
                        <small>
                          {ai
                            ? "Sends this request to Google for analysis"
                            : "Optional AI extraction and verification"}
                        </small>
                      </label>
                    )}
                    {busy && (
                      <>
                        <Skeleton>
                          Waiting for analysis and verification…
                        </Skeleton>
                        <button className="quiet" onClick={cancelReview}>
                          Cancel review
                        </button>
                      </>
                    )}
                    <Diagnostics items={failure} />
                    {error && <ErrorMessage>{error}</ErrorMessage>}
                    {issues.map((x) => (
                      <p
                        role="status"
                        key={x.code}
                        className={x.code === "empty-request" ? "mode" : "warn"}
                      >
                        {x.message}
                      </p>
                    ))}
                    {result && !current && (
                      <p className="warn">
                        Previous results are out of date.{" "}
                        <button
                          onClick={() =>
                            change(
                              result.request ?? result.source,
                              previousOrigin,
                              result.sourceRevision,
                            )
                          }
                        >
                          Restore previous request
                        </button>
                      </p>
                    )}
                    <div className="row action">
                      <small>
                        <LockKeyhole />
                        {ai
                          ? "No server-side history"
                          : "Local rules · Analysed in browser"}
                      </small>
                      <button
                        className="primary"
                        disabled={
                          busy || !source.trim() || source.length > requestLimit
                        }
                        onClick={submit}
                      >
                        {busy ? (
                          <>
                            <Loader2 className="spin" />
                            {ai && source.length > singlePassLimit
                              ? "Reviewing sections…"
                              : "Reviewing…"}
                          </>
                        ) : (
                          <>
                            Analyse request
                            <ArrowRight />
                          </>
                        )}
                      </button>
                    </div>
                  </section>
                  <aside>
                    {session.isSample && !session.maintenance ? (
                      <>
                        <h2>Two sources to review</h2>
                        <p>
                          Compare the typed request with the simulated voice
                          note. They give different budgets.
                        </p>
                        {juniper.map((x) => (
                          <article className="sourceCard" key={x.name}>
                            <strong>{x.name}</strong>
                            <p>{x.segments.map((v) => v.text).join(" ")}</p>
                          </article>
                        ))}
                        <p>Analyse the request, then choose Clarify above.</p>
                      </>
                    ) : (
                      <>
                        <h2>Try an example</h2>
                        <p>Choose a sample to fill the request.</p>
                        {examples.map(([name, content], i) => {
                          const Icon = icons[i];
                          return (
                            <button
                              key={name}
                              className={
                                "example e" +
                                i +
                                (source === content ? " selected" : "")
                              }
                              disabled={busy}
                              onClick={() => {
                                change(content);
                                box.current?.focus();
                              }}
                            >
                              <span className="tile">
                                <Icon />
                              </span>
                              <span>
                                {name}
                                <small>{captions[i]}</small>
                              </span>
                              <ChevronRight />
                            </button>
                          );
                        })}
                      </>
                    )}
                  </aside>
                </div>
                <div className="benefits">
                  {[
                    [
                      ScanText,
                      "Traceable findings",
                      "Check each claim against the original.",
                    ],
                    [
                      ListChecks,
                      "Editable brief",
                      "Copy the scope and deliverables.",
                    ],
                    [
                      MessagesSquare,
                      "Client questions",
                      "Ask what matters most first.",
                    ],
                  ].map(([Icon, t, d]: any) => (
                    <div key={t}>
                      <Icon />
                      <div>
                        <strong>{t}</strong>
                        <small>{d}</small>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              result && (
                <>
                  <div className="top row">
                    <button
                      className="quiet"
                      onClick={() => {
                        setStep(step - 1);
                        session.workspace();
                      }}
                    >
                      <ArrowLeft />
                      {step === 1 ? "Edit request" : "Review analysis"}
                    </button>
                    <button
                      className="quiet"
                      onClick={() => {
                        reset();
                        session.workspace();
                      }}
                    >
                      <Plus />
                      New request
                    </button>
                  </div>
                  <div className="row heading">
                    <div>
                      <h1>{step === 1 ? "Scope analysis" : "Project brief"}</h1>
                      <p>{result.labels.join("  ·  ")}</p>
                    </div>
                    {step === 1 ? (
                      <div className="reg-tools">
                        <button
                          className="product-button"
                          onClick={() => session.navigate("Decisions")}
                        >
                          Resolve questions
                        </button>
                        <button
                          className="primary"
                          onClick={() => session.navigate("Brief")}
                        >
                          Open brief
                          <ArrowRight />
                        </button>
                      </div>
                    ) : (
                      <div className="tools">
                        <ProjectExports
                          projectName={session.projectName}
                          result={result}
                          claims={claims}
                          origin={previousOrigin}
                          brief={brief}
                          checklist={checklist}
                          pending={pending}
                        />
                        <button onClick={download}>
                          <Download />
                          Markdown
                        </button>
                        <button onClick={() => window.print()}>
                          <Printer />
                          Print
                        </button>
                      </div>
                    )}
                  </div>
                  {step === 2 && (
                    <div className="reportHeading">
                      <small>Project brief · Draft</small>
                      <h2>{session.projectName}</h2>
                      <p>
                        {list.length} deliverables · {pending.length} unresolved
                        decisions ·{" "}
                        {!session.isSample && !standing.data
                          ? "—"
                          : ready.filter(
                              (t) => t.state === "Ready for development",
                            ).length}{" "}
                        ready for development
                      </p>
                    </div>
                  )}
                  <div className="mode">
                    <ShieldCheck />
                    {result.mode} ·{" "}
                    {result.language && (
                      <span>
                        Detected language ·{" "}
                        <bdi>
                          {result.language === "und"
                            ? "Mixed or undetermined"
                            : result.language}
                        </bdi>
                      </span>
                    )}{" "}
                    {ai && result.mode.startsWith("Gemini")
                      ? "Check AI interpretations before sharing."
                      : "Review all findings before sharing."}
                  </div>
                  {step === 1 && (
                    <Register
                      replay={openReplay}
                      drafts={drafts}
                      copy={copy}
                      key={version}
                      result={result}
                      claims={claims}
                      inspect={(c) => {
                        inspect(c);
                        requestAnimationFrame(() =>
                          reviewGrid.current?.scrollIntoView({
                            block: "start",
                          }),
                        );
                      }}
                    />
                  )}
                  <Diagnostics items={result.extractionDiagnostics} />
                  {step === 1 && <Meeting result={result} />}
                  {result.inputQuality
                    ?.filter((x) => !result.warnings.includes(x.message))
                    .map((x) => (
                      <p key={x.code} className="warn">
                        {x.message}
                      </p>
                    ))}
                  {result.warnings.map((w) => (
                    <p key={w} className="warn">
                      {w}
                    </p>
                  ))}
                  {result.processing && (
                    <p className="mode">
                      Reviewed {result.processing.completed} of{" "}
                      {result.processing.total} sections.{" "}
                      {result.processing.completed < result.processing.total &&
                        "Review is incomplete. Retry or split the request."}
                    </p>
                  )}
                  <button className="replay-link" onClick={openReplay}>
                    <GitCompareArrows />
                    Scope Replay <span>Compare a client follow-up</span>
                    <ArrowRight />
                  </button>
                  {step === 1 ? (
                    <div ref={reviewGrid} className="grid review">
                      <section className="panel original">
                        <h2>
                          <Quote />
                          {previousOrigin
                            ? "Reviewed text"
                            : "Original request"}
                          {result.request && " and client answers"}
                        </h2>
                        <small>
                          Source revision{" "}
                          {result.sourceRevision ?? sourceRevision} ·{" "}
                          {result.language && result.language !== "und"
                            ? result.language
                            : "Language unspecified"}
                        </small>
                        {previousOrigin && (
                          <small>{names(previousOrigin)}</small>
                        )}
                        <div className="source" dir="auto">
                          {highlight()}
                        </div>
                        <div className="hint">
                          {focus ? (
                            <>
                              <strong>
                                {focus.id} · {focus.category}
                              </strong>
                              <p>
                                {focus.reason ||
                                  "Source passage highlighted above."}
                              </p>
                              {focus.evidence.map((span, i) => (
                                <div key={i} className="source-citation">
                                  <small>
                                    {(previousOrigin &&
                                      locate(previousOrigin, [span])) ||
                                      "Request"}{" "}
                                    · Characters {span.start + 1}–{span.end}
                                  </small>
                                  <q dir="auto">{span.quote}</q>
                                </div>
                              ))}
                              {focus.status === "Missing" && (
                                <small>
                                  No supporting quote. This is an open decision.
                                </small>
                              )}
                              {focus.question &&
                                focus.status !== "Confirmed" && (
                                  <p>
                                    {focus.localizedQuestion ?? focus.question}
                                  </p>
                                )}
                              {(focus.status === "Confirmed" ||
                                flagged.includes(focus.id)) && (
                                <button
                                  className="ref"
                                  onClick={() => flag(focus)}
                                >
                                  {flagged.includes(focus.id)
                                    ? "Restore original finding"
                                    : "Flag as unclear"}
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <Info /> Select a finding to inspect its evidence.
                            </>
                          )}
                        </div>
                      </section>
                      <section className="panel findings">
                        <div className="filters">
                          {statuses.map((s) => (
                            <button
                              className={s + (s === filter ? " selected" : "")}
                              key={s}
                              aria-pressed={s === filter}
                              onClick={() => {
                                setFilter(filter === s ? undefined : s);
                                setFocus(undefined);
                              }}
                            >
                              {s}{" "}
                              <strong>
                                {claims.filter((c) => c.status === s).length}
                              </strong>
                            </button>
                          ))}
                        </div>
                        {statuses
                          .filter((s) => !filter || filter === s)
                          .map((s) =>
                            claims
                              .filter((c) => c.status === s)
                              .map((c) => (
                                <button
                                  className={
                                    "claim " +
                                    (focus?.id === c.id ? "chosen" : "")
                                  }
                                  key={c.id}
                                  onClick={() => setFocus(c)}
                                >
                                  <small>
                                    <b className={s}>{s}</b>
                                    {c.category} · {c.id}{" "}
                                    {previousOrigin &&
                                      locate(previousOrigin, c.evidence)}
                                  </small>
                                  <strong dir="auto">
                                    {result.language &&
                                      c.evidence.length > 0 && (
                                        <small>Interpretation</small>
                                      )}
                                    {c.value}
                                  </strong>
                                  {c.reason && <span>{c.reason}</span>}
                                  {c.evidence.map((e, i) => (
                                    <q dir="auto" key={i}>
                                      {e.quote}
                                    </q>
                                  ))}
                                </button>
                              )),
                          )}
                        {filter && !claims.some((c) => c.status === filter) && (
                          <p>No {filter.toLowerCase()} items.</p>
                        )}
                      </section>
                    </div>
                  ) : (
                    <div className="workspace">
                      <section className="panel output">
                        <div className="row">
                          <div className="tabs">
                            {["Brief", "Checklist", "Questions"].map((t, i) => (
                              <button
                                key={t}
                                className={i === tab ? "active" : ""}
                                onClick={() => setTab(i)}
                              >
                                {t}
                                {i > 0
                                  ? " (" +
                                    [0, list.length, questions.length][i] +
                                    ")"
                                  : ""}
                              </button>
                            ))}
                          </div>
                          <button
                            className="primary"
                            disabled={!outputs[tab]}
                            onClick={() => copy(outputs[tab])}
                          >
                            <Copy />
                            Copy {["brief", "checklist", "questions"][tab]}
                          </button>
                        </div>
                        <div className={tab === 0 ? "" : "hidden"}>
                          <select
                            className="jump"
                            aria-label="Jump to brief section"
                            value=""
                            onChange={(event) => {
                              const index = Number(event.target.value);
                              const field =
                                event.currentTarget.parentElement?.querySelectorAll(
                                  "textarea",
                                )[index];
                              field?.focus();
                              field?.scrollIntoView({ block: "center" });
                            }}
                          >
                            <option value="" disabled>
                              Jump to section · {pending.length} unresolved
                            </option>
                            {rows.map((s, i) => (
                              <option key={s.title} value={i}>
                                {s.title}
                                {s.title in edits ? " · Edited" : ""}
                              </option>
                            ))}
                          </select>
                          <p className="mode">
                            <PencilLine />
                            Edit any section. Changes are marked as yours and
                            kept separate from confirmed work.
                          </p>
                          {rows.map((s) => (
                            <div
                              key={
                                s.title +
                                (fresh.includes(s.title) ? version : "")
                              }
                              className={
                                "field" +
                                (fresh.includes(s.title) ? " fresh" : "")
                              }
                            >
                              <div className="row">
                                <strong>{s.title}</strong>
                                <div>
                                  {s.title in edits ? (
                                    <button
                                      className="edited"
                                      onClick={() => {
                                        const n = { ...edits };
                                        delete n[s.title];
                                        setEdits(n);
                                      }}
                                    >
                                      User edited · Restore <RotateCcw />
                                    </button>
                                  ) : (
                                    s.ids.map((id) => (
                                      <button
                                        className="ref"
                                        key={id}
                                        onClick={() =>
                                          inspect(
                                            claims.find((c) => c.id === id)!,
                                          )
                                        }
                                      >
                                        {id}
                                      </button>
                                    ))
                                  )}
                                </div>
                              </div>
                              <textarea
                                aria-label={s.title}
                                rows={
                                  (edits[s.title] ?? s.body).split("\n")
                                    .length + 1
                                }
                                value={edits[s.title] ?? s.body}
                                onChange={(e) =>
                                  setEdits({
                                    ...edits,
                                    [s.title]: e.target.value,
                                  })
                                }
                              />
                              {s.title in edits && (
                                <details className="original-section">
                                  <summary>Generated text and evidence</summary>
                                  <p>{s.body}</p>
                                  <div className="tools">
                                    {s.ids.map((id) => (
                                      <button
                                        key={id}
                                        className="ref"
                                        onClick={() =>
                                          inspect(
                                            claims.find((c) => c.id === id)!,
                                          )
                                        }
                                      >
                                        {id}
                                      </button>
                                    ))}
                                  </div>
                                </details>
                              )}
                              <p className="print">
                                {edits[s.title] ?? s.body}
                              </p>
                            </div>
                          ))}
                          {pending.length > 0 && (
                            <>
                              <h2>Unresolved decisions</h2>
                              {pending.map((p) => (
                                <p key={p}>{p}</p>
                              ))}
                            </>
                          )}
                        </div>
                        <div className={tab === 1 ? "" : "hidden"}>
                          <h2>Confirmed deliverables</h2>
                          {list.map((c) => (
                            <div className="item" key={c.id}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={checked.includes(c.id)}
                                  onChange={(e) =>
                                    setChecked(
                                      e.target.checked
                                        ? [...checked, c.id]
                                        : checked.filter((i) => i !== c.id),
                                    )
                                  }
                                />
                                {c.value}
                              </label>
                              <button
                                className="ref"
                                onClick={() => inspect(c)}
                              >
                                {c.id}
                              </button>
                            </div>
                          ))}
                          {!list.length && (
                            <p>No confirmed tasks. Clarify the scope first.</p>
                          )}
                        </div>
                        <div className={tab === 2 ? "" : "hidden"}>
                          <h2>Prioritised client questions</h2>
                          {questions.map((c, i) => (
                            <div key={c.id} className="question">
                              <strong>
                                {i + 1}. {c.localizedQuestion ?? c.question}
                              </strong>
                              <button
                                className="ref"
                                onClick={() => inspect(c)}
                              >
                                {c.id}
                              </button>
                              <small>
                                <CornerDownRight />
                                Affects {c.affects?.join(", ")}
                              </small>
                            </div>
                          ))}
                          {!questions.length && (
                            <p>No open questions identified.</p>
                          )}
                          {questions.length > 0 && (
                            <AnswerPanel
                              key={version}
                              list={asked}
                              link={
                                window.location.href.split("#")[0] +
                                "#answer=" +
                                pack(asked)
                              }
                              copy={copy}
                              read={(text) => readReply(text, asked)}
                              onApply={answer}
                            />
                          )}
                        </div>
                      </section>
                      <NextQuestion
                        key={past.length + "-" + (queue[0]?.id ?? "")}
                        ask={asks(queue.slice(0, 1))[0]}
                        note={
                          queue[0] &&
                          past
                            .at(-1)
                            ?.result.claims.some(
                              (c) =>
                                c.id === queue[0].id &&
                                c.evidence.length < queue[0].evidence.length,
                            )
                            ? queue[0].reason
                            : undefined
                        }
                        left={queue.length}
                        skipped={skipped.length}
                        onAnswer={(text) =>
                          answer(
                            { [queue[0].id]: text },
                            asks(queue.slice(0, 1)),
                          )
                        }
                        onSkip={() => setSkipped([...skipped, queue[0].id])}
                        onRevisit={() => setSkipped([])}
                        onUndo={past.length ? undo : undefined}
                      />
                    </div>
                  )}
                  {step === 2 && sharing}
                </>
              )
            ))}
        </main>
      </div>
      <div>
        <RoleViews
          scanner={scanner}
          available={available}
          standing={standing}
          readiness={ready}
          dependencies={graph}
          {...session}
          result={current ? result : undefined}
          request={source}
          claims={current ? claims : []}
          current={current}
          inspect={(c) => {
            inspect(c);
            session.workspace();
          }}
          drafts={drafts}
          copy={copy}
          brief={
            current ? (
              <div className="brief-preview">
                {rows.map((row) => (
                  <section key={row.title}>
                    <strong>
                      {row.title} {row.title in edits && "· User edited"}
                    </strong>
                    <p>{edits[row.title] ?? row.body}</p>
                  </section>
                ))}
                {pending.length > 0 && (
                  <section>
                    <strong>Unresolved decisions</strong>
                    <p>{pending.join("\n")}</p>
                  </section>
                )}
              </div>
            ) : null
          }
          go={(n) => {
            setStep(n);
            session.workspace();
          }}
          replay={(message) => {
            setFollowupDraft(message ?? "");
            openReplay();
            session.workspace();
          }}
        />
      </div>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {(help || manual) && (
        <dialog open>
          <button
            aria-label="Close"
            className="close"
            onClick={() => {
              setManual("");
              setHelp(false);
            }}
          >
            <X />
          </button>
          {manual ? (
            <>
              <h2>Copy manually</h2>
              <textarea
                autoFocus
                onFocus={(e) => e.target.select()}
                readOnly
                value={manual}
              />
            </>
          ) : (
            <>
              <h2>
                <CheckCircle2 />
                How it works
              </h2>
              <p>
                1. Paste a request or attach audio, images and documents. Local
                analysis uses English language rules. Optional Gemini analysis
                sends your text to Google. Remove confidential information
                first.
              </p>
              <p>
                2. Select findings to check their exact source. Missing
                decisions have a reason instead of a quote. Reviewers can miss
                context or make mistakes.
              </p>
              <p>
                3. Edit your draft and copy each output separately. Edits stay
                labelled. Save your work before refreshing or starting over.
              </p>
            </>
          )}
        </dialog>
      )}
    </FeedbackProvider>
  );
}
import "./redesign.css";
import { Projects } from "./Projects";
const invite = window.location.hash.match(/^#answer=(.*)$/)?.[1];
window.addEventListener("hashchange", () => window.location.reload());
createRoot(document.getElementById("root")!).render(
  location.hash.startsWith("#invite=") ? (
    <ClientReview token={location.hash.slice(8)} />
  ) : location.hash.match(/^#client=[a-f0-9-]{36}$/) ? (
    <ClientReview id={location.hash.slice(8)} />
  ) : invite === undefined ? (
    <Projects Workspace={App} />
  ) : (
    <ClientPage list={unpack(invite)} />
  ),
);
