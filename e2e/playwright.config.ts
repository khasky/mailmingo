// SPDX-License-Identifier: GPL-3.0-or-later

import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: /\.spec\.ts$/,
  outputDir: "test-results",
  globalSetup: "./global-setup.ts",
  // One mailbox per provider: two runs at once would read each other's messages.
  workers: 1,
  fullyParallel: false,
  // The suite talks to live services; one retry absorbs a dropped request without hiding a broken build.
  retries: process.env.CI ? 1 : 0,
  timeout: 240_000,
  expect: { timeout: 30_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
});
