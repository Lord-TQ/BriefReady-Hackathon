import { useState } from "react";
import { Button, Card, Dialog, Field } from "./ui";

const actions = [
  "Sign in",
  "Register",
  "Recover account",
  "Invite to project",
] as const;
export function Account() {
  const [action, choose] = useState<(typeof actions)[number]>("Sign in");
  const [clear, confirmClear] = useState(false);
  return (
    <div className="account-grid">
      <Card>
        <h2>Account settings</h2>
        <p>
          Guest session · Password sign-in is unavailable. Use Client review in
          the brief to create a project invitation.
        </p>
        <label className="field">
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
        <fieldset disabled key={action}>
          <legend>{action}</legend>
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
          <Button>
            {action === "Recover account" ? "Send recovery link" : action}
          </Button>
        </fieldset>
        <p>
          Client and Developer are preview views. Anyone using this session can
          open both.
        </p>
        <Button disabled>Sign out</Button>
      </Card>
      <Card>
        <h2>Privacy and data</h2>
        <p>
          Scanning saves the current draft, reviewed source text and scan
          evidence on the server. Reopen through Projects in the same browser.
          Clearing cookies can lose access. You can also save from Decisions or
          Project brief. Unsubmitted edits stay in this tab.
        </p>
        <h3>Optional processing</h3>
        <p>
          Leave Gemini review off to analyse text locally. Enabling it sends the
          current request, including imported text, through this server to
          Google. Sending media for transcription is a separate choice. Obtain
          permission from everyone before recording.
        </p>
        <p>
          Only submit public repositories or ZIP archives you may share with
          this server. Code review uses local rules unless you opt into sending
          selected excerpts to Google Gemini for one scan.
        </p>
        <h3>Keep or clear your work</h3>
        <p>
          Use More exports in the brief to save selected content. Downloads,
          copied text and shared links may contain client information. Share
          only with authorized recipients.
        </p>
        <Button onClick={() => confirmClear(true)}>Clear session…</Button>
        {clear && (
          <Dialog
            title="Clear all session projects?"
            close={() => confirmClear(false)}
          >
            <p>
              Reloading discards all drafts and restores the initial projects.
              This cannot remove downloads, shared copies or data already sent
              to a provider.
            </p>
            <Button onClick={() => window.location.reload()}>
              Discard drafts and reload
            </Button>
          </Dialog>
        )}
      </Card>
    </div>
  );
}
