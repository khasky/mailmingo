// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useRef, useState } from "preact/hooks";
import { browser } from "wxt/browser";
import { parseAddressList } from "../shared/mime";
import { call } from "../shared/rpc";
import type { Account, MessageFull, OutgoingMessage } from "../shared/types";
import { displayName, errorText } from "./format";
import { Icon } from "./icons";

/** The message being written. Kept in storage, so closing the popup loses nothing. */
export interface Draft {
  accountId: string;
  to: string;
  subject: string;
  text: string;
  inReplyTo?: OutgoingMessage["inReplyTo"];
  /** The account that holds the message being answered; a reply from another one cannot be threaded. */
  replyAccountId?: string;
  /** The user left the editor on purpose: keep the text, but do not reopen the editor by itself. */
  parked?: boolean;
}

/** The stored draft, if there is one with anything in it. */
export async function loadDraft(): Promise<Draft | undefined> {
  const draft = (await browser.storage.local.get("draft")).draft as Draft | undefined;
  return draft && (draft.to.trim() || draft.subject.trim() || draft.text.trim()) ? draft : undefined;
}

/** A draft that answers `message`, with the original quoted below. */
export function replyDraft(message: MessageFull): Draft {
  const original = message.text ?? new DOMParser().parseFromString(message.html ?? "", "text/html").body.textContent ?? "";
  const quoted = original
    .trim()
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
  const target = message.replyTo[0] ?? message.from;
  return {
    accountId: message.accountId,
    to: target.email,
    subject: /^re:/i.test(message.subject) ? message.subject : `Re: ${message.subject}`,
    text: `\n\nOn ${new Date(message.date).toLocaleString()}, ${displayName(message.from)} wrote:\n${quoted}`,
    replyAccountId: message.accountId,
    inReplyTo: {
      id: message.id,
      ...(message.threadId ? { threadId: message.threadId } : {}),
      ...(message.messageId ? { messageId: message.messageId } : {}),
      ...(message.references ? { references: message.references } : {}),
    },
  };
}

const EMAIL = /^[^\s@<>,]+@[^\s@<>,]+\.[^\s@<>,]+$/;

/** `stored` tells that `initial` came from storage, so leaving the editor must keep it. */
export function Compose({ accounts, initial, stored, onDone }: { accounts: Account[]; initial: Draft; stored: boolean; onDone: (sent: boolean) => void }) {
  const [draft, setDraft] = useState<Draft>(() => {
    const { parked: _parked, ...rest } = initial;
    return rest;
  });
  // What to do with the draft when the user navigates away: nothing typed means nothing to keep.
  const latest = useRef({ draft, keep: stored });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const usable = accounts.filter((account) => !account.needsLogin);

  // Closing the popup destroys the page without warning, so every edit is saved at once.
  const update = (patch: Partial<Draft>) => {
    const next = { ...draft, ...patch };
    latest.current = { draft: next, keep: true };
    setDraft(next);
    void browser.storage.local.set({ draft: next });
  };

  // Runs when the user goes back to the inbox, not when the popup closes.
  useEffect(
    () => () => {
      if (latest.current.keep) void browser.storage.local.set({ draft: { ...latest.current.draft, parked: true } });
    },
    [],
  );

  // A draft saved before `replyAccountId` existed could not change its account.
  const threaded = draft.inReplyTo && draft.accountId === (draft.replyAccountId ?? initial.accountId) ? draft.inReplyTo : undefined;

  const finish = async (sent: boolean) => {
    latest.current.keep = false;
    await browser.storage.local.remove("draft");
    onDone(sent);
  };

  const submit = async (event: Event) => {
    event.preventDefault();
    const to = parseAddressList(draft.to);
    if (!to.length || to.some((address) => !EMAIL.test(address.email))) {
      setError("Enter the recipients as email addresses separated by commas.");
      return;
    }
    setSending(true);
    setError("");
    try {
      const message: OutgoingMessage = { to, cc: [], subject: draft.subject, text: draft.text, ...(threaded ? { inReplyTo: threaded } : {}) };
      await call("message.send", { accountId: draft.accountId, message });
      await finish(true);
    } catch (reason) {
      setError(errorText(reason));
      setSending(false);
    }
  };

  return (
    <form class="compose" onSubmit={submit}>
      <label>
        <span>From</span>
        <select value={draft.accountId} onChange={(event) => update({ accountId: event.currentTarget.value })}>
          {usable.map((account) => (
            <option key={account.id} value={account.id}>
              {account.email}
            </option>
          ))}
        </select>
      </label>
      {draft.inReplyTo && !threaded && <p class="muted">Sent from another account than the one that received the message, so it starts a new conversation.</p>}
      <label>
        <span>To</span>
        <input type="text" required value={draft.to} placeholder="name@example.com" onInput={(event) => update({ to: event.currentTarget.value })} />
      </label>
      <label>
        <span>Subject</span>
        <input type="text" value={draft.subject} onInput={(event) => update({ subject: event.currentTarget.value })} />
      </label>
      <textarea aria-label="Message" required value={draft.text} onInput={(event) => update({ text: event.currentTarget.value })} />
      {error && <div class="notice">{error}</div>}
      <div class="actions">
        <button type="submit" class="primary" disabled={sending || !usable.length}>
          <Icon name="send" /> {sending ? "Sending…" : "Send"}
        </button>
        <button type="button" disabled={sending} onClick={() => finish(false)}>
          Discard
        </button>
      </div>
    </form>
  );
}
