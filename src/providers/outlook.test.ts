// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it } from "vitest";
import { createMock, OUTLOOK_EMAIL, OUTLOOK_TOKEN } from "../../test/mock-server.mjs";
import { stubFetch } from "../../test/stub-fetch";
import { AuthRequiredError } from "../shared/errors";
import * as outlook from "./outlook";

let mock: Awaited<ReturnType<typeof createMock>>;
const api = outlook.createOutlookApi(async () => OUTLOOK_TOKEN);
const stored = (id: string) => mock.state.outlook.find((message) => message.id === id);

beforeEach(async () => {
  mock = await createMock();
  stubFetch(mock);
});

describe("outlook", () => {
  it("takes the address of a personal account from its sign-in name", async () => {
    expect(await outlook.getProfile(api)).toEqual({ email: OUTLOOK_EMAIL });
    expect(await outlook.unreadCount(api)).toBe(1);
  });

  it("lists the inbox with flags and the provider's own link", async () => {
    const [first, second] = (await outlook.listInbox(api, "acc")).messages;
    expect(first).toMatchObject({ accountId: "acc", id: "o1=", threadId: "oc1", from: { name: "Carol", email: "carol@example.com" }, subject: "Invoice 42", snippet: "Please find the invoice attached", unread: true, starred: false, attachments: 1, webUrl: "https://outlook.live.com/owa/?ItemID=o1" });
    expect(second).toMatchObject({ id: "o2=", from: { name: "", email: "dave@example.com" }, unread: false, starred: true, attachments: 0 });
    expect(second?.webUrl).toBeUndefined();
  });

  it("reads an HTML body and a plain text body", async () => {
    const html = await outlook.getMessage(api, "acc", "o1=");
    expect(html.html).toContain("<i>invoice</i>");
    expect(html.text).toBeUndefined();
    expect(html.messageId).toBe("<o1@example.com>");

    const plain = await outlook.getMessage(api, "acc", "o2=");
    expect(plain.text).toBe("Friday?");
    expect(plain.html).toBeUndefined();
  });

  it("changes flags and moves messages out of the inbox", async () => {
    await outlook.act(api, "o1=", "read");
    expect(stored("o1=")?.isRead).toBe(true);
    await outlook.act(api, "o1=", "star");
    expect(stored("o1=")?.flag.flagStatus).toBe("flagged");
    await outlook.act(api, "o2=", "unstar");
    expect(stored("o2=")?.flag.flagStatus).toBe("notFlagged");
    await outlook.act(api, "o1=", "archive");
    expect(stored("o1=")?.folder).toBe("archive");
    await outlook.act(api, "o2=", "trash");
    expect(stored("o2=")?.folder).toBe("deleteditems");
    expect(await outlook.listInbox(api, "acc")).toEqual({ messages: [] });
  });

  it("marks earlier messages of the conversation read, and no newer one", async () => {
    const opened = mock.state.outlook[0] as (typeof mock.state.outlook)[number];
    const date = Date.parse(opened.receivedDateTime);
    opened.conversationId = "it's+oc1=";
    const add = (id: string, offset: number, conversationId = opened.conversationId) => mock.state.outlook.push({ ...opened, id, conversationId, receivedDateTime: new Date(date + offset).toISOString() });
    for (let i = 1; i <= 5; i++) add(`earlier${i}`, -1000 * i);
    add("newer", 1000);
    add("other", -1000, "oc9");
    expect(await outlook.readEarlier(api, { id: "o1=", threadId: opened.conversationId, date })).toHaveLength(5);
    expect(mock.state.outlook.filter((message) => !message.isRead).map((message) => message.id)).toEqual(["o1=", "newer", "other"]);
  });

  it("sends a new message and answers through the original", async () => {
    await outlook.send(api, { to: [{ name: "Bob", email: "bob@example.com" }], cc: [], subject: "Hi", text: "Hello" });
    expect(mock.state.outlookSent[0]).toEqual({ message: { subject: "Hi", toRecipients: [{ emailAddress: { address: "bob@example.com", name: "Bob" } }], ccRecipients: [], body: { contentType: "Text", content: "Hello" } } });

    await outlook.send(api, { to: [{ name: "", email: "carol@example.com" }], cc: [], subject: "Re: Invoice 42", text: "Paid", inReplyTo: { id: "o1=" } });
    expect(mock.state.outlookSent[1]).toMatchObject({ replyTo: "o1=", message: { toRecipients: [{ emailAddress: { address: "carol@example.com" } }], body: { content: "Paid" } } });
  });

  it("asks for a new sign-in when the token is refused", async () => {
    await expect(outlook.getProfile(outlook.createOutlookApi(async () => "stale"))).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it("loads the inbox page by page", async () => {
    const template = mock.state.outlook[1] as (typeof mock.state.outlook)[number];
    mock.state.outlook = Array.from({ length: 45 }, (_, i) => ({ ...template, id: `m${i}`, receivedDateTime: new Date(1_000_000_000_000 - i * 1000).toISOString() }));
    const first = await outlook.listInbox(api, "acc");
    const second = await outlook.listInbox(api, "acc", first.next);
    const third = await outlook.listInbox(api, "acc", second.next);
    expect([first.messages.length, second.messages.length, third.messages.length]).toEqual([20, 20, 5]);
    expect([first.messages[0]?.id, second.messages[0]?.id, third.messages[4]?.id]).toEqual(["m0", "m20", "m44"]);
    expect(third.next).toBeUndefined();
  });
});
