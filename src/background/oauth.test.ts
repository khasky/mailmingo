// SPDX-License-Identifier: GPL-3.0-or-later

import { beforeEach, describe, expect, it, vi } from "vitest";

type Popup = { id?: number; type: string; width?: number; height?: number };

const REDIRECT = "https://extension.chromiumapp.org/";
const MAXIMIZED = { state: "maximized", left: 0, top: 0, width: 1600, height: 1000 };

const listeners = new Set<(popup: Popup) => void>();
const windows = {
  onCreated: { addListener: (listener: (popup: Popup) => void) => listeners.add(listener), removeListener: (listener: (popup: Popup) => void) => listeners.delete(listener) },
  getLastFocused: vi.fn(),
  update: vi.fn(async () => ({})),
};
const launchWebAuthFlow = vi.fn();
const fakeBrowser: Record<string, unknown> = {};
vi.mock("wxt/browser", () => ({ browser: fakeBrowser }));

const { authorize } = await import("./oauth");

/** Runs one sign-in during which the browser opens `opened`. */
async function signIn(opened: Popup[], { base = MAXIMIZED, interactive = true } = {}) {
  windows.getLastFocused.mockResolvedValue(base);
  launchWebAuthFlow.mockImplementation(async ({ url }: { url: string }) => {
    for (const popup of opened) for (const listener of [...listeners]) listener(popup);
    await new Promise((done) => setTimeout(done));
    return `${REDIRECT}#access_token=token&expires_in=3600&state=${new URL(url).searchParams.get("state")}`;
  });
  return authorize("google", "client-id", { interactive });
}

beforeEach(() => {
  vi.clearAllMocks();
  listeners.clear();
  Object.assign(fakeBrowser, { identity: { getRedirectURL: () => REDIRECT, launchWebAuthFlow }, windows });
});

describe("sign-in window size", () => {
  it("grows a small window and centres it over the browser window", async () => {
    await signIn([{ id: 7, type: "popup", width: 620, height: 215 }]);
    expect(windows.update).toHaveBeenCalledExactlyOnceWith(7, { width: 800, height: 760, left: 400, top: 120 });
  });

  it("fits the window to a maximized browser on a small screen", async () => {
    await signIn([{ id: 7, type: "popup", width: 620, height: 215 }], { base: { ...MAXIMIZED, width: 1280, height: 680 } });
    expect(windows.update).toHaveBeenCalledExactlyOnceWith(7, { width: 800, height: 680, left: 240, top: 0 });
  });

  it("grows past a small browser window and keeps the title bar on screen", async () => {
    await signIn([{ id: 7, type: "popup", width: 642, height: 450 }], { base: { state: "normal", left: 10, top: 10, width: 620, height: 360 } });
    expect(windows.update).toHaveBeenCalledExactlyOnceWith(7, { width: 800, height: 760, left: 10, top: 10 });
  });

  it("leaves a large enough window alone", async () => {
    await signIn([{ id: 7, type: "popup", width: 1000, height: 900 }]);
    expect(windows.update).not.toHaveBeenCalled();
  });

  it("resizes only the first popup window", async () => {
    await signIn([
      { id: 6, type: "normal", width: 300, height: 300 },
      { id: 7, type: "popup", width: 620, height: 215 },
      { id: 8, type: "popup", width: 620, height: 215 },
    ]);
    expect(windows.update).toHaveBeenCalledExactlyOnceWith(7, expect.anything());
  });

  it("does not touch windows during a silent renewal", async () => {
    await signIn([{ id: 7, type: "popup", width: 620, height: 215 }], { interactive: false });
    expect(windows.update).not.toHaveBeenCalled();
  });

  it("stops watching when the sign-in is cancelled", async () => {
    launchWebAuthFlow.mockRejectedValue(new Error("The user did not approve access."));
    await expect(authorize("google", "client-id", { interactive: true })).rejects.toThrow("did not approve");
    expect(listeners.size).toBe(0);
  });

  it("signs in when the resize fails or the browser has no windows API", async () => {
    windows.update.mockRejectedValueOnce(new Error("No window with id: 7."));
    expect((await signIn([{ id: 7, type: "popup", width: 620, height: 215 }])).accessToken).toBe("token");
    Object.assign(fakeBrowser, { windows: undefined });
    expect((await signIn([])).accessToken).toBe("token");
  });
});
