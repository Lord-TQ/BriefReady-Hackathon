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
              ? "Demo project · MID"
              : "Session project · Stage unrecorded"}
          </small>
          <h1>{projectName}</h1>
        </div>
        <Button onClick={() => props.go(0)}>Open requirements</Button>
      </div>
      {role === "PRE" && <Discovery {...props} />}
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
          <p>
            Approval and readiness records are unavailable. Share the draft for
            review.
          </p>
          <Button onClick={() => navigate("Developer")}>
            Developer workspace
          </Button>
        </Card>
      </div>
    </div>
  );
}
