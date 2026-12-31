import { useState, type ReactNode } from "react";
import { MousePointer2, Pencil, Move, Undo2, ExternalLink } from "lucide-react";
import { Button } from "./ui";
import { SubmitFeedback, CopyText } from "./Feedback";
import {
  DrawingSurface,
  Stroke,
  type Point,
  type Sketch,
} from "./DrawingSurface";
type Note = {
  sketch?: Sketch;
  from: Point;
  to?: Point;
  text: string;
  size: string;
};
const where = (p: Point) => p.x + "% across, " + p.y + "% down";
export function SiteReview({
  children,
  url,
  id,
  record,
  layout = "",
  page = "Homepage",
}: {
  children?: ReactNode;
  url?: string;
  id?: string;
  record?: number;
  layout?: string;
  page?: string;
}) {
  const [mode, choose] = useState("Browse"),
    [notes, set] = useState<Note[]>([]),
    [draft, edit] = useState(""),
    [start, pick] = useState<Point>(),
    [open, show] = useState(false);
  const active = !url || open;
  const sketches = notes.flatMap((n) => (n.sketch ? [n.sketch] : []));
  const summary = [
    layout,
    ...notes.map(
      (n, i) =>
        i +
        1 +
        ". " +
        (n.to
          ? "Move from " + where(n.from) + " to " + where(n.to)
          : (n.sketch ? "Drawing from " : "Pin at ") + where(n.from)) +
        " (" +
        n.size +
        ") · " +
        n.text,
    ),
    draft.trim(),
  ]
    .filter(Boolean)
    .join("\n");
  return (
    <div className="siteReview">
      {url && (
        <div className="reg-tools">
          <Button onClick={() => show(!open)}>
            {open ? "Hide preview" : "Open website preview"}
          </Button>
          <a href={url} target="_blank" rel="noreferrer">
            Open separately <ExternalLink />
          </a>
        </div>
      )}
      {active && (
        <>
          <div className="reg-tools" aria-label="Preview tools">
            {[MousePointer2, Pencil, Move].map((Icon, i) => {
              const name = ["Browse", "Annotate", "Suggest move"][i];
              return (
                <Button
                  key={name}
                  aria-pressed={mode === name}
                  onClick={() => {
                    choose(name);
                    pick(undefined);
                  }}
                >
                  <Icon />
                  {name}
                </Button>
              );
            })}
            <Button
              disabled={!notes.length && !start}
              onClick={() =>
                start ? pick(undefined) : set(notes.slice(0, -1))
              }
            >
              <Undo2 />
              Undo
            </Button>
          </div>
          <small>
            {mode === "Browse"
              ? "Explore the site or select Annotate to draw or pin a comment."
              : mode === "Annotate"
                ? "Drag to draw. Tap or click to pin a comment. Undo removes the last mark."
                : start
                  ? "Choose the new position."
                  : "Select the item, then select where it should go."}
          </small>
          {sketches.length >= 64 && (
            <small role="status">
              Drawing limit reached. Undo a mark or submit this feedback.
            </small>
          )}
          <div className="reviewCanvas">
            {url ? (
              <iframe
                title="Website for review"
                sandbox="allow-scripts"
                referrerPolicy="no-referrer"
                src={url}
              />
            ) : (
              children
            )}
            {mode !== "Browse" &&
              (mode !== "Annotate" || sketches.length < 64) && (
                <DrawingSurface
                  key={mode}
                  draw={mode === "Annotate"}
                  place={(point, r, points) => {
                    if (mode === "Suggest move" && !start) {
                      pick(point);
                      return;
                    }
                    const width = Math.round(r.width),
                      height = Math.round(r.height);
                    set([
                      ...notes,
                      {
                        from: start ?? point,
                        to: start ? point : undefined,
                        text: draft.trim(),
                        size: page + " · " + width + " × " + height,
                        sketch: points
                          ? { number: notes.length + 1, width, height, points }
                          : undefined,
                      },
                    ]);
                    edit("");
                    pick(undefined);
                  }}
                />
              )}
            <svg
              className="reviewLines"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              {notes.map(({ from, to, sketch }, i) =>
                sketch ? (
                  <Stroke key={i} points={sketch.points} />
                ) : (
                  to && (
                    <line
                      key={i}
                      x1={from.x}
                      y1={from.y}
                      x2={to.x}
                      y2={to.y}
                      stroke="#2455ea"
                      strokeWidth="3"
                      vectorEffect="non-scaling-stroke"
                    />
                  )
                ),
              )}
            </svg>
            {notes.map(({ from, to, sketch }, i) =>
              sketch ? null : (
                <span key={i}>
                  <b
                    className="reviewPin"
                    style={{ left: from.x + "%", top: from.y + "%" }}
                  >
                    {i + 1}
                  </b>
                  {to && (
                    <b
                      className="reviewPin target"
                      style={{ left: to.x + "%", top: to.y + "%" }}
                    >
                      ✓
                    </b>
                  )}
                </span>
              ),
            )}
            {start && (
              <b
                className="reviewPin"
                style={{ left: start.x + "%", top: start.y + "%" }}
              >
                +
              </b>
            )}
          </div>
          {url && (
            <small>
              If embedding is blocked, open the site separately and describe the
              page here. Marks refer to the visible area at the time of review.
            </small>
          )}
          {notes.map((n, i) => (
            <label key={i}>
              {i + 1} ·{" "}
              {n.sketch
                ? "Drawing"
                : n.to
                  ? "Move to " + where(n.to)
                  : "Comment"}{" "}
              · {n.size}
              <input
                value={n.text}
                placeholder="Describe the element or change"
                onChange={(e) =>
                  set(
                    notes.map((v, j) =>
                      i === j ? { ...v, text: e.target.value } : v,
                    ),
                  )
                }
              />
            </label>
          ))}
        </>
      )}
      <textarea
        aria-label="Website feedback"
        rows={2}
        placeholder="Leave a comment or describe a layout change…"
        value={draft}
        onChange={(e) => edit(e.target.value)}
      />
      <div className="reg-tools">
        <CopyText text={summary} />
        <SubmitFeedback
          id={id}
          sketches={sketches.length ? sketches : undefined}
          title={record ? "Website feedback #" + record : "Homepage feedback"}
          text={summary}
        />
      </div>
    </div>
  );
}
