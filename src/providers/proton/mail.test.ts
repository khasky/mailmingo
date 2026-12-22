// SPDX-License-Identifier: GPL-3.0-or-later

import * as openpgp from "openpgp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { createMock, PROTON_EMAIL, PROTON_FRIEND, PROTON_PASSWORD } from "../../../test/mock-server.mjs";
import { stubFetch } from "../../../test/stub-fetch";
import { base64ToBytes } from "../../shared/mime";
import { createProtonApi, type ProtonApi } from "./client";
import * as proton from "./mail";

// The mock is a real SRP server with real OpenPGP keys, so these tests run the
// whole client path: sign-in proofs, key unlocking, decryption, send packages.
let mock: Awaited<ReturnType<typeof createMock>>;
let secret: proton.ProtonSecret;
let api: ProtonApi;
const onRefresh = vi.fn(async () => {});

beforeAll(async () => {
  mock = await createMock();
  stubFetch(mock);
  const result = await proton.login({ username: PROTON_EMAIL, password: PROTON_PASSWORD });
  expect(result.email).toBe(PROTON_EMAIL);
  secret = result.secret;
  api = createProtonApi(secret, onRefresh);
});

describe("proton sign-in", () => {
  it("proves the password to the server and collects the keys", () => {
    expect(mock.state.protonSessions.has(secret.uid)).toBe(true);
    expect(secret.userKeys).toHaveLength(1);
    expect(secret.addresses).toMatchObject([{ id: "a1", email: PROTON_EMAIL, name: "Me" }]);
  });

  it("is refused with a wrong password", async () => {
    const sessions = mock.state.protonSessions.size;
    await expect(proton.login({ username: PROTON_EMAIL, password: "wrong password" })).rejects.toThrow("Proton did not accept the email, password or two-factor code.");
    expect(mock.state.protonSessions.size).toBe(sessions);
  });
});

describe("proton human verification", () => {
  it("reports the CAPTCHA page, then signs in with the solved token", async () => {
    const credentials = { username: PROTON_EMAIL, password: PROTON_PASSWORD };
    mock.state.captcha = "required";
    const refusal = await proton.login(credentials).catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(proton.HumanVerificationError);
    const { url, verification } = refusal as proton.HumanVerificationError;
    expect(url).toBe(`https://verify.proton.me/?methods=captcha&token=${mock.state.captchaToken}`);

    // Unsolved, the same token is refused again.
    await expect(proton.login(credentials, verification)).rejects.toBeInstanceOf(proton.HumanVerificationError);

    mock.state.captcha = "solved";
    const { secret: second } = await proton.login(credentials, { token: mock.state.captchaToken, methods: ["captcha"] });
    expect(mock.state.protonSessions.has(second.uid)).toBe(true);
    mock.state.captcha = "off";
  });
});

