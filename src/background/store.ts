// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import { DEFAULT_GOOGLE_CLIENT_ID, DEFAULT_MICROSOFT_CLIENT_ID } from "../shared/config";
import type { Account, InboxState, Settings } from "../shared/types";

type Area = "local" | "session";

async function read<T>(area: Area, key: string): Promise<T | undefined> {
  return (await browser.storage[area].get(key))[key] as T | undefined;
}

export type CachedInbox = Omit<InboxState, "accounts">;

export const getAccounts = async (): Promise<Account[]> => (await read<Account[]>("local", "accounts")) ?? [];
export const setAccounts = (accounts: Account[]) => browser.storage.local.set({ accounts });

export const getInbox = async (): Promise<CachedInbox> => ({ messages: [], unread: {}, errors: {}, next: {}, ended: {}, ...(await read<Partial<CachedInbox>>("local", "inbox")) });
export const setInbox = (inbox: CachedInbox) => browser.storage.local.set({ inbox });

export async function getSettings(): Promise<Settings> {
  const settings: Settings = { googleClientId: "", microsoftClientId: "", notifications: true, theme: "system", ...(await read<Partial<Settings>>("local", "settings")) };
  // Version 0.1.0 stored the built-in IDs with every settings change; they are not the user's own.
  if (settings.googleClientId === DEFAULT_GOOGLE_CLIENT_ID) settings.googleClientId = "";
  if (settings.microsoftClientId === DEFAULT_MICROSOFT_CLIENT_ID) settings.microsoftClientId = "";
  return settings;
}
export const setSettings = (settings: Settings) => browser.storage.local.set({ settings });

/** Ids of the messages already announced for an account; undefined before its first refresh. */
export const getSeen = (accountId: string) => read<string[]>("local", `seen:${accountId}`);
export const setSeen = (accountId: string, ids: string[]) => browser.storage.local.set({ [`seen:${accountId}`]: ids });

/** A CAPTCHA token Proton issued for a sign-in that is still to be completed. */
export interface PendingVerification {
  username: string;
  token: string;
  methods: string[];
}
export const getPendingVerification = () => read<PendingVerification>("session", "protonVerification");
export const setPendingVerification = (pending: PendingVerification | undefined) => (pending ? browser.storage.session.set({ protonVerification: pending }) : browser.storage.session.remove("protonVerification"));

const secretKey = (accountId: string) => `secret:${accountId}`;

/** A session lives in memory-only storage unless the user chose to keep it on disk. */
export async function getSecret<T>(accountId: string): Promise<T | undefined> {
  return (await read<T>("session", secretKey(accountId))) ?? (await read<T>("local", secretKey(accountId)));
}

/** Stores a session. Without `persist` an existing one stays in the area it is already in. */
export async function setSecret(accountId: string, secret: unknown, persist?: boolean): Promise<void> {
  const key = secretKey(accountId);
  const onDisk = persist ?? (await read("local", key)) !== undefined;
  await browser.storage[onDisk ? "local" : "session"].set({ [key]: secret });
  await browser.storage[onDisk ? "session" : "local"].remove(key);
}

export async function forgetAccount(accountId: string): Promise<void> {
  await browser.storage.session.remove(secretKey(accountId));
  await browser.storage.local.remove([secretKey(accountId), `seen:${accountId}`]);
}
