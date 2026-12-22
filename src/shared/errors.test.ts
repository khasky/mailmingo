// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchFrom, replyError } from "./errors";

afterEach(() => vi.unstubAllGlobals());

describe("fetchFrom", () => {
  it("names the provider that could not be reached", async () => {
    vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
    await expect(fetchFrom("Gmail", "https://example.com", {})).rejects.toThrow("Could not reach Gmail. Check your internet connection.");
  });
});

describe("replyError", () => {
  it("words the common failures itself and keeps the provider's reason for the rest", () => {
    expect(replyError("Gmail", 429, "Quota exceeded")).toBe("Gmail received too many requests. Try again in a few minutes.");
    expect(replyError("Outlook", 503, "Service unavailable")).toBe("Outlook is temporarily unavailable. Try again later.");
    expect(replyError("Gmail", 403, "Gmail API has not been used in project 1")).toBe("Gmail reported an error: Gmail API has not been used in project 1");
    expect(replyError("Proton Mail", 404)).toBe("Proton Mail reported an error: HTTP 404");
  });
});
