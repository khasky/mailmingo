// SPDX-License-Identifier: GPL-3.0-or-later

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { type BrowserContext, chromium, type Page } from "@playwright/test";

// Pinned by the manifest key of every build that is not a store package.
const EXTENSION_ID = "eaknhkfmeheceiemlggiilgbocimjjmb";

/** The folder global-setup.ts builds into. */
export const EXTENSION_DIR = resolve(".output/chrome-mv3-e2e");

export interface Session {
  context: BrowserContext;
  page: Page;
  close: () => Promise<void>;
}

/** Loads the built extension into a fresh profile and opens its popup page. */
export async function openPopup(): Promise<Session> {
  const profile = mkdtempSync(join(tmpdir(), "mailmingo-e2e-"));
  const context = await chromium.launchPersistentContext(profile, {
    channel: "chromium",
    headless: !process.env.E2E_HEADED,
    // The specs look for the English interface, whatever language the machine runs in.
    args: [`--disable-extensions-except=${EXTENSION_DIR}`, `--load-extension=${EXTENSION_DIR}`, "--lang=en-US"],
  });
  if (!context.serviceWorkers()[0]) await context.waitForEvent("serviceworker");
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  await page.setViewportSize({ width: 440, height: 580 });
  await page.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
  return {
    context,
    page,
    close: async () => {
      await context.close();
      rmSync(profile, { recursive: true, force: true });
    },
  };
}
