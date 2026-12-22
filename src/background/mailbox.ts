// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import * as gmail from "../providers/gmail";
import * as outlook from "../providers/outlook";
import { createProtonApi, type ProtonApi } from "../providers/proton/client";
import * as proton from "../providers/proton/mail";
import { DEFAULT_GOOGLE_CLIENT_ID, DEFAULT_MICROSOFT_CLIENT_ID } from "../shared/config";
import { AuthRequiredError } from "../shared/errors";
// Everything the UI can ask for. All provider traffic goes through here, so
// tokens are renewed in one place and the popup can close mid-request.
import { t } from "../shared/i18n";
import { horizon, mergedCount } from "../shared/inbox";
import type { Handlers } from "../shared/rpc";
import type { Account, InboxPage, InboxState, MessageAction, MessageSummary, ThreadPosition } from "../shared/types";
import { authorize, type OAuthProvider, type OAuthSecret, redirectUrl } from "./oauth";
import * as store from "./store";

const SEEN_LIMIT = 300;
const MAX_PAGES_PER_CLICK = 5;

async function clientId(provider: OAuthProvider): Promise<string> {
  const settings = await store.getSettings();
  return provider === "google" ? settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID : settings.microsoftClientId || DEFAULT_MICROSOFT_CLIENT_ID;
}

/** The account's access token, renewed without a prompt when it is about to expire. */
function oauthToken(account: Account, provider: OAuthProvider): () => Promise<string> {
  return async () => {
    const secret = await store.getSecret<OAuthSecret>(account.id);
    if (secret && secret.expiresAt - 60_000 > Date.now()) return secret.accessToken;
    try {
      const renewed = await authorize(provider, await clientId(provider), { interactive: false, loginHint: account.email });
      await store.setSecret(account.id, renewed, true);
      return renewed.accessToken;
    } catch {
      throw new AuthRequiredError();
    }
  };
}

const gmailApi = (account: Account) => gmail.createGmailApi(oauthToken(account, "google"));
const outlookApi = (account: Account) => outlook.createOutlookApi(oauthToken(account, "microsoft"));

// One object per account, shared by concurrent calls: renewing the tokens
// updates it in place, and Proton's refresh token works only once.
const protonSecrets = new Map<string, proton.ProtonSecret>();

async function protonSession(account: Account): Promise<{ api: ProtonApi; secret: proton.ProtonSecret }> {
  let secret = protonSecrets.get(account.id);
  if (!secret) {
    secret = await store.getSecret<proton.ProtonSecret>(account.id);
    if (!secret) throw new AuthRequiredError();
    protonSecrets.set(account.id, secret);
  }
  const current = secret;
  return { secret, api: createProtonApi(secret, () => store.setSecret(account.id, current)) };
}

async function fetchPage(account: Account, cursor?: string): Promise<InboxPage> {
  if (account.provider === "gmail") return gmail.listInbox(gmailApi(account), account.id, cursor);
  if (account.provider === "outlook") return outlook.listInbox(outlookApi(account), account.id, cursor);
  return proton.listInbox((await protonSession(account)).api, account.id, cursor);
}

async function fetchUnread(account: Account): Promise<number> {
  if (account.provider === "gmail") return gmail.unreadCount(gmailApi(account));
  if (account.provider === "outlook") return outlook.unreadCount(outlookApi(account));
  return proton.unreadCount((await protonSession(account)).api);
}

async function findAccount(id: string): Promise<Account> {
  const account = (await store.getAccounts()).find((entry) => entry.id === id);
  if (!account) throw new Error(t("errorAccountRemoved"));
  return account;
}

async function setNeedsLogin(id: string, needsLogin: boolean): Promise<void> {
  const accounts = await store.getAccounts();
  const account = accounts.find((entry) => entry.id === id);
  if (!account || Boolean(account.needsLogin) === needsLogin) return;
  if (needsLogin) account.needsLogin = true;
  else delete account.needsLogin;
  await store.setAccounts(accounts);
}

async function updateBadge(unread: Record<string, number>): Promise<void> {
  // Manifest V2 (Firefox, Safari) calls the toolbar button `browserAction`.
  const action = browser.action ?? browser.browserAction;
  const total = Object.values(unread).reduce((sum, count) => sum + count, 0);
  await action.setBadgeText({ text: total ? String(total > 999 ? "999+" : total) : "" });
  await action.setBadgeBackgroundColor({ color: "#4f46e5" });
}

async function announce(account: Account, messages: MessageSummary[]): Promise<void> {
  const seen = await store.getSeen(account.id);
  const fresh = messages.filter((message) => message.unread && !seen?.includes(message.id));
  await store.setSeen(account.id, [...new Set([...messages.map((message) => message.id), ...(seen ?? [])])].slice(0, SEEN_LIMIT));
  // The first refresh of an account only records what is already there.
  if (!seen || !fresh.length || !(await store.getSettings()).notifications) return;
  const first = fresh[0] as MessageSummary;
  await browser.notifications.create(`mail:${account.id}:${first.id}`, {
    type: "basic",
    iconUrl: browser.runtime.getURL("/icons/icon-128.png"),
    title: fresh.length === 1 ? first.from.name || first.from.email : t("notificationNewMessages", String(fresh.length)),
    message: fresh.length === 1 ? first.subject || "(no subject)" : account.email,
    contextMessage: account.email,
  });
}

