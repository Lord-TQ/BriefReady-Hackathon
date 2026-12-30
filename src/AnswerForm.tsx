import React, { useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Send,
  Undo2,
} from "lucide-react";
import { choices, reply, unsure, type Answers, type Ask } from "./answers";
import "./answers.css";

const months =
  "January February March April May June July August September October November December".split(
    " ",
  );
export function AnswerFields({
  budget = [],
  offset = 0,
  list,
  answers,
  onChange,
}: {
  budget?: string[];
  offset?: number;
  list: Ask[];
  answers: Answers;
  onChange: (a: Answers) => void;
}) {
  return (
    <>
      {list.map((a, i) => {
        const value = answers[a.id] ?? "";
        const { options, many } = choices(a);
        const set = (s: string) => onChange({ ...answers, [a.id]: s });
        const picked = value.split(/,\s*/).filter(Boolean);
        const pick = (o: string) => {
          if (!many || o === unsure) return set(value === o ? "" : o);
          const rest = picked.filter((p) => p !== unsure);
          set(
            (rest.includes(o)
              ? rest.filter((p) => p !== o)
              : [...rest, o]
            ).join(", "),
          );
        };
        return (
          <fieldset key={a.id} className="answer">
            <legend>
              {i + 1 + offset}. {a.question}
            </legend>
            {a.affects.length > 0 && (
              <small>This affects: {a.affects.join(", ").toLowerCase()}</small>
            )}
            <div className="chips">
              {[
                ...new Set([
                  ...(a.category === "Budget" ? budget : []),
                  ...options,
                  unsure,
                ]),
              ].map((o) => {
                const on = many ? picked.includes(o) : value === o;
                return (
                  <button
                    type="button"
                    key={o}
                    aria-pressed={on}
                    className={on ? "on" : ""}
                    onClick={() => pick(o)}
                  >
                    {on && <Check size={14} />}
                    {o}
                  </button>
                );
              })}
              {a.category === "Timeline" && (
                <input
                  type="date"
                  aria-label={"Pick a date for: " + a.question}
                  onChange={(e) => {
                    const [y, m, d] = e.target.value.split("-").map(Number);
                    if (y > 999) set(d + " " + months[m - 1] + " " + y);
                  }}
                />
              )}
            </div>
            <textarea
              aria-label={"Answer: " + a.question}
              rows={2}
              maxLength={1000}
              placeholder={
                options.length
                  ? "Or write your own answer"
                  : "Write your answer"
              }
              value={value}
              onChange={(e) => set(e.target.value)}
            />
          </fieldset>
        );
      })}
    </>
  );
}

// The page a client opens from the link. It never shows the freelancer's brief.
export function ClientPage({ list }: { list?: Ask[] }) {
  const [answers, setAnswers] = useState<Answers>({});
  const [done, setDone] = useState("");
  const count = (list ?? []).filter((a) => answers[a.id]?.trim()).length;
  const text = list ? reply(list, answers) : "";
  return (
    <>
      <header>
        <div className="bar wrap">
          <span className="brand">
            <span>
              <ClipboardCheck size={23} />
            </span>
            Brief<span className="green">Ready</span>
          </span>
        </div>
      </header>
      <main className="wrap client">
        {!list ? (
          <section className="panel">
            <h1>This link is incomplete</h1>
            <p>Ask the person who sent it to copy the full link again.</p>
          </section>
        ) : (
          <section className="panel">
            <h1>A few questions about your project</h1>
            <p>
              Pick an answer or write your own. “{unsure}” is fine. Please don’t
              include passwords or payment details.
            </p>
            <AnswerFields
              list={list}
              answers={answers}
              onChange={(a) => {
                setAnswers(a);
                setDone("");
              }}
            />
            <div className="row">
              <small>
                {count} of {list.length} answered
              </small>
              <button
                className="primary"
                disabled={!count}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setDone("copied");
                  } catch {
                    setDone("manual");
                  }
                }}
              >
                <Copy />
                Copy my answers
              </button>
              <button
                disabled={!count}
                onClick={async () => {
                  if (navigator.share) {
                    try {
                      await navigator.share({
                        title: "BriefReady answers",
                        text,
                      });
                      return;
                    } catch (e) {
                      if (e instanceof Error && e.name === "AbortError") return;
                    }
                  }
                  location.href =
                    "mailto:?subject=BriefReady%20answers&body=" +
                    encodeURIComponent(text);
                }}
              >
                <Send />
                Send answers via…
              </button>
            </div>
            {done && (
              <div role="status" className="sent">
                <strong>
                  {done === "copied"
                    ? "Copied. Now paste them into your email or chat."
                    : "Copy the text below into your email or chat."}
                </strong>
                <textarea
                  readOnly
                  aria-label="Your answers"
                  rows={8}
                  value={text}
                  onFocus={(e) => e.target.select()}
                />
              </div>
            )}
            <small>
              This standalone link has no project inbox. Choose a recipient and
              confirm in your sharing or email app.
            </small>
          </section>
        )}
      </main>
    </>
  );
}

