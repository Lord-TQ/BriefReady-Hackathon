import { useState, useRef } from "react";
import { AnswerFields } from "./AnswerForm";
import { type Answers, type Ask } from "./answers";
import { Button } from "./ui";
import { Check, ArrowRight } from "lucide-react";
import "./discovery.css";
export function Quiz({
  budget,
  list,
  answers,
  fill,
  busy,
  submit,
}: {
  budget: string[];
  list: Ask[];
  answers: Answers;
  fill: (a: Answers) => void;
  busy: boolean;
  submit: () => void;
}) {
  const [step, set] = useState(0);
  const current = list[step],
    count = list.filter((q) => answers[q.id]?.trim()).length;
  return (
    <div className="discovery">
      <aside>
        <strong>Project discovery</strong>
        <progress aria-label="Answers" value={count} max={list.length} />
        <small>
          {count} of {list.length} answered
        </small>
        {list.map((q, i) => (
          <button
            key={q.id}
            aria-current={step === i ? "step" : undefined}
            onClick={() => set(i)}
          >
            <span>{answers[q.id]?.trim() ? <Check size={15} /> : i + 1}</span>
            {q.category}
          </button>
        ))}
      </aside>
      <div aria-live="polite">
        {current ? (
          <>
            <small>
              QUESTION {step + 1} / {list.length}
            </small>
            <AnswerFields
              key={current.id}
              budget={budget}
              list={[current]}
              answers={answers}
              onChange={fill}
              offset={step}
            />
            <p>
              Recommended ·{" "}
              {current.category === "Budget"
                ? "Give a single limit with its currency."
                : current.category === "Timeline"
                  ? "Pick an exact date, including the year."
                  : "Choose only what you can confirm. Leave other details open."}
            </p>
          </>
        ) : (
          <>
            <h2>Review your answers</h2>
            <p>
              Skipped questions stay open. Submitting answers does not approve
              scope.
            </p>
            {list.map((q, i) => (
              <button key={q.id} className="answerEdit" onClick={() => set(i)}>
                {q.question}
                <strong>{answers[q.id]?.trim() || "Skipped"} · Edit</strong>
              </button>
            ))}
          </>
        )}
        <div className="reg-tools">
          <Button disabled={!step} onClick={() => set(step - 1)}>
            Previous
          </Button>
          {current ? (
            <>
              {step < list.length - 1 && (
                <Button className="primary" onClick={() => set(step + 1)}>
                  {answers[current.id]?.trim() ? "Next" : "Skip for now"}{" "}
                  <ArrowRight />
                </Button>
              )}
              <Button onClick={() => set(list.length)}>Review answers</Button>
            </>
          ) : (
            <Button
              disabled={busy || !count}
              className="primary"
              onClick={submit}
            >
              Submit answers
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
const styles = [
  "Basic business",
  "Minimal",
  "Editorial",
  "Modern SaaS",
  "Premium luxury",
  "Bold typography",
  "Creative portfolio",
  "E-commerce",
  "Immersive",
];
const motions = [
  "Standard scrolling",
  "Scroll-triggered reveals",
  "Parallax",
  "Sticky storytelling",
  "Horizontal scrolling",
  "Full-screen transitions",
  "Scroll-controlled sequence",
  "Interactive motion",
];
export function preference(text?: string) {
  if (!text?.startsWith("{")) return;
  try {
    const d = JSON.parse(text);
    if (
      d.type === "design-v1" &&
      styles.includes(d.style) &&
      motions.includes(d.motion)
    )
      return d.style + " · " + d.motion;
  } catch {
    return;
  }
}
function Example({ style, motion }: { style: number; motion: number }) {
  const [progress, set] = useState(0),
    [pointer, move] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const t = reduced ? Math.round(progress * 2) / 2 : progress;
  const titles = [
    "Grow with us",
    "Still life",
    "The shape of things",
    "One shared space",
    "Maison Sol",
    "MAKE WAVES",
    "Studio 07",
    "New arrivals",
    "Beyond the horizon",
  ];
  return (
    <>
      <div
        ref={frame}
        className={"sampleSite style" + style}
        tabIndex={0}
        role="region"
        aria-label="Scroll design preview"
        onScroll={({ currentTarget: f }) =>
          set(f.scrollTop / (f.scrollHeight - f.clientHeight))
        }
        onPointerMove={(e) => {
          if (motion === 7 && !reduced) {
            const box = e.currentTarget.getBoundingClientRect();
            move((e.clientX - box.left) / box.width - 0.5);
          }
        }}
      >
        <div style={{ height: "300%" }}>
          <div className="sampleFrame">
            {[titles[style], "Our collection", "Get in touch"].map(
              (title, i) => {
                const delta = i - t * 2;
                const y =
                  motion === 4
                    ? 0
                    : motion === 5
                      ? Math.round(delta) * 100
                      : delta * 100;
                return (
                  <div
                    className="sampleScene"
                    key={title}
                    style={{
                      transform:
                        "translate(" +
                        (motion === 4 ? delta * 100 : 0) +
                        "%," +
                        y +
                        "%)",
                      opacity:
                        motion === 1 ? Math.max(0.1, 1 - Math.abs(delta)) : 1,
                    }}
                  >
                    <div
                      style={{
                        transform:
                          motion === 3
                            ? "translateY(" + -delta * 65 + "px)"
                            : "",
                      }}
                    >
                      <small>ATELIER / 0{i + 1}</small>
                      <strong>{title}</strong>
                      <span>
                        {i === 2
                          ? "Hello @ Atelier"
                          : style === 7
                            ? "Shop the edit ↗"
                            : "Explore ↗"}
                      </span>
                    </div>
                    <i
                      style={{
                        transform:
                          "translate(" +
                          pointer * 65 +
                          "%," +
                          (motion === 2 ? -delta * 60 : 0) +
                          "%) rotate(" +
                          (motion === 6 ? t * 540 : 0) +
                          "deg)",
                      }}
                    />
                  </div>
                );
              },
            )}
          </div>
        </div>
      </div>
      <div className="reg-tools">
        <small>
          Scroll inside the preview {motion === 7 ? "or move your pointer" : ""}
          {reduced ? " · Reduced motion" : ""}
        </small>
        <Button
          onClick={() => {
            const f = frame.current!;
            f.scrollTop =
              progress > 0.95
                ? 0
                : (Math.floor(progress * 2 + 0.01) + 1) * f.clientHeight;
          }}
        >
          Next scene
        </Button>
      </div>
    </>
  );
}
export function Catalogue({
  send,
  busy,
}: {
  send: (text: string) => void;
  busy: boolean;
}) {
  const [style, pick] = useState(2),
    [motion, choose] = useState(0);
  return (
    <details className="catalogue">
      <summary>Explore website designs</summary>
      <p>
        Try a layout and a motion style. Your developer can include your
        selection in the next scope review.
      </p>
      <div className="designGrid">
        <div>
          <h3>Visual style</h3>
          {styles.map((s, i) => (
            <button key={s} aria-pressed={style === i} onClick={() => pick(i)}>
              {s}
            </button>
          ))}
        </div>
        <div>
          <Example key={style + "-" + motion} style={style} motion={motion} />
          <h3>Motion</h3>
          {motions.map((s, i) => (
            <button
              key={s}
              aria-pressed={motion === i}
              onClick={() => choose(i)}
            >
              {s}
            </button>
          ))}
          <p>
            {styles[style]} · {motions[motion]}
          </p>
          <Button
            className="primary"
            disabled={busy}
            onClick={() =>
              send(
                JSON.stringify({
                  type: "design-v1",
                  style: styles[style],
                  motion: motions[motion],
                }),
              )
            }
          >
            Submit preferences
          </Button>
        </div>
      </div>
    </details>
  );
}
