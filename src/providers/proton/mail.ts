// SPDX-License-Identifier: GPL-3.0-or-later

import * as openpgp from "openpgp";
import { INBOX_PAGE_SIZE } from "../../shared/config";
// Proton Mail on top of the private API: sign-in, key unlocking, reading and
// sending. Mail bodies are end-to-end encrypted, so all OpenPGP work happens here.
import { t } from "../../shared/i18n";
import { base64ToBytes, bytesToBase64, makeSnippet } from "../../shared/mime";
import type { Address, InboxPage, MessageAction, MessageFull, MessageSummary, OutgoingMessage, ProtonLogin, ThreadPosition } from "../../shared/types";
import { anonymousApi, createProtonApi, HUMAN_VERIFICATION, type ProtonApi, ProtonError, type ProtonSession } from "./client";
import { computeKeyPassword, srpProofs } from "./srp";

const LABEL = { inbox: "0", trash: "3", spam: "4", archive: "6", starred: "10" };
const PACKAGE = { internal: 1, cleartext: 4 };
const RECIPIENT_INTERNAL = 1;
const TWO_PASSWORD_MODE = 2;
const TOTP = 1;

export interface ProtonKeyData {
  privateKey: string;
  /** Address keys are locked with this token, itself encrypted to the user key. */
  token?: string;
}

export interface ProtonAddressData {
  id: string;
  email: string;
  name: string;
  keys: ProtonKeyData[];
}

/** Everything kept for a signed-in account. `keyPassword` unlocks the private keys. */
export interface ProtonSecret extends ProtonSession {
  keyPassword: string;
  userKeys: string[];
  addresses: ProtonAddressData[];
}

interface ApiKey {
  ID: string;
  PrivateKey: string;
  Token?: string | null;
  Primary: number;
  Active: number;
}

interface ApiAddress {
  ID: string;
  Email: string;
  DisplayName: string;
  Status: number;
  Receive: number;
  Order: number;
  Keys: ApiKey[];
}

interface ApiRecipient {
  Address: string;
  Name: string;
}

interface ApiMessage {
  ID: string;
  ConversationID: string;
  Subject: string;
  Unread: number;
  Sender: ApiRecipient;
  ToList: ApiRecipient[];
  CCList?: ApiRecipient[];
  ReplyTos?: ApiRecipient[];
  Time: number;
  NumAttachments: number;
  LabelIDs: string[];
  Body?: string;
  MIMEType?: string;
  ExternalID?: string;
}

const toAddress = (recipient: ApiRecipient): Address => ({ name: recipient.Name ?? "", email: recipient.Address });
const toRecipient = (address: Address): ApiRecipient => ({ Name: address.name, Address: address.email });

/** A CAPTCHA token Proton issued; it becomes valid once the user solves the CAPTCHA on Proton's page. */
export interface HumanVerification {
  token: string;
  methods: string[];
}

/** Proton refused the sign-in until a CAPTCHA is solved at `url`. */
export class HumanVerificationError extends Error {
  readonly url: string;

  constructor(readonly verification: HumanVerification) {
    super("Proton wants a CAPTCHA solved before this sign-in.");
    this.name = "HumanVerificationError";
    this.url = `https://verify.proton.me/?methods=${encodeURIComponent(verification.methods.join(","))}&token=${encodeURIComponent(verification.token)}`;
  }
}

/**
 * Signs in with SRP and collects the keys needed to read mail. Pass the
 * `verification` of an earlier HumanVerificationError once its CAPTCHA is solved.
 */
