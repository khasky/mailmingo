// SPDX-License-Identifier: GPL-3.0-or-later

import { useState } from "preact/hooks";
import { t } from "../shared/i18n";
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
        <h3>{t("accounts")}</h3>
        {state.accounts.length === 0 && <p class="muted">{t("accountsNone")}</p>}
        <ul class="accounts">
          {state.accounts.map((account) => (
            <li key={account.id}>
              <input type="color" class="swatch" title={t("accountColour")} aria-label={t("accountColourOf", account.email)} value={accountColor(state.accounts, account.id)} onChange={(event) => run("color", () => call("account.color", { id: account.id, color: event.currentTarget.value }))} />
              <span class="account-name">
                {account.email}
                <small>
                  {PROVIDER_NAMES[account.provider]}
                  {account.needsLogin ? ` · ${t("accountSignedOut")}` : ""}
                </small>
              </span>
              <button type="button" disabled={Boolean(busy)} onClick={() => run("remove", () => call("account.remove", { id: account.id }))}>
                {t("remove")}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{t("addProvider", PROVIDER_NAMES.gmail)}</h3>
        <label>
          <span>{t("googleClientId")}</span>
          <input type="text" value={clientId} placeholder="1234-abc.apps.googleusercontent.com" onInput={(event) => setClientId(event.currentTarget.value)} />
        </label>
        {state.redirectUrl ? (
          <p class="muted">
            {t("googleHelp")} <code>{state.redirectUrl}</code>
          </p>
        ) : (
          <p class="muted">{t("noAuthFlow", "Google")}</p>
        )}
        <button type="button" class="primary" disabled={Boolean(busy) || !clientId.trim() || !state.redirectUrl} onClick={addGmail}>
          {t(busy === "gmail" ? "waitingFor" : "signInWith", "Google")}
        </button>
      </section>

      <section>
        <h3>{t("addProvider", PROVIDER_NAMES.outlook)}</h3>
        <label>
          <span>{t("microsoftClientId")}</span>
          <input type="text" value={microsoftId} placeholder="00000000-0000-0000-0000-000000000000" onInput={(event) => setMicrosoftId(event.currentTarget.value)} />
        </label>
        {state.redirectUrl ? (
          <p class="muted">
            {t("microsoftHelp")} <code>{state.redirectUrl}</code>
          </p>
        ) : (
          <p class="muted">{t("noAuthFlow", "Microsoft")}</p>
        )}
        <button type="button" class="primary" disabled={Boolean(busy) || !microsoftId.trim() || !state.redirectUrl} onClick={addOutlook}>
          {t(busy === "outlook" ? "waitingFor" : "signInWith", "Microsoft")}
        </button>
      </section>

      <section>
        <h3>{t("addProvider", PROVIDER_NAMES.proton)}</h3>
        {!protonOpen ? (
          <button type="button" class="primary" disabled={Boolean(busy)} onClick={() => setProtonOpen(true)}>
            {t("protonSignIn")}
          </button>
        ) : (
          <form onSubmit={addProton}>
            <label>
              <span>{t("protonUsername")}</span>
              <input type="text" required autocomplete="username" value={proton.username} onInput={(event) => setProton({ ...proton, username: event.currentTarget.value })} />
            </label>
            <label>
              <span>{t("password")}</span>
              <input type="password" required autocomplete="current-password" value={proton.password} onInput={(event) => setProton({ ...proton, password: event.currentTarget.value })} />
            </label>
            <label>
              <span>{t("protonTotp")}</span>
              <input type="text" inputmode="numeric" autocomplete="one-time-code" value={proton.totp} onInput={(event) => setProton({ ...proton, totp: event.currentTarget.value })} />
            </label>
            <label class="check">
              <input type="checkbox" checked={proton.remember} onChange={(event) => setProton({ ...proton, remember: event.currentTarget.checked })} />
              <span>{t("protonRemember")}</span>
            </label>
            {verifyUrl && (
              <div class="notice">
                <span>
                  {t("protonCaptcha")}{" "}
                  <a href={verifyUrl} target="_blank" rel="noreferrer">
                    {t("protonCaptchaLink")}
                  </a>
                </span>
              </div>
            )}
            <p class="muted">{t("protonNote")}</p>
            <button type="submit" class="primary" disabled={Boolean(busy)}>
              {t(busy === "proton" ? "signingIn" : "signIn")}
            </button>
          </form>
        )}
      </section>

      <section>
        <h3>{t("appearance")}</h3>
        <label>
          <span>{t("theme")}</span>
          <select value={state.settings.theme} onChange={(event) => run("settings", () => call("settings.set", { theme: event.currentTarget.value as Theme }))}>
            <option value="system">{t("themeSystem")}</option>
            <option value="light">{t("themeLight")}</option>
            <option value="dark">{t("themeDark")}</option>
          </select>
        </label>
      </section>

      <section>
        <h3>{t("notifications")}</h3>
        <label class="check">
          <input type="checkbox" checked={state.settings.notifications} onChange={(event) => run("settings", () => call("settings.set", { notifications: event.currentTarget.checked }))} />
          <span>{t("notifyNewMail")}</span>
        </label>
      </section>
    </div>
  );
}
