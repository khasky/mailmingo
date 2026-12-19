// SPDX-License-Identifier: GPL-3.0-or-later

import { horizon } from "../shared/inbox";
import type { AppState, MessageAction, MessageSummary } from "../shared/types";
import { accountColor, displayName, formatTime, PROVIDER_NAMES } from "./format";
import { Icon, IconButton } from "./icons";

interface Props {
  state: AppState;
  filter: string;
  onFilter: (accountId: string) => void;
  onOpen: (message: MessageSummary) => void;
  onAct: (message: MessageSummary, action: MessageAction) => void;
  onOpenSite: (message: MessageSummary) => void;
  onSettings: () => void;
  onMore: () => void;
  loadingMore: boolean;
}

export function Inbox({ state, filter, onFilter, onOpen, onAct, onOpenSite, onSettings, onMore, loadingMore }: Props) {
  const { accounts } = state;
  if (!accounts.length) {
    return (
      <div class="empty">
        <p>No mail accounts yet.</p>
        <button type="button" class="primary" onClick={onSettings}>
          Add an account
        </button>
      </div>
    );
  }

  // The merged list stops where one of the accounts has older mail not loaded yet, so it has no gaps.
  const limit = filter === "all" ? horizon(state) : undefined;
  const messages = filter === "all" ? state.messages.filter((message) => !limit || message.date >= limit.date) : state.messages.filter((message) => message.accountId === filter);
  const hasMore = filter === "all" ? Boolean(limit) : Boolean(state.next[filter]);
  const siteName = (message: MessageSummary) => PROVIDER_NAMES[accounts.find((account) => account.id === message.accountId)?.provider ?? "gmail"];
  const totalUnread = Object.values(state.unread).reduce((sum, count) => sum + count, 0);

  return (
    <>
      {accounts.length > 1 && (
        <div class="chips" role="tablist">
          <button type="button" role="tab" aria-selected={filter === "all"} class="chip" onClick={() => onFilter("all")}>
            All{totalUnread ? <b>{totalUnread}</b> : null}
          </button>
          {accounts.map((account) => (
            <button type="button" role="tab" key={account.id} aria-selected={filter === account.id} class="chip" title={`${account.email} (${account.provider})`} onClick={() => onFilter(account.id)}>
              <span class="dot" style={{ background: accountColor(accounts, account.id) }} />
              {account.email}
              {state.unread[account.id] ? <b>{state.unread[account.id]}</b> : null}
            </button>
          ))}
        </div>
      )}

      {accounts.map((account) =>
        state.errors[account.id] ? (
          <div class="notice" key={account.id}>
            <span>
              <b>{account.email}:</b> {state.errors[account.id]}
            </span>
            {account.needsLogin && (
              <button type="button" class="link" onClick={onSettings}>
                Sign in
              </button>
            )}
          </div>
        ) : null,
      )}

      {messages.length === 0 ? (
        <div class="empty">
          <p>The inbox is empty.</p>
        </div>
      ) : (
        <ul class="list">
          {messages.map((message) => (
            <li key={`${message.accountId}/${message.id}`} class={message.unread ? "row unread" : "row"}>
              <button type="button" class="row-main" onClick={() => onOpen(message)}>
                <span class="stripe" style={{ background: accountColor(accounts, message.accountId) }} />
                <span class="row-text">
                  <span class="row-top">
                    <span class="sender">{displayName(message.from)}</span>
                    {message.starred && (
                      <span class="starred">
                        <Icon name="star" filled />
                      </span>
                    )}
                    {message.attachments > 0 && <Icon name="attachment" />}
                    <time>{formatTime(message.date)}</time>
                  </span>
                  <span class="subject">{message.subject || "(no subject)"}</span>
                  {message.snippet && <span class="snippet">{message.snippet}</span>}
                </span>
              </button>
              <span class="row-actions">
                <IconButton name="external" label={`Open in ${siteName(message)}`} onClick={() => onOpenSite(message)} />
                <IconButton name={message.unread ? "read" : "unread"} label={message.unread ? "Mark as read" : "Mark as unread"} onClick={() => onAct(message, message.unread ? "read" : "unread")} />
                <IconButton name="star" filled={message.starred} label={message.starred ? "Remove star" : "Star"} onClick={() => onAct(message, message.starred ? "unstar" : "star")} />
                <IconButton name="archive" label="Archive" onClick={() => onAct(message, "archive")} />
                <IconButton name="trash" label="Move to trash" onClick={() => onAct(message, "trash")} />
              </span>
            </li>
          ))}
          {hasMore && (
            <li class="more">
              <button type="button" disabled={loadingMore} onClick={onMore}>
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </li>
          )}
        </ul>
      )}
    </>
  );
}