let refreshing: Promise<InboxState> | undefined;

async function refreshAll(): Promise<InboxState> {
  const accounts = await store.getAccounts();
  const previous = await store.getInbox();
  const next: store.CachedInbox = { messages: [], unread: {}, errors: {}, next: {}, ended: {} };

  await Promise.all(
    accounts.map(async (account) => {
      try {
        const [{ messages, next: cursor }, unread] = await Promise.all([fetchPage(account), fetchUnread(account)]);
        // Pages loaded with "Load more" stay: only the first page is reloaded, the older mail below it is kept.
        const ids = new Set(messages.map((message) => message.id));
        const oldest = Math.min(...messages.map((message) => message.date));
        // Older mail is kept only when it is known where it stops: at a cursor or at the end of the inbox.
        const resume = previous.next[account.id];
        const ended = previous.ended[account.id];
        const older = cursor && (resume || ended) ? previous.messages.filter((message) => message.accountId === account.id && message.date < oldest && !ids.has(message.id)) : [];
        next.messages.push(...messages, ...older);
        if (!older.length) {
          if (cursor) next.next[account.id] = cursor;
        } else if (resume) next.next[account.id] = resume;
        else next.ended[account.id] = true;
        next.unread[account.id] = unread;
        await setNeedsLogin(account.id, false);
        await announce(account, messages);
      } catch (error) {
        // Keep showing what was loaded before, next to the error.
        next.messages.push(...previous.messages.filter((message) => message.accountId === account.id));
        next.unread[account.id] = previous.unread[account.id] ?? 0;
        if (previous.next[account.id]) next.next[account.id] = previous.next[account.id] as string;
        if (previous.ended[account.id]) next.ended[account.id] = true;
        next.errors[account.id] = error instanceof Error ? error.message : String(error);
        if (error instanceof AuthRequiredError) await setNeedsLogin(account.id, true);
      }
    }),
  );

  next.messages.sort((a, b) => b.date - a.date);
  await store.setInbox(next);
  await updateBadge(next.unread);
  return { accounts: await store.getAccounts(), ...next };
}

