// Captures the popup on demo data: node scripts/demo-shots.mjs <output folder>
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as openpgp from "openpgp";
import { chromium } from "playwright";
import { createMock, GMAIL_EMAIL, OUTLOOK_EMAIL, PROTON_EMAIL, PROTON_PASSWORD, startMockServer } from "../test/mock-server.mjs";

const EXTENSION_ID = "eaknhkfmeheceiemlggiilgbocimjjmb";
const out = process.argv[2];
mkdirSync(out, { recursive: true });

const SHOWN = { [GMAIL_EMAIL]: "alex.mailmingo@gmail.com", [OUTLOOK_EMAIL]: "alex.mailmingo@outlook.com", [PROTON_EMAIL]: "alex.mailmingo@proton.me" };
const swap = (text, map) => Object.entries(map).reduce((value, [from, to]) => value.split(from).join(to), text);
const BACK = Object.fromEntries(Object.entries(SHOWN).map(([a, b]) => [b, a]));

const mock = await createMock();
const b64 = (text) => Buffer.from(text).toString("base64url");
const today = new Date();
const now = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 16, 40).getTime();
const min = 60_000;

const gmail = (id, minutesAgo, from, subject, snippet, labels, html) => ({
  id,
  threadId: `t-${id}`,
  labelIds: ["INBOX", ...labels],
  snippet,
  internalDate: String(now - minutesAgo * min),
  payload: {
    mimeType: "text/html",
    headers: [
      { name: "From", value: from },
      { name: "To", value: GMAIL_EMAIL },
      { name: "Subject", value: subject },
      { name: "Message-ID", value: `<${id}@example.com>` },
      { name: "Content-Type", value: 'text/html; charset="UTF-8"' },
    ],
    body: { data: b64(html ?? `<p>${snippet}</p>`) },
  },
});

mock.state.gmail = [
  gmail(
    "g1",
    8,
    "Maya Chen <maya.chen@example.com>",
    "Design review moved to Thursday",
    "Hi Alex, the review is now on Thursday at 14:00. I have attached the updated mockups",
    ["UNREAD"],
    `<div style="font-family:system-ui,sans-serif;font-size:14px;line-height:1.55">
<p>Hi Alex,</p>
<p>The design review is now on <b>Thursday at 14:00</b>, same room. Two things changed since last week:</p>
<ul><li>the onboarding flow is down to three screens;</li><li>the settings page has the new account colours.</li></ul>
<p>The updated mockups are in the shared folder. Could you look at the empty states before we meet?</p>
<p><img src="https://images.example.com/mockup-preview.png" alt="" width="320"></p>
<p>Thanks,<br>Maya</p></div>`,
  ),
  gmail("g2", 42, "Daniel Okafor <daniel.okafor@example.com>", "Re: Q3 budget draft", "Looks good to me. One question about the travel line before I sign off", ["UNREAD"]),
  gmail("g3", 3 * 60 + 5, "Trailhead Travel <bookings@example.com>", "Your booking is confirmed: Lisbon, 14-18 May", "Thank you for your booking. Your confirmation number is TH-48213", ["STARRED"]),
  gmail("g4", 27 * 60, "Sofia Rossi <sofia.rossi@example.com>", "Photos from Saturday", "Finally sorted them! The ones from the lake turned out great", []),
];

const person = (name, address) => ({ emailAddress: { name, address } });
const outlook = (id, minutesAgo, name, address, subject, preview, extra) => ({
  id: `${id}=`,
  conversationId: `c-${id}`,
  folder: "inbox",
  subject,
  bodyPreview: preview,
  from: person(name, address),
  toRecipients: [person("Alex", OUTLOOK_EMAIL)],
  ccRecipients: [],
  replyTo: [],
  receivedDateTime: new Date(now - minutesAgo * min).toISOString(),
  isRead: true,
  flag: { flagStatus: "notFlagged" },
  hasAttachments: false,
  internetMessageId: `<${id}@example.com>`,
  body: { contentType: "html", content: `<p>${preview}</p>` },
  ...extra,
});

mock.state.outlook = [
  outlook("o1", 80, "Priya Nair", "priya.nair@example.com", "Contract for signature", "Please find the final version attached. Legal has approved the changes", { isRead: false, hasAttachments: true }),
  outlook("o2", 5 * 60 + 12, "IT Service Desk", "servicedesk@example.com", "Scheduled maintenance on Sunday", "The VPN will be unavailable on Sunday from 06:00 to 08:00", {}),
  outlook("o3", 26 * 60, "Tom Becker", "tom.becker@example.com", "Lunch on Friday?", "The new place by the station finally opened. Are you in?", { flag: { flagStatus: "flagged" } }),
];

