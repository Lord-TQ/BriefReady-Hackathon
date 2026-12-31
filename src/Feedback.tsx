import { createContext, useContext, useState, type ReactNode } from "react";
import { Copy, Send, MessageSquareText } from "lucide-react";
import { api, explain } from "./projectApi";
import { Button } from "./ui";

import { SketchPreview, type Sketch } from "./DrawingSurface";
type Entry = { sketches?: Sketch[]; title: string; text: string };
const Inbox = createContext<{ items: Entry[]; add: (e: Entry) => void }>({
  items: [],
  add: () => {},
});
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<Entry[]>([]);
  return (
    <Inbox.Provider value={{ items, add: (e) => set((old) => [e, ...old]) }}>
      {children}
    </Inbox.Provider>
  );
}
export function FeedbackInbox() {
  const { items } = useContext(Inbox);
  return items.length ? (
    <details className="surface feedbackLog">
      <summary>
        <MessageSquareText /> Session feedback ({items.length})
      </summary>
      {items.map((e, i) => (
        <article key={i}>
          <b>{e.title}</b>
          <p>{e.text}</p>
          <SketchPreview sketches={e.sketches} />
        </article>
      ))}
    </details>
  ) : null;
}
export function SubmitFeedback({
  title,
  text,
  id,
  sketches,
  after,
  label = "Submit feedback",
}: {
  title: string;
  text: string;
  id?: string;
  sketches?: Sketch[];
  after?: () => void;
  label?: string;
}) {
  const { add } = useContext(Inbox);
  const [busy, set] = useState(false),
    [sent, mark] = useState(""),
    [error, fail] = useState("");
  const value = JSON.stringify([title, text, sketches]);
  async function submit() {
    set(true);
    fail("");
    try {
      if (id)
        await api("/" + id + "/records", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "request",
            topic: "feedback",
            title: title.slice(0, 250),
            text,
            sketches,
          }),
        });
      else add({ title, text, sketches });
      mark(value);
      after?.();
    } catch (e) {
      fail(explain(e));
    } finally {
      set(false);
    }
  }
  return (
    <span className="sendFeedback">
      <Button
        className="btn primary"
        disabled={busy || !text.trim() || sent === value}
        onClick={submit}
      >
        <Send />
        {busy ? "Submitting…" : label}
      </Button>
      <small role="status">
        {error ||
          (sent === value
            ? id
              ? "Submitted to the project team."
              : "Added to session feedback in Development."
            : id
              ? "Shared with your project team."
              : "Preview · Saved in this tab only.")}
      </small>
    </span>
  );
}
export function CopyText({ text }: { text: string }) {
  const [status, say] = useState("");
  return (
    <>
      <Button
        disabled={!text.trim()}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            say("Copied");
          } catch {
            say("Select the text to copy manually.");
          }
        }}
      >
        <Copy />
        Copy text
      </Button>
      <small role="status">{status}</small>
    </>
  );
}
