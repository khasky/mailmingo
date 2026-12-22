// SPDX-License-Identifier: GPL-3.0-or-later

// End-to-end check in a real Chromium: builds the extension against the local
// mock of Gmail and Proton (test/mock-server.mjs), loads it, and drives the
// popup through adding both accounts, reading, replying and sending.
// Usage: pnpm smoke [--headed] [--screenshots <dir>]
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright";
import { createMock, GMAIL_EMAIL, OUTLOOK_EMAIL, PROTON_EMAIL, PROTON_PASSWORD, startMockServer } from "../test/mock-server.mjs";

const EXTENSION_ID = "eaknhkfmeheceiemlggiilgbocimjjmb";
const headed = process.argv.includes("--headed");
const shotsFlag = process.argv.indexOf("--screenshots");
const shotsDir = shotsFlag === -1 ? undefined : process.argv[shotsFlag + 1];

let step = 0;
function check(condition, label) {
  if (!condition) throw new Error(`FAILED: ${label}`);
  console.log(`ok ${++step} - ${label}`);
}

const mock = await createMock();
const server = await startMockServer(mock);
const base = `http://127.0.0.1:${server.port}`;

execFileSync(process.execPath, ["node_modules/wxt/bin/wxt.mjs", "build", "-b", "chrome", "--mode", "smoke"], {
  stdio: "ignore",
  env: {
    ...process.env,
    WXT_GMAIL_API: `${base}/gmail`,
    WXT_GOOGLE_AUTH_URL: `${base}/oauth/auth`,
    WXT_MICROSOFT_AUTH_URL: `${base}/oauth/microsoft`,
    WXT_GRAPH_API: `${base}/graph`,
    WXT_PROTON_API: `${base}/proton`,
    WXT_EXTRA_HOSTS: "http://127.0.0.1/*",
    WXT_GOOGLE_CLIENT_ID: "built-in-id",
    WXT_MICROSOFT_CLIENT_ID: "built-in-id",
  },
});
const extension = resolve(".output/chrome-mv3-smoke");

const profile = mkdtempSync(join(tmpdir(), "mailmingo-smoke-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: !headed,
  // The checks look for the English interface, whatever language the machine runs in.
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--lang=en-US"],
});

