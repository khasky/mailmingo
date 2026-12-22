// SPDX-License-Identifier: GPL-3.0-or-later

import { useCallback, useEffect, useState } from "preact/hooks";
import { browser } from "wxt/browser";
import { t } from "../shared/i18n";
import { call } from "../shared/rpc";
import type { AppState, MessageAction, MessageFull, MessageSummary } from "../shared/types";
import { AddAccount } from "./AddAccount";
import { Compose, type Draft, loadDraft, replyDraft } from "./Compose";
import { errorText, PROVIDER_NAMES, webUrl } from "./format";
import { Inbox } from "./Inbox";
import { IconButton } from "./icons";
import { Reader } from "./Reader";
import { Settings } from "./Settings";
import { applyTheme, storedTheme } from "./theme";

type View = { name: "inbox" } | { name: "message"; summary: MessageSummary } | { name: "compose"; draft: Draft; stored: boolean } | { name: "settings"; ownClient?: boolean } | { name: "add"; from: { name: "inbox" } | { name: "settings" } };

const TITLES = { inbox: "Mailmingo", message: t("titleMessage"), compose: t("titleCompose"), settings: t("titleSettings"), add: t("addAccount") };

applyTheme(storedTheme());

export function App({ surface }: { surface: "popup" | "sidepanel" }) {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>({ name: "inbox" });
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");

  const theme = state?.settings.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  const load = useCallback(() => call("state").then(setState, (reason) => setError(errorText(reason))), []);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      await call("refresh");
      await load();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setBusy(false);
    }
  }, [load]);

  useEffect(() => {
    void load().then(refresh);
    // A message being written when the popup closed comes back; one the user left on purpose waits behind the compose button.
    void loadDraft().then((draft) => draft && !draft.parked && setView({ name: "compose", draft, stored: true }));
    // The background also refreshes on its own: follow what it stores.
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && ("inbox" in changes || "accounts" in changes || "settings" in changes)) void load();
    };
    browser.storage.onChanged.addListener(onChanged);
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [load, refresh]);

  const more = async () => {
    setLoadingMore(true);
    try {
      await call("more", filter === "all" ? {} : { accountId: filter });
      await load();
    } catch (reason) {
      setError(errorText(reason));
    } finally {
      setLoadingMore(false);
    }
  };

  const act = async (message: MessageSummary, action: MessageAction) => {
    if (action === "archive" || action === "trash") setView({ name: "inbox" });
    try {
      await call("message.act", { accountId: message.accountId, id: message.id, action });
    } catch (reason) {
      setError(errorText(reason));
    }
  };

  const compose = async (accountId: string) => {
    // A reply left unfinished belongs to its message, not to the compose button.
    const saved = await loadDraft().then((draft) => (draft?.inReplyTo ? undefined : draft));
    setView(saved ? { name: "compose", draft: saved, stored: true } : { name: "compose", draft: { accountId, to: "", subject: "", text: "" }, stored: false });
  };

  const reply = async (message: MessageFull) => {
    const saved = await loadDraft();
    const resumed = saved?.inReplyTo?.id === message.id && (saved.replyAccountId ?? saved.accountId) === message.accountId;
    setView(resumed ? { name: "compose", draft: saved, stored: true } : { name: "compose", draft: replyDraft(message), stored: false });
  };

  const openSite = (message: MessageSummary) => {
    const account = state?.accounts.find((entry) => entry.id === message.accountId);
    if (account) void browser.tabs.create({ url: webUrl(account, message) });
  };

  const openSidePanel = async () => {
    try {
      // Chromium has `sidePanel`, Firefox has `sidebarAction`.
      if (browser.sidePanel?.open) await browser.sidePanel.open({ windowId: (await browser.windows.getCurrent()).id as number });
      else await (browser as unknown as { sidebarAction: { open(): Promise<void> } }).sidebarAction.open();
      window.close();
    } catch (reason) {
      setError(errorText(reason));
    }
  };
  const hasSidePanel = surface === "popup" && Boolean(browser.sidePanel?.open || (browser as unknown as { sidebarAction?: unknown }).sidebarAction);

  if (!state) return <div class="empty">{error || t("loading")}</div>;

  const backTo = view.name === "add" ? view.from : ({ name: "inbox" } as const);
  const firstAccount = state.accounts.find((account) => !account.needsLogin);
  // The list is the source of truth for flags, so the open message follows it.
  const opened = view.name === "message" ? (state.messages.find((message) => message.accountId === view.summary.accountId && message.id === view.summary.id) ?? view.summary) : undefined;

  return (
    <div class="app">
      <header>
        {view.name === "inbox" ? <h1>{TITLES.inbox}</h1> : <IconButton name="back" label={t(backTo.name === "settings" ? "backToSettings" : "backToInbox")} onClick={() => setView(backTo)} />}
        {view.name !== "inbox" && <h1>{view.name === "compose" && view.draft.inReplyTo ? t("titleReply") : TITLES[view.name]}</h1>}
        <span class="spacer" />
        {view.name === "inbox" && (
          <>
            <IconButton name="compose" label={t("titleCompose")} disabled={!firstAccount} onClick={() => firstAccount && compose(filter !== "all" ? filter : firstAccount.id)} />
            <IconButton name="refresh" label={t("refresh")} spinning={busy} disabled={busy} onClick={refresh} />
            {hasSidePanel && <IconButton name="panel" label={t("openSidePanel")} onClick={openSidePanel} />}
            <IconButton name="settings" label={t("titleSettings")} onClick={() => setView({ name: "settings" })} />
          </>
        )}
      </header>

      {error && (
        <div class="notice">
          <span>{error}</span>
          <button type="button" class="link" onClick={() => setError("")}>
            {t("dismiss")}
          </button>
        </div>
      )}

      <main>
        {view.name === "inbox" && <Inbox state={state} filter={filter} onFilter={setFilter} onOpen={(summary) => setView({ name: "message", summary })} onAct={act} onOpenSite={openSite} onMore={more} loadingMore={loadingMore} onAdd={() => setView({ name: "add", from: { name: "inbox" } })} />}
        {opened && (
          <Reader
            summary={opened}
            accountEmail={state.accounts.find((account) => account.id === opened.accountId)?.email ?? ""}
            siteName={PROVIDER_NAMES[state.accounts.find((account) => account.id === opened.accountId)?.provider ?? "gmail"]}
            onOpenSite={openSite}
            onBack={() => setView({ name: "inbox" })}
            onAct={act}
            onReply={reply}
          />
        )}
        {view.name === "compose" && <Compose accounts={state.accounts} initial={view.draft} stored={view.stored} onDone={() => setView({ name: "inbox" })} />}
        {view.name === "settings" && <Settings state={state} onChanged={refresh} onAdd={() => setView({ name: "add", from: { name: "settings" } })} ownClientOpen={Boolean(view.ownClient)} />}
        {view.name === "add" && (
          <AddAccount
            state={state}
            onAdded={() => {
              setView(view.from);
              void refresh();
            }}
            onOwnClient={() => setView({ name: "settings", ownClient: true })}
          />
        )}
      </main>
    </div>
  );
}
