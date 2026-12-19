// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from "vitest";
import type { MessageSummary } from "../shared/types";
import { webUrl } from "./format";

const message = (patch: Partial<MessageSummary>): MessageSummary => ({ accountId: "a", id: "m1", from: { name: "", email: "" }, to: [], subject: "", snippet: "", date: 0, unread: false, starred: false, attachments: 0, ...patch });

describe("webUrl", () => {
  it("opens a Gmail thread in the right Google account", () => {
    const account = { id: "a", provider: "gmail" as const, email: "me+tag@gmail.com" };
    expect(webUrl(account, message({ threadId: "t1" }))).toBe("https://mail.google.com/mail/?authuser=me%2Btag%40gmail.com#all/t1");
    expect(webUrl(account, message({}))).toBe("https://mail.google.com/mail/?authuser=me%2Btag%40gmail.com#all/m1");
  });

  it("opens a Proton message inside its conversation", () => {
    const account = { id: "a", provider: "proton" as const, email: "me@proton.me" };
    expect(webUrl(account, message({ threadId: "c1" }))).toBe("https://mail.proton.me/all-mail/c1/m1?email=me%40proton.me");
  });
});
