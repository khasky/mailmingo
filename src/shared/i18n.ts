// SPDX-License-Identifier: GPL-3.0-or-later

import { browser } from "wxt/browser";
import enMessages from "../../public/_locales/en/messages.json";

export type I18nKey = keyof typeof enMessages;

// Set by wxt.config.ts to false in every build: inside an extension the browser always answers,
// because the manifest's default locale covers a key the interface language lacks. The English
// dictionary is therefore needed only under Vitest, and folding the constant drops it from the bundles.
declare const __MM_I18N_FALLBACK__: boolean;
const HAS_FALLBACK: boolean = typeof __MM_I18N_FALLBACK__ === "undefined" || __MM_I18N_FALLBACK__;

const PLACEHOLDER = /\$[A-Za-z0-9_@]+\$/g;

/**
 * The message for `key` in the browser's interface language. `substitutions` fill the
 * message's placeholders in order, as in `browser.i18n.getMessage`.
 */
export function t(key: I18nKey, substitutions?: string | string[]): string {
  const message = browser?.i18n?.getMessage(key, substitutions);
  if (message) return message;
  if (!HAS_FALLBACK) return key;
  const values = substitutions === undefined ? [] : [substitutions].flat();
  let index = 0;
  return enMessages[key].message.replace(PLACEHOLDER, () => values[index++] ?? "");
}
