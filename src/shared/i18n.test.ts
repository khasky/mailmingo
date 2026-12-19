// SPDX-License-Identifier: GPL-3.0-or-later

import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { t } from "./i18n";

const LOCALES_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "../../public/_locales");

type Messages = Record<string, { message?: string; placeholders?: Record<string, { content?: string }> }>;

function readLocale(locale: string): Messages {
  return JSON.parse(readFileSync(resolve(LOCALES_DIR, locale, "messages.json"), "utf8"));
}

/** The placeholder names a message uses, lower-cased and sorted: the browser matches them without case. */
function tokens(message: string): string[] {
  return [...message.matchAll(/\$([A-Za-z0-9_@]+)\$/g)].map((match) => (match[1] as string).toLowerCase()).sort();
}

const LOCALES = readdirSync(LOCALES_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
const EN = readLocale("en");

describe("t", () => {
  it("answers in English outside an extension", () => {
    expect(t("inboxEmpty")).toBe("The inbox is empty.");
  });

  it("fills placeholders in order", () => {
    expect(t("openIn", "Gmail")).toBe("Open in Gmail");
    expect(t("errorSignInFailed", ["Google", "access_denied"])).toBe("Google sign-in failed: access_denied");
  });
});

describe("locales", () => {
  it("ships English and translations", () => {
    expect(LOCALES).toContain("en");
    expect(LOCALES.length).toBeGreaterThan(1);
  });

  it.each(LOCALES)("%s has every message, and nothing else", (locale) => {
    expect(Object.keys(readLocale(locale)).sort()).toEqual(Object.keys(EN).sort());
  });

  // A message that uses a placeholder its entry does not define stops the whole extension from loading in that language.
  it.each(LOCALES)("%s uses the placeholders English uses, each one defined", (locale) => {
    const wrong: string[] = [];
    for (const [key, entry] of Object.entries(readLocale(locale))) {
      const used = tokens(entry.message ?? "");
      const defined = Object.keys(entry.placeholders ?? {}).map((name) => name.toLowerCase());
      if (!entry.message?.trim() || used.join() !== tokens(EN[key]?.message ?? "").join() || used.some((name) => !defined.includes(name))) wrong.push(key);
    }
    expect(wrong).toEqual([]);
  });

  it.each(LOCALES)("%s keeps the store description within 132 characters", (locale) => {
    expect([...(readLocale(locale).extDescription?.message ?? "")].length).toBeLessThanOrEqual(132);
  });

  it.each(LOCALES)("%s keeps the product name", (locale) => {
    expect(readLocale(locale).extName?.message).toBe("Mailmingo");
  });
});