/** Reloads every account's inbox; concurrent callers share one run. */
export function refresh(): Promise<InboxState> {
  refreshing ??= refreshAll().finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function saveAccount(account: Account): Promise<void> {
  // Signing in again keeps the account's place in the list and its colour.
  const accounts = await store.getAccounts();
  const index = accounts.findIndex((entry) => entry.id === account.id);
  const color = accounts[index]?.color;
  if (index < 0) accounts.push(account);
  else accounts[index] = { ...account, ...(color ? { color } : {}) };
  await store.setAccounts(accounts);
}

async function readEarlier(account: Account, position: ThreadPosition): Promise<string[]> {
  if (account.provider === "gmail") return gmail.readEarlier(gmailApi(account), position);
  if (account.provider === "outlook") return outlook.readEarlier(outlookApi(account), position);
  return proton.readEarlier((await protonSession(account)).api, position);
}

/** Mirrors an action in the cached inbox, so the list is right before the next refresh. */
async function applyToCache(accountId: string, id: string, action: MessageAction): Promise<MessageSummary | undefined> {
  const inbox = await store.getInbox();
  const index = inbox.messages.findIndex((message) => message.accountId === accountId && message.id === id);
  const message = inbox.messages[index];
  if (!message) return undefined;
  const wasUnread = message.unread;
  if (action === "read") message.unread = false;
  else if (action === "unread") message.unread = true;
  else if (action === "star") message.starred = true;
  else if (action === "unstar") message.starred = false;
  else inbox.messages.splice(index, 1);
  const stillUnread = (action === "archive" || action === "trash" ? false : message.unread) ? 1 : 0;
  inbox.unread[accountId] = Math.max(0, (inbox.unread[accountId] ?? 0) + stillUnread - (wasUnread ? 1 : 0));
  await store.setInbox(inbox);
  await updateBadge(inbox.unread);
  return message;
}

export const handlers: Handlers = {
  state: async () => ({ accounts: await store.getAccounts(), settings: await store.getSettings(), redirectUrl: redirectUrl(), ...(await store.getInbox()) }),

  refresh,

  more: async ({ accountId }) => {
    // A refresh in flight replaces the stored inbox; add to what it leaves.
    await refreshing?.catch(() => undefined);
    const inbox = await store.getInbox();
    const shown = mergedCount(inbox);
    // One account: its next page. Merged inbox: a page of the account whose loaded mail ends first; when that
    // reveals nothing, because another account now holds the list back, go on with that one.
    for (let pages = 0; pages < MAX_PAGES_PER_CLICK; pages++) {
      const id = accountId ?? horizon(inbox)?.accountId;
      const cursor = id && inbox.next[id];
      if (!id || !cursor) break;
      const page = await fetchPage(await findAccount(id), cursor);
      // New mail shifts the pages of a provider that counts them, so a message can come twice.
      const known = new Set(inbox.messages.filter((message) => message.accountId === id).map((message) => message.id));
      inbox.messages.push(...page.messages.filter((message) => !known.has(message.id)));
      if (page.next) inbox.next[id] = page.next;
      else {
        delete inbox.next[id];
        inbox.ended[id] = true;
      }
      if (accountId || mergedCount(inbox) > shown) break;
    }
    inbox.messages.sort((a, b) => b.date - a.date);
    await store.setInbox(inbox);
    return null;
  },

  "gmail.add": async () => {
    const secret = await authorize("google", await clientId("google"), { interactive: true });
    const { email } = await gmail.getProfile(gmail.createGmailApi(async () => secret.accessToken));
    const account: Account = { id: `gmail:${email}`, provider: "gmail", email };
    await store.setSecret(account.id, secret, true);
    await saveAccount(account);
    return account;
  },

  "outlook.add": async () => {
    const secret = await authorize("microsoft", await clientId("microsoft"), { interactive: true });
    const { email } = await outlook.getProfile(outlook.createOutlookApi(async () => secret.accessToken));
    const account: Account = { id: `outlook:${email}`, provider: "outlook", email };
    await store.setSecret(account.id, secret, true);
    await saveAccount(account);
    return account;
  },

  "proton.add": async ({ remember, ...credentials }) => {
    // A token from an earlier attempt is sent along: by now its CAPTCHA may be solved.
    const pending = await store.getPendingVerification();
    let result: Awaited<ReturnType<typeof proton.login>>;
    try {
      result = await proton.login(credentials, pending?.username === credentials.username ? pending : undefined);
    } catch (error) {
      if (!(error instanceof proton.HumanVerificationError)) throw error;
      await store.setPendingVerification({ username: credentials.username, ...error.verification });
      return { verifyUrl: error.url };
    }
    await store.setPendingVerification(undefined);
    const account: Account = { id: `proton:${result.email}`, provider: "proton", email: result.email };
    protonSecrets.set(account.id, result.secret);
    await store.setSecret(account.id, result.secret, remember);
    await saveAccount(account);
    return { account };
  },

  "account.remove": async ({ id }) => {
    const account = await findAccount(id);
    if (account.provider === "proton") {
      // Best effort: the local copy is removed even if Proton cannot be reached.
      await protonSession(account)
        .then(({ api }) => proton.logout(api))
        .catch(() => {});
      protonSecrets.delete(id);
    }
    await store.forgetAccount(id);
    await store.setAccounts((await store.getAccounts()).filter((entry) => entry.id !== id));
    const inbox = await store.getInbox();
    inbox.messages = inbox.messages.filter((message) => message.accountId !== id);
    delete inbox.unread[id];
    delete inbox.errors[id];
    delete inbox.next[id];
    delete inbox.ended[id];
    await store.setInbox(inbox);
    await updateBadge(inbox.unread);
    return null;
  },

  "account.color": async ({ id, color }) => {
    if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error("Not a colour.");
    const accounts = await store.getAccounts();
    const account = accounts.find((entry) => entry.id === id);
    if (account) account.color = color;
    await store.setAccounts(accounts);
    return null;
  },

  "message.get": async ({ accountId, id }) => {
    const account = await findAccount(accountId);
    if (account.provider === "gmail") return gmail.getMessage(gmailApi(account), accountId, id);
    if (account.provider === "outlook") return outlook.getMessage(outlookApi(account), accountId, id);
    const { api, secret } = await protonSession(account);
    return proton.getMessage(api, secret, accountId, id);
  },

  "message.act": async ({ accountId, id, action }) => {
    const account = await findAccount(accountId);
    if (account.provider === "gmail") await gmail.act(gmailApi(account), id, action);
    else if (account.provider === "outlook") await outlook.act(outlookApi(account), id, action);
    else await proton.act((await protonSession(account)).api, id, action);
    const message = await applyToCache(accountId, id, action);
    // The provider's site shows a conversation as unread while any message in it is.
    if (action === "read" && message?.threadId) {
      for (const earlier of await readEarlier(account, { id, threadId: message.threadId, date: message.date })) await applyToCache(accountId, earlier, "read");
    }
    return null;
  },

  "message.send": async ({ accountId, message }) => {
    const account = await findAccount(accountId);
    if (account.provider === "gmail") await gmail.send(gmailApi(account), account.email, message);
    else if (account.provider === "outlook") await outlook.send(outlookApi(account), message);
    else {
      const { api, secret } = await protonSession(account);
      await proton.send(api, secret, message);
    }
    return null;
  },

  "settings.set": async (patch) => {
    const settings = { ...(await store.getSettings()), ...patch };
    await store.setSettings(settings);
    return settings;
  },
};
