# Store Listing Copy

The text for the store listing forms, in English: Chrome Web Store (CWS), Microsoft Edge Add-ons and Firefox Add-ons (AMO). Each value sits in its own block, ready to paste. The same listing in the other shipped languages is in [store-listing-translations.md](store-listing-translations.md).

## Extension Name

```text
Mailmingo
```

## Summary / Title

The `extDescription` of the English locale; the stores that read the manifest fill it in on their own. 132 characters at most.

```text
One inbox for Gmail, Outlook and Proton Mail. Read, reply and send from the toolbar or side panel.
```

## Description

```text
Mailmingo shows your Gmail, Outlook and Proton Mail accounts in one inbox, in the toolbar popup or the side panel. Read, reply and send without opening the mail sites.

SEVERAL ACCOUNTS, ONE LIST
- Add any number of Gmail, Outlook.com, Hotmail, Microsoft 365 and Proton Mail accounts.
- See them all together, newest first, or one account at a time.
- Each account has its own colour, which you can change.
- The toolbar icon shows the unread count, and a notification tells you when new mail arrives.

READ AND ACT IN PLACE
- Open a message without leaving the page you are on.
- Mark it read or unread, star it, archive it or move it to trash.
- Remote images stay blocked until you allow them for that message.
- One click opens the message on the provider's own site when you need the full mailbox.

WRITE AND REPLY
- Write new mail and replies in plain text from any of your accounts.
- A draft survives closing the popup.

POPUP OR SIDE PANEL
- Use the toolbar popup for a quick look, or keep the inbox open in the browser's side panel while you work.
- Light and dark themes, or follow the system.
- The interface is translated into 26 languages and follows the browser's language.

PRIVATE BY DESIGN
- Mailmingo has no server of its own: the extension talks to your mail provider directly.
- No ads, no trackers, no analytics, no error reporting.
- It does not read or change the pages you visit, the mail sites included.
- Open source under GPL-3.0.

HOW SIGN-IN WORKS
- Gmail and Outlook: you sign in on Google's or Microsoft's own page; Mailmingo never sees your password. Access lasts about an hour and is renewed silently while you stay signed in to the provider in the browser.
- Proton Mail: Proton has no public mail API, so Mailmingo uses the one Proton's web app uses. Your password is processed only inside the extension and is never stored.

Mailmingo is an independent project. It is not affiliated with, endorsed by or sponsored by Google, Microsoft or Proton. Gmail, Outlook and Proton Mail are trademarks of their owners.

Privacy policy: https://github.com/khasky/mailmingo/blob/main/PRIVACY.md
Source code: https://github.com/khasky/mailmingo
```

## Single purpose description

```text
Mailmingo has one purpose: to show the inboxes of the user's own mail accounts (Gmail, Outlook, Proton Mail) in the extension's popup or side panel, and to let the user read, organise and send mail there.
```

## AMO summary (250 characters)

```text
One inbox for your Gmail, Outlook and Proton Mail accounts in the toolbar popup or sidebar. Read, reply, send, star, archive and delete without opening the mail sites. No server of its own, no ads, no trackers. Open source.
```

## storage justification

```text
Keeps the list of connected accounts, the user's settings (theme, notifications, account colours), the cached message list (sender, subject, short preview) so the popup opens at once, and the unsent draft. Gmail and Outlook access tokens are kept in storage.local; Proton session data is kept in storage.session and moves to storage.local only when the user ticks "Stay signed in". Nothing is synced or sent to a Mailmingo server; there is none.
```

## alarms justification

```text
Checks the connected accounts for new mail once a minute while no extension page is open, so the unread badge and the new-mail notification stay current. The background service worker cannot use a timer for this because the browser suspends it.
```

## notifications justification

```text
Shows a desktop notification when new mail arrives in a connected account. The user can turn it off in the extension's settings.
```

## identity justification

