// SPDX-License-Identifier: GPL-3.0-or-later

import { type Browser, browser } from "wxt/browser";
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

const AUTH_WINDOW = { width: 800, height: 760 };

/**
 * Chromium gives the sign-in window no bounds of its own, so it takes the restored
 * size of the last normal window, which can be too small to use. The first popup
 * window the flow opens is grown and centred over the browser window; one that is
 * already large enough is left alone. Returns a function that stops the watch.
 */
function growAuthWindow(): () => void {
  const windows = browser.windows;
  if (!windows?.onCreated) return () => {};
  const onCreated = (popup: Browser.windows.Window) => {
    if (popup.type !== "popup" || popup.id === undefined) return;
    windows.onCreated.removeListener(onCreated);
    // Closed before it could be resized: nothing left to grow.
    grow(popup.id, popup.width ?? 0, popup.height ?? 0).catch(() => {});
  };
  const grow = async (id: number, currentWidth: number, currentHeight: number) => {
    if (currentWidth >= AUTH_WINDOW.width && currentHeight >= AUTH_WINDOW.height) return;
    const base = await windows.getLastFocused({ windowTypes: ["normal"] });
    // A maximized window shows how much room the screen has; a smaller one is no limit.
    const room: Partial<typeof AUTH_WINDOW> = base.state === "maximized" || base.state === "fullscreen" ? base : {};
    const width = Math.max(currentWidth, Math.min(AUTH_WINDOW.width, room.width ?? AUTH_WINDOW.width));
    const height = Math.max(currentHeight, Math.min(AUTH_WINDOW.height, room.height ?? AUTH_WINDOW.height));
    // Never above or left of the browser window, where the title bar could leave the screen.
    const left = (base.left ?? 0) + Math.max(0, Math.round(((base.width ?? width) - width) / 2));
    const top = (base.top ?? 0) + Math.max(0, Math.round(((base.height ?? height) - height) / 2));
    await windows.update(id, { width, height, left, top });
  };
  windows.onCreated.addListener(onCreated);
  return () => windows.onCreated.removeListener(onCreated);
}

/** The browser words these failures in English and gives no code: Chromium "The user did not approve access.", Firefox "User cancelled or denied access.". */
function launchError(name: string, reason: string): string {
  if (/did not approve|cancell?ed|denied/i.test(reason)) return t("errorSignInCancelled", name);
  if (/could not be loaded/i.test(reason)) return t("errorSignInPage", name);
  return t("errorSignInFailed", [name, reason]);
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

  const stopGrowing = options.interactive ? growAuthWindow() : () => {};
  const finalUrl = await browser.identity
    .launchWebAuthFlow({ url: url.toString(), interactive: options.interactive })
    .catch((cause: unknown) => {
      throw new Error(launchError(name, cause instanceof Error ? cause.message : String(cause)), { cause });
    })
    .finally(stopGrowing);
  const params = new URLSearchParams(new URL(finalUrl ?? "").hash.slice(1));
  const accessToken = params.get("access_token");
  if (params.get("error") === "access_denied") throw new Error(t("errorSignInCancelled", name));
  if (params.get("state") !== state || !accessToken) throw new Error(t("errorSignInFailed", [name, params.get("error_description") ?? params.get("error") ?? t("errorNoToken")]));
  return { accessToken, expiresAt: Date.now() + Number(params.get("expires_in") ?? 3600) * 1000 };
}