export function AnswerPanel({
  list,
  link,
  copy,
  onApply,
  read,
}: {
  list: Ask[];
  link: string;
  copy: (s: string) => void;
  onApply: (a: Answers) => void;
  read: (text: string) => Answers;
}) {
  const [mode, setMode] = useState<"" | "fill" | "paste">("");
  const [answers, setAnswers] = useState<Answers>({});
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const local = /^(?:localhost|127\.|\[::1\])/.test(window.location.hostname);
  const count = list.filter((a) => answers[a.id]?.trim()).length;
  return (
    <details className="answering">
      <summary>Client answering from somewhere else?</summary>
      <div className="chips">
        <button onClick={() => copy(link)}>
          <Copy />
          Copy client link
        </button>
        <button
          aria-pressed={mode === "paste"}
          onClick={() => setMode("paste")}
        >
          Paste client reply
        </button>
      </div>
      <small>
        {local
          ? "The link opens only on this computer until BriefReady is hosted. To reach a client now, send “Copy questions” and paste their reply."
          : "The link contains only these questions. The client copies their answers back to you."}
      </small>
      {mode === "paste" && (
        <div className="paste">
          <textarea
            aria-label="Client reply"
            rows={6}
            value={pasted}
            placeholder={"1. First answer\n2. Second answer"}
            onChange={(e) => setPasted(e.target.value)}
          />
          {error && (
            <p role="alert" className="warn">
              {error}
            </p>
          )}
          <button
            className="primary"
            disabled={!pasted.trim()}
            onClick={() => {
              const found = read(pasted);
              if (!Object.keys(found).length)
                return setError(
                  "No numbered answers found. Number them like the questions, or enter them beside the brief.",
                );
              setError("");
              setAnswers({ ...answers, ...found });
              setMode("fill");
            }}
          >
            Read answers
          </button>
        </div>
      )}
      {mode === "fill" && (
        <>
          <AnswerFields list={list} answers={answers} onChange={setAnswers} />
          <div className="row">
            <small>Vague or undecided answers stay open.</small>
            <button
              className="primary"
              disabled={!count}
              onClick={() => onApply(answers)}
            >
              Add {count || ""} {count === 1 ? "answer" : "answers"} to brief
            </button>
          </div>
        </>
      )}
    </details>
  );
}

// One question at a time, beside the brief it is filling in.
export function NextQuestion({
  alternatives,
  ask,
  note,
  left,
  skipped,
  onAnswer,
  onSkip,
  onRevisit,
  onUndo,
}: {
  alternatives?: string[];
  ask?: Ask;
  note?: string;
  left: number;
  skipped: number;
  onAnswer: (s: string) => void;
  onSkip: () => void;
  onRevisit: () => void;
  onUndo?: () => void;
}) {
  const [value, setValue] = useState("");
  const { options, many } = ask ? choices(ask) : { options: [], many: false };
  const picked = value.split(/,\s*/).filter(Boolean);
  const send = (s: string) => s.trim() && onAnswer(s.trim());
  return (
    <aside className="panel next" aria-label="Client questions">
      <div className="row">
        <small aria-live="polite">
          {ask
            ? left + (left === 1 ? " question left" : " questions left")
            : skipped
              ? skipped + " skipped"
              : "All done"}
        </small>
        {onUndo && (
          <button className="quiet" onClick={onUndo}>
            <Undo2 />
            Undo
          </button>
        )}
      </div>
      {ask ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(value);
          }}
        >
          <h2>{ask.question}</h2>
          {note && <p className="warn">{note}</p>}
          {alternatives && alternatives.length > 1 && (
            <div className="chips">
              {[...new Set(alternatives)].map((x) => (
                <button type="button" key={x} onClick={() => setValue(x)}>
                  {x}
                </button>
              ))}
            </div>
          )}
          {(options.length > 0 || ask.category === "Timeline") && (
            <div className="chips">
              {options.map((o) => (
                <button
                  type="button"
                  key={o}
                  aria-pressed={many ? picked.includes(o) : undefined}
                  onClick={() =>
                    many
                      ? setValue(
                          (picked.includes(o)
                            ? picked.filter((p) => p !== o)
                            : [...picked, o]
                          ).join(", "),
                        )
                      : send(o)
                  }
                >
                  {many && picked.includes(o) && <Check size={14} />}
                  {o}
                </button>
              ))}
              {ask.category === "Timeline" && (
                <input
                  type="date"
                  aria-label="Pick a date"
                  onChange={(e) => {
                    const [y, m, d] = e.target.value.split("-").map(Number);
                    if (y > 999) setValue(d + " " + months[m - 1] + " " + y);
                  }}
                />
              )}
            </div>
          )}
          <input
            className="own"
            aria-label="Your answer"
            maxLength={1000}
            autoComplete="off"
            placeholder={
              options.length ? "Or type your own" : "Type your answer"
            }
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <div className="row">
            <button type="button" className="quiet" onClick={onSkip}>
              {unsure}
            </button>
            <button className="primary" disabled={!value.trim()}>
              Next
              <ArrowRight />
            </button>
          </div>
        </form>
      ) : (
        <div className="finished">
          <CheckCircle2 />
          <h2>
            {skipped ? "That’s all for now" : "Every question is answered"}
          </h2>
          <p>
            {skipped
              ? "Skipped questions stay open in the brief."
              : "The brief is ready to review and copy."}
          </p>
          {skipped > 0 && (
            <button className="quiet green" onClick={onRevisit}>
              Go back to skipped questions
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
