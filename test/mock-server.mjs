// SPDX-License-Identifier: GPL-3.0-or-later

// A stand-in for the Gmail API, Google's OAuth page and Proton's API, used by
// the unit tests (through a fetch stub) and by the browser smoke test (over
// HTTP). The Proton half is a real SRP server and serves real OpenPGP keys and
// encrypted mail, written independently of the client code it checks.
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import bcrypt from "bcryptjs";
import * as openpgp from "openpgp";
import { MODULUS, SIGNED_MODULUS } from "./srp-vectors.mjs";

export const GMAIL_EMAIL = "me@gmail.test";
export const GMAIL_TOKEN = "gmail-token-1";
export const OUTLOOK_EMAIL = "me@outlook.test";
export const OUTLOOK_TOKEN = "outlook-token-1";
export const PROTON_EMAIL = "me@proton.test";
export const PROTON_PASSWORD = "correct horse battery staple";
export const PROTON_FRIEND = "friend@proton.test";

const fromLE = (bytes) => BigInt(`0x${Buffer.from(bytes).reverse().toString("hex") || "0"}`);
const toLE = (value) => Buffer.from(value.toString(16).padStart(512, "0"), "hex").reverse();
const expandHash = (bytes) =>
  Buffer.concat(
    [0, 1, 2, 3].map((i) =>
      createHash("sha512")
        .update(bytes)
        .update(Buffer.from([i]))
        .digest(),
    ),
  );

function modPow(base, exponent, modulus) {
  let result = 1n;
  let b = base % modulus;
  for (let e = exponent; e > 0n; e >>= 1n) {
    if (e & 1n) result = (result * b) % modulus;
    b = (b * b) % modulus;
  }
  return result;
}

const proton$2y = (password, saltBytes) => bcrypt.hashSync(password, `$2y$10$${bcrypt.encodeBase64(saltBytes, 16)}`);

async function newKey(email, passphrase) {
  const { privateKey, publicKey } = await openpgp.generateKey({ type: "ecc", curve: "curve25519Legacy", userIDs: [{ email }], passphrase, format: "armored" });
  return { privateKey, publicKey, unlocked: await openpgp.decryptKey({ privateKey: await openpgp.readPrivateKey({ armoredKey: privateKey }), passphrase }) };
}

const encryptTo = async (text, armoredPublicKey) => openpgp.encrypt({ message: await openpgp.createMessage({ text }), encryptionKeys: await openpgp.readKey({ armoredKey: armoredPublicKey }) });

const b64 = (text) => Buffer.from(text).toString("base64url");

function gmailMessages() {
  const now = Date.now();
  return [
    {
      id: "g1",
      threadId: "t1",
      labelIds: ["INBOX", "UNREAD"],
      snippet: "Numbers are in &amp; they look good",
      internalDate: String(now - 10 * 60_000),
      payload: {
        mimeType: "multipart/alternative",
        headers: [
          { name: "From", value: "=?UTF-8?B?0JDQu9C40YHQsA==?= <alice@example.com>" },
          { name: "To", value: GMAIL_EMAIL },
          { name: "Subject", value: "Quarterly report" },
          { name: "Message-ID", value: "<g1@example.com>" },
        ],
        parts: [
          { mimeType: "text/plain", headers: [{ name: "Content-Type", value: "text/plain; charset=UTF-8" }], body: { data: b64("Numbers are in & they look good") } },
          {
            mimeType: "text/html",
            headers: [{ name: "Content-Type", value: 'text/html; charset="UTF-8"' }],
            body: { data: b64('<p>Numbers are in &amp; they look <b>good</b></p><img src="https://tracker.example.com/pixel.gif">') },
          },
        ],
      },
    },
    {
      id: "g2",
      threadId: "t2",
      labelIds: ["INBOX", "STARRED"],
      snippet: "See you at noon",
      internalDate: String(now - 3 * 3600_000),
      payload: {
        mimeType: "text/plain",
        headers: [
          { name: "From", value: "Bob <bob@example.com>" },
          { name: "To", value: GMAIL_EMAIL },
          { name: "Subject", value: "Lunch" },
          { name: "Content-Type", value: "text/plain; charset=UTF-8" },
        ],
        body: { data: b64("See you at noon") },
      },
    },
  ];
}

