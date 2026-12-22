// SPDX-License-Identifier: GPL-3.0-or-later

// HTTP layer of Proton's private API, the one its own web client talks to.
// There is no public API: paths and payloads follow the open-source clients.
import { PROTON_API } from "../../shared/config";
import { AuthRequiredError, fetchFrom, replyError } from "../../shared/errors";
import { t } from "../../shared/i18n";

export interface ProtonSession {
  uid: string;
  accessToken: string;
  refreshToken: string;
}

export class ProtonError extends Error {
  constructor(
    message: string,
    readonly code: number,
    readonly status: number,
    /** Extra fields of the error reply, such as a human-verification token. */
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "ProtonError";
  }
}

/** Proton wants a CAPTCHA solved before it answers. */
export const HUMAN_VERIFICATION = 9001;

/** A wrong email, password or two-factor code. */
const WRONG_CREDENTIALS = 8002;

export type ProtonApi = <T = any>(method: string, path: string, body?: unknown, headers?: Record<string, string>) => Promise<T>;

async function request<T>(session: ProtonSession | undefined, method: string, path: string, body?: unknown, auth = true, extraHeaders?: Record<string, string>): Promise<T> {
  const headers: Record<string, string> = { "x-pm-appversion": "Other", Accept: "application/json", ...extraHeaders };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (session) {
    headers["x-pm-uid"] = session.uid;
    if (auth) headers.Authorization = `Bearer ${session.accessToken}`;
  }
  // Cookies stay out: a signed-in mail.proton.me tab must not leak into this session.
  const init: RequestInit = { method, headers, credentials: "omit" };
  if (body !== undefined) init.body = JSON.stringify(body);
  const response = await fetchFrom("Proton Mail", PROTON_API + path, init);
  const data = (await response.json().catch(() => null)) as { Code?: number; Error?: string; Details?: Record<string, unknown> } | null;
  // 1001 is the multi-status reply of batch calls such as "mark as read".
  if (response.ok && (data?.Code === 1000 || data?.Code === 1001)) return data as T;
  const message = data?.Code === WRONG_CREDENTIALS ? t("errorProtonCredentials") : replyError("Proton Mail", response.status, data?.Error);
  throw new ProtonError(message, data?.Code ?? 0, response.status, data?.Details);
}

/** Calls that need no session: the first steps of signing in. */
export const anonymousApi: ProtonApi = (method, path, body, headers) => request(undefined, method, path, body, false, headers);

const refreshing = new Map<string, Promise<void>>();

async function refresh(session: ProtonSession, onRefresh: (session: ProtonSession) => Promise<void>): Promise<void> {
  try {
    const reply = await request<{ AccessToken: string; RefreshToken: string }>(session, "POST", "/auth/v4/refresh", { UID: session.uid, RefreshToken: session.refreshToken, ResponseType: "token", GrantType: "refresh_token", RedirectURI: "https://protonmail.com" }, false);
    session.accessToken = reply.AccessToken;
    session.refreshToken = reply.RefreshToken;
  } catch (error) {
    if (error instanceof ProtonError && error.status >= 400 && error.status < 500) throw new AuthRequiredError();
    throw error;
  }
  await onRefresh(session);
}

/**
 * An API bound to a session. An expired access token is renewed once and the
 * call repeated; `onRefresh` stores the new tokens, which replace the old ones.
 */
export function createProtonApi(session: ProtonSession, onRefresh: (session: ProtonSession) => Promise<void>): ProtonApi {
  return async (method, path, body) => {
    try {
      return await request(session, method, path, body);
    } catch (error) {
      if (!(error instanceof ProtonError) || error.status !== 401) throw error;
    }
    let pending = refreshing.get(session.uid);
    if (!pending) {
      pending = refresh(session, onRefresh).finally(() => refreshing.delete(session.uid));
      refreshing.set(session.uid, pending);
    }
    await pending;
    return request(session, method, path, body);
  };
}
