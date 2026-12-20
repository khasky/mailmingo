# Privacy Policy

Mailmingo is a browser extension that shows the inboxes of your mail accounts in the toolbar popup or the side panel. This policy says what it does with your data.

## The short version

Mailmingo has no server. The extension connects from your browser directly to the mail provider of each account you add, and to nothing else. The developer receives no data from it: no mail, no addresses, no credentials, no usage statistics, no error reports.

## What the extension handles

All of it moves only between your browser and the provider of the account in question: Google for Gmail, Microsoft for Outlook, Proton for Proton Mail.

| Data | What it is used for |
| --- | --- |
| Sign-in data | For Gmail and Outlook, an OAuth access token that the provider issues after you sign in on its own page; Mailmingo never sees your password. For Proton Mail, your password while you sign in, and the session tokens afterwards |
| Your email addresses | To label each account in the interface |
| Your mail | The message list and the message you open are fetched from the provider. The mail you write is sent through it. Marking, starring, archiving and deleting are requests to it |

## What is kept on your device

In the browser's extension storage, on your device only:

- the list of connected accounts and your settings;
- the cached message list (sender, subject, a short preview), so that the popup opens at once;
- the draft you have not sent;
- Gmail and Outlook access tokens, which last about an hour;
- Proton session tokens and the password that unlocks your Proton keys, derived from your account password. They stay in memory and are gone when the browser closes, unless you tick "Stay signed in", which keeps them on disk.

Message bodies are not stored. Your Proton account password is never stored.

Removing an account deletes what is kept for it. Removing the extension deletes everything.

## What Mailmingo does not do

- It does not send your data to the developer or to any third party other than your own mail provider.
- It does not sell data, show ads or build profiles.
- It has no analytics, no trackers and no error reporting.
- It does not read or change the web pages you visit.
- No human reads your mail through it.

## Remote content in mail

A message can refer to images on the internet, and loading one tells its sender that you opened the mail. Mailmingo blocks such images until you allow them for that message. Message content is shown in a sandboxed frame where scripts cannot run.

## Google user data

Mailmingo asks for the Gmail scope `https://www.googleapis.com/auth/gmail.modify` to list, read, mark, archive, delete and send your mail. Mailmingo's use and transfer of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Microsoft user data

Mailmingo asks Microsoft Graph for `User.Read`, `Mail.ReadWrite` and `Mail.Send`, for the same purposes in Outlook mailboxes.

## Your mail provider

What Google, Microsoft and Proton do with your account is covered by their own privacy policies. You can withdraw Mailmingo's access at any time: remove the account in the extension, and revoke the app in your Google or Microsoft account's security settings or end the session in your Proton account.

## Changes and contact

A change to this policy is a change to this file, and its history is public in the repository. Questions go to <hello@mailmingo.org> or to the [issue tracker](https://github.com/khasky/mailmingo/issues).

Mailmingo is an independent project, not affiliated with Google, Microsoft or Proton.