try {
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);
  await page.setViewportSize({ width: 440, height: 580 });
  await page.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
  const shot = async (name) => shotsDir && (await page.screenshot({ path: join(shotsDir, `${name}.png`) }));
  const rows = page.locator(".row");
  const back = page.getByRole("button", { name: "Back to inbox" });
  const provider = (name) => page.locator(".provider", { hasText: name });

  await page.getByText("No mail accounts yet.").waitFor();
  check(true, "the popup opens with no accounts");

  // --- Add Gmail through the web auth flow ---
  await page.getByRole("button", { name: "Add an account" }).click();
  await provider("Gmail").click();
  await rows.first().waitFor();
  check(true, "Gmail account added through launchWebAuthFlow");

  // --- Add Proton: a wrong password first, then the right one ---
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".accounts li", { hasText: GMAIL_EMAIL }).waitFor();
  await page.getByRole("button", { name: "Add an account" }).click();
  await provider("Proton Mail").click();
  await page.getByLabel("Email or username").fill(PROTON_EMAIL);
  await page.getByLabel("Password", { exact: true }).fill("not the password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".notice", { hasText: "Proton did not accept the email, password or two-factor code." }).waitFor();
  check(true, "a wrong Proton password shows an error");
  mock.state.captcha = "required";
  await page.getByLabel("Password", { exact: true }).fill(PROTON_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const verify = page.getByRole("link", { name: "Open Proton’s verification page" });
  await verify.waitFor();
  check((await verify.getAttribute("href")) === `https://verify.proton.me/?methods=captcha&token=${mock.state.captchaToken}`, "a CAPTCHA demand links to Proton's verification page");
  await shot("captcha");
  mock.state.captcha = "solved";
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".accounts li", { hasText: PROTON_EMAIL }).waitFor();
  check(true, "Proton account added (SRP sign-in and key unlock in the service worker)");
  await shot("settings");

  // --- The merged inbox ---
  await back.click();
  await rows.nth(3).waitFor();
  check((await rows.count()) === 4, "the inbox lists the messages of both accounts");
  check((await page.locator(".row.unread").count()) === 2, "unread messages are marked");
  check((await rows.first().innerText()).includes("Алиса"), "the newest message comes first, with its decoded sender name");
  check((await page.locator(".chip").count()) === 3, "there is a filter for all accounts and one per account");
  check((await worker.evaluate(() => chrome.action.getBadgeText({}))) === "2", "the toolbar badge shows the unread total");
  await shot("inbox");

  // --- A message can be opened in the provider's own web app ---
  await rows.first().hover();
  const [site] = await Promise.all([context.waitForEvent("page"), rows.first().getByRole("button", { name: "Open in Gmail" }).click()]);
  check(site.url().startsWith("https://mail.google.com/mail/?authuser=") || site.url().includes("accounts.google.com"), "a message opens on the provider's site in a new tab");
  await site.close();
  await page.bringToFront();

  // --- Read an encrypted Proton message; opening it marks it read, with the earlier mail of its conversation ---
  const earlier = { ...mock.state.proton[0], ID: "p0", LabelIDs: ["6"], Time: mock.state.proton[0].Time - 60 };
  mock.state.proton.push(earlier);
  await page.locator(".row", { hasText: "Welcome aboard" }).locator(".row-main").click();
  await page.frameLocator("iframe.body").getByText("Hello from").waitFor();
  check(true, "a Proton message is decrypted and shown");
  await shot("message");
  for (let i = 0; i < 50 && mock.state.proton[0].Unread; i++) await page.waitForTimeout(100);
  check(mock.state.proton[0].Unread === 0, "opening it marks it read on the server");
  for (let i = 0; i < 50 && earlier.Unread; i++) await page.waitForTimeout(100);
  check(earlier.Unread === 0, "and the earlier message of its conversation too");

  // --- Reply from Proton ---
  await page.getByRole("button", { name: "Reply" }).click();
  check((await page.getByLabel("To", { exact: true }).inputValue()) === "carol@proton.test", "a reply is addressed to the sender");
  check((await page.getByLabel("Subject", { exact: true }).inputValue()) === "Re: Welcome aboard", "and keeps the subject");
  await page.getByLabel("Message", { exact: true }).fill("Thanks, Carol!");
  await shot("compose");
  await page.getByRole("button", { name: "Send" }).click();
  await rows.first().waitFor();
  check(mock.state.protonSent.length === 1 && mock.state.protonSent[0].draft.ParentID === "p1", "the reply reaches Proton as an encrypted package");
  check((await worker.evaluate(() => chrome.action.getBadgeText({}))) === "1", "the badge follows the read state");

  // --- Gmail: remote images blocked, then archive ---
  await page.locator(".row", { hasText: "Quarterly report" }).locator(".row-main").click();
  await page.getByText("Remote images are hidden.").waitFor();
  const srcdoc = await page.locator("iframe.body").getAttribute("srcdoc");
  check(srcdoc.includes('img-src data:"') && (await page.locator("iframe.body").getAttribute("sandbox")) === "allow-popups allow-popups-to-escape-sandbox", "mail HTML is sandboxed and remote images are blocked");
  await page.getByRole("button", { name: "Archive" }).click();
  await page.locator(".row", { hasText: "Quarterly report" }).waitFor({ state: "detached" });
  check(!mock.state.gmail[0].labelIds.includes("INBOX") && (await rows.count()) === 3, "archiving removes the message from the inbox");

  // --- Opening and leaving an empty editor leaves nothing behind ---
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByLabel("To", { exact: true }).waitFor();
  await back.click();
  await page.reload();
  await rows.first().waitFor();
  check((await page.getByLabel("To", { exact: true }).count()) === 0, "an untouched new message does not reopen with the popup");

  // --- Leaving a started message keeps it behind the compose button, without reopening it ---
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByLabel("Subject", { exact: true }).fill("Parked");
  await back.click();
  // Leaving the editor saves asynchronously; reloading sooner than a person could would race it.
  await page.waitForFunction(async () => (await chrome.storage.local.get("draft")).draft?.parked === true);
  await page.reload();
  await rows.first().waitFor();
  check((await page.getByLabel("To", { exact: true }).count()) === 0, "a message left with Back does not reopen with the popup");
  await page.getByRole("button", { name: "New message" }).click();
  check((await page.getByLabel("Subject", { exact: true }).inputValue()) === "Parked", "but its text is back when composing again");
  await page.getByRole("button", { name: "Discard" }).click();

  // --- A draft survives the popup closing, then is sent from Gmail ---
  await page.getByRole("button", { name: "New message" }).click();
  await page.locator(".compose select").selectOption({ label: GMAIL_EMAIL });
  await page.getByLabel("To", { exact: true }).fill("bob@example.com");
  await page.getByLabel("Subject", { exact: true }).fill("Привет");
  await page.getByLabel("Message", { exact: true }).fill("Написано в расширении.");
  await page.reload();
  check((await page.getByLabel("Subject", { exact: true }).inputValue()) === "Привет", "a draft is still there after the popup is reopened");
  await page.getByRole("button", { name: "Send" }).click();
  await rows.first().waitFor();
  check(mock.state.gmailSent.length === 1 && mock.state.gmailSent[0].raw.includes("To: bob@example.com"), "a new message is sent through Gmail");

  // --- New mail: the background poll announces it ---
  mock.state.gmail.push({ ...mock.state.gmail[1], id: "g3", threadId: "t3", labelIds: ["INBOX", "UNREAD"], internalDate: String(Date.now()) });
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.locator(".row.unread").first().waitFor();
  const notifications = await worker.evaluate(() => chrome.notifications.getAll());
  check(
    Object.keys(notifications).some((id) => id.endsWith(":g3")),
    "new mail raises a notification",
  );

  // --- The side panel shows the same app ---
  await page.goto(`chrome-extension://${EXTENSION_ID}/sidepanel.html`);
  await rows.nth(2).waitFor();
  check((await page.getByRole("button", { name: "Open in the side panel" }).count()) === 0, "the side panel page renders the inbox");

  // --- Removing an account signs it out ---
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator(".accounts li", { hasText: PROTON_EMAIL }).getByRole("button", { name: "Remove" }).click();
  await page.locator(".accounts li", { hasText: PROTON_EMAIL }).waitFor({ state: "detached" });
  check(mock.state.protonSessions.size === 0, "removing the Proton account ends its session on the server");

  // --- Outlook: sign in, read, star, reply ---
  const ownId = page.getByLabel("Microsoft application (client) ID");
  check(!(await ownId.isVisible()), "the client ID fields are folded away");
  await page.getByText("Your own OAuth client (advanced)").click();
  check((await ownId.inputValue()) === "" && (await ownId.getAttribute("placeholder")) === "Built-in", "an empty client ID field stands for the built-in client");
  await ownId.fill("smoke-microsoft-id");
  await ownId.blur();
  await page.waitForFunction(async () => (await chrome.storage.local.get("settings")).settings?.microsoftClientId === "smoke-microsoft-id");
  await page.getByRole("button", { name: "Add an account" }).click();
  await provider("Outlook").click();
  await page.locator(".accounts li", { hasText: OUTLOOK_EMAIL }).waitFor();
  check(true, "Outlook account added through launchWebAuthFlow");
  await back.click();
  const invoice = rows.filter({ hasText: "Invoice 42" });
  await invoice.waitFor();
  check((await rows.filter({ hasText: "dave@example.com" }).count()) === 1, "the Outlook inbox is listed");
  await invoice.hover();
  await invoice.getByRole("button", { name: "Star", exact: true }).click();
  for (let i = 0; i < 50 && mock.state.outlook[0].flag.flagStatus !== "flagged"; i++) await page.waitForTimeout(100);
  check(mock.state.outlook[0].flag.flagStatus === "flagged", "starring flags the message in Outlook");
  await invoice.click();
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await page.locator(".compose textarea").fill("Paid, thanks");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await rows.first().waitFor();
  check(mock.state.outlook[0].isRead === true, "opening an Outlook message marks it read");
  check(mock.state.outlookSent.length === 1 && mock.state.outlookSent[0].replyTo === "o1=" && mock.state.outlookSent[0].message.body.content.startsWith("Paid, thanks"), "a reply goes out through Outlook");

  // --- A reply can leave from another account, as a new conversation ---
  await rows.filter({ hasText: "dave@example.com" }).click();
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await page.locator(".compose select").selectOption({ label: GMAIL_EMAIL });
  await page.locator(".compose textarea").fill("From the other mailbox");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await rows.first().waitFor();
  const crossed = mock.state.gmailSent.at(-1);
  check(mock.state.gmailSent.length === 2 && crossed.raw.includes("To: dave@example.com") && !crossed.threadId && !/In-Reply-To/i.test(crossed.raw) && mock.state.outlookSent.length === 1, "a reply can be sent from another account, unthreaded");

  // --- An unfinished reply waits behind its own message, not behind "New message" ---
  await rows.filter({ hasText: "dave@example.com" }).click();
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  await page.locator(".compose textarea").fill("Half a reply");
  await back.click();
  await page.waitForFunction(async () => (await chrome.storage.local.get("draft")).draft?.parked === true);
  await page.getByRole("button", { name: "New message" }).click();
  check((await page.getByLabel("To", { exact: true }).inputValue()) === "" && (await page.getByLabel("Subject", { exact: true }).inputValue()) === "", '"New message" opens an empty message while a reply is unfinished');
  await back.click();
  await rows.filter({ hasText: "dave@example.com" }).click();
  await page.getByRole("button", { name: "Reply", exact: true }).click();
  check((await page.locator(".compose textarea").inputValue()) === "Half a reply", "replying to the same message brings the unfinished reply back");
  await page.getByRole("button", { name: "Discard" }).click();

  // --- An account's colour can be changed, and the unread dot is not an account colour ---
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel(`Colour of ${GMAIL_EMAIL}`).fill("#ff0080");
  await back.click();
  const gmailRow = rows
    .filter({ hasText: "Алиса" })
    .or(rows.filter({ hasText: "Bob" }))
    .first();
  await page.waitForFunction(() => [...document.querySelectorAll(".chip .dot")].some((dot) => getComputedStyle(dot).backgroundColor === "rgb(255, 0, 128)"));
  check((await gmailRow.locator(".stripe").evaluate((stripe) => getComputedStyle(stripe).backgroundColor)) === "rgb(255, 0, 128)", "a chosen account colour shows in the filter and on the account's messages");
  const colours = await page.evaluate(() => {
    const unread = document.querySelector(".row.unread .sender");
    return { dot: unread && getComputedStyle(unread, "::before").backgroundColor, accounts: [...document.querySelectorAll(".chip .dot")].map((dot) => getComputedStyle(dot).backgroundColor) };
  });
  check(colours.dot && !colours.accounts.includes(colours.dot), "the unread dot differs from every account colour");

  // --- A long inbox comes 20 messages at a time, with "Load more" under the last one ---
  const lunch = mock.state.outlook.find((message) => message.id === "o2=");
  for (let i = 0; i < 50; i++) mock.state.outlook.push({ ...lunch, id: `bulk${i}=`, folder: "inbox", subject: `Bulk ${i}`, isRead: true, receivedDateTime: new Date(Date.now() - (i + 2) * 86_400_000).toISOString() });
  const outlookTotal = mock.state.outlook.filter((message) => message.folder === "inbox").length;
  const bulk = rows.filter({ hasText: /Bulk \d+/ });
  const loadMore = page.locator(".more button");
  /** Waits until that many Outlook messages are stored and the list has caught up. */
  const outlookLoaded = async (count) => {
    await page.waitForFunction(async (wanted) => (await chrome.storage.local.get("inbox")).inbox.messages.filter((message) => message.accountId.startsWith("outlook:")).length === wanted, count);
    await page.waitForFunction(() => !document.querySelector(".more button")?.disabled);
  };
  // A list stored by a version without paging has more than a page and no cursor: it must not pass for a whole inbox.
  await worker.evaluate(async () => {
    const { inbox } = await chrome.storage.local.get("inbox");
    const sample = inbox.messages.find((message) => message.accountId.startsWith("outlook:"));
    delete inbox.next;
    delete inbox.ended;
    inbox.messages.push({ ...sample, id: "from-an-older-version", date: 1 });
    await chrome.storage.local.set({ inbox });
  });
  await page.getByRole("button", { name: "Refresh" }).click();
  await outlookLoaded(20);
  await loadMore.waitFor();
  const firstPage = await bulk.count();
  check(firstPage > 0 && firstPage < 50, "a long inbox shows its first 20 messages and a Load more button");
  check(
    await page
      .locator(".list > li")
      .last()
      .evaluate((item) => item.classList.contains("more")),
    "the button sits under the last message",
  );

  // All accounts: the next page comes from the account whose loaded mail ends first.
  await loadMore.click();
  await outlookLoaded(40);
  check((await bulk.count()) === firstPage + 20 && (await loadMore.count()) === 1, "in the merged inbox Load more adds the next 20 of the account that holds the list back");

  // One account: its own next page.
  await page.locator(".chip", { hasText: OUTLOOK_EMAIL }).click();
  check((await rows.count()) === 40, "one account's view shows everything loaded for it");
  await loadMore.click();
  await outlookLoaded(outlookTotal);
  await page.locator(".more").waitFor({ state: "detached" });
  check((await rows.count()) === outlookTotal, "Load more in one account's view adds its next page and goes away at the end");

  await page.locator(".chip", { hasText: "All" }).click();
  check((await bulk.count()) === 50 && (await loadMore.count()) === 0, "the merged inbox then shows all of it, with no button");
  await page.getByRole("button", { name: "Refresh" }).click();
  await page.waitForFunction(() => !document.querySelector('button[aria-label="Refresh"]')?.disabled);
  check((await bulk.count()) === 50, "a refresh keeps the loaded pages");

  // --- Theme: follows the system by default, can be forced, and is kept ---
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const themeAttribute = () => page.evaluate(() => document.documentElement.dataset.theme ?? "");
  await page.emulateMedia({ colorScheme: "dark" });
  const systemDark = await background();
  await page.emulateMedia({ colorScheme: "light" });
  const systemLight = await background();
  check((await themeAttribute()) === "" && systemDark !== systemLight, "the theme follows the system by default");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Theme").selectOption("dark");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  check((await background()) === systemDark, "choosing Dark overrides a light system");
  await page.reload();
  check((await themeAttribute()) === "dark" && (await background()) === systemDark, "the chosen theme is applied when the popup opens again");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByLabel("Theme").selectOption("light");
  await page.waitForFunction(() => document.documentElement.dataset.theme === "light");
  await page.emulateMedia({ colorScheme: "dark" });
  check((await background()) === systemLight, "choosing Light overrides a dark system");

  console.log(`\nAll ${step} checks passed.`);
} finally {
  await context.close();
  server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
