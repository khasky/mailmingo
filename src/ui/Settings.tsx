// SPDX-License-Identifier: GPL-3.0-or-later

import { useState } from "preact/hooks";
import { DEFAULT_GOOGLE_CLIENT_ID, DEFAULT_MICROSOFT_CLIENT_ID } from "../shared/config";
import { t } from "../shared/i18n";
import { call } from "../shared/rpc";
import type { AppState, Theme } from "../shared/types";
import { accountColor, PROVIDER_NAMES } from "./format";
import { useTask } from "./useTask";

const GUIDE_URL = "https://github.com/khasky/mailmingo#connect-your-accounts";

interface Props {
  state: AppState;
  onChanged: () => void;
  onAdd: () => void;
  /** Shows the client ID fields at once. */
  ownClientOpen: boolean;
}

export function Settings({ state, onChanged, onAdd, ownClientOpen }: Props) {
  const { busy, error, run } = useTask();
  const { settings } = state;
  // Decided once, so the section does not fold up while its fields are edited.
  const [openAtFirst] = useState(ownClientOpen || Boolean(settings.googleClientId || settings.microsoftClientId));

  /** Runs a change, then lets the app reload. */
  const change = async (name: string, task: () => Promise<unknown>) => {
    if (await run(name, task)) onChanged();
  };

  return (
    <div class="settings">
      {error && <div class="notice">{error}</div>}

      <section>
        <div class="section-head">
          <h3>{t("accounts")}</h3>
          <button type="button" onClick={onAdd}>
            + {t("addAccount")}
          </button>
        </div>
        {state.accounts.length === 0 && <p class="muted">{t("accountsNone")}</p>}
        <ul class="accounts">
          {state.accounts.map((account) => (
            <li key={account.id}>
              <input type="color" class="swatch" title={t("accountColour")} aria-label={t("accountColourOf", account.email)} value={accountColor(state.accounts, account.id)} onChange={(event) => change("color", () => call("account.color", { id: account.id, color: event.currentTarget.value }))} />
              <span class="account-name">
                {account.email}
                <small>
                  {PROVIDER_NAMES[account.provider]}
                  {account.needsLogin ? ` · ${t("accountSignedOut")}` : ""}
                </small>
              </span>
              <button type="button" disabled={Boolean(busy)} onClick={() => change("remove", () => call("account.remove", { id: account.id }))}>
                {t("remove")}
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>{t("appearance")}</h3>
        <label>
          <span>{t("theme")}</span>
          <select value={settings.theme} onChange={(event) => change("settings", () => call("settings.set", { theme: event.currentTarget.value as Theme }))}>
            <option value="system">{t("themeSystem")}</option>
            <option value="light">{t("themeLight")}</option>
            <option value="dark">{t("themeDark")}</option>
          </select>
        </label>
      </section>

      <section>
        <h3>{t("notifications")}</h3>
        <label class="check">
          <input type="checkbox" checked={settings.notifications} onChange={(event) => change("settings", () => call("settings.set", { notifications: event.currentTarget.checked }))} />
          <span>{t("notifyNewMail")}</span>
        </label>
      </section>

      {state.redirectUrl && (
        <section>
          <details open={openAtFirst}>
            <summary>{t("ownClient")}</summary>
            <div>
              <p class="muted">{t("ownClientHelp")}</p>
              <ClientIdField label={t("googleClientId")} saved={settings.googleClientId} placeholder={DEFAULT_GOOGLE_CLIENT_ID ? t("ownClientBuiltIn") : "1234-abc.apps.googleusercontent.com"} onSave={(googleClientId) => change("settings", () => call("settings.set", { googleClientId }))} />
              <ClientIdField label={t("microsoftClientId")} saved={settings.microsoftClientId} placeholder={DEFAULT_MICROSOFT_CLIENT_ID ? t("ownClientBuiltIn") : "00000000-0000-0000-0000-000000000000"} onSave={(microsoftClientId) => change("settings", () => call("settings.set", { microsoftClientId }))} />
              <p class="muted">
                {t("ownClientRedirect")} <code>{state.redirectUrl}</code>
              </p>
              <a href={GUIDE_URL} target="_blank" rel="noreferrer">
                {t("ownClientGuide")}
              </a>
            </div>
          </details>
        </section>
      )}
    </div>
  );
}

/** Keeps what is being typed when the app reloads its state, and saves it when the field is left. */
function ClientIdField({ label, saved, placeholder, onSave }: { label: string; saved: string; placeholder: string; onSave: (value: string) => void }) {
  const [value, setValue] = useState(saved);
  return (
    <label>
      <span>{label}</span>
      <input type="text" value={value} placeholder={placeholder} onInput={(event) => setValue(event.currentTarget.value)} onChange={() => onSave(value.trim())} />
    </label>
  );
}
