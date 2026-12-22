// SPDX-License-Identifier: GPL-3.0-or-later

// One round trip per provider against the real mailbox of a test account:
// sign in, send a message to the account itself, read it, change its state,
// reply, and move both messages to the trash. Each state change is read back
// from the provider with a refresh before it is asserted.
import { expect, type Locator, type Page, test } from "@playwright/test";
import { google, microsoft, proton, REQUIRE_ALL } from "./lib/env";
import { openPopup, type Session } from "./lib/extension";

interface Provider {
  name: string;
  missing: string[];
  /** Resolves to the reason the sign-in could not be automated, if there is one. */
  signIn: (page: Page) => Promise<string | undefined>;
}

const account = (page: Page): Locator => page.locator(".accounts li");

const providers: Provider[] = [
  {
    name: "Gmail",
    missing: google.missing,
    signIn: async (page) => {
      await page.locator(".provider", { hasText: "Gmail" }).click();
      return undefined;
    },
  },
  {
    name: "Outlook",
    missing: microsoft.missing,
    signIn: async (page) => {
      await page.locator(".provider", { hasText: "Outlook" }).click();
      return undefined;
    },
  },
  {
    name: "Proton",
    missing: proton.missing,
    signIn: async (page) => {
      await page.locator(".provider", { hasText: "Proton Mail" }).click();
      await page.getByLabel("Email or username").fill(proton.username);
      await page.getByLabel("Password", { exact: true }).fill(proton.password);
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      // Proton may ask a new address for a CAPTCHA, which only a person can pass.
      const verification = page.getByRole("link", { name: "Open Proton’s verification page" });
      await expect(account(page).or(verification).first()).toBeVisible({ timeout: 90_000 });
      return (await verification.isVisible()) ? "Proton asked for human verification from this network" : undefined;
    },
  },
];

const run = Date.now().toString(36);
const literal = (text: string): RegExp => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

for (const provider of providers) {
  // Outside the group below, which is skipped as a whole when a setting is missing.
  if (provider.missing.length && REQUIRE_ALL) {
    test(`${provider.name} has its credentials`, () => {
      throw new Error(`not set: ${provider.missing.join(", ")}`);
    });
  }

  test.describe(provider.name, () => {
    test.describe.configure({ mode: "serial" });

    const subject = `Mailmingo e2e ${provider.name} ${run} проверка`;
    const text = `Written by the Mailmingo end-to-end test, run ${run}.`;
    const answer = `Answered by the Mailmingo end-to-end test, run ${run}.`;
    let session: Session;
    let page: Page;
    let address = "";
    let blocked = "";

    const row = (title: string): Locator => page.locator(".row").filter({ has: page.locator(".subject", { hasText: literal(title) }) });

    // The button stays disabled for as long as the request to the provider runs.
    const refresh = async () => {
      const button = page.getByRole("button", { name: "Refresh" });
      await expect(button).toBeEnabled({ timeout: 60_000 });
      await button.click();
      await expect(button)
        .toBeDisabled({ timeout: 2000 })
        .catch(() => undefined);
      await expect(button).toBeEnabled({ timeout: 60_000 });
    };

    /** Reloads the inbox from the provider until the assertion holds there. */
    const onServer = (assertion: () => Promise<void>) =>
      expect(async () => {
        await refresh();
        await assertion();
      }).toPass({ timeout: 150_000, intervals: [1000, 3000, 5000] });

    const act = async (title: string, action: string) => {
      await row(title).hover();
      await row(title).getByRole("button", { name: action, exact: true }).click();
    };

    const send = async () => {
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.getByLabel("Message", { exact: true })).toBeHidden({ timeout: 60_000 });
    };

    test.skip(provider.missing.length > 0, `not set: ${provider.missing.join(", ")} (see e2e/README.md)`);

    test.beforeEach(() => {
      test.skip(Boolean(blocked), blocked);
    });

    test.beforeAll(async () => {
      session = await openPopup();
      page = session.page;
    });

    test.afterAll(async () => {
      if (!session) return;
      // Leaves the mailbox clean when an earlier step failed halfway.
      for (const title of [`Re: ${subject}`, subject]) {
        const leftover = row(title).first();
        if (await leftover.isVisible().catch(() => false)) await act(title, "Move to trash").catch(() => undefined);
      }
      await page.waitForTimeout(3000);
      await session.close();
    });

    test("signs in and loads the inbox", async () => {
      // An account added from the settings shows up there, with its address.
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      await page.getByRole("button", { name: "Add an account" }).click();
      blocked = (await provider.signIn(page)) ?? "";
      test.skip(Boolean(blocked), blocked);
      // A refused sign-in shows its reason in the popup: fail with it instead of waiting for the account.
      const refusal = page.locator(".notice");
      await expect(account(page).or(refusal).first()).toBeVisible({ timeout: 90_000 });
      if (await refusal.first().isVisible()) throw new Error(`${provider.name} sign-in was refused: ${await refusal.first().innerText()}`);
      await expect(account(page)).toHaveCount(1);
      address = (await account(page).innerText()).match(/\S+@\S+/)?.[0] ?? "";
      expect(address).toContain("@");
      await page.getByRole("button", { name: "Back to inbox" }).click();
      await refresh();
      await expect(page.locator(".notice")).toHaveCount(0);
    });

    test("sends a message to itself and receives it", async () => {
      await page.getByRole("button", { name: "New message" }).click();
      await page.getByLabel("To", { exact: true }).fill(address);
      await page.getByLabel("Subject", { exact: true }).fill(subject);
      await page.getByLabel("Message", { exact: true }).fill(text);
      await send();
      await onServer(() => expect(row(subject)).toHaveCount(1, { timeout: 1000 }));
    });

    test("opens the message and marks it read", async () => {
      await row(subject).locator(".row-main").click();
      // A body arrives as HTML in a sandboxed frame or as plain text, depending on the provider.
      await expect.poll(async () => (await page.frameLocator("iframe.body").getByText(text).count()) + (await page.locator("pre.body", { hasText: text }).count()), { timeout: 60_000 }).toBeGreaterThan(0);
      await page.getByRole("button", { name: "Back to inbox" }).click();
      await onServer(() => expect(row(subject)).not.toHaveClass(/unread/, { timeout: 1000 }));
    });

    test("marks it unread and stars it", async () => {
      await act(subject, "Mark as unread");
      await onServer(() => expect(row(subject)).toHaveClass(/unread/, { timeout: 1000 }));
      await act(subject, "Star");
      await onServer(() => expect(row(subject).locator(".starred")).toBeVisible({ timeout: 1000 }));
    });

    test("replies to it", async () => {
      await row(subject).locator(".row-main").click();
      await page.getByRole("button", { name: "Reply", exact: true }).click();
      await expect(page.getByLabel("To", { exact: true })).toHaveValue(address);
      await expect(page.getByLabel("Subject", { exact: true })).toHaveValue(`Re: ${subject}`);
      await page.getByLabel("Message", { exact: true }).fill(answer);
      await send();
      await onServer(() => expect(row(`Re: ${subject}`)).toHaveCount(1, { timeout: 1000 }));
    });

    test("moves both messages to the trash", async () => {
      for (const title of [`Re: ${subject}`, subject]) {
        await act(title, "Move to trash");
        await onServer(() => expect(row(title)).toHaveCount(0, { timeout: 1000 }));
      }
    });
  });
}