function outlookMessages() {
  const now = Date.now();
  const person = (name, address) => ({ emailAddress: { name, address } });
  return [
    {
      id: "o1=",
      conversationId: "oc1",
      folder: "inbox",
      subject: "Invoice 42",
      bodyPreview: "Please find the invoice attached",
      from: person("Carol", "carol@example.com"),
      toRecipients: [person("Me", OUTLOOK_EMAIL)],
      ccRecipients: [],
      replyTo: [],
      receivedDateTime: new Date(now - 3 * 3_600_000).toISOString(),
      isRead: false,
      flag: { flagStatus: "notFlagged" },
      hasAttachments: true,
      webLink: "https://outlook.live.com/owa/?ItemID=o1",
      internetMessageId: "<o1@example.com>",
      body: { contentType: "html", content: "<p>Please find the <i>invoice</i> attached</p>" },
    },
    {
      id: "o2=",
      conversationId: "oc2",
      folder: "inbox",
      subject: "Lunch",
      bodyPreview: "Friday?",
      from: person("", "dave@example.com"),
      toRecipients: [person("Me", OUTLOOK_EMAIL)],
      ccRecipients: [],
      replyTo: [],
      receivedDateTime: new Date(now - 4 * 3_600_000).toISOString(),
      isRead: true,
      flag: { flagStatus: "flagged" },
      hasAttachments: false,
      internetMessageId: "<o2@example.com>",
      body: { contentType: "text", content: "Friday?" },
    },
  ];
}

