<h1 align="center">
  <img src="assets/icon.svg" alt="" width="96" height="96" /><br />
  Mailmingo
</h1>

<div align="center">

A free, open source browser extension that puts your Gmail, Outlook and Proton Mail accounts into one inbox in the toolbar or the side panel. Read, reply and send without opening the mail sites.

[![License: GPL-3.0-or-later](https://img.shields.io/badge/license-GPL--3.0--or--later-green.svg)](LICENSE) [![Version](https://img.shields.io/github/v/release/khasky/mailmingo?sort=semver&color=blue&label=version)](https://github.com/khasky/mailmingo/releases/latest) [![GitHub issues](https://img.shields.io/github/issues/khasky/mailmingo)](https://github.com/khasky/mailmingo/issues) [![CI](https://github.com/khasky/mailmingo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/khasky/mailmingo/actions/workflows/ci.yml) [![Security](https://github.com/khasky/mailmingo/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/khasky/mailmingo/actions/workflows/security.yml) [![Sponsor](https://img.shields.io/badge/sponsor-%E2%9D%A4-ea4aaa.svg?logo=githubsponsors&logoColor=white)](https://github.com/sponsors/khasky) [![Emojery](https://api.emojery.app/badge/github/khasky/mailmingo.svg)](https://emojery.app/react?t=github/khasky/mailmingo)

[Website](https://mailmingo.org) · [Features](#features) · [Screenshots](#screenshots) · [Supported providers](#supported-providers) · [Install](#install) · [Connect your accounts](#connect-your-accounts) · [Build from source](#build-from-source-and-development) · [Contributing](#contributing) · [Security](#security) · [Support](#support) · [License](#license)

</div>

## Features

- **One merged inbox** for all accounts, with a filter and a colour per account.
- **Any number of accounts** of each provider, side by side.
- **Read in place.** Mail HTML runs in a sandboxed frame with scripts off, and remote images stay blocked until you allow them.
- **Write and reply** in plain text, from any of your accounts. A draft survives the popup closing.
- **Message actions:** mark read or unread, star, archive, move to trash, open on the provider's site. Reading a message also marks the earlier ones in its conversation as read.
- **Unread count** on the toolbar icon and a notification for new mail, checked every minute.
- **20 messages at a time:** "Load more" under the last message fetches the next page.
- **Toolbar popup or side panel**, light, dark or system theme.
- **26 interface languages**, following the language of the browser; see [docs/localization.md](docs/localization.md).
- **No server of its own.** The extension talks to the mail providers directly; nothing passes through a Mailmingo backend, because there is none.

Mailmingo is at an early stage. It is published for [Chrome](https://chromewebstore.google.com/detail/mailmingo/bilhmihhmbbbdhdobidgbhijijnppgbn), [Edge](https://microsoftedge.microsoft.com/addons/detail/mailmingo/ecgneonmbalokiohhggeffbibmfmjmnm), [Thunderbird](https://addons.thunderbird.net/thunderbird/addon/mailmingo/) and [Firefox](https://addons.mozilla.org/firefox/addon/mailmingo/); the Opera listing is in review.

## Screenshots

The screenshots show demo accounts and messages, captured by `scripts/demo-shots.mjs`.

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <strong>The merged inbox</strong><br /><br />
      <img src="assets/screenshots/inbox.png" alt="Inbox with messages from three accounts, each marked with its colour" width="330" /><br /><br />
      Every account in one list; the chips on top filter by account, a dot marks unread mail.
    </td>
    <td width="50%" align="center" valign="top">
      <strong>Reading a message</strong><br /><br />
      <img src="assets/screenshots/message.png" alt="An open message with remote images blocked" width="330" /><br /><br />
      Click a row to read it in place. The buttons reply, open the message on the provider site, star, mark unread, archive and delete.
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <strong>Writing a message</strong><br /><br />
      <img src="assets/screenshots/compose.png" alt="New message form with the sending account selected" width="330" /><br /><br />
      The pencil button opens a new message; choose the account to send from.
    </td>
    <td width="50%" align="center" valign="top">
      <strong>Dark theme</strong><br /><br />
      <img src="assets/screenshots/inbox-dark.png" alt="The inbox in the dark theme" width="330" /><br /><br />
      The theme follows the system or is set in the settings.
    </td>
  </tr>
</table>

## Supported providers

An extension can only make HTTP requests, so it can reach a mailbox only where the provider has an HTTP API.

| Provider | Access | Status |
| --- | --- | --- |
| Gmail | Gmail REST API | supported |
| Outlook.com, Hotmail, Live, Microsoft 365 | Microsoft Graph | supported |
| Proton Mail | the private API of Proton's web app | supported, with [caveats](#proton-mail) |
| Yahoo, AOL, iCloud, Yandex, Mail.ru, GMX, any other IMAP server | IMAP and SMTP only | not supported |

IMAP and SMTP need raw TCP connections, which no browser gives to an extension. Supporting those providers would take a helper outside the browser: a small local program reached through native messaging, or a hosted IMAP-to-HTTP bridge that would see the mail and the passwords.

## Install

### From the stores

| Store | Covers |
| --- | --- |
| [Chrome Web Store](https://chromewebstore.google.com/detail/mailmingo/bilhmihhmbbbdhdobidgbhijijnppgbn) | Chrome, Brave, Opera, Vivaldi, Arc and other Chromium browsers |
| [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mailmingo/ecgneonmbalokiohhggeffbibmfmjmnm) | Microsoft Edge |
| [Thunderbird Add-ons](https://addons.thunderbird.net/thunderbird/addon/mailmingo/) | Thunderbird 140 or later |
| [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/mailmingo/) | Firefox 140 or later |
| [Opera add-ons](https://addons.opera.com/extensions/details/mailmingo/) | Opera |

### Browsers

| Browser | Gmail and Outlook | Proton Mail |
| --- | --- | --- |
| Chrome, Edge, Brave and other Chromium browsers | yes | yes |
| Firefox | yes, after adding its redirect URI | yes |
| Thunderbird | yes, after adding its redirect URI | yes |
| Safari | no | yes |

- Gmail and Outlook sign in through the browser's web auth flow (`identity.launchWebAuthFlow`). Safari has none, so only Proton works there.
- With an OAuth client of your own, register the redirect URI of every browser you use: it differs between Chrome, Edge, Firefox and an unpacked build. The settings page shows the current one.
- Thunderbird runs the Firefox package. It has no side panel, so Mailmingo opens there as a toolbar popup.
- The colours use the CSS `light-dark()` function: Chrome and Edge 123+, Safari 17.5+. The Firefox package asks for Firefox 140 or later.

### From source

Build it and load it as an unpacked add-on: see [Build from source and development](#build-from-source-and-development) below.

## Connect your accounts

Press "Add an account" in the empty inbox or in the settings (the sliders icon) and choose the mail service. What each permission in the manifest is for is in [docs/permissions.md](docs/permissions.md).

### Gmail

The store and release builds come with a built-in client ID: choose Gmail and sign in on Google's page. Until Google verifies the Mailmingo app, Google first shows a "Google hasn't verified this app" page, which you can pass, and lets in at most 100 accounts in total. To use an OAuth client of your own, or in a build from source:

1. In [Google Cloud Console](https://console.cloud.google.com/) create a project and enable the Gmail API.
2. Configure the OAuth consent screen and add your Google accounts as test users.
3. Create an OAuth client of type "Web application". As "Authorized redirect URI" enter the URL the extension shows in its settings, under "Your own OAuth client". It depends on where the extension came from:
   - Chrome Web Store: `https://bilhmihhmbbbdhdobidgbhijijnppgbn.chromiumapp.org/`
   - Edge Add-ons: `https://ecgneonmbalokiohhggeffbibmfmjmnm.chromiumapp.org/`
   - an unpacked Chromium build: `https://eaknhkfmeheceiemlggiilgbocimjjmb.chromiumapp.org/`, because its manifest pins the extension ID
4. Paste the client ID into the same section of the settings, then add the Gmail account. An empty field means the built-in client. To bake it into a build instead, copy `.env.example` to `.env` and set `WXT_GOOGLE_CLIENT_ID`.

The extension asks for the `gmail.modify` scope: read, label, trash and send.

Google's flow for browser-only clients issues no refresh token. An access token lasts an hour and is renewed silently while you stay signed in to that Google account in the browser; after that the account is marked "signed out" and you add it again.

### Outlook

Works for Outlook.com, Hotmail, Live and Microsoft 365 mailboxes. The store and release builds come with a built-in client ID: choose Outlook and sign in on Microsoft's page. To use an app registration of your own, or in a build from source:

1. In the [Microsoft Entra admin center](https://entra.microsoft.com), register an app that accepts personal and work accounts.
2. Add a "Single-page application" platform with the redirect URI shown in the extension's settings, under "Your own OAuth client", and allow access tokens for the implicit flow.
3. Paste the application (client) ID into the same section, or set `WXT_MICROSOFT_CLIENT_ID` in `.env` before building.

The extension asks for `User.Read`, `Mail.ReadWrite` and `Mail.Send`. As with Gmail, there is no refresh token: the hourly token is renewed silently while you stay signed in to that Microsoft account in the browser. A reply keeps the subject of the message it answers.

### Proton Mail

Enter your Proton email, password and, if enabled, the two-factor code. Proton has no public API, so the extension talks to the one Proton's own web app uses:

- The password never leaves the extension: sign-in uses SRP, and mail is decrypted locally with OpenPGP.js.
- By default the session stays in memory and ends when the browser closes. "Stay signed in" stores the session and the key password on disk.
- Proton may demand a CAPTCHA. The extension then links to Proton's verification page; complete it and sign in again.
- Not supported: accounts with a separate mailbox password, security keys as the only second factor, attachments, PGP/MIME mail from outside Proton.
- Because the API is private, Proton can change it without notice.

## Build from source and development

### Tech stack

- [WXT](https://wxt.dev/) (Manifest V3; Manifest V2 for Firefox and Safari)
- [Preact](https://preactjs.com/)
- TypeScript
- [Vitest](https://vitest.dev/) and [Playwright](https://playwright.dev/)

Builds for Chrome, Edge, Firefox, and Safari from one codebase.

### Prerequisites

- [Node.js](https://nodejs.org/) 24 or newer
- [pnpm](https://pnpm.io/installation), pinned via `packageManager` in `package.json`; `corepack enable` provisions the exact version automatically
- `git`

### Clone & install

```bash
git clone https://github.com/khasky/mailmingo.git
cd mailmingo
pnpm install
```

The `postinstall` hook runs `wxt prepare`; no extra step is required.

### Build for your browser

`pnpm build` and `pnpm zip` cover Chrome and Firefox in one go; the per-browser scripts below build one target each, and `pnpm dev` runs a live watcher.

```bash
# Chrome / Brave / Arc / Opera / any Chromium fork (MV3)
pnpm dev               # dev with live reload
pnpm build:chrome      # unpacked build → .output/chrome-mv3

# Microsoft Edge
pnpm build:edge        # → .output/edge-mv3

# Firefox / Firefox-based browsers (Manifest V2)
pnpm dev:firefox       # dev with live reload
pnpm build:firefox     # → .output/firefox-mv2

# Safari (requires macOS + Xcode)
pnpm build:safari      # → .output/safari-mv2
# Then convert .output/safari-mv2 with `xcrun safari-web-extension-converter`
```

### Load it unpacked

**Chromium-based browsers (Chrome, Edge, Brave, Arc, Opera, Vivaldi):**

1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`, ...).
2. Toggle **Developer mode** on (top-right).
3. Click **Load unpacked** and pick the matching `.output/<target>` folder.

**Firefox:**

1. Open `about:debugging#/runtime/this-firefox`.
2. Click **Load Temporary Add-on...** and pick any file inside `.output/firefox-mv2/` (e.g. `manifest.json`).
3. The add-on stays loaded until you restart Firefox; repeat after every restart while side-loading.

### Testing

```bash
pnpm test      # unit tests (Vitest)
pnpm smoke     # end-to-end in Chromium (one-time: pnpm exec playwright install chromium)
pnpm check     # the whole pre-PR gate
pnpm test:e2e  # the live suite against real mailboxes (needs test accounts)
```

`test/mock-server.mjs` stands in for Gmail, Microsoft Graph, the Google and Microsoft sign-in pages and Proton. Its Proton half is a real SRP server with real OpenPGP keys, so the tests run the actual sign-in, decryption and send-package code. `pnpm smoke` builds the extension against that mock, loads it into Chromium and drives the popup. Nothing in the test suite talks to a real mail provider.

`pnpm test:e2e` drives the same build against the real Gmail, Microsoft Graph and Proton APIs on test accounts, to show that the providers still answer the way the mock does; see [e2e/README.md](./e2e/README.md).

See [CONTRIBUTING.md](./CONTRIBUTING.md#pre-pr-gates) for the full pre-PR gates.

### Layout

```text
src/entrypoints/   background, popup and side panel entry files
src/background/    account sessions, polling, badge, notifications, storage
src/providers/     gmail.ts, outlook.ts and proton/ (SRP, API client, mail and OpenPGP)
src/shared/        types, the UI-to-background message layer, MIME helpers
src/ui/            the Preact app both the popup and the side panel render
test/              the mock server and SRP test vectors
scripts/           icon generator and the end-to-end check
```

All provider traffic runs in the background, so tokens are renewed in one place and a request survives the popup closing. Adding a provider means one module in `src/providers/` and a branch for it in `src/background/mailbox.ts`.

## Contributing

Contributions are welcome: bug reports, feature requests, and pull requests. See [CONTRIBUTING.md](./CONTRIBUTING.md) for where each one goes. Taking part is covered by the [Code of Conduct](./CODE_OF_CONDUCT.md).

## Security

Found a vulnerability? Don't open a public issue; report it privately, see [SECURITY.md](./SECURITY.md).

## Support

If **Mailmingo** is useful to you, you can support development:

- [GitHub Sponsors](https://github.com/sponsors/khasky)
- [Patreon](https://www.patreon.com/khasky)
- [Ko-Fi](https://ko-fi.com/khasky)

## License

This project is licensed under GPL-3.0-or-later. See the [LICENSE](./LICENSE) file for details.
