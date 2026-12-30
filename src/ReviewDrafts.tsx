import { Copy } from "lucide-react";
import { SubmitFeedback } from "./Feedback";
import { useState } from "react";
import { Button, Empty } from "./ui";
import type { Claim } from "./types";
const replies = [
  "Yes, this is correct",
  "I want to change something",
  "This is incorrect",
  "I'm not sure yet",
];
export function QuickReply({
  value,
  pick,
}: {
  value: string;
  pick: (v: string) => void;
}) {
  return (
    <>
      <p>Feedback only · Approval is a separate action.</p>
      <div className="reg-tools">
        {replies.map((x) => (
          <Button key={x} aria-pressed={value === x} onClick={() => pick(x)}>
            {x}
          </Button>
        ))}
      </div>
    </>
  );
}
type Proposal = { choice: string; comment: string };
export function useReviewDrafts(initial: Record<string, Proposal> = {}) {
  const [notes, setNotes] = useState<Record<string, Proposal>>(initial);
  function change(key: string, proposal: Proposal) {
    setNotes((previous) => ({ ...previous, [key]: proposal }));
  }
  return { notes, change, clear: () => setNotes({}) };
}
export type ReviewDrafts = ReturnType<typeof useReviewDrafts>;
export function ProposalEditor({
  drafts,
  subject,
  options,
  copy,
}: {
  drafts: ReviewDrafts;
  subject: string;
  options: string[];
  copy: (text: string) => void;
}) {
  const note = drafts.notes[subject] ?? { choice: "", comment: "" };
  return (
    <div className="proposal-editor">
      <QuickReply
        value={note.choice}
        pick={(choice) => drafts.change(subject, { ...note, choice })}
      />
      <label>
        Proposed response
        <select
          value={note.choice}
          onChange={(e) =>
            drafts.change(subject, { ...note, choice: e.target.value })
          }
        >
          <option value="">Pending review</option>
          {[...new Set([...options, ...replies])].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </label>
      <label>
        Review comment
        <textarea
          rows={2}
          placeholder="Clarify the correction or explain your choice"
          value={note.comment}
          onChange={(e) =>
            drafts.change(subject, { ...note, comment: e.target.value })
          }
        />
      </label>
      <Button
        disabled={!note.choice && !note.comment.trim()}
        onClick={() =>
          copy(
            [
              "Review draft",
              subject,
              note.choice || "Pending review",
              note.comment,
            ].join("\n"),
          )
        }
      >
        <Copy />
        Copy draft
      </Button>
      <SubmitFeedback
        title={subject}
        text={[note.choice, note.comment].filter(Boolean).join("\n")}
      />
    </div>
  );
}
export function ConflictReview({
  items,
  drafts,
  copy,
}: {
  items: Claim[];
  drafts: ReviewDrafts;
  copy: (text: string) => void;
}) {
  const groups = new Map<string, Claim[]>();
  for (const c of items) {
    const key = c.question || c.reason;
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  if (!items.length)
    return <Empty>No conflicts reported in this analysis.</Empty>;
  return (
    <>
      <p>
        Submit comments before reanalysis. Conflicts stay open until the team
        confirms a resolution.
      </p>
      {[...groups].map(([question, claims]) => (
        <section key={question}>
          <h3>{question}</h3>
          <div className="reg-grid">
            {claims.map((c) => (
              <article key={c.id}>
                <small>
                  {c.id} · {c.category}
                </small>
                <strong>{c.value}</strong>
                {c.evidence.map((e, i) => (
                  <q key={i}>{e.quote}</q>
                ))}
              </article>
            ))}
          </div>
          <ProposalEditor
            subject={question}
            options={[
              ...claims.map((c) => "Use " + c.id + " · " + c.value),
              "Provide a correction",
              "Combine compatible statements",
              "Request review",
              "Defer decision",
            ]}
            drafts={drafts}
            copy={copy}
          />
        </section>
      ))}
    </>
  );
}
