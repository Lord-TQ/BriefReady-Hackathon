import { useState, type ComponentType } from "react";
import { LayoutDashboard, FolderOpen, FileText, Settings2 } from "lucide-react";
import { Navigation, Button, Card, Field, Empty } from "./ui";
import "./product.css";
const destinations: Record<string, string> = {
  Client: "Client review and approvals require the shared project service.",
  Developer: "Developer handoff requires the task and readiness records.",
  PRE: "Start discovery by reviewing the client request and its sources.",
  MID: "To compare a follow-up, open Scope Replay from an analysed request.",
  POST: "Maintenance history requires a delivered project record.",
};
export function Projects({ Workspace }: { Workspace: ComponentType }) {
  const [page, go] = useState("Requirements");
  const [name, rename] = useState("My project");
  return (
    <>
      <div className="project-strip">
        <div className="wrap">
          <Navigation>
            {["Dashboard", "Projects", "Requirements"].map((x, i) => {
              const Icon = [LayoutDashboard, FolderOpen, FileText][i];
              return (
                <button
                  key={x}
                  aria-current={page === x ? "page" : undefined}
                  onClick={() => go(x)}
                >
                  <Icon />
                  {x}
                </button>
              );
            })}
            <select
              aria-label="Project views"
              value={page in destinations ? page : ""}
              onChange={(e) => go(e.target.value)}
            >
              <option value="" disabled>
                Views & stages
              </option>
              {Object.keys(destinations).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button
              className="settings-link"
              aria-label="Project settings"
              onClick={() => go("Settings")}
            >
              <Settings2 />
              {name}
            </button>
          </Navigation>
        </div>
      </div>
      <div hidden={page !== "Requirements"}>
        <Workspace />
      </div>
      {page !== "Requirements" && (
        <main className="wrap project-page">
          <h1>{page}</h1>
          <Card>
            {page === "Settings" ? (
              <Field
                label="Session project name"
                value={name}
                maxLength={60}
                onChange={(e) => rename(e.target.value)}
              />
            ) : (
              <Empty>{destinations[page] ?? name}</Empty>
            )}
            <Button onClick={() => go("Requirements")}>
              Open requirements
            </Button>
          </Card>
        </main>
      )}
    </>
  );
}
