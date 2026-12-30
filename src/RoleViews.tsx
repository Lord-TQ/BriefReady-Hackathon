import { useState } from "react";
import {
  ArrowUpRight,
  NotebookPen,
  MessagesSquare,
  FileText,
} from "lucide-react";
import { Button, Card, Empty, Badge } from "./ui";
import { Decisions, type ReviewProps } from "./Register";
import "./roles.css";
export type SessionProps = {
  projectName: string;
  role: string;
  isSample: boolean;
  workspace: () => void;
};
type Props = Omit<ReviewProps, "result"> & {
  result?: ReviewProps["result"];
} & SessionProps & {
    current: boolean;
    request: string;
    brief: string;
    go: (step: number) => void;
    replay: () => void;
  };
export function RoleViews(props: Props) {
  const {
    projectName,
    role,
    go,
    isSample,
    request,
    current,
    claims,
    result,
    copy,
    brief,
  } = props;
  const [type, setType] = useState("Feedback");
  const [messages, setMessages] = useState<Record<string, string>>({});
  const message = messages[type] ?? "";
  return (
    <main className="wrap role-view">
      <div className="role-title">
        <div>
          <small>
            {role} workspace {isSample ? "· Demo project" : ""}
          </small>
          <h1>{projectName}</h1>
        </div>
        <Button className="primary" onClick={() => go(0)}>
          <NotebookPen />
          {request ? "Edit request" : "Start request"}
        </Button>
      </div>
      <div className="role-layout">
        <div className="role-stack">
          <Card>
            <h2>What you asked for</h2>
            {request ? (
              <p dir="auto" className="request-summary">
                {request}
              </p>
            ) : (
              <Empty>
                Add a message or attach a recording, document or screenshot to
                get started.
              </Empty>
            )}
            <div className="reg-tools">
              <Button onClick={() => go(0)}>
                Request & attachments <ArrowUpRight />
              </Button>
              {current && (
                <Button onClick={() => go(1)}>
                  Review findings <ArrowUpRight />
                </Button>
              )}
            </div>
          </Card>
          {current ? (
            <>
              <Card>
                <h2>
                  <FileText />
                  Project brief
                </h2>
                <div className="brief-preview">{brief}</div>
                <Button onClick={() => go(2)}>Open editable brief</Button>
              </Card>
              <Card>
                <Decisions {...props} />
              </Card>
            </>
          ) : (
            <Empty>
              Analyse the current request to see its brief and review decisions.
            </Empty>
          )}
        </div>
        <div className="role-stack">
          <Card>
            <h2>Project status</h2>
            {current ? (
              <>
                <p>
                  <Badge>
                    {claims.filter((c) => c.status !== "Confirmed").length} open
                    questions and findings
                  </Badge>
                </p>
                <p>{result?.mode}</p>
              </>
            ) : (
              <p>Awaiting analysis</p>
            )}
            {isSample ? (
              <>
                <p>Demo milestone · Homepage review</p>
                <progress aria-label="Demo progress" value={40} max={100} /> 40%
              </>
            ) : (
              <p>
                Development progress and milestone previews will appear when
                shared by the project service.
              </p>
            )}
          </Card>
          <Card>
            <h2>
              <MessagesSquare />
              Contact the team
            </h2>
            <label>
              Request type
              <select value={type} onChange={(e) => setType(e.target.value)}>
                {[
                  "Feedback",
                  "Modification request",
                  "Maintenance request",
                ].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label>
              Message draft
              <textarea
                value={message}
                rows={5}
                placeholder="Describe what you would like to change"
                onChange={(e) =>
                  setMessages({ ...messages, [type]: e.target.value })
                }
              />
            </label>
            <Button
              disabled={!message.trim()}
              onClick={() => copy([projectName, type, message].join("\n"))}
            >
              Copy message
            </Button>
            <p>Session only. Share the copied message with your team.</p>
            {current && (
              <Button onClick={props.replay}>Compare a follow-up</Button>
            )}
          </Card>
        </div>
      </div>
    </main>
  );
}
