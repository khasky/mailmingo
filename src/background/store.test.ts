// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from "vitest";

const stored: Record<string, unknown> = {};
vi.mock("wxt/browser", () => ({ browser: { storage: { local: { get: async (key: string) => ({ [key]: stored[key] }), set: async (items: object) => Object.assign(stored, items) } } } }));
vi.mock("../shared/config", () => ({ DEFAULT_GOOGLE_CLIENT_ID: "built-in-google", DEFAULT_MICROSOFT_CLIENT_ID: "built-in-microsoft" }));

const { getSettings } = await import("./store");

beforeEach(() => {
  delete stored.settings;
});

describe("client IDs in the settings", () => {
  it("are empty until the user enters one", async () => {
    expect(await getSettings()).toMatchObject({ googleClientId: "", microsoftClientId: "" });
  });

  it("drop the built-in ones version 0.1.0 stored and keep the user's own", async () => {
    stored.settings = { googleClientId: "built-in-google", microsoftClientId: "my-own", theme: "dark" };
    expect(await getSettings()).toMatchObject({ googleClientId: "", microsoftClientId: "my-own", theme: "dark" });
  });
});
