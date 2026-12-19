// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import { horizon, mergedCount } from "./inbox";
import type { MessageSummary } from "./types";

const message = (accountId: string, date: number): MessageSummary => ({ accountId, id: `${accountId}${date}`, from: { name: "", email: "" }, to: [], subject: "", snippet: "", date, unread: false, starred: false, attachments: 0 });

describe("horizon", () => {
  const messages = [message("a", 90), message("a", 80), message("b", 70), message("b", 10)];

  it("is absent when every inbox is loaded whole", () => {
    expect(horizon({ messages, next: {} })).toBeUndefined();
  });

  it("is the oldest loaded message of the account that has more", () => {
    expect(horizon({ messages, next: { a: "x" } })).toEqual({ accountId: "a", date: 80 });
  });

  it("is set by the account whose loaded mail ends first", () => {
    expect(horizon({ messages, next: { a: "x", b: "y" } })).toEqual({ accountId: "a", date: 80 });
  });

  it("limits the merged inbox to the mail not older than it", () => {
    expect(mergedCount({ messages, next: {} })).toBe(4);
    expect(mergedCount({ messages, next: { a: "x" } })).toBe(2);
    expect(mergedCount({ messages, next: { b: "y" } })).toBe(4);
  });
});
