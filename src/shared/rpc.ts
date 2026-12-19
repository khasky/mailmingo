// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import type { Rpc } from "./types";

type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

/** Calls a background handler from an extension page. */
export async function call<K extends keyof Rpc>(type: K, ...payload: Rpc[K]["in"] extends undefined ? [] : [Rpc[K]["in"]]): Promise<Rpc[K]["out"]> {
  const reply = (await browser.runtime.sendMessage({ type, payload: payload[0] })) as Reply<Rpc[K]["out"]>;
  if (!reply.ok) throw new Error(reply.error);
  return reply.data;
}

export type Handlers = { [K in keyof Rpc]: (payload: Rpc[K]["in"]) => Promise<Rpc[K]["out"]> };

/** Registers the background side of `call`. */
export function serve(handlers: Handlers): void {
  browser.runtime.onMessage.addListener((message: { type: keyof Rpc; payload: never }, _sender, sendResponse) => {
    const handler = handlers[message.type] as ((payload: never) => Promise<unknown>) | undefined;
    if (!handler) return;
    handler(message.payload).then(
      (data) => sendResponse({ ok: true, data }),
      (error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }),
    );
    return true;
  });
}
