import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import type { Claim, Span } from "./types";

const inkOf = { Confirmed: "ok", Unclear: "amber", Missing: "miss" } as const;
export const statusInk = (c: Claim) => inkOf[c.status];

// Offsets count code points, not UTF-16 units, so an emoji before a quote
// cannot shift its highlight. A span that no longer matches is never drawn.
const fits = (chars: string[], s: Span) =>
  Number.isInteger(s.start) &&
  Number.isInteger(s.end) &&
  s.start >= 0 &&
  s.end > s.start &&
  s.end <= chars.length &&
  chars.slice(s.start, s.end).join("") === s.quote;

// Inside a long quote, the part that names this finding.
function named(quote: string, value: string): ReactNode {
  const at = quote.toLowerCase().indexOf(value.trim().toLowerCase());
  if (at < 0 || value.trim().length === quote.length) return quote;
  const end = at + value.trim().length;
  return (
    <>
      {quote.slice(0, at)}
      <u>{quote.slice(at, end)}</u>
      {quote.slice(end)}
    </>
  );
}

function Focused({
  ink,
  next,
  children,
}: {
  ink: string;
  next: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  // Braces matter: newer browsers return a promise, which React would call.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <mark ref={ref} className={ink} onClick={next}>
      {children}
    </mark>
  );
}

// The client's message with every finding marked where it was said.
export function MarkedText({
  text,
  claims,
  focus,
  pick,
}: {
  text: string;
  claims: Claim[];
  focus?: Claim;
  pick?: (c: Claim) => void;
}) {
  const chars = useMemo(() => Array.from(text), [text]);
  const spans = useMemo(
    () =>
      claims
        .flatMap((claim) =>
          claim.evidence
            .filter((s) => fits(chars, s))
            .map((s) => ({ claim, start: s.start, end: s.end })),
        )
        // Shorter quotes are more specific, so they are laid on top.
        .sort((a, b) => b.end - b.start - (a.end - a.start)),
    [chars, claims],
  );
  const chosen = [...(focus?.evidence ?? [])]
    .filter((s) => fits(chars, s))
    .sort((a, b) => a.start - b.start);
  const owner = new Int32Array(chars.length).fill(-1);
  spans.forEach(({ start, end }, i) => owner.fill(i, start, end));

  const out: ReactNode[] = [];
  let order = 0;
  function plain(from: number, to: number) {
    for (let a = from; a < to;) {
      let b = a + 1;
      while (b < to && owner[b] === owner[a]) b++;
      const piece = chars.slice(a, b).join("");
      const top = spans[owner[a]];
      if (!top) out.push(<Fragment key={a}>{piece}</Fragment>);
      else {
        // Several findings can share one sentence. Clicking again moves on.
        const here = spans.filter((s) => s.start <= a && s.end >= b);
        const next = here[here.findIndex((s) => s.claim === focus) + 1];
        const label = here.map((s) => s.claim.id).join(", ");
        const style = { "--i": Math.min(order++, 14) } as React.CSSProperties;
        out.push(
          pick ? (
            <span
              key={a}
              role="button"
              tabIndex={0}
              className={"cue " + statusInk(top.claim)}
              style={style}
              title={label}
              onClick={() => pick((next ?? here[0]).claim)}
              onKeyDown={(e) => {
                if (e.key !== "Enter" && e.key !== " ") return;
                e.preventDefault();
                pick((next ?? here[0]).claim);
              }}
            >
              {piece}
            </span>
          ) : (
            <span
              key={a}
              className={"cue " + statusInk(top.claim)}
              style={style}
            >
              {piece}
            </span>
          ),
        );
      }
      a = b;
    }
  }
  let at = 0;
  for (const s of chosen) {
    if (s.start < at) continue;
    plain(at, s.start);
    // Clicking the marked sentence moves to the next finding it supports.
    const here = spans.filter((x) => x.start <= s.start && x.end >= s.end);
    const next =
      here[(here.findIndex((x) => x.claim === focus) + 1) % here.length];
    out.push(
      <Focused
        key={"focus" + s.start}
        ink={statusInk(focus!)}
        next={() => next && pick?.(next.claim)}
      >
        {named(s.quote, focus!.value)}
      </Focused>,
    );
    at = s.end;
  }
  plain(at, chars.length);
  return <>{out}</>;
}

export function Tally({ claims }: { claims: Claim[] }) {
  const parts = (["Confirmed", "Unclear", "Missing"] as const).map(
    (status) => ({
      status,
      n: claims.filter((c) => c.status === status).length,
    }),
  );
  return (
    <div className="tally" aria-hidden="true">
      {parts.map(
        ({ status, n }) =>
          n > 0 && (
            <i key={status} className={inkOf[status]} style={{ flexGrow: n }} />
          ),
      )}
    </div>
  );
}
