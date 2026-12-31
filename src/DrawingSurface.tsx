import { useRef, useState, type PointerEvent } from "react";

export type Point = { x: number; y: number };
export type Sketch = {
  number: number;
  width: number;
  height: number;
  points: Point[];
};

function pointAt(rect: DOMRect, x: number, y: number) {
  const percent = (offset: number, total: number) =>
    Math.min(100, Math.max(0, Math.round((offset * 10000) / total) / 100));
  return {
    x: percent(x - rect.left, rect.width),
    y: percent(y - rect.top, rect.height),
  };
}

export function Stroke({ points }: { points: Point[] }) {
  return (
    <polyline
      points={points.map((p) => p.x + "," + p.y).join(" ")}
      fill="none"
      stroke="#2455ea"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={3}
      vectorEffect="non-scaling-stroke"
    />
  );
}

export function SketchPreview({ sketches }: { sketches?: Sketch[] }) {
  if (!sketches?.length) return null;
  return (
    <section className="sketchPreviews" aria-label="Submitted drawings">
      {sketches.map(({ number, width, height, points }) => (
        <figure key={number}>
          <figcaption>
            Drawing {number} · {width} × {height}
          </figcaption>
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ aspectRatio: width / height }}
            role="img"
            aria-label={"Drawing " + number}
          >
            <Stroke points={points} />
          </svg>
        </figure>
      ))}
    </section>
  );
}

type Gesture = { id: number; rect: DOMRect; points: Point[] };
export function DrawingSurface({
  draw,
  place,
}: {
  draw: boolean;
  place: (point: Point, rect: DOMRect, stroke?: Point[]) => void;
}) {
  const gesture = useRef<Gesture | undefined>(undefined);
  const [live, preview] = useState<Point[]>([]);
  function cancel(e: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.id === e.pointerId) {
      gesture.current = undefined;
      preview([]);
    }
  }
  function track(e: PointerEvent<HTMLButtonElement>, end = false) {
    const active = gesture.current;
    if (!active || e.pointerId !== active.id) return;
    const { rect } = active;
    const point = pointAt(rect, e.clientX, e.clientY);
    const last = active.points.at(-1)!;
    const distance = Math.hypot(
      ((point.x - last.x) * rect.width) / 100,
      ((point.y - last.y) * rect.height) / 100,
    );
    // Ignore tap jitter, then sample in screen pixels. Thin long strokes
    // uniformly so drawing stays responsive and never cuts off the tail.
    if (distance >= (active.points.length === 1 ? 4 : 1)) {
      if (active.points.length >= 512)
        active.points = active.points.filter((_, i) => i % 2 === 0);
      active.points.push(point);
      if (!end) preview(active.points.slice());
    }
    if (end) {
      cancel(e);
      place(
        active.points[0],
        rect,
        active.points.length > 1 ? active.points : undefined,
      );
    }
  }
  return (
    <>
      <button
        type="button"
        className={"reviewGlass" + (draw ? " drawing" : "")}
        aria-label="Place on website"
        onPointerDown={(e) => {
          if (!draw || !e.isPrimary || e.button !== 0 || gesture.current)
            return;
          const rect = e.currentTarget.getBoundingClientRect();
          e.currentTarget.setPointerCapture(e.pointerId);
          gesture.current = {
            id: e.pointerId,
            rect,
            points: [pointAt(rect, e.clientX, e.clientY)],
          };
        }}
        onPointerMove={(e) => track(e)}
        onPointerUp={(e) => track(e, true)}
        onPointerCancel={cancel}
        onLostPointerCapture={cancel}
        onClick={(e) => {
          // Pointer-up already handled Annotate. Keyboard activation pins the centre.
          if (draw && e.detail !== 0) return;
          const rect = e.currentTarget.getBoundingClientRect();
          place(
            e.detail ? pointAt(rect, e.clientX, e.clientY) : { x: 50, y: 50 },
            rect,
          );
        }}
      />
      {live.length > 1 && (
        <svg
          className="reviewLines"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <Stroke points={live} />
        </svg>
      )}
    </>
  );
}
