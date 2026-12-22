// SPDX-License-Identifier: GPL-3.0-or-later

import { useEffect, useState } from "preact/hooks";
import { t } from "../shared/i18n";
import { call } from "../shared/rpc";
import type { Address, MessageAction, MessageFull, MessageSummary } from "../shared/types";
import { displayName, errorText, formatTime } from "./format";
import { IconButton } from "./icons";

const REMOTE_CONTENT = /(?:src|background)\s*=\s*["']?https?:|url\(\s*["']?https?:/i;

/**
 * Wraps mail HTML in a document for a sandboxed frame. The frame runs no
 * scripts, and its policy keeps remote images (tracking pixels) out until the
 * user asks for them.
 */
export function frameDocument(html: string, allowImages: boolean): string {
  const policy = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${allowImages ? " https: http:" : ""}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}"><base target="_blank"><style>html{color-scheme:light;background:#fff}body{margin:12px;font:14px/1.5 system-ui,sans-serif;color:#1f2328;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style></head><body>${html}</body></html>`;
}

const addressList = (addresses: Address[]) => addresses.map((address) => (address.name ? `${address.name} <${address.email}>` : address.email)).join(", ");

interface Props {
  summary: MessageSummary;
  accountEmail: string;
  /** Name of the provider's web app, for the "open there" button. */
  siteName: string;
  onOpenSite: (message: MessageSummary) => void;
  onBack: () => void;
  onAct: (message: MessageSummary, action: MessageAction) => void;
  onReply: (message: MessageFull) => void;
}

export function Reader({ summary, accountEmail, siteName, onOpenSite, onBack, onAct, onReply }: Props) {
  const [message, setMessage] = useState<MessageFull | null>(null);
  const [error, setError] = useState("");
  const [images, setImages] = useState(false);
  useEffect(() => {
    call("message.get", { accountId: summary.accountId, id: summary.id }).then(setMessage, (reason) => setError(errorText(reason)));
    // Also for a message that is read already: earlier ones in its conversation may not be.
    onAct(summary, "read");
  }, [summary.accountId, summary.id]);

  return (
    <div class="reader">
      <div class="toolbar">
        <IconButton name="reply" label={t("titleReply")} disabled={!message} onClick={() => message && onReply(message)} />
        <IconButton name="external" label={t("openIn", siteName)} onClick={() => onOpenSite(summary)} />
        <IconButton name="star" filled={summary.starred} label={t(summary.starred ? "unstar" : "star")} onClick={() => onAct(summary, summary.starred ? "unstar" : "star")} />
        <IconButton
          name="unread"
          label={t("markUnread")}
          onClick={() => {
            onAct(summary, "unread");
            onBack();
          }}
        />
        <IconButton name="archive" label={t("archive")} onClick={() => onAct(summary, "archive")} />
        <IconButton name="trash" label={t("trash")} onClick={() => onAct(summary, "trash")} />
      </div>

      <div class="headers">
        <h2>{summary.subject || t("noSubject")}</h2>
        <div class="meta">
          <b>{displayName(summary.from)}</b> <span>{summary.from.name ? `<${summary.from.email}>` : ""}</span>
          <time>{formatTime(summary.date)}</time>
        </div>
        <div class="meta muted">
          {t("metaTo", addressList(summary.to) || accountEmail)}
          {message?.cc.length ? ` · ${t("metaCc", addressList(message.cc))}` : ""}
        </div>
      </div>

      {error && <div class="notice">{error}</div>}
      {!message && !error && <div class="empty">{t("loading")}</div>}
      {message?.html !== undefined && !images && REMOTE_CONTENT.test(message.html) && (
        <div class="notice">
          <span>{t("imagesHidden")}</span>
          <button type="button" class="link" onClick={() => setImages(true)}>
            {t("showImages")}
          </button>
        </div>
      )}
      {message?.html !== undefined && <iframe class="body" title={t("titleMessage")} sandbox="allow-popups allow-popups-to-escape-sandbox" srcdoc={frameDocument(message.html, images)} />}
      {message && message.html === undefined && <pre class="body plain">{message.text}</pre>}
    </div>
  );
}
