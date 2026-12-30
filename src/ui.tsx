import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
type Content = { children: ReactNode };

const cx = (...names: (string | false | undefined)[]) =>
  names.filter(Boolean).join(" ");

export function Button({ className, ...props }: ComponentProps<"button">) {
  return <button type="button" className={cx("btn", className)} {...props} />;
}
export function Card({
  children,
  className,
}: Content & { className?: string }) {
  return <section className={cx("card", className)}>{children}</section>;
}
export function Field({
  label,
  ...props
}: ComponentProps<"input"> & { label: string }) {
  return (
    <label>
      {label}
      <input {...props} />
    </label>
  );
}

// A click on the backdrop lands on the dialog element itself.
export function Dialog({
  title,
  close,
  children,
  footer,
  size,
}: Content & {
  title: string;
  close: () => void;
  footer?: ReactNode;
  size?: "small" | "wide";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const opener = document.activeElement;
    ref.current?.showModal();
    return () => {
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={size}
      aria-label={title}
      onCancel={(e) => {
        // A file picker inside the dialog also fires cancel, and it bubbles.
        if (e.target === e.currentTarget) close();
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <Button className="ghost icon" aria-label="Close" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-foot">{footer}</div>}
    </dialog>
  );
}

// Replaces window.confirm, which blocks the page and cannot be styled.
type Question = {
  title: string;
  body?: string;
  yes: string;
  danger?: boolean;
  settle: (ok: boolean) => void;
};
let question: Question | undefined;
const watchers = new Set<() => void>();
function put(next?: Question) {
  question = next;
  watchers.forEach((w) => w());
}
export function ask(
  title: string,
  options: { body?: string; yes?: string; danger?: boolean } = {},
) {
  question?.settle(false);
  const parts = /^(.+?[.?!])\s+(.+)$/s.exec(title);
  if (parts && !options.body) [, title, options.body] = parts;
  return new Promise<boolean>((resolve) =>
    put({
      title,
      yes: "Continue",
      ...options,
      settle: (ok) => {
        put();
        resolve(ok);
      },
    }),
  );
}
export function Questions() {
  const q = useSyncExternalStore(
    (watch) => {
      watchers.add(watch);
      return () => watchers.delete(watch);
    },
    () => question,
  );
  if (!q) return null;
  return (
    <Dialog
      size="small"
      title={q.title}
      close={() => q.settle(false)}
      footer={
        <>
          <Button className="ghost" onClick={() => q.settle(false)}>
            Cancel
          </Button>
          <Button
            data-confirm
            className={q.danger ? "danger" : "primary"}
            onClick={() => q.settle(true)}
          >
            {q.yes}
          </Button>
        </>
      }
    >
      {q.body && <p>{q.body}</p>}
    </Dialog>
  );
}

// Status wording comes from several services. The first words decide the ink.
const inks: [RegExp, string][] = [
  [
    /^(confirmed|approved|ready|completed|answered|handled|added|high)\b/i,
    "ok",
  ],
  [
    /^(unclear|pending|awaiting|check|modified|constraint|draft|in progress|demo · in progress)\b/i,
    "amber",
  ],
  [
    /^(missing|rejected|blocked|verification|revoked|removed|reversal|withheld)\b/i,
    "miss",
  ],
];
export const ink = (text: string) =>
  inks.find(([words]) => words.test(text))?.[1] ?? "";
export function Badge({ children, tone }: Content & { tone?: string }) {
  const text = Array.isArray(children) ? children.join("") : String(children);
  return <span className={cx("tag", tone ?? ink(text))}>{children}</span>;
}
export function ErrorMessage({ children }: Content) {
  return (
    <p className="note miss" role="alert">
      {children}
    </p>
  );
}
export function Skeleton({ children }: Content) {
  return (
    <div className="waiting" role="status">
      {children}
      <progress aria-label="Working" />
    </div>
  );
}
export function Empty({ children }: Content) {
  return <div className="empty">{children}</div>;
}
// Says what happened. Nothing is drawn until there is something to say.
export function Status({ children }: { children?: ReactNode }) {
  return (
    <p className="status" role="status">
      {children}
    </p>
  );
}

// Tabs with the rarer views folded away.
export function Menu({
  label,
  items,
  value,
  choose,
}: {
  label: string;
  items: string[];
  value: string;
  choose: (item: string) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, set] = useState(false);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (
        e instanceof KeyboardEvent
          ? e.key === "Escape"
          : !ref.current?.contains(e.target as Node)
      )
        set(false);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [open]);
  return (
    <details
      className="menu"
      ref={ref}
      open={open}
      onToggle={(e) => set(e.currentTarget.open)}
    >
      <summary>{label}</summary>
      <div className="sheet">
        {items.map((item) => (
          <button
            type="button"
            key={item}
            aria-pressed={item === value}
            onClick={() => {
              choose(item);
              set(false);
            }}
          >
            {item}
          </button>
        ))}
      </div>
    </details>
  );
}

export const themeNames = ["System", "Light", "Dark"] as const;
export type Theme = (typeof themeNames)[number];
const themeKey = "briefready-theme";
// index.html applies the same rule before the first paint.
export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, set] = useState<Theme>(() => {
    try {
      const stored = localStorage.getItem(themeKey);
      return themeNames.find((t) => t === stored) ?? "System";
    } catch {
      return "System";
    }
  });
  useEffect(() => {
    const dark = matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      document.documentElement.dataset.theme =
        theme === "System"
          ? dark.matches
            ? "dark"
            : "light"
          : theme.toLowerCase();
    };
    const choose = (e: Event) => set((e as CustomEvent<Theme>).detail);
    apply();
    try {
      localStorage.setItem(themeKey, theme);
    } catch {
      // Private windows can refuse storage. The choice then lasts one visit.
    }
    dark.addEventListener("change", apply);
    window.addEventListener(themeKey, choose);
    return () => {
      dark.removeEventListener("change", apply);
      window.removeEventListener(themeKey, choose);
    };
  }, [theme]);
  return [theme, set];
}
