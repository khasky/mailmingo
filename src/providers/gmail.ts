// SPDX-License-Identifier: GPL-3.0-or-later

// Gmail through its official REST API.
import { GMAIL_API, INBOX_PAGE_SIZE } from "../shared/config";
import { AuthRequiredError, fetchFrom, replyError } from "../shared/errors";
import { base64ToBytes, buildRfc822, decodeEntities, decodeMimeWords, decodeText, parseAddressList, toBase64Url, utf8 } from "../shared/mime";
import type { Address, InboxPage, MessageAction, MessageFull, MessageSummary, OutgoingMessage, ThreadPosition } from "../shared/types";

export type GmailApi = <T = any>(path: string, method?: string, body?: unknown) => Promise<T>;

export function createGmailApi(getToken: () => Promise<string>): GmailApi {
  return async (path, method = "GET", body) => {
    const init: RequestInit = { method, headers: { Authorization: `Bearer ${await getToken()}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) } };
    if (body !== undefined) init.body = JSON.stringify(body);
    const response = await fetchFrom("Gmail", GMAIL_API + path, init);
    if (response.status === 401) throw new AuthRequiredError();
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(replyError("Gmail", response.status, data?.error?.message));
    return data;
  };
}

interface Header {
  name: string;
  value: string;
}

interface Part {
  mimeType?: string;
  filename?: string;
  headers?: Header[];
  body?: { data?: string };
  parts?: Part[];
}

interface ApiMessage {
  id: string;
  threadId: string;
  labelIds?: string[];
  snippet?: string;
  internalDate: string;
  payload?: Part;
}

function header(part: Part | undefined, name: string): string | undefined {
  return part?.headers?.find((entry) => entry.name.toLowerCase() === name)?.value;
}

function toSummary(accountId: string, message: ApiMessage): MessageSummary {
  const labels = message.labelIds ?? [];
  const from: Address = parseAddressList(header(message.payload, "from"))[0] ?? { name: "", email: "" };
  return {
    accountId,
    id: message.id,
    threadId: message.threadId,
    from,
    to: parseAddressList(header(message.payload, "to")),
    subject: decodeMimeWords(header(message.payload, "subject") ?? ""),
    snippet: decodeEntities(message.snippet ?? ""),
    date: Number(message.internalDate),
    unread: labels.includes("UNREAD"),
    starred: labels.includes("STARRED"),
    attachments: countAttachments(message.payload),
  };
}

function countAttachments(part: Part | undefined): number {
  if (!part) return 0;
  return (part.filename ? 1 : 0) + (part.parts ?? []).reduce((sum, child) => sum + countAttachments(child), 0);
}

/** Finds the first body part of the given type that is not an attachment. */
function findBody(part: Part | undefined, mimeType: string): string | undefined {
  if (!part) return undefined;
  if (part.mimeType === mimeType && !part.filename && part.body?.data) {
    const charset = /charset="?([^";]+)"?/i.exec(header(part, "content-type") ?? "")?.[1];
    return decodeText(base64ToBytes(part.body.data), charset);
  }
  for (const child of part.parts ?? []) {
    const found = findBody(child, mimeType);
    if (found !== undefined) return found;
  }
  return undefined;
}

export function parseFullMessage(accountId: string, message: ApiMessage): MessageFull {
  const html = findBody(message.payload, "text/html");
  const text = html === undefined ? findBody(message.payload, "text/plain") : undefined;
  const messageId = header(message.payload, "message-id");
  const references = header(message.payload, "references");
  return {
    ...toSummary(accountId, message),
    cc: parseAddressList(header(message.payload, "cc")),
    replyTo: parseAddressList(header(message.payload, "reply-to")),
    ...(html !== undefined ? { html } : { text: text ?? "" }),
    ...(messageId ? { messageId } : {}),
    ...(references ? { references } : {}),
  };
}

export async function getProfile(api: GmailApi): Promise<{ email: string }> {
  return { email: (await api("/profile")).emailAddress };
}

export async function listInbox(api: GmailApi, accountId: string, cursor?: string): Promise<InboxPage> {
  const { messages = [], nextPageToken } = await api<{ messages?: { id: string }[]; nextPageToken?: string }>(`/messages?labelIds=INBOX&maxResults=${INBOX_PAGE_SIZE}${cursor ? `&pageToken=${encodeURIComponent(cursor)}` : ""}`);
  const fields = "format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject";
  const details = await Promise.all(messages.map(({ id }) => api<ApiMessage>(`/messages/${id}?${fields}`)));
  return { messages: details.map((message) => toSummary(accountId, message)), ...(nextPageToken ? { next: nextPageToken } : {}) };
}

export async function unreadCount(api: GmailApi): Promise<number> {
  return (await api("/labels/INBOX")).messagesUnread ?? 0;
}

export async function getMessage(api: GmailApi, accountId: string, id: string): Promise<MessageFull> {
  return parseFullMessage(accountId, await api<ApiMessage>(`/messages/${id}?format=full`));
}

const LABEL_CHANGES: Record<Exclude<MessageAction, "trash">, { addLabelIds?: string[]; removeLabelIds?: string[] }> = {
  read: { removeLabelIds: ["UNREAD"] },
  unread: { addLabelIds: ["UNREAD"] },
  star: { addLabelIds: ["STARRED"] },
  unstar: { removeLabelIds: ["STARRED"] },
  archive: { removeLabelIds: ["INBOX"] },
};

export async function act(api: GmailApi, id: string, action: MessageAction): Promise<void> {
  if (action === "trash") await api(`/messages/${id}/trash`, "POST");
  else await api(`/messages/${id}/modify`, "POST", LABEL_CHANGES[action]);
}

/** Marks the unread messages before this one in its conversation as read and returns their ids. Newer ones stay unread. */
export async function readEarlier(api: GmailApi, { id, threadId, date }: ThreadPosition): Promise<string[]> {
  const { messages = [] } = await api<{ messages?: ApiMessage[] }>(`/threads/${threadId}?format=metadata&metadataHeaders=Subject`);
  const ids = messages.filter(({ labelIds = [], ...message }) => message.id !== id && Number(message.internalDate) <= date && labelIds.includes("UNREAD") && !labelIds.includes("TRASH") && !labelIds.includes("SPAM")).map((message) => message.id);
  if (ids.length) await api("/messages/batchModify", "POST", { ids, ...LABEL_CHANGES.read });
  return ids;
}

export async function send(api: GmailApi, from: string, message: OutgoingMessage): Promise<void> {
  const raw = buildRfc822({
    from: { name: "", email: from },
    to: message.to,
    cc: message.cc,
    subject: message.subject,
    text: message.text,
    inReplyTo: message.inReplyTo?.messageId,
    references: message.inReplyTo?.references,
  });
  await api("/messages/send", "POST", { raw: toBase64Url(utf8(raw)), ...(message.inReplyTo?.threadId ? { threadId: message.inReplyTo.threadId } : {}) });
}