export async function login({ username, password, totp }: Omit<ProtonLogin, "remember">, verification?: HumanVerification): Promise<{ secret: ProtonSecret; email: string }> {
  const info = await anonymousApi("POST", "/core/v4/auth/info", { Username: username });
  const proofs = await srpProofs(password, info).catch((cause: unknown) => {
    throw new Error(t("errorProtonServer"), { cause });
  });
  const auth = await anonymousApi(
    "POST",
    "/core/v4/auth",
    { Username: username, ClientEphemeral: proofs.clientEphemeral, ClientProof: proofs.clientProof, SRPSession: info.SRPSession },
    verification && { "x-pm-human-verification-token": verification.token, "x-pm-human-verification-token-type": verification.methods.join(",") },
  ).catch((error: unknown) => {
    const details = error instanceof ProtonError && error.code === HUMAN_VERIFICATION ? error.details : undefined;
    if (typeof details?.HumanVerificationToken !== "string") throw error;
    const methods = Array.isArray(details.HumanVerificationMethods) ? details.HumanVerificationMethods.map(String) : ["captcha"];
    throw new HumanVerificationError({ token: details.HumanVerificationToken, methods });
  });
  if (auth.ServerProof !== proofs.expectedServerProof) throw new Error(t("errorProtonServer"));

  const session: ProtonSession = { uid: auth.UID, accessToken: auth.AccessToken, refreshToken: auth.RefreshToken };
  const api = createProtonApi(session, async () => {});
  try {
    const twoFactor: number = auth["2FA"]?.Enabled ?? 0;
    if (twoFactor) {
      if (!(twoFactor & TOTP)) throw new Error(t("errorProtonSecurityKey"));
      if (!totp) throw new Error(t("errorProtonTotpNeeded"));
      await api("POST", "/core/v4/auth/2fa", { TwoFactorCode: totp });
    }
    if (auth.PasswordMode === TWO_PASSWORD_MODE) throw new Error(t("errorProtonTwoPasswords"));

    const [{ User }, { KeySalts }, { Addresses }] = await Promise.all([api("GET", "/core/v4/users"), api("GET", "/core/v4/keys/salts"), api("GET", "/core/v4/addresses")]);
    const userKeys = (User.Keys as ApiKey[]).filter((key) => key.Active === 1);
    const primary = userKeys.find((key) => key.Primary === 1) ?? userKeys[0];
    const salt = (KeySalts as { ID: string; KeySalt: string | null }[]).find((entry) => entry.ID === primary?.ID)?.KeySalt;
    if (!primary || !salt) throw new Error(t("errorProtonNoKey"));
    const keyPassword = await computeKeyPassword(password, base64ToBytes(salt));

    const addresses = (Addresses as ApiAddress[])
      .filter((address) => address.Status === 1 && address.Receive === 1 && address.Keys.length > 0)
      .sort((a, b) => a.Order - b.Order)
      .map((address) => ({
        id: address.ID,
        email: address.Email,
        name: address.DisplayName ?? "",
        keys: address.Keys.filter((key) => key.Active === 1).map((key) => (key.Token ? { privateKey: key.PrivateKey, token: key.Token } : { privateKey: key.PrivateKey })),
      }));
    const first = addresses[0];
    if (!first) throw new Error(t("errorProtonNoAddress"));

    const secret: ProtonSecret = { ...session, keyPassword, userKeys: userKeys.map((key) => key.PrivateKey), addresses };
    await unlock(secret);
    return { secret, email: first.email };
  } catch (error) {
    await api("DELETE", "/core/v4/auth").catch(() => {});
    throw error;
  }
}

export async function logout(api: ProtonApi): Promise<void> {
  await api("DELETE", "/core/v4/auth");
}

interface Unlocked {
  addresses: { id: string; email: string; name: string; keys: openpgp.PrivateKey[] }[];
  all: openpgp.PrivateKey[];
}

const unlocked = new Map<string, Promise<Unlocked>>();

async function unlockKey(armoredKey: string, passphrase: string): Promise<openpgp.PrivateKey> {
  return openpgp.decryptKey({ privateKey: await openpgp.readPrivateKey({ armoredKey }), passphrase });
}

