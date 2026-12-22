// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it } from "vitest";
import { createMock, GMAIL_EMAIL, GMAIL_TOKEN } from "../../test/mock-server.mjs";
import { stubFetch } from "../../test/stub-fetch";
import { AuthRequiredError } from "../shared/errors";
import { base64ToBytes, decodeText } from "../shared/mime";
import * as gmail from "./gmail";

let mock: Awaited<ReturnType<typeof createMock>>;
const api = gmail.createGmailApi(async () => GMAIL_TOKEN);

beforeEach(async () => {
  mock = await createMock();
  stubFetch(mock);
});

describe("gmail", () => {
  it("reads the profile and the unread count", async () => {
    expect(await gmail.getProfile(api)).toEqual({ email: GMAIL_EMAIL });
    expect(await gmail.unreadCount(api)).toBe(1);
  });

  it("lists the inbox with decoded headers and flags", async () => {
    const [first, second] = (await gmail.listInbox(api, "acc")).messages;
    expect(first).toMatchObject({ accountId: "acc", id: "g1", threadId: "t1", from: { name: "Алиса", email: "alice@example.com" }, subject: "Quarterly report", snippet: "Numbers are in & they look good", unread: true, starred: false });
    expect(second).toMatchObject({ id: "g2", from: { name: "Bob", email: "bob@example.com" }, unread: false, starred: true });
  });

  it("prefers the HTML body and falls back to plain text", async () => {
    const html = await gmail.getMessage(api, "acc", "g1");
    expect(html.html).toContain("<b>good</b>");
    expect(html.text).toBeUndefined();
    expect(html.messageId).toBe("<g1@example.com>");

    const plain = await gmail.getMessage(api, "acc", "g2");
    expect(plain.text).toBe("See you at noon");
    expect(plain.html).toBeUndefined();
  });

  it("changes labels", async () => {
    const labels = (id: string) => mock.state.gmail.find((message) => message.id === id)?.labelIds;
    await gmail.act(api, "g1", "read");
    expect(labels("g1")).toEqual(["INBOX"]);
    await gmail.act(api, "g1", "star");
    expect(labels("g1")).toEqual(["INBOX", "STARRED"]);
    await gmail.act(api, "g1", "archive");
    expect(labels("g1")).toEqual(["STARRED"]);
    await gmail.act(api, "g2", "trash");
    expect(labels("g2")).toEqual(["TRASH"]);
    expect(await gmail.listInbox(api, "acc")).toEqual({ messages: [] });
  });

  it("marks earlier messages of the conversation read, and no newer or trashed one", async () => {
    const opened = mock.state.gmail[0] as (typeof mock.state.gmail)[number];
    const date = Number(opened.internalDate);
    const add = (id: string, offset: number, labelIds: string[], threadId = "t1") => mock.state.gmail.push({ ...opened, id, threadId, labelIds, internalDate: String(date + offset) });
    add("earlier", -1000, ["INBOX", "UNREAD"]);
    add("archived", -2000, ["UNREAD"]);
    add("newer", 1000, ["INBOX", "UNREAD"]);
    add("trashed", -1000, ["TRASH", "UNREAD"]);
    add("other", -1000, ["INBOX", "UNREAD"], "t9");
    expect(await gmail.readEarlier(api, { id: "g1", threadId: "t1", date })).toEqual(["earlier", "archived"]);
    expect(mock.state.gmail.filter((message) => message.labelIds.includes("UNREAD")).map((message) => message.id)).toEqual(["g1", "newer", "trashed", "other"]);
  });

  it("sends a threaded reply", async () => {
    await gmail.send(api, GMAIL_EMAIL, { to: [{ name: "Алиса", email: "alice@example.com" }], cc: [], subject: "Re: Quarterly report", text: "Спасибо!", inReplyTo: { id: "g1", threadId: "t1", messageId: "<g1@example.com>" } });
    const [sent] = mock.state.gmailSent;
    expect(sent?.threadId).toBe("t1");
    const [head = "", body = ""] = (sent?.raw ?? "").split("\r\n\r\n");
    expect(head).toContain(`From: ${GMAIL_EMAIL}`);
    expect(head).toContain("In-Reply-To: <g1@example.com>");
    expect(head).toContain("<alice@example.com>");
    expect(decodeText(base64ToBytes(body))).toBe("Спасибо!");
  });

  it("asks for a new sign-in when the token is rejected", async () => {
    const stale = gmail.createGmailApi(async () => "stale-token");
    await expect(gmail.unreadCount(stale)).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it("loads the inbox page by page", async () => {
    const template = mock.state.gmail[1] as (typeof mock.state.gmail)[number];
    mock.state.gmail = Array.from({ length: 45 }, (_, i) => ({ ...template, id: `m${i}`, threadId: `t${i}`, labelIds: ["INBOX"], internalDate: String(1_000_000 - i) }));
    const first = await gmail.listInbox(api, "acc");
    const second = await gmail.listInbox(api, "acc", first.next);
    const third = await gmail.listInbox(api, "acc", second.next);
    expect([first.messages.length, second.messages.length, third.messages.length]).toEqual([20, 20, 5]);
    expect([first.messages[0]?.id, second.messages[0]?.id, third.messages[4]?.id]).toEqual(["m0", "m20", "m44"]);
    expect(third.next).toBeUndefined();
  });
});
