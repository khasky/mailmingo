// SPDX-License-Identifier: GPL-3.0-or-later

// Outlook.com, Hotmail and Microsoft 365 mailboxes through Microsoft Graph.
import { GRAPH_API, INBOX_PAGE_SIZE } from "../shared/config";
import { AuthRequiredError, fetchFrom, replyError } from "../shared/errors";
import type { Address, InboxPage, MessageAction, MessageFull, MessageSummary, OutgoingMessage, ThreadPosition } from "../shared/types";

export type OutlookApi = <T = any>(path: string, method?: string, body?: unknown) => Promise<T>;

export function createOutlookApi(getToken: () => Promise<string>): OutlookApi {
  return async (path, method = "GET", body) => {
    const init: RequestInit = {
      method,
      headers: {
        Authorization: `Bearer ${await getToken()}`,
        // Without this a message gets a new id when it is moved to another folder.
        Prefer: 'IdType="ImmutableId"',
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
    };
    if (body !== undefined) init.body = JSON.stringify(body);
    const response = await fetchFrom("Outlook", GRAPH_API + path, init);
    if (response.status === 401) throw new AuthRequiredError();
    // Sending and moving answer with an empty body.
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(replyError("Outlook", response.status, data?.error?.message));
    return data;
  };
}

interface Recipient {
  emailAddress?: { name?: string; address?: string };
}

interface ApiMessage {
  id: string;
  conversationId?: string;
  subject?: string;
  bodyPreview?: string;
  from?: Recipient;
  toRecipients?: Recipient[];
  ccRecipients?: Recipient[];
  replyTo?: Recipient[];
  receivedDateTime: string;
  isRead?: boolean;
  flag?: { flagStatus?: string };
  hasAttachments?: boolean;
  webLink?: string;
  internetMessageId?: string;
  body?: { contentType?: string; content?: string };
}

const SUMMARY_FIELDS = "id,conversationId,subject,bodyPreview,from,toRecipients,receivedDateTime,isRead,flag,hasAttachments,webLink";

const toAddress = (recipient: Recipient | undefined): Address => ({ name: recipient?.emailAddress?.name ?? "", email: recipient?.emailAddress?.address ?? "" });
const toRecipient = (address: Address): Recipient => ({ emailAddress: { address: address.email, ...(address.name ? { name: address.name } : {}) } });
const messagePath = (id: string) => `/me/messages/${encodeURIComponent(id)}`;

function toSummary(accountId: string, message: ApiMessage): MessageSummary {
  return {
    accountId,
    id: message.id,
    ...(message.conversationId ? { threadId: message.conversationId } : {}),
    from: toAddress(message.from),
    to: (message.toRecipients ?? []).map(toAddress),
    subject: message.subject ?? "",
    snippet: message.bodyPreview ?? "",
    date: Date.parse(message.receivedDateTime),
    unread: !message.isRead,
    starred: message.flag?.flagStatus === "flagged",
    // Graph tells only whether there are attachments, not how many.
    attachments: message.hasAttachments ? 1 : 0,
    ...(message.webLink ? { webUrl: message.webLink } : {}),
  };
}

export async function getProfile(api: OutlookApi): Promise<{ email: string }> {
  // Personal accounts have no `mail` value; their sign-in name is the address.
  const profile = await api<{ mail?: string | null; userPrincipalName: string }>("/me?$select=mail,userPrincipalName");
  return { email: profile.mail || profile.userPrincipalName };
}

export async function listInbox(api: OutlookApi, accountId: string, cursor?: string): Promise<InboxPage> {
  // The cursor is the number of messages to skip.
  const skip = Number(cursor ?? 0);
  const page = await api<{ value: ApiMessage[]; "@odata.nextLink"?: string }>(`/me/mailFolders/inbox/messages?$top=${INBOX_PAGE_SIZE}&$skip=${skip}&$orderby=receivedDateTime%20desc&$select=${SUMMARY_FIELDS}`);
  return { messages: page.value.map((message) => toSummary(accountId, message)), ...(page["@odata.nextLink"] ? { next: String(skip + page.value.length) } : {}) };
}

export async function unreadCount(api: OutlookApi): Promise<number> {
  return (await api("/me/mailFolders/inbox?$select=unreadItemCount")).unreadItemCount ?? 0;
}

export async function getMessage(api: OutlookApi, accountId: string, id: string): Promise<MessageFull> {
  const message = await api<ApiMessage>(`${messagePath(id)}?$select=${SUMMARY_FIELDS},ccRecipients,replyTo,internetMessageId,body`);
  const content = message.body?.content ?? "";
  return {
    ...toSummary(accountId, message),
    cc: (message.ccRecipients ?? []).map(toAddress),
    replyTo: (message.replyTo ?? []).map(toAddress),
    ...(message.body?.contentType?.toLowerCase() === "html" ? { html: content } : { text: content }),
    ...(message.internetMessageId ? { messageId: message.internetMessageId } : {}),
  };
}

const CHANGES: Record<Exclude<MessageAction, "archive" | "trash">, object> = {
  read: { isRead: true },
  unread: { isRead: false },
  star: { flag: { flagStatus: "flagged" } },
  unstar: { flag: { flagStatus: "notFlagged" } },
};

export async function act(api: OutlookApi, id: string, action: MessageAction): Promise<void> {
  if (action === "archive" || action === "trash") await api(`${messagePath(id)}/move`, "POST", { destinationId: action === "archive" ? "archive" : "deleteditems" });
  else await api(messagePath(id), "PATCH", CHANGES[action]);
}

/** Graph accepts four requests at a time per mailbox. */
const PARALLEL_REQUESTS = 4;

/** Marks the unread messages before this one in its conversation as read and returns their ids. Newer ones stay unread. */
export async function readEarlier(api: OutlookApi, { id, threadId, date }: ThreadPosition): Promise<string[]> {
  const filter = encodeURIComponent(`conversationId eq '${threadId.replaceAll("'", "''")}'`);
  const { value } = await api<{ value: ApiMessage[] }>(`/me/mailFolders/inbox/messages?$filter=${filter}&$select=id,receivedDateTime,isRead&$top=100`);
  const ids = value.filter((message) => message.id !== id && !message.isRead && Date.parse(message.receivedDateTime) <= date).map((message) => message.id);
  for (let i = 0; i < ids.length; i += PARALLEL_REQUESTS) await Promise.all(ids.slice(i, i + PARALLEL_REQUESTS).map((earlier) => act(api, earlier, "read")));
  return ids;
}

export async function send(api: OutlookApi, message: OutgoingMessage): Promise<void> {
  const content = { toRecipients: message.to.map(toRecipient), ccRecipients: message.cc.map(toRecipient), body: { contentType: "Text", content: message.text } };
  // Replying through the original keeps the conversation and its headers; the subject stays the original's.
  if (message.inReplyTo) await api(`${messagePath(message.inReplyTo.id)}/reply`, "POST", { message: content });
  else await api("/me/sendMail", "POST", { message: { subject: message.subject, ...content } });
}
