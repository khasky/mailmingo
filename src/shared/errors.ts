// SPDX-License-Identifier: GPL-3.0-or-later

import { t } from "./i18n";

/** The stored session of an account is gone: the user has to sign in again. */
export class AuthRequiredError extends Error {
  constructor(message = t("errorAuthRequired")) {
    super(message);
    this.name = "AuthRequiredError";
  }
}

/** `fetch` whose failure to connect is reported in the interface language. */
export async function fetchFrom(provider: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (cause) {
    throw new Error(t("errorNetwork", provider), { cause });
  }
}

/** The message for an error reply. `reason` is the provider's own text, which stays as it came. */
export function replyError(provider: string, status: number, reason?: string): string {
  if (status === 429) return t("errorTooManyRequests", provider);
  if (status >= 500) return t("errorUnavailable", provider);
  return t("errorProvider", [provider, reason ?? `HTTP ${status}`]);
}
