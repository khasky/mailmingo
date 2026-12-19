// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import { GOOGLE_AUTH_URL, MICROSOFT_AUTH_URL } from "../shared/config";
import { t } from "../shared/i18n";

export type OAuthProvider = "google" | "microsoft";

export interface OAuthSecret {
  accessToken: string;
  /** Milliseconds since the epoch. */
  expiresAt: number;
}

const PROVIDERS: Record<OAuthProvider, { name: string; url: string; scope: string }> = {
  // Read, label, trash and send; no permanent delete and no settings access.
  google: { name: "Google", url: GOOGLE_AUTH_URL, scope: "https://www.googleapis.com/auth/gmail.modify" },
  microsoft: { name: "Microsoft", url: MICROSOFT_AUTH_URL, scope: "https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.ReadWrite https://graph.microsoft.com/Mail.Send" },
};

/** The URL to register as the redirect URI of the OAuth client. */
export function redirectUrl(): string {
  return browser.identity?.getRedirectURL?.() ?? "";
}

/**
 * Gets an access token through the browser's web auth flow. The implicit flow
 * issues no refresh token, so a token is renewed by running the flow again
 * with `interactive: false`, which works while the user stays signed in to
 * that account in this browser.
 */
export async function authorize(provider: OAuthProvider, clientId: string, options: { interactive: boolean; loginHint?: string }): Promise<OAuthSecret> {
  const { name, url: authUrl, scope } = PROVIDERS[provider];
  if (!browser.identity?.launchWebAuthFlow) throw new Error(t("noAuthFlow", name));
  if (!clientId) throw new Error(t("errorClientIdMissing", name));

  const state = crypto.randomUUID();
  const url = new URL(authUrl);
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: "token",
    redirect_uri: redirectUrl(),
    scope,
    state,
    ...(options.loginHint ? { login_hint: options.loginHint } : {}),
    ...(options.interactive ? (options.loginHint ? {} : { prompt: "select_account" }) : { prompt: "none" }),
  }).toString();

  const finalUrl = await browser.identity.launchWebAuthFlow({ url: url.toString(), interactive: options.interactive });
  const params = new URLSearchParams(new URL(finalUrl ?? "").hash.slice(1));
  const accessToken = params.get("access_token");
  if (params.get("state") !== state || !accessToken) throw new Error(t("errorSignInFailed", [name, params.get("error_description") ?? params.get("error") ?? t("errorNoToken")]));
  return { accessToken, expiresAt: Date.now() + Number(params.get("expires_in") ?? 3600) * 1000 };
}
