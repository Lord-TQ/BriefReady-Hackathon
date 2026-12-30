import { useState, type ReactNode } from "react";
import { MousePointer2, MapPin, Move, Undo2, ExternalLink } from "lucide-react";
import { Button } from "./ui";
import { SubmitFeedback, CopyText } from "./Feedback";
type Point = { x: number; y: number };
type Note = { from: Point; to?: Point; text: string; size: string };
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
  const summary = [
    layout,
    ...notes.map(
      (n, i) =>
        i +
        1 +
        ". " +
        (n.to
          ? "Move from " + where(n.from) + " to " + where(n.to)
          : "Pin at " + where(n.from)) +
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
            {[MousePointer2, MapPin, Move].map((Icon, i) => {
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
              ? "Explore the site or select Annotate to add a pin."
              : mode === "Annotate"
                ? "Click the website to pin your comment."
                : start
                  ? "Choose the new position."
                  : "Select the item, then select where it should go."}
          </small>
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
            {mode !== "Browse" && (
              <button
                type="button"
                className="reviewGlass"
                aria-label="Place on website"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const point = e.detail
                    ? {
                        x: Math.round(((e.clientX - r.left) * 100) / r.width),
                        y: Math.round(((e.clientY - r.top) * 100) / r.height),
                      }
                    : { x: 50, y: 50 };
                  if (mode === "Suggest move" && !start) {
                    pick(point);
                    return;
                  }
                  const viewport =
                    Math.round(r.width) + " × " + Math.round(r.height);
                  set([
                    ...notes,
                    {
                      from: start || point,
                      to: start ? point : undefined,
                      text: draft.trim(),
                      size: page + " · " + viewport,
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
              {notes.map(
                ({ from, to }, i) =>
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
                  ),
              )}
            </svg>
            {notes.map(({ from, to }, i) => (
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
            ))}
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
              page here. Pins refer to the visible area at the time of review.
            </small>
          )}
          {notes.map((n, i) => (
            <label key={i}>
              {i + 1} · {n.to ? "Move to " + where(n.to) : "Comment"} · {n.size}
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
          title={record ? "Website feedback #" + record : "Homepage feedback"}
          text={summary}
        />
      </div>
    </div>
  );
}
