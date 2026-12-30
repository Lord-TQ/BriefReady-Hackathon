import { Rows, ShareSite } from "./Sharing";
import { Copy } from "lucide-react";
import { SubmitFeedback, FeedbackInbox } from "./Feedback";
import { JuniperPreview } from "./JuniperPreview";
import { useState } from "react";
import type { Props } from "./RoleViews";
import { Button, Card, Empty, Badge } from "./ui";
import { Decisions, conflicts } from "./Register";
import { ConflictReview } from "./ReviewDrafts";
import "./lifecycle.css";
export type StageProps = Props & {
  messages: Record<string, string>;
  write: (key: string, text: string) => void;
};
export function Lifecycle(props: StageProps) {
  const { role, projectName, isSample } = props;
  return (
    <main className="wrap role-view cycle">
      <div className="role-title">
        <div>
          <small>
            {isSample
              ? "Demo project · Simulated milestone"
              : props.saved
                ? "Saved project · " + role
                : "Unsaved draft"}
          </small>
          <h1>{projectName}</h1>
        </div>
        <Button onClick={() => props.go(0)}>Open requirements</Button>
      </div>
      <div className="stage-rail" role="navigation" aria-label="Lifecycle">
        {[
          ["PRE", "Discovery"],
          ["MID", "Development"],
          ["POST", "Maintenance"],
        ].map(([id, label]) => (
          <button
            key={id}
            aria-current={id === role ? "page" : undefined}
            onClick={() => props.navigate(id)}
          >
            <strong>{id}</strong>
            {label}
          </button>
        ))}
      </div>
      <div className="stage-summary">
        {props.result
          ? props.claims.filter((c) => c.status !== "Confirmed").length +
            " unresolved findings"
          : "Analysis pending"}{" "}
        ·{" "}
        {isSample
          ? "Demo · Homepage review pending"
          : props.saved
            ? "Saved version " + props.saved.version
            : "Session only"}
      </div>
      {role === "PRE" && <Discovery {...props} />}
      {role === "MID" && <Development {...props} />}
      {role === "POST" && <Maintenance {...props} />}
    </main>
  );
}
function Discovery(props: StageProps) {
  const { go, navigate, result, request, claims, brief } = props;
  return (
    <div className="role-layout">
      <div className="role-stack">
        <Card>
          <h2>Client request</h2>
          <p className="request-summary" dir="auto">
            {request || "Start with a message, recording or document."}
          </p>
          <div className="reg-tools">
            <Button className="primary" onClick={() => go(0)}>
              Request & attachments
            </Button>
            <Button onClick={() => navigate("Projects")}>Projects</Button>
          </div>
        </Card>
        {result && (
          <Card>
            <h2>Conflicting statements</h2>
            <ConflictReview
              items={conflicts(claims)}
              drafts={props.drafts}
              copy={props.copy}
            />
          </Card>
        )}
        {result && (
          <Card>
            <Decisions {...props} />
          </Card>
        )}
      </div>
      <div className="role-stack">
        <Card>
          <h2>Discovery review</h2>
          {result ? (
            <>
              <Badge>{result.mode}</Badge>
              <p>
                {claims.filter((c) => c.status !== "Confirmed").length}{" "}
                unresolved findings
              </p>
              <Button onClick={() => go(1)}>Inspect analysis</Button>
              {brief}
              <Button onClick={() => go(2)}>Review brief</Button>
            </>
          ) : (
            <Empty>Analyse the request to review findings and decisions.</Empty>
          )}
        </Card>
        <Card>
          <h2>Developer handoff</h2>
          <p>Review the draft, then request approval from Project brief.</p>
          <Button onClick={() => navigate("Developer")}>
            Developer workspace
          </Button>
        </Card>
      </div>
    </div>
  );
}
function Development(props: StageProps) {
  const { isSample, result, brief, copy, messages, write, projectName } = props;
  const [kind, select] = useState("Modification request");
  const text = messages[kind] ?? "";
  return (
    <div className="role-layout">
      <div className="role-stack">
        <Card>
          <h2>Milestone review</h2>
          {isSample ? (
            <>
              <Badge>Demo · In progress</Badge>
              <h3>Homepage review</h3>

              <p>
                Developer update · Gallery layout ready for comments. Contact
                details pending.
              </p>
              <JuniperPreview />
            </>
          ) : (
            <ShareSite
              example={projectName === "Juniper Studio · Live"}
              id={props.saved?.id}
              preview={props.viewMode === "Client"}
              open={() => props.navigate("Brief")}
            />
          )}
        </Card>
        <Card>
          <h2>Feedback & changes</h2>
          {isSample && !text && kind === "Modification request" && (
            <Button
              onClick={() =>
                write(kind, "Add online payments to the product gallery.")
              }
            >
              Use demo payment request
            </Button>
          )}
          <label>
            Review type
            <select value={kind} onChange={(e) => select(e.target.value)}>
              {[
                "Modification request",
                "Feedback",
                "Change approval response",
                "Final acceptance response",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Response draft
            <textarea
              rows={4}
              value={text}
              onChange={(e) => write(kind, e.target.value)}
              placeholder="Describe the change or your decision"
            />
          </label>
          <p>
            Use an invitation to submit a binding approval or final acceptance.
          </p>
          <div className="reg-tools">
            <Button
              disabled={!text.trim()}
              onClick={() => copy([projectName, kind, text].join("\n"))}
            >
              <Copy />
              Copy response
            </Button>
            <SubmitFeedback title={kind} text={text} />
            {result && (
              <Button
                className="primary"
                onClick={() =>
                  props.replay(kind === "Modification request" ? text : "")
                }
              >
                Open Scope Replay
              </Button>
            )}
          </div>
          {!result && (
            <Empty>Analyse a request before comparing a follow-up.</Empty>
          )}
        </Card>
      </div>
      <div className="role-stack">
        <Card>
          <FeedbackInbox />
          <h2>Current brief</h2>
          <Button onClick={() => props.navigate("Readiness")}>
            Review development blockers
          </Button>
          {brief || <Empty>No current analysis.</Empty>}
          <p>
            Scope Replay compares original findings with requested changes and
            previews the impact on deliverables and questions.
          </p>
        </Card>
      </div>
    </div>
  );
}
function Maintenance(props: StageProps) {
  const [kind, select] = useState("Maintenance request");
  const { messages, write, history, startCycle, brief, request } = props;
  const text = messages[kind] ?? "";
  return (
    <div className="role-layout">
      <div className="role-stack">
        <Card>
          <h2>Request a change</h2>
          {props.saved && props.viewMode === "Developer" && (
            <Rows id={props.saved.id} load={(t) => write(kind, t)} />
          )}
          {props.isSample && !messages["Bug report"] && (
            <Button
              onClick={() => {
                select("Bug report");
                write(
                  "Bug report",
                  "After launch the contact form fails on Safari. Fix the form so clients receive a confirmation after sending an enquiry.",
                );
              }}
            >
              Use demo bug report
            </Button>
          )}
          <label>
            Request type
            <select value={kind} onChange={(e) => select(e.target.value)}>
              {["Bug report", "Maintenance request", "New feature"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Change description
            <textarea
              rows={5}
              placeholder={
                kind === "Bug report"
                  ? "What happened? Include steps to reproduce and the expected result."
                  : "Describe what should change."
              }
              value={text}
              onChange={(e) => write(kind, e.target.value)}
            />
          </label>
          <p>
            {props.saved
              ? "Save a linked project for this request. Client access requires a new invitation."
              : "Open a linked session project. The original stays available until refresh."}
          </p>
          <SubmitFeedback title={kind} text={text} />
          <Button disabled={!text.trim()} onClick={() => props.copy(text)}>
            <Copy />
            Copy text
          </Button>
          <Button
            className="primary"
            disabled={
              !text.trim() || (!!props.saved && props.viewMode === "Client")
            }
            onClick={() => startCycle(kind, text)}
          >
            Start new cycle
          </Button>
        </Card>
        <Card>
          <h2>{props.saved ? "Linked support projects" : "Session history"}</h2>
          {history.length ? (
            history.map((child, i) => (
              <Button key={i} onClick={child.open}>
                {child.name}
              </Button>
            ))
          ) : (
            <Empty>No linked requests yet.</Empty>
          )}
        </Card>
      </div>
      <div className="role-stack">
        <Card>
          <h2>Previous scope</h2>
          <p>
            {props.isSample
              ? "Demo · The collection site was delivered. Test the contact form support cycle."
              : "Review shared delivery and acceptance records in Project brief."}
          </p>
          {brief || (
            <p className="request-summary">{request || "No previous brief."}</p>
          )}
          <details>
            <summary>Original source</summary>
            <p dir="auto">{request}</p>
          </details>
        </Card>
      </div>
    </div>
  );
}
