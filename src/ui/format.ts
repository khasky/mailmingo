// SPDX-License-Identifier: GPL-3.0-or-later

import { t } from "../shared/i18n";
import type { Account, Address, MessageSummary } from "../shared/types";

const COLORS = ["#4f46e5", "#0d9488", "#d97706", "#db2777", "#2563eb", "#65a30d"];

/** The account's own colour, or a stable one by its position in the account list. */
export function accountColor(accounts: Account[], accountId: string): string {
  const index = Math.max(
    0,
    accounts.findIndex((account) => account.id === accountId),
  );
  return accounts[index]?.color ?? (COLORS[index % COLORS.length] as string);
}

export const PROVIDER_NAMES = { gmail: "Gmail", outlook: "Outlook", proton: "Proton Mail" };

/** The address of a message in the provider's own web app. */
export function webUrl(account: Account, message: MessageSummary): string {
  if (message.webUrl) return message.webUrl;
  if (account.provider === "gmail") return `https://mail.google.com/mail/?authuser=${encodeURIComponent(account.email)}#all/${message.threadId ?? message.id}`;
  if (account.provider === "outlook") return "https://outlook.live.com/mail/";
  // Proton's web app addresses a message as folder/conversation/message. Its "u/<number>" prefix
  // numbers the sessions of this browser, which is unknown here; without it the app picks the session by address.
  return `https://mail.proton.me/all-mail/${message.threadId ? `${message.threadId}/` : ""}${message.id}?email=${encodeURIComponent(account.email)}`;
}

export function displayName(address: Address): string {
  return address.name || address.email || t("unknownSender");
}

export function formatTime(date: number, now = new Date()): string {
  const when = new Date(date);
  if (when.toDateString() === now.toDateString()) return when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (when.getFullYear() === now.getFullYear()) return when.toLocaleDateString([], { month: "short", day: "numeric" });
  return when.toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
