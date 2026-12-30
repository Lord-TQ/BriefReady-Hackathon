import { useState } from "react";
import { ask, Badge, Button, Card, Field, themeNames, type Theme } from "./ui";

const actions = [
  "Sign in",
  "Register",
  "Recover account",
  "Invite to project",
] as const;
export function Settings({
  name,
  rename,
  theme,
  setTheme,
  back,
}: {
  name: string;
  rename: (name: string) => void;
  theme: Theme;
  setTheme: (t: Theme) => void;
  back: () => void;
}) {
  const [draft, write] = useState(name);
  const [action, choose] = useState<(typeof actions)[number]>("Sign in");
  return (
    <main className="wrap page narrow">
      <div className="pagehead">
        <div>
          <h1>Project settings</h1>
          <p>Names, appearance and what happens to your data.</p>
        </div>
        <Button onClick={back}>Back to project</Button>
      </div>
      <Card>
        <h2>General</h2>
        <Field
          label="Project name"
          value={draft}
          maxLength={60}
          onChange={(e) => {
            write(e.target.value);
            rename(e.target.value.trim() || "Untitled");
          }}
        />
        <small>Select Save in the project to keep the new name.</small>
        <div className="stack tight">
          <span className="legendtext">Appearance</span>
          <div className="seg" role="group" aria-label="Appearance">
            {themeNames.map((t) => (
              <button
                type="button"
                key={t}
                aria-pressed={theme === t}
                onClick={() => setTheme(t)}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      </Card>
      <Card>
        <h2>Privacy and data</h2>
        <dl className="facts">
          <div>
            <dt>Local analysis</dt>
            <dd>
              Text is analysed in this browser. Nothing is sent unless you turn
              on Gemini review, save, share or scan.
            </dd>
          </div>
          <div>
            <dt>Gemini review</dt>
            <dd>
              Sends the current request, including imported text, through this
              server to Google. Transcribing audio, images or video is a
              separate choice. Get permission before recording anyone.
            </dd>
          </div>
          <div>
            <dt>Saving and scanning</dt>
            <dd>
              Stores the draft, the reviewed source text and scan evidence on
              the server. Access belongs to this browser, so clearing cookies
              can lose it. Only scan code you may share with this server.
            </dd>
          </div>
          <div>
            <dt>Exports</dt>
            <dd>
              Downloads, copied text and shared links may contain client
              information. Send them only to people who should have it.
            </dd>
          </div>
        </dl>
        <Button
          className="danger"
          onClick={async () => {
            if (
              await ask("Clear all session projects?", {
                body: "Reloading discards every unsaved draft and restores the starting projects. It cannot remove downloads, shared copies or data already sent to a provider.",
                yes: "Discard drafts and reload",
                danger: true,
              })
            )
              window.location.reload();
          }}
        >
          Clear session…
        </Button>
      </Card>
      <Card>
        <h2>
          Account <Badge>Not available yet</Badge>
        </h2>
        <p>
          You are working as a guest. Projects are shared with one-use
          invitations instead of passwords. These forms show what accounts will
          look like and do not submit anything.
        </p>
        <label>
          Account action
          <select
            value={action}
            onChange={(e) => choose(actions[e.target.selectedIndex])}
          >
            {actions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <fieldset disabled key={action} className="stack">
          <legend className="sr">{action}</legend>
          <Field
            label={action === "Invite to project" ? "Recipient email" : "Email"}
            type="email"
            autoComplete="off"
          />
          {action === "Invite to project" ? (
            <label>
              Project role
              <select>
                <option>Client</option>
                <option>Developer</option>
              </select>
            </label>
          ) : (
            action !== "Recover account" && (
              <Field label="Password" type="password" autoComplete="off" />
            )
          )}
          <div className="row">
            <Button>
              {action === "Recover account" ? "Send recovery link" : action}
            </Button>
            <Button className="ghost">Sign out</Button>
          </div>
        </fieldset>
      </Card>
    </main>
  );
}
