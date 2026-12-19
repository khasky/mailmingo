// SPDX-License-Identifier: GPL-3.0-or-later

import type { InboxState } from "./types";

/**
 * How far back the merged inbox is complete. Each account is loaded page by
 * page, so below the oldest loaded message of an account that has more, its
 * mail is missing. Returns the account whose loaded mail ends first and the
 * date it ends at, or nothing when every inbox is loaded whole.
 */
export function horizon(state: Pick<InboxState, "messages" | "next">): { accountId: string; date: number } | undefined {
  let found: { accountId: string; date: number } | undefined;
  for (const accountId of Object.keys(state.next)) {
    const date = Math.min(...state.messages.filter((message) => message.accountId === accountId).map((message) => message.date));
    if (!found || date > found.date) found = { accountId, date };
  }
  return found;
}

/** How many messages the merged inbox shows: those not older than the horizon. */
export function mergedCount(state: Pick<InboxState, "messages" | "next">): number {
  const limit = horizon(state);
  return limit ? state.messages.filter((message) => message.date >= limit.date).length : state.messages.length;
}
