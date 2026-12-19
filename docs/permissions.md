# Permissions

Every permission in the manifest, the code that needs it, and what is deliberately not requested. The manifest is built from `wxt.config.ts`.

## Permissions

| Permission | Why | Where |
| --- | --- | --- |
| `storage` | Accounts, settings, the cached inbox and the draft in `storage.local`; sessions in `storage.session` unless "Stay signed in" is on | `src/background/store.ts`, `src/ui/Compose.tsx` |
| `alarms` | Checks for new mail every minute while no extension page is open | `src/entrypoints/background.ts` |
| `notifications` | The notification for new mail; it can be turned off in the settings | `src/background/mailbox.ts` |
| `identity` | The browser's web auth flow (`launchWebAuthFlow`) for Google and Microsoft sign-in | `src/background/oauth.ts` |
| `sidePanel` | The side panel, in Chromium browsers | `src/entrypoints/sidepanel/` |

## Host permissions

The extension makes requests only to the mail APIs it supports. They run in the background worker, where a host permission is what lets the request through.

| Host | Why |
| --- | --- |
| `https://gmail.googleapis.com/*` | The Gmail REST API |
| `https://graph.microsoft.com/*` | Microsoft Graph, for Outlook mailboxes |
| `https://login.microsoftonline.com/*` | The Microsoft sign-in endpoint. The web auth flow opens it in the browser's own window; the extension makes no request to it |
| `https://mail.proton.me/api/*` | The API of Proton's web app |

## What is not requested

- **No content scripts and no access to the pages you visit.** The extension never reads or changes a web page, the mail sites included.
- **No `tabs`, `cookies`, `webRequest` or `history`.** Opening a message on the provider's site uses `tabs.create`, which needs no permission. Sign-in does not read cookies: the browser's own auth window holds the provider's session.
- **No `<all_urls>`.** A message's remote images load only after you allow them, inside a sandboxed frame, as ordinary page requests rather than through the extension's host permissions.

## What leaves the browser

Requests go from the extension to the mail provider of each account, and nowhere else. There is no Mailmingo server, no analytics and no error reporting.

What is kept on the device:

- **Gmail and Outlook:** an access token that lasts about an hour, in `storage.local`. There is no refresh token; see [Connect your accounts](../README.md#connect-your-accounts).
- **Proton Mail:** the session tokens and the password that unlocks your keys, derived from your account password. In memory by default (`storage.session`), on disk only with "Stay signed in". The account password itself is never stored.
- **Mail:** the list of loaded messages (sender, subject, a short preview) is cached in `storage.local` so the popup opens at once. Message bodies are not stored.