```text
Used only for identity.launchWebAuthFlow, which opens Google's and Microsoft's own sign-in pages in a browser-owned window and returns the OAuth access token for the Gmail API and Microsoft Graph. The extension never sees the user's password. identity.getAuthToken and the browser profile's own account are not used.
```

## sidePanel justification

```text
Lets the user open the same inbox in the browser's side panel instead of the toolbar popup, so it stays visible while they browse. Chromium browsers only.
```

## Host permission justification

```text
The extension has no content scripts and never reads or changes a web page. Its host permissions cover only the mail APIs it calls from the background service worker:

- https://gmail.googleapis.com/* : the Gmail REST API, to list, read, modify (read state, star, archive, trash) and send the user's mail.
- https://graph.microsoft.com/* : Microsoft Graph, for the same operations on Outlook.com, Hotmail and Microsoft 365 mailboxes.
- https://mail.proton.me/api/* : the API of Proton's web app, to sign in and to list, read, modify and send the user's Proton mail.

The sign-in pages of Google and Microsoft need no host permission: they open in the browser's own auth window. There is no <all_urls>, no tabs, cookies, webRequest or history permission.
```

## Homepage URL

```text
https://github.com/khasky/mailmingo
```

## Support URL

```text
https://github.com/khasky/mailmingo/issues
```

## Privacy policy URL

```text
https://github.com/khasky/mailmingo/blob/main/PRIVACY.md
```

## Support Email

The contact address of the publisher account in each store. It is not kept in this repository.

## License

```text
GPL-3.0-or-later
```

On AMO choose "GNU General Public License v3.0 or later".

## Privacy Policy

For the stores that take the policy as text rather than a link. The full policy is [PRIVACY.md](../PRIVACY.md).

```text
Mailmingo has no server. The extension connects from your browser directly to the mail provider of each account you add (Google for Gmail, Microsoft for Outlook, Proton for Proton Mail) and to nothing else. The developer receives no data: no mail, no addresses, no credentials, no usage statistics, no error reports.

What the extension handles, and only between your browser and your mail provider:
- Sign-in data: OAuth access tokens for Gmail and Outlook; for Proton Mail, your password while you sign in, and the session tokens afterwards. The Proton account password is never stored.
- Your email addresses, to label the accounts.
- Your mail: the message list and the message you open are fetched from the provider; the mail you write is sent through it.

What is kept on your device: the account list, your settings, the cached message list (sender, subject, short preview), the unsent draft and the sign-in tokens. Message bodies are not stored. Removing an account or the extension deletes its data.

Mailmingo does not sell or transfer your data, does not use it for advertising, and does not allow humans to read it.

Mailmingo's use and transfer of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.

Full policy: https://github.com/khasky/mailmingo/blob/main/PRIVACY.md
```

## Release notes

For version 0.1.0.

```text
First release.
- One inbox for Gmail, Outlook and Proton Mail accounts, in the toolbar popup or the side panel.
- Read, reply and write in plain text; mark read or unread, star, archive, move to trash.
- Unread badge and new-mail notifications.
- Light, dark and system themes; 26 interface languages.
```

## Notes to reviewer (AMO, 3000 characters)

