// SPDX-License-Identifier: GPL-3.0-or-later

import { useState } from "preact/hooks";
import { call } from "../shared/rpc";
import type { AppState, Theme } from "../shared/types";
import { accountColor, errorText, PROVIDER_NAMES } from "./format";

export function Settings({ state, onChanged }: { state: AppState; onChanged: () => void }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [clientId, setClientId] = useState(state.settings.googleClientId);
  const [microsoftId, setMicrosoftId] = useState(state.settings.microsoftClientId);
  const [protonOpen, setProtonOpen] = useState(false);
  const [proton, setProton] = useState({ username: "", password: "", totp: "", remember: false });
  const [verifyUrl, setVerifyUrl] = useState("");

  /** Runs one account or settings change, then lets the app reload. */
  const run = async (name: string, task: () => Promise<unknown>) => {
    setBusy(name);
    setError("");
    try {
      await task();
      onChanged();
      return true;
    } catch (reason) {
      setError(errorText(reason));
      return false;
    } finally {
      setBusy("");
    }
  };

  const addGmail = () =>
    run("gmail", async () => {
      if (clientId.trim() !== state.settings.googleClientId) await call("settings.set", { googleClientId: clientId.trim() });
      await call("gmail.add");
    });

  const addOutlook = () =>
    run("outlook", async () => {
      if (microsoftId.trim() !== state.settings.microsoftClientId) await call("settings.set", { microsoftClientId: microsoftId.trim() });
      await call("outlook.add");
    });

  const addProton = async (event: Event) => {
    event.preventDefault();
    let url = "";
    const done = await run("proton", async () => {
      const result = await call("proton.add", { username: proton.username.trim(), password: proton.password, remember: proton.remember, ...(proton.totp.trim() ? { totp: proton.totp.trim() } : {}) });
      if ("verifyUrl" in result) url = result.verifyUrl;
    });
    setVerifyUrl(url);
    if (done && !url) {
      setProton({ username: "", password: "", totp: "", remember: false });
      setProtonOpen(false);
    }
  };

  return (
    <div class="settings">
      {error && <div class="notice">{error}</div>}

      <section>
        <h3>Accounts</h3>
        {state.accounts.length === 0 && <p class="muted">None yet.</p>}
        <ul class="accounts">
          {state.accounts.map((account) => (
            <li key={account.id}>
              <input type="color" class="swatch" title="Account colour" aria-label={`Colour of ${account.email}`} value={accountColor(state.accounts, account.id)} onChange={(event) => run("color", () => call("account.color", { id: account.id, color: event.currentTarget.value }))} />
              <span class="account-name">
                {account.email}
                <small>
                  {PROVIDER_NAMES[account.provider]}
                  {account.needsLogin ? " · signed out, add it again to reconnect" : ""}
                </small>
              </span>
              <button type="button" disabled={Boolean(busy)} onClick={() => run("remove", () => call("account.remove", { id: account.id }))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Add Gmail</h3>
        <label>
          <span>Google OAuth client ID</span>
          <input type="text" value={clientId} placeholder="1234-abc.apps.googleusercontent.com" onInput={(event) => setClientId(event.currentTarget.value)} />
        </label>
        {state.redirectUrl ? (
          <p class="muted">
            Create a “Web application” OAuth client in Google Cloud with the Gmail API enabled and this redirect URI: <code>{state.redirectUrl}</code>
          </p>
        ) : (
          <p class="muted">This browser has no web auth flow, so Google sign-in is not available in it.</p>
        )}
        <button type="button" class="primary" disabled={Boolean(busy) || !clientId.trim() || !state.redirectUrl} onClick={addGmail}>
          {busy === "gmail" ? "Waiting for Google…" : "Sign in with Google"}
        </button>
      </section>

      <section>
        <h3>Add Outlook</h3>
        <label>
          <span>Microsoft application (client) ID</span>
          <input type="text" value={microsoftId} placeholder="00000000-0000-0000-0000-000000000000" onInput={(event) => setMicrosoftId(event.currentTarget.value)} />
        </label>
        {state.redirectUrl ? (
          <p class="muted">
            For Outlook.com, Hotmail and Microsoft 365. Register an app in Microsoft Entra with a “Single-page application” platform, access tokens allowed for the implicit flow, and this redirect URI: <code>{state.redirectUrl}</code>
          </p>
        ) : (
          <p class="muted">This browser has no web auth flow, so Microsoft sign-in is not available in it.</p>
        )}
        <button type="button" class="primary" disabled={Boolean(busy) || !microsoftId.trim() || !state.redirectUrl} onClick={addOutlook}>
          {busy === "outlook" ? "Waiting for Microsoft…" : "Sign in with Microsoft"}
        </button>
      </section>

      <section>
        <h3>Add Proton Mail</h3>
        {!protonOpen ? (
          <button type="button" class="primary" disabled={Boolean(busy)} onClick={() => setProtonOpen(true)}>
            Sign in to Proton
          </button>
        ) : (
          <form onSubmit={addProton}>
            <label>
              <span>Email or username</span>
              <input type="text" required autocomplete="username" value={proton.username} onInput={(event) => setProton({ ...proton, username: event.currentTarget.value })} />
            </label>
            <label>
              <span>Password</span>
              <input type="password" required autocomplete="current-password" value={proton.password} onInput={(event) => setProton({ ...proton, password: event.currentTarget.value })} />
            </label>
            <label>
              <span>Two-factor code (if enabled)</span>
              <input type="text" inputmode="numeric" autocomplete="one-time-code" value={proton.totp} onInput={(event) => setProton({ ...proton, totp: event.currentTarget.value })} />
            </label>
            <label class="check">
              <input type="checkbox" checked={proton.remember} onChange={(event) => setProton({ ...proton, remember: event.currentTarget.checked })} />
              <span>Stay signed in after the browser restarts (keeps the session and key password on this device)</span>
            </label>
            {verifyUrl && (
              <div class="notice">
                <span>
                  Proton wants a CAPTCHA solved first.{" "}
                  <a href={verifyUrl} target="_blank" rel="noreferrer">
                    Open Proton’s verification page
                  </a>
                  , complete it, then sign in here again.
                </span>
              </div>
            )}
            <p class="muted">Proton has no public API: this uses the one its web app uses, and the password is processed only inside this extension.</p>
            <button type="submit" class="primary" disabled={Boolean(busy)}>
              {busy === "proton" ? "Signing in…" : "Sign in"}
            </button>
          </form>
        )}
      </section>

      <section>
        <h3>Appearance</h3>
        <label>
          <span>Theme</span>
          <select value={state.settings.theme} onChange={(event) => run("settings", () => call("settings.set", { theme: event.currentTarget.value as Theme }))}>
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
      </section>

      <section>
        <h3>Notifications</h3>
        <label class="check">
          <input type="checkbox" checked={state.settings.notifications} onChange={(event) => run("settings", () => call("settings.set", { notifications: event.currentTarget.checked }))} />
          <span>Show a notification when new mail arrives</span>
        </label>
      </section>
    </div>
  );
}