async function unlockAll(secret: ProtonSecret): Promise<Unlocked> {
  const userKeys: openpgp.PrivateKey[] = [];
  for (const armored of secret.userKeys) {
    // An old key may be locked with a previous password: the rest still work.
    await unlockKey(armored, secret.keyPassword).then(
      (key) => userKeys.push(key),
      () => {},
    );
  }
  if (!userKeys.length) throw new Error(t("errorProtonWrongPassword"));

  const addresses: Unlocked["addresses"] = [];
  for (const address of secret.addresses) {
    const keys: openpgp.PrivateKey[] = [];
    for (const key of address.keys) {
      try {
        const passphrase = key.token ? ((await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: key.token }), decryptionKeys: userKeys })).data as string) : secret.keyPassword;
        keys.push(await unlockKey(key.privateKey, passphrase));
      } catch {
        // Same as above: skip a key that does not open.
      }
    }
    if (keys.length) addresses.push({ id: address.id, email: address.email, name: address.name, keys });
  }
  if (!addresses.length) throw new Error(t("errorProtonNoKey"));
  return { addresses, all: addresses.flatMap((address) => address.keys) };
}

/** Unlocks the account's private keys, once per background lifetime. */
export function unlock(secret: ProtonSecret): Promise<Unlocked> {
  let pending = unlocked.get(secret.uid);
  if (!pending) {
    pending = unlockAll(secret);
    unlocked.set(secret.uid, pending);
    pending.catch(() => unlocked.delete(secret.uid));
  }
  return pending;
}

function toSummary(accountId: string, message: ApiMessage): MessageSummary {
  return {
    accountId,
    id: message.ID,
    threadId: message.ConversationID,
    from: toAddress(message.Sender),
    to: message.ToList.map(toAddress),
    subject: message.Subject,
    // The list carries no body: a preview would mean decrypting every message.
    snippet: "",
    date: message.Time * 1000,
    unread: message.Unread === 1,
    starred: message.LabelIDs.includes(LABEL.starred),
    attachments: message.NumAttachments,
  };
}

export async function listInbox(api: ProtonApi, accountId: string, cursor?: string): Promise<InboxPage> {
  // The cursor is the page number.
  const page = Number(cursor ?? 0);
  const { Messages, Total } = await api("GET", `/mail/v4/messages?LabelID=${LABEL.inbox}&Page=${page}&PageSize=${INBOX_PAGE_SIZE}&Sort=Time&Desc=1`);
  return { messages: (Messages as ApiMessage[]).map((message) => toSummary(accountId, message)), ...((page + 1) * INBOX_PAGE_SIZE < Total ? { next: String(page + 1) } : {}) };
}

export async function unreadCount(api: ProtonApi): Promise<number> {
  const { Counts } = await api("GET", "/mail/v4/messages/count");
  return (Counts as { LabelID: string; Unread: number }[]).find((count) => count.LabelID === LABEL.inbox)?.Unread ?? 0;
}

export async function getMessage(api: ProtonApi, secret: ProtonSecret, accountId: string, id: string): Promise<MessageFull> {
  const [{ Message }, keys] = await Promise.all([api("GET", `/mail/v4/messages/${id}`), unlock(secret)]);
  const message = Message as ApiMessage;
  const { data } = await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: message.Body ?? "" }), decryptionKeys: keys.all });
  const body = data as string;
  const isHtml = message.MIMEType === "text/html";
  return {
    ...toSummary(accountId, message),
    snippet: makeSnippet(body, isHtml),
    cc: (message.CCList ?? []).map(toAddress),
    replyTo: (message.ReplyTos ?? []).map(toAddress),
    ...(isHtml ? { html: body } : { text: body }),
  };
}

export async function act(api: ProtonApi, id: string, action: MessageAction): Promise<void> {
  const IDs = [id];
  switch (action) {
    case "read":
    case "unread":
      await api("PUT", `/mail/v4/messages/${action}`, { IDs });
      break;
    case "star":
      await api("PUT", "/mail/v4/messages/label", { LabelID: LABEL.starred, IDs });
      break;
    case "unstar":
      await api("PUT", "/mail/v4/messages/unlabel", { LabelID: LABEL.starred, IDs });
      break;
    case "archive":
      await api("PUT", "/mail/v4/messages/label", { LabelID: LABEL.archive, IDs });
      break;
    case "trash":
      await api("PUT", "/mail/v4/messages/label", { LabelID: LABEL.trash, IDs });
      break;
  }
}