export async function createMock() {
  // --- Proton account: password verifier, keys, mail ---
  const modulusBytes = Buffer.from(MODULUS, "base64");
  const N = fromLE(modulusBytes);
  const g = 2n;
  const srpSalt = randomBytes(10);
  const x = fromLE(expandHash(Buffer.concat([Buffer.from(proton$2y(PROTON_PASSWORD, Buffer.concat([srpSalt, Buffer.from("proton")]))), modulusBytes])));
  const verifier = modPow(g, x, N);
  const k = fromLE(expandHash(Buffer.concat([toLE(g), modulusBytes]))) % N;

  const keySalt = randomBytes(16);
  const userKey = await newKey(PROTON_EMAIL, proton$2y(PROTON_PASSWORD, keySalt).slice(29));
  const addressToken = randomBytes(32).toString("hex");
  const addressKey = await newKey(PROTON_EMAIL, addressToken);
  const friendKey = await newKey(PROTON_FRIEND, "friend");

  const now = Math.floor(Date.now() / 1000);
  const protonMessages = [
    {
      ID: "p1",
      ConversationID: "c1",
      Subject: "Welcome aboard",
      Unread: 1,
      Sender: { Name: "Carol", Address: "carol@proton.test" },
      ToList: [{ Name: "", Address: PROTON_EMAIL }],
      CCList: [],
      ReplyTos: [],
      Time: now - 3600,
      NumAttachments: 0,
      LabelIDs: ["0"],
      MIMEType: "text/html",
      Body: await encryptTo("<p>Hello from <b>Proton</b></p>", addressKey.publicKey),
    },
    {
      ID: "p2",
      ConversationID: "c2",
      Subject: "Encrypted notes",
      Unread: 0,
      Sender: { Name: "", Address: "dave@proton.test" },
      ToList: [{ Name: "", Address: PROTON_EMAIL }],
      CCList: [],
      ReplyTos: [],
      Time: now - 86400,
      NumAttachments: 1,
      LabelIDs: ["0", "10"],
      MIMEType: "text/plain",
      Body: await encryptTo("Plain notes, encrypted at rest.", addressKey.publicKey),
    },
  ];

  const state = {
    gmail: gmailMessages(),
    /** @type {{ raw: string, threadId?: string }[]} */
    gmailSent: [],
    outlook: outlookMessages(),
    /** @type {any[]} */
    outlookSent: [],
    proton: protonMessages,
    /** @type {any[]} */
    protonDrafts: [],
    /** @type {any[]} */
    protonSent: [],
    protonSessions: new Map(),
    srpSessions: new Map(),
    keys: { userKey, addressKey, friendKey },
    /** "off", "required" (sign-in answers 9001) or "solved" (the issued token is accepted). */
    captcha: "off",
    captchaToken: "",
    /** Makes every Proton access token stale, as if an hour had passed. */
    expireProtonTokens() {
      for (const session of state.protonSessions.values()) session.accessToken = randomUUID();
    },
  };

  const ok = (body = {}) => ({ status: 200, body: { Code: 1000, ...body } });
  const protonError = (status, code, message) => ({ status, body: { Code: code, Error: message } });

  function proton(method, path, query, headers, body) {
    if (method === "POST" && path === "/core/v4/auth/info") {
      const b = fromLE(randomBytes(256)) % (N - 1n);
      const B = (k * verifier + modPow(g, b, N)) % N;
      const SRPSession = randomUUID();
      state.srpSessions.set(SRPSession, { b, B });
      return ok({ Modulus: SIGNED_MODULUS, ServerEphemeral: toLE(B).toString("base64"), Version: 4, Salt: srpSalt.toString("base64"), SRPSession });
    }
    if (method === "POST" && path === "/core/v4/auth") {
      const solved = state.captcha === "solved" && headers["x-pm-human-verification-token"] === state.captchaToken && headers["x-pm-human-verification-token-type"] === "captcha";
      if (state.captcha !== "off" && !solved) {
        state.captchaToken = randomUUID();
        return { status: 422, body: { Code: 9001, Error: "For security reasons, please complete CAPTCHA.", Details: { HumanVerificationToken: state.captchaToken, HumanVerificationMethods: ["captcha"] } } };
      }
      const srp = state.srpSessions.get(body.SRPSession);
      if (!srp || body.Username !== PROTON_EMAIL) return protonError(422, 8002, "Incorrect login credentials. Please try again");
      const aBytes = Buffer.from(body.ClientEphemeral, "base64");
      const A = fromLE(aBytes);
      const u = fromLE(expandHash(Buffer.concat([aBytes, toLE(srp.B)])));
      const shared = toLE(modPow((A * modPow(verifier, u, N)) % N, srp.b, N));
      const expected = expandHash(Buffer.concat([aBytes, toLE(srp.B), shared]));
      if (!expected.equals(Buffer.from(body.ClientProof, "base64"))) return protonError(422, 8002, "Incorrect login credentials. Please try again");
      const session = { accessToken: randomUUID(), refreshToken: randomUUID() };
      const UID = randomUUID();
      state.protonSessions.set(UID, session);
      return ok({ UID, AccessToken: session.accessToken, RefreshToken: session.refreshToken, ServerProof: expandHash(Buffer.concat([aBytes, expected, shared])).toString("base64"), PasswordMode: 1, "2FA": { Enabled: 0 } });
    }
    if (method === "POST" && path === "/auth/v4/refresh") {
      const session = state.protonSessions.get(headers["x-pm-uid"]);
      if (!session || session.refreshToken !== body.RefreshToken) return protonError(422, 10013, "Invalid refresh token");
      session.accessToken = randomUUID();
      session.refreshToken = randomUUID();
      return ok({ UID: headers["x-pm-uid"], AccessToken: session.accessToken, RefreshToken: session.refreshToken });
    }

    const session = state.protonSessions.get(headers["x-pm-uid"]);
    if (!session || headers.authorization !== `Bearer ${session.accessToken}`) return protonError(401, 401, "Invalid access token");

    if (method === "DELETE" && path === "/core/v4/auth") {
      state.protonSessions.delete(headers["x-pm-uid"]);
      return ok();
    }
    if (path === "/core/v4/users") return ok({ User: { ID: "u1", Name: "me", Keys: [{ ID: "uk1", PrivateKey: userKey.privateKey, Primary: 1, Active: 1 }] } });
    if (path === "/core/v4/keys/salts") return ok({ KeySalts: [{ ID: "uk1", KeySalt: keySalt.toString("base64") }] });
    if (path === "/core/v4/addresses") {
      return ok({ Addresses: [{ ID: "a1", Email: PROTON_EMAIL, DisplayName: "Me", Status: 1, Receive: 1, Send: 1, Order: 1, Keys: [{ ID: "ak1", PrivateKey: addressKey.privateKey, Token: state.addressTokenMessage, Primary: 1, Active: 1 }] }] });
    }
    if (path === "/core/v4/keys") {
      return query.get("Email") === PROTON_FRIEND ? ok({ RecipientType: 1, MIMEType: "text/html", Keys: [{ Flags: 3, PublicKey: friendKey.publicKey }] }) : ok({ RecipientType: 2, MIMEType: null, Keys: [] });
    }
    if (method === "GET" && path === "/mail/v4/messages") {
      const all = state.proton.filter((message) => message.LabelIDs.includes(query.get("LabelID"))).sort((a, b) => b.Time - a.Time);
      const size = Number(query.get("PageSize") ?? 50);
      const start = Number(query.get("Page") ?? 0) * size;
      return ok({ Total: all.length, Messages: all.slice(start, start + size).map(({ Body, ...metadata }) => metadata) });
    }
    if (path === "/mail/v4/messages/count") {
      const inbox = state.proton.filter((message) => message.LabelIDs.includes("0"));
      return ok({ Counts: [{ LabelID: "0", Total: inbox.length, Unread: inbox.filter((message) => message.Unread).length }] });
    }
    const batch = /^\/mail\/v4\/messages\/(read|unread|label|unlabel)$/.exec(path);
    if (method === "PUT" && batch) {
      for (const message of state.proton.filter((entry) => body.IDs.includes(entry.ID))) {
        if (batch[1] === "read") message.Unread = 0;
        else if (batch[1] === "unread") message.Unread = 1;
        else if (batch[1] === "unlabel") message.LabelIDs = message.LabelIDs.filter((label) => label !== body.LabelID);
        // Moving to archive or trash takes the message out of the inbox; a star is just added.
        else message.LabelIDs = body.LabelID === "10" ? [...message.LabelIDs, "10"] : [body.LabelID, ...message.LabelIDs.filter((label) => label === "10")];
      }
      return { status: 200, body: { Code: 1001, Responses: body.IDs.map((ID) => ({ ID, Response: { Code: 1000 } })) } };
    }
    if (method === "POST" && path === "/mail/v4/messages") {
      const draft = { ID: `draft${state.protonDrafts.length + 1}`, ...body };
      state.protonDrafts.push(draft);
      return ok({ Message: { ID: draft.ID } });
    }
    const conversation = /^\/mail\/v4\/conversations\/([^/]+)$/.exec(path);
    if (method === "GET" && conversation) return ok({ Conversation: { ID: conversation[1] }, Messages: state.proton.filter((message) => message.ConversationID === conversation[1]) });
    const one = /^\/mail\/v4\/messages\/([^/]+)$/.exec(path);
    if (method === "GET" && one) {
      const message = state.proton.find((entry) => entry.ID === one[1]);
      return message ? ok({ Message: message }) : protonError(422, 2501, "Message does not exist");
    }
    if (method === "POST" && one) {
      const draft = state.protonDrafts.find((entry) => entry.ID === one[1]);
      if (!draft) return protonError(422, 2501, "Message does not exist");
      state.protonSent.push({ draft, ...body });
      return ok({ Sent: { ID: draft.ID } });
    }
    return protonError(404, 404, `No mock for ${method} ${path}`);
  }

  function gmail(method, path, query, headers, body) {
    if (headers.authorization !== `Bearer ${GMAIL_TOKEN}`) return { status: 401, body: { error: { message: "Invalid Credentials" } } };
    const inbox = () => state.gmail.filter((message) => message.labelIds.includes("INBOX"));
    if (path === "/profile") return { status: 200, body: { emailAddress: GMAIL_EMAIL } };
    if (path === "/labels/INBOX") return { status: 200, body: { id: "INBOX", messagesUnread: inbox().filter((message) => message.labelIds.includes("UNREAD")).length } };
    if (method === "GET" && path === "/messages") {
      // The page token is the offset of the next page.
      const start = Number(query.get("pageToken") ?? 0);
      const end = start + Number(query.get("maxResults") ?? 100);
      const sorted = inbox().sort((a, b) => Number(b.internalDate) - Number(a.internalDate));
      return { status: 200, body: { messages: sorted.slice(start, end).map(({ id, threadId }) => ({ id, threadId })), ...(end < sorted.length ? { nextPageToken: String(end) } : {}) } };
    }
    const thread = /^\/threads\/([^/]+)$/.exec(path);
    if (method === "GET" && thread) return { status: 200, body: { id: thread[1], messages: state.gmail.filter((message) => message.threadId === thread[1]) } };
    if (method === "POST" && path === "/messages/batchModify") {
      for (const message of state.gmail.filter((entry) => body.ids.includes(entry.id))) message.labelIds = message.labelIds.filter((label) => !(body.removeLabelIds ?? []).includes(label));
      return { status: 204 };
    }
    if (method === "POST" && path === "/messages/send") {
      state.gmailSent.push({ raw: Buffer.from(body.raw, "base64url").toString(), threadId: body.threadId });
      return { status: 200, body: { id: "sent1" } };
    }
    const match = /^\/messages\/([^/]+)(\/modify|\/trash)?$/.exec(path);
    const message = match && state.gmail.find((entry) => entry.id === match[1]);
    if (!message) return { status: 404, body: { error: { message: `No mock for ${method} ${path}` } } };
    if (match[2] === "/trash") message.labelIds = ["TRASH"];
    else if (match[2] === "/modify") message.labelIds = [...message.labelIds.filter((label) => !(body.removeLabelIds ?? []).includes(label)), ...(body.addLabelIds ?? [])];
    else if (query.get("format") === "metadata") {
      // Like Gmail: the metadata format has headers, no body and no parts.
      const wanted = query.getAll("metadataHeaders").map((name) => name.toLowerCase());
      return { status: 200, body: { ...message, payload: { mimeType: message.payload.mimeType, headers: message.payload.headers.filter((entry) => wanted.includes(entry.name.toLowerCase())) } } };
    }
    return { status: 200, body: message };
  }

  function outlook(method, path, query, headers, body) {
    if (headers.authorization !== `Bearer ${OUTLOOK_TOKEN}`) return { status: 401, body: { error: { message: "Access token has expired" } } };
    const inbox = () => state.outlook.filter((message) => message.folder === "inbox");
    if (path === "/me") return { status: 200, body: { mail: null, userPrincipalName: OUTLOOK_EMAIL } };
    if (path === "/me/mailFolders/inbox") return { status: 200, body: { unreadItemCount: inbox().filter((message) => !message.isRead).length } };
    if (path === "/me/mailFolders/inbox/messages") {
      const start = Number(query.get("$skip") ?? 0);
      const end = start + Number(query.get("$top") ?? 10);
      const conversation = /^conversationId eq '(.*)'$/.exec(query.get("$filter") ?? "")?.[1]?.replaceAll("''", "'");
      const sorted = inbox()
        .filter((message) => conversation === undefined || message.conversationId === conversation)
        .sort((a, b) => Date.parse(b.receivedDateTime) - Date.parse(a.receivedDateTime));
      return { status: 200, body: { value: sorted.slice(start, end), ...(end < sorted.length ? { "@odata.nextLink": `https://graph.example/next?$skip=${end}` } : {}) } };
    }
    if (method === "POST" && path === "/me/sendMail") {
      state.outlookSent.push(body);
      return { status: 202 };
    }
    const match = /^\/me\/messages\/([^/]+)(\/move|\/reply)?$/.exec(path);
    const message = match && state.outlook.find((entry) => entry.id === decodeURIComponent(match[1]));
    if (!message) return { status: 404, body: { error: { message: `No mock for ${method} ${path}` } } };
    if (match[2] === "/reply") {
      state.outlookSent.push({ replyTo: message.id, ...body });
      return { status: 202 };
    }
    if (match[2] === "/move") message.folder = body.destinationId;
    else if (method === "PATCH") Object.assign(message, body);
    return { status: 200, body: message };
  }

  state.addressTokenMessage = await encryptTo(addressToken, userKey.publicKey);

  /**
   * Answers one request. `headers` has lower-case names; `body` is parsed JSON or undefined.
   * @returns {{ status: number, body?: unknown, location?: string }}
   */
  function handle(method, url, headers, body) {
    const { pathname, searchParams } = new URL(url, "http://mock");
    if (pathname === "/oauth/auth") {
      const fragment = new URLSearchParams({ access_token: GMAIL_TOKEN, token_type: "Bearer", expires_in: "3600", state: searchParams.get("state") ?? "" });
      return { status: 302, location: `${searchParams.get("redirect_uri")}#${fragment}` };
    }
    if (pathname === "/oauth/microsoft") {
      const fragment = new URLSearchParams({ access_token: OUTLOOK_TOKEN, token_type: "Bearer", expires_in: "3600", state: searchParams.get("state") ?? "" });
      return { status: 302, location: `${searchParams.get("redirect_uri")}#${fragment}` };
    }
    if (pathname.startsWith("/graph/")) return outlook(method, pathname.slice("/graph".length), searchParams, headers, body);
    if (pathname.startsWith("/proton/")) return proton(method, pathname.slice("/proton".length), searchParams, headers, body);
    if (pathname.startsWith("/gmail/")) return gmail(method, pathname.slice("/gmail".length), searchParams, headers, body);
    return { status: 404, body: { error: { message: "Not found" } } };
  }

  return { state, handle };
}

/** Serves a mock over HTTP on a free local port. */
export function startMockServer(mock) {
  const server = createServer((request, response) => {
    const chunks = [];
    request.on("data", (chunk) => chunks.push(chunk));
    request.on("end", () => {
      const text = Buffer.concat(chunks).toString();
      const reply = mock.handle(request.method, request.url, request.headers, text ? JSON.parse(text) : undefined);
      if (reply.location) response.writeHead(reply.status, { Location: reply.location }).end();
      else response.writeHead(reply.status, { "Content-Type": "application/json" }).end(JSON.stringify(reply.body));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ port: server.address().port, close: () => server.close() })));
}
