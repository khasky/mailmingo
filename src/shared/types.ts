// SPDX-License-Identifier: GPL-3.0-or-later

export type ProviderId = "gmail" | "outlook" | "proton";

export interface Account {
  id: string;
  provider: ProviderId;
  email: string;
  /** A colour the user chose, as #rrggbb; without it the account gets one by its position. */
  color?: string;
  /** Set when the stored session no longer works and the user has to sign in again. */
  needsLogin?: boolean;
}

export interface Address {
  name: string;
  email: string;
}

export interface MessageSummary {
  accountId: string;
  id: string;
  threadId?: string;
  from: Address;
  to: Address[];
  subject: string;
  snippet: string;
  /** Milliseconds since the epoch. */
  date: number;
  unread: boolean;
  starred: boolean;
  attachments: number;
  /** Address of the message in the provider's web app, when the provider tells it. */
  webUrl?: string;
}

/** Where a message stands in its conversation. */
export type ThreadPosition = Required<Pick<MessageSummary, "id" | "threadId" | "date">>;

export interface MessageFull extends MessageSummary {
  cc: Address[];
  replyTo: Address[];
  html?: string;
  text?: string;
  /** RFC 5322 Message-ID and References, used to thread a reply. */
  messageId?: string;
  references?: string;
}

export interface OutgoingMessage {
  to: Address[];
  cc: Address[];
  subject: string;
  text: string;
  /** The message being answered, when this is a reply. */
  inReplyTo?: { id: string; threadId?: string; messageId?: string; references?: string };
}

export type MessageAction = "read" | "unread" | "star" | "unstar" | "archive" | "trash";

export type Theme = "system" | "light" | "dark";

export interface Settings {
  /** The user's own OAuth client IDs; empty means the built-in ones. */
  googleClientId: string;
  microsoftClientId: string;
  notifications: boolean;
  theme: Theme;
}

/** One page of an inbox; `next` asks the provider for the page after it and is absent on the last one. */
export interface InboxPage {
  messages: MessageSummary[];
  next?: string;
}

export interface InboxState {
  accounts: Account[];
  messages: MessageSummary[];
  /** Unread count of each account's inbox, by account id. */
  unread: Record<string, number>;
  /** Last refresh error of each account, by account id. */
  errors: Record<string, string>;
  /** Where to continue loading each account's inbox, by account id; no entry when all of it is loaded. */
  next: Record<string, string>;
  /** Accounts whose inbox was loaded to its last page with "Load more", by account id. */
  ended: Record<string, true>;
}

export interface AppState extends InboxState {
  settings: Settings;
  /** The redirect URL to register for an OAuth client; empty where the browser has no web auth flow. */
  redirectUrl: string;
}

export interface ProtonLogin {
  username: string;
  password: string;
  totp?: string;
  /** Keep the session on disk so it survives a browser restart. */
  remember: boolean;
}

/** Requests the UI sends to the background, with their payload and result. */
export interface Rpc {
  state: { in: undefined; out: AppState };
  refresh: { in: undefined; out: InboxState };
  /** Loads the next page of one account, or in the merged inbox of the account that holds it back. */
  more: { in: { accountId?: string }; out: null };
  "gmail.add": { in: undefined; out: Account };
  "outlook.add": { in: undefined; out: Account };
  /** `verifyUrl` instead of an account: Proton wants a CAPTCHA solved there first, then the same call repeated. */
  "proton.add": { in: ProtonLogin; out: { account: Account } | { verifyUrl: string } };
  "account.remove": { in: { id: string }; out: null };
  "account.color": { in: { id: string; color: string }; out: null };
  "message.get": { in: { accountId: string; id: string }; out: MessageFull };
  "message.act": { in: { accountId: string; id: string; action: MessageAction }; out: null };
  "message.send": { in: { accountId: string; message: OutgoingMessage }; out: null };
  "settings.set": { in: Partial<Settings>; out: Settings };
}