/** Marks the unread messages before this one in its conversation as read and returns their ids. Newer ones stay unread. */
export async function readEarlier(api: ProtonApi, { id, threadId, date }: ThreadPosition): Promise<string[]> {
  const { Messages } = await api("GET", `/mail/v4/conversations/${threadId}`);
  const IDs = (Messages as ApiMessage[]).filter((message) => message.ID !== id && message.Unread === 1 && message.Time * 1000 <= date && !message.LabelIDs.includes(LABEL.trash) && !message.LabelIDs.includes(LABEL.spam)).map((message) => message.ID);
  if (IDs.length) await api("PUT", "/mail/v4/messages/read", { IDs });
  return IDs;
}

/** A recipient and, for a Proton address, the key its copy is encrypted to. */
export interface PackageRecipient {
  email: string;
  publicKey?: openpgp.PublicKey;
}

/**
 * Builds the "package" Proton's send call takes: the body encrypted once with a
 * random session key, plus that key locked for each Proton recipient or handed
 * to the server for recipients elsewhere, who get ordinary mail.
 */
export async function buildSendPackage(text: string, signingKey: openpgp.PrivateKey, recipients: PackageRecipient[]) {
  const sessionKey = { data: crypto.getRandomValues(new Uint8Array(32)), algorithm: "aes256" as const };
  const body = await openpgp.encrypt({ message: await openpgp.createMessage({ text }), sessionKey, signingKeys: signingKey, format: "binary" });

  const Addresses: Record<string, { Type: number; Signature: number; BodyKeyPacket?: string }> = {};
  let Type = 0;
  for (const recipient of recipients) {
    if (recipient.publicKey) {
      const packet = await openpgp.encryptSessionKey({ ...sessionKey, encryptionKeys: recipient.publicKey, format: "binary" });
      Addresses[recipient.email] = { Type: PACKAGE.internal, Signature: 1, BodyKeyPacket: bytesToBase64(packet as Uint8Array) };
      Type |= PACKAGE.internal;
    } else {
      Addresses[recipient.email] = { Type: PACKAGE.cleartext, Signature: 1 };
      Type |= PACKAGE.cleartext;
    }
  }
  return {
    Addresses,
    Type,
    MIMEType: "text/plain",
    Body: bytesToBase64(body as Uint8Array),
    ...(Type & PACKAGE.cleartext ? { BodyKey: { Key: bytesToBase64(sessionKey.data), Algorithm: sessionKey.algorithm }, AttachmentKeys: {} } : {}),
  };
}

export async function send(api: ProtonApi, secret: ProtonSecret, message: OutgoingMessage): Promise<void> {
  const keys = await unlock(secret);
  const sender = keys.addresses[0];
  const senderKey = sender?.keys[0];
  if (!sender || !senderKey) throw new Error(t("errorProtonNoAddress"));

  // 1. Save a draft, encrypted to ourselves.
  const draftBody = await openpgp.encrypt({ message: await openpgp.createMessage({ text: message.text }), encryptionKeys: senderKey.toPublic(), signingKeys: senderKey });
  const { Message: draft } = await api("POST", "/mail/v4/messages", {
    Message: {
      Subject: message.subject,
      Sender: { Address: sender.email, Name: sender.name },
      AddressID: sender.id,
      ToList: message.to.map(toRecipient),
      CCList: message.cc.map(toRecipient),
      BCCList: [],
      Body: draftBody,
      MIMEType: "text/plain",
      Unread: 0,
    },
    ...(message.inReplyTo ? { ParentID: message.inReplyTo.id, Action: 0 } : {}),
  });

  // 2. Find out which recipients are on Proton and get their keys.
  const recipients: PackageRecipient[] = [];
  for (const { email } of [...message.to, ...message.cc]) {
    const reply = await api("GET", `/core/v4/keys?Email=${encodeURIComponent(email)}`);
    const armoredKey: string | undefined = reply.RecipientType === RECIPIENT_INTERNAL ? reply.Keys?.[0]?.PublicKey : undefined;
    recipients.push(armoredKey ? { email, publicKey: await openpgp.readKey({ armoredKey }) } : { email });
  }

  // 3. Send the draft.
  await api("POST", `/mail/v4/messages/${draft.ID}`, { Packages: [await buildSendPackage(message.text, senderKey, recipients)] });
}