const seal = async (text) => openpgp.encrypt({ message: await openpgp.createMessage({ text }), encryptionKeys: await openpgp.readKey({ armoredKey: mock.state.keys.addressKey.publicKey }) });
const proton = async (id, minutesAgo, name, address, subject, text, extra) => ({
  ID: id,
  ConversationID: `c-${id}`,
  Subject: subject,
  Unread: 0,
  Sender: { Name: name, Address: address },
  ToList: [{ Name: "", Address: PROTON_EMAIL }],
  CCList: [],
  ReplyTos: [],
  Time: Math.floor((now - minutesAgo * min) / 1000),
  NumAttachments: 0,
  LabelIDs: ["0"],
  MIMEType: "text/plain",
  Body: await seal(text),
  ...extra,
});

mock.state.proton = [
  await proton("p1", 2 * 60 + 10, "Lena Fischer", "lena.fischer@example.com", "Notes from the call", "Here is what we agreed on, so nothing gets lost before Monday.", { Unread: 1 }),
  await proton("p2", 7 * 60 + 30, "Jonas Weber", "jonas.weber@example.com", "Flat viewing on Tuesday", "Tuesday at 18:30 works for the landlord. I will send the address tomorrow.", {}),
  await proton("p3", 50 * 60, "Riverside Dental", "reception@example.com", "Appointment reminder", "This is a reminder of your appointment on 22 May at 09:15.", { LabelIDs: ["0", "10"] }),
];

// The mock keeps its own test addresses; the extension sees the demo ones.
const handle = mock.handle;
mock.handle = (method, url, headers, body) => {
  const reply = handle(method, swap(url, BACK), headers, body === undefined ? undefined : JSON.parse(swap(JSON.stringify(body), BACK)));
  return { ...reply, ...(reply.location ? { location: swap(reply.location, SHOWN) } : {}), ...(reply.body === undefined ? {} : { body: JSON.parse(swap(JSON.stringify(reply.body), SHOWN)) }) };
};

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
    WXT_GOOGLE_CLIENT_ID: "demo-client-id",
    WXT_MICROSOFT_CLIENT_ID: "demo-client-id",
  },
});
const extension = resolve(".output/chrome-mv3-smoke");
const profile = mkdtempSync(join(tmpdir(), "mailmingo-demo-"));
const context = await chromium.launchPersistentContext(profile, {
  channel: "chromium",
  headless: true,
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`, "--lang=en-US"],
});

try {
  context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.clock.setFixedTime(new Date(now));
  await page.setViewportSize({ width: 440, height: 580 });
  await page.goto(`chrome-extension://${EXTENSION_ID}/popup.html`);
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const rows = page.locator(".row");
  const back = page.getByRole("button", { name: "Back to inbox" });

  await page.getByRole("button", { name: "Add an account" }).click();
  if (await page.getByLabel("Google OAuth client ID").count()) await page.getByLabel("Google OAuth client ID").fill("demo-client-id");
  await page.getByRole("button", { name: "Sign in with Google" }).click();
  await page.locator(".accounts li", { hasText: SHOWN[GMAIL_EMAIL] }).waitFor();

  if (await page.getByLabel("Microsoft application (client) ID").count()) await page.getByLabel("Microsoft application (client) ID").fill("demo-client-id");
  await page.getByRole("button", { name: "Sign in with Microsoft" }).click();
  await page.locator(".accounts li", { hasText: SHOWN[OUTLOOK_EMAIL] }).waitFor();

  await page.getByRole("button", { name: "Sign in to Proton" }).click();
  await page.getByLabel("Email or username").fill(SHOWN[PROTON_EMAIL]);
  await page.getByLabel("Password", { exact: true }).fill(PROTON_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.locator(".accounts li", { hasText: SHOWN[PROTON_EMAIL] }).waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector("main").scrollTo(0, 0));
  await page.waitForTimeout(200);
  await shot("settings");

  await back.click();
  await rows.nth(9).waitFor();
  await page.waitForTimeout(500);
  await page.evaluate(() => document.querySelector("main").scrollTo(0, 0));
  await page.waitForTimeout(200);
  await shot("inbox");

  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(400);
  await shot("inbox-dark");
  await page.emulateMedia({ colorScheme: "light" });

  await page.locator(".row", { hasText: "Design review moved" }).locator(".row-main").click();
  await page.frameLocator("iframe.body").getByText("Hi Alex").waitFor();
  await page.waitForTimeout(500);
  await shot("message");

  await back.click();
  await rows.first().waitFor();
  await page.getByRole("button", { name: "New message" }).click();
  await page.getByLabel("To", { exact: true }).fill("maya.chen@example.com");
  await page.getByLabel("Subject", { exact: true }).fill("Empty states: notes before Thursday");
  await page.getByLabel("Message", { exact: true }).fill("Hi Maya,\n\nI went through the empty states. Two notes:\n\n1. The inbox one could say what to do next.\n2. The account list looks great with the new colours.\n\nSee you on Thursday,\nAlex");
  await page.waitForTimeout(300);
  await shot("compose");
} finally {
  await context.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