describe("proton mail", () => {
  it("lists the inbox with flags", async () => {
    const [first, second] = (await proton.listInbox(api, "acc")).messages;
    expect(first).toMatchObject({ accountId: "acc", id: "p1", from: { name: "Carol", email: "carol@proton.test" }, subject: "Welcome aboard", unread: true, starred: false, attachments: 0 });
    expect(second).toMatchObject({ id: "p2", unread: false, starred: true, attachments: 1 });
    expect(await proton.unreadCount(api)).toBe(1);
  });

  it("decrypts HTML and plain-text bodies", async () => {
    const html = await proton.getMessage(api, secret, "acc", "p1");
    expect(html.html).toBe("<p>Hello from <b>Proton</b></p>");
    expect(html.snippet).toBe("Hello from Proton");
    const plain = await proton.getMessage(api, secret, "acc", "p2");
    expect(plain.text).toBe("Plain notes, encrypted at rest.");
    expect(plain.html).toBeUndefined();
  });

  it("renews an expired access token and stores the new one", async () => {
    const before = secret.refreshToken;
    mock.state.expireProtonTokens();
    expect(await proton.unreadCount(api)).toBe(1);
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(secret.refreshToken).not.toBe(before);
    expect(mock.state.protonSessions.get(secret.uid)).toMatchObject({ accessToken: secret.accessToken, refreshToken: secret.refreshToken });
  });

  it("renews once when several calls hit the expired token together", async () => {
    onRefresh.mockClear();
    mock.state.expireProtonTokens();
    await Promise.all([proton.unreadCount(api), proton.listInbox(api, "acc"), proton.unreadCount(api)]);
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("changes read state, stars and folders", async () => {
    const message = (id: string) => mock.state.proton.find((entry) => entry.ID === id);
    await proton.act(api, "p1", "read");
    expect(message("p1")?.Unread).toBe(0);
    await proton.act(api, "p1", "unread");
    expect(message("p1")?.Unread).toBe(1);
    await proton.act(api, "p1", "star");
    expect(message("p1")?.LabelIDs).toContain("10");
    await proton.act(api, "p1", "unstar");
    expect(message("p1")?.LabelIDs).toEqual(["0"]);
    await proton.act(api, "p2", "archive");
    expect(message("p2")?.LabelIDs).toEqual(["6", "10"]);
    expect((await proton.listInbox(api, "acc")).messages.map((entry) => entry.id)).toEqual(["p1"]);
  });

  it("marks earlier messages of the conversation read, and no newer or trashed one", async () => {
    const opened = mock.state.proton[0] as (typeof mock.state.proton)[number];
    const add = (ID: string, offset: number, LabelIDs = ["0"], ConversationID = "c1") => mock.state.proton.push({ ...opened, ID, ConversationID, LabelIDs, Time: opened.Time + offset });
    add("earlier", -10);
    add("newer", 10);
    add("trashed", -10, ["3"]);
    add("other", -10, ["0"], "c9");
    expect(await proton.readEarlier(api, { id: "p1", threadId: "c1", date: opened.Time * 1000 })).toEqual(["earlier"]);
    expect(mock.state.proton.filter((message) => message.Unread).map((message) => message.ID)).toEqual(["p1", "newer", "trashed", "other"]);
  });

  it("sends to a Proton address and an outside address", async () => {
    const text = "Привет! See the attached plan.";
    await proton.send(api, secret, { to: [{ name: "Friend", email: PROTON_FRIEND }], cc: [{ name: "", email: "out@example.com" }], subject: "Plan", text, inReplyTo: { id: "p1" } });
    const { addressKey, friendKey } = mock.state.keys;
    const sent = mock.state.protonSent[0];
    if (!sent) throw new Error("nothing was sent");

    // The draft is readable with our own address key.
    expect(sent.draft).toMatchObject({ ParentID: "p1", Action: 0, Message: { Subject: "Plan", AddressID: "a1", Sender: { Address: PROTON_EMAIL }, ToList: [{ Address: PROTON_FRIEND, Name: "Friend" }], CCList: [{ Address: "out@example.com" }] } });
    const draft = await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: sent.draft.Message.Body }), decryptionKeys: addressKey.unlocked });
    expect(draft.data).toBe(text);

    const [pkg] = sent.Packages;
    expect(pkg).toMatchObject({ Type: 5, MIMEType: "text/plain", Addresses: { [PROTON_FRIEND]: { Type: 1, Signature: 1 }, "out@example.com": { Type: 4, Signature: 1 } } });
    expect(pkg.Addresses["out@example.com"].BodyKeyPacket).toBeUndefined();

    // The Proton recipient can recover the session key from their key packet...
    const [sessionKey] = await openpgp.decryptSessionKeys({ message: await openpgp.readMessage({ binaryMessage: base64ToBytes(pkg.Addresses[PROTON_FRIEND].BodyKeyPacket) }), decryptionKeys: friendKey.unlocked });
    if (!sessionKey) throw new Error("no session key");
    // ...it is the key handed to the server for the outside recipient...
    expect(sessionKey.algorithm).toBe(pkg.BodyKey.Algorithm);
    expect(sessionKey.data).toEqual(base64ToBytes(pkg.BodyKey.Key));
    // ...and it opens the body, which carries our signature.
    const body = await openpgp.decrypt({
      message: await openpgp.readMessage({ binaryMessage: base64ToBytes(pkg.Body) }),
      sessionKeys: sessionKey as openpgp.SessionKey,
      verificationKeys: await openpgp.readKey({ armoredKey: addressKey.publicKey }),
      expectSigned: true,
    });
    expect(body.data).toBe(text);
  });

  it("loads the inbox page by page", async () => {
    const template = mock.state.proton[0] as (typeof mock.state.proton)[number];
    mock.state.proton.splice(0, mock.state.proton.length, ...Array.from({ length: 45 }, (_, i) => ({ ...template, ID: `m${i}`, Time: 1_000_000 - i })));
    const first = await proton.listInbox(api, "acc");
    const second = await proton.listInbox(api, "acc", first.next);
    const third = await proton.listInbox(api, "acc", second.next);
    expect([first.messages.length, second.messages.length, third.messages.length]).toEqual([20, 20, 5]);
    expect([first.messages[0]?.id, second.messages[0]?.id, third.messages[4]?.id]).toEqual(["m0", "m20", "m44"]);
    expect(third.next).toBeUndefined();
  });

  it("signs out on the server", async () => {
    await proton.logout(api);
    expect(mock.state.protonSessions.has(secret.uid)).toBe(false);
  });
});