```text
Mailmingo is a mail client in the toolbar popup and sidebar. It has no content scripts and makes requests only to the mail APIs listed in its host permissions.

SOURCE AND BUILD
The package is built with WXT (Vite) and is minified, so the source archive is attached. Build steps are in docs/amo-reviewer-build.md inside it:
  corepack enable
  pnpm install --frozen-lockfile
  pnpm build:firefox
Output: .output/firefox-mv2. Node 24, pnpm version pinned in package.json.

The OAuth client IDs are public identifiers, not secrets. They are read at build time from WXT_GOOGLE_CLIENT_ID and WXT_MICROSOFT_CLIENT_ID; a build without them works the same, and the user enters a client ID in the settings.

THIRD-PARTY CODE
Preact (UI) and OpenPGP.js (Proton Mail encryption), both unmodified from npm at the versions in pnpm-lock.yaml. No remote code: nothing is loaded or evaluated at run time.

HOW TO TEST
1. Click the toolbar button, then "Add an account".
2. Proton Mail is the quickest to test: "Sign in to Proton" with any Proton account. Gmail and Outlook use "Sign in with Google" / "Sign in with Microsoft", which opens the provider's own sign-in window through identity.launchWebAuthFlow.
3. The inbox lists the messages. Hover a row for the actions: open on the provider's site, mark read or unread, star, archive, trash. Click a row to read it; the pencil button writes a new message.

MAIL CONTENT
A message's HTML is shown in a sandboxed iframe (no allow-scripts, no allow-same-origin) under a Content-Security-Policy of default-src 'none', so scripts in mail never run. Remote images are blocked until the user allows them for that message.

PROTON MAIL
Proton offers no public mail API. The extension uses the API of Proton's web app at mail.proton.me/api: SRP sign-in and OpenPGP decryption happen inside the extension, and the account password is never stored or sent anywhere.

DATA
data_collection_permissions declares authenticationInfo and personalCommunications: sign-in data and mail travel between the browser and the user's own mail provider, which is the function of a mail client. Nothing goes to the developer or to any other party; there is no Mailmingo server, no analytics and no error reporting.
```

## Test Instructions (CWS, 500 characters)

```text
No Mailmingo account exists. Click the toolbar icon, then "Add an account". Quickest path: "Sign in to Proton" with any Proton Mail account. For Gmail or Outlook use "Sign in with Google" or "Sign in with Microsoft"; the provider's own sign-in window opens. Then: hover a message for actions, click it to read, use the pencil button to write. The panel button moves the inbox to the side panel.
```

## Category and tags

CWS category:

```text
Communication
```

Edge category:

```text
Communication
```

Edge search terms (7 at most, 30 characters each):

```text
gmail
outlook
proton mail
email
inbox
mail checker
multiple accounts
```

AMO categories:

```text
Alerts & Updates
Social & Communication
```

AMO tags:

```text
email
gmail
mail
notifications
privacy
```

## Are you using remote code?

```text
No, I am not using remote code.
```

All JavaScript ships inside the package. A message's HTML is data, shown in a sandboxed frame where scripts cannot run.

## Data usage declarations (CWS and Edge)

Tick:

- **Personally identifiable information**: the email addresses of the accounts the user adds.
- **Authentication information**: OAuth access tokens for Gmail and Outlook; the Proton password during sign-in and the Proton session tokens.
- **Personal communications**: the user's mail, which the extension lists, shows and sends.

Leave unticked: health information, financial and payment information, location, web history, user activity, website content.

Certify all three:

- I do not sell or transfer user data to third parties, outside of the approved use cases.
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
- I do not use or transfer user data to determine creditworthiness or for lending purposes.

Justification, where a field asks for one:

```text
The data moves only between the user's browser and the mail provider of the user's own account (Google, Microsoft or Proton), which is what a mail client does. The developer runs no server and receives none of it.
```

## Notes for certification (Edge, 2000 characters)

```text
Mailmingo is a mail client in the toolbar popup and side panel. It has no content scripts and calls only the mail APIs in its host permissions (Gmail API, Microsoft Graph, Proton's web app API).

No Mailmingo account exists and no test account is needed from us: use any Proton Mail, Outlook or Gmail account.

To test:
1. Click the toolbar icon, then "Add an account".
2. "Sign in to Proton" with a Proton account, or "Sign in with Microsoft" / "Sign in with Google", which opens the provider's own sign-in window (identity.launchWebAuthFlow).
3. The inbox lists the messages. Hover a row for the actions; click it to read; the pencil button writes a new message; the panel button moves the inbox to the side panel.

Mail HTML is shown in a sandboxed iframe without script permission, under a Content-Security-Policy of default-src 'none'. No remote code is loaded.

There is no Mailmingo server: data moves only between the browser and the user's own mail provider.

Source: https://github.com/khasky/mailmingo
```
