// SPDX-License-Identifier: GPL-3.0-or-later

import { useState } from "preact/hooks";
import { DEFAULT_GOOGLE_CLIENT_ID, DEFAULT_MICROSOFT_CLIENT_ID } from "../shared/config";
import { t } from "../shared/i18n";
import { call } from "../shared/rpc";
import type { AppState } from "../shared/types";
import { PROVIDER_NAMES } from "./format";
import { Icon } from "./icons";
import { useTask } from "./useTask";

interface Props {
  state: AppState;
  onAdded: () => void;
  /** Opens the settings at the client ID fields, for a build that has no built-in ID. */
  onOwnClient: () => void;
}

export function AddAccount({ state, onAdded, onOwnClient }: Props) {
  const { busy, error, run } = useTask();
  const [protonOpen, setProtonOpen] = useState(false);
  const [proton, setProton] = useState({ username: "", password: "", totp: "", remember: false });
  const [verifyUrl, setVerifyUrl] = useState("");

  const oauth = [
    { id: "gmail", owner: "Google", hint: t("addOnPage", "Google"), clientId: state.settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID, add: () => call("gmail.add") },
    { id: "outlook", owner: "Microsoft", hint: "Outlook.com, Hotmail, Microsoft 365", clientId: state.settings.microsoftClientId || DEFAULT_MICROSOFT_CLIENT_ID, add: () => call("outlook.add") },
  ] as const;

  const addProton = async (event: Event) => {
    event.preventDefault();
    let url = "";
    const done = await run("proton", async () => {
      const result = await call("proton.add", { username: proton.username.trim(), password: proton.password, remember: proton.remember, ...(proton.totp.trim() ? { totp: proton.totp.trim() } : {}) });
      if ("verifyUrl" in result) url = result.verifyUrl;
    });
    setVerifyUrl(url);
    if (done && !url) onAdded();
  };

  return (
    <div class="settings">
      {error && <div class="notice">{error}</div>}

      <div class="providers">
        {oauth.map(({ id, owner, hint, clientId, add }) => {
          const note = !state.redirectUrl ? t("noAuthFlow", owner) : !clientId ? t("errorClientIdMissing", owner) : busy === id ? t("waitingFor", owner) : hint;
          return (
            <button key={id} type="button" class={`provider ${id}`} disabled={Boolean(busy) || !state.redirectUrl} onClick={async () => (clientId ? (await run(id, add)) && onAdded() : onOwnClient())}>
              <ProviderLabel name={PROVIDER_NAMES[id]} note={note} />
            </button>
          );
        })}
        <button type="button" class="provider proton" aria-expanded={protonOpen} disabled={Boolean(busy)} onClick={() => setProtonOpen(!protonOpen)}>
          <ProviderLabel name={PROVIDER_NAMES.proton} note={t("addInExtension")} />
        </button>
      </div>

      {protonOpen ? (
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
      ) : (
        <p class="muted">{t("addAccountNote")}</p>
      )}
    </div>
  );
}

function ProviderLabel({ name, note }: { name: string; note: string }) {
  return (
    <>
      <span class="provider-letter" aria-hidden="true">
        {name[0]}
      </span>
      <span class="provider-text">
        <b>{name}</b>
        <small>{note}</small>
      </span>
      <Icon name="next" />
    </>
  );
}
