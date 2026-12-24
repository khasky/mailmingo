# Live end-to-end tests

This suite loads the built extension into Chromium and drives its popup against the **real** Gmail, Microsoft Graph and Proton APIs, on test accounts kept for this purpose. It exists for the one thing the mock cannot show: that the providers still answer the way `test/mock-server.mjs` says they do.

For each provider, `mailbox.spec.ts` runs one round trip:

1. sign in and load the inbox;
2. send a message to the account itself and wait for it to arrive;
3. open it and read its body, which marks it read;
4. mark it unread, then star it;
5. reply to it and wait for the reply;
6. move both messages to the trash.

Every state change is asserted only after a refresh has reloaded the inbox from the provider, so a step passes on what the server holds, not on what the popup drew.

## What is real and what is not

| Part | Real |
| --- | --- |
| Gmail, Graph and Proton mail requests | Yes |
| Proton sign-in (SRP), key unlock, decryption and the encrypted send package | Yes |
| Google and Microsoft access tokens | Yes |
| The Google and Microsoft sign-in pages | No |

The Google and Microsoft sign-in pages refuse an automated browser. `lib/broker.ts` stands in for those two pages only: the extension's web auth flow is pointed at it, it trades the test account's refresh token for an access token at the provider, and it answers the way the sign-in page would. The page itself is checked by hand, by signing in through an unpacked build.

## Running

```bash
pnpm exec playwright install chromium   # one time
pnpm test:e2e                           # all configured providers
pnpm test:e2e -g Proton                 # one provider
E2E_HEADED=1 pnpm test:e2e              # with a visible browser
```

The run builds the extension into `.output/chrome-mv3-e2e` first. A provider whose settings are missing is skipped and the reason is printed; with `E2E_REQUIRE_ALL=1`, as in CI, it fails instead. Proton may ask a new network address for a CAPTCHA, which only a person can pass: that run skips the Proton steps and says so.

The suite needs one worker and one run at a time: a second run would read the first run's messages.

## Test accounts

Use accounts made for this suite, never a personal mailbox: the tests send, flag and trash mail in them, and a failure message can name the account's address in the CI log.

Settings are read from `.env.e2e` in the repository root, which git ignores. Start from the example:

```bash
cp .env.e2e.example .env.e2e
```

### Gmail

1. In the Google Cloud project of the extension, create an OAuth client of type **Desktop app**. Put its client ID and client secret into `E2E_GOOGLE_CLIENT_ID` and `E2E_GOOGLE_CLIENT_SECRET`.
2. Run `pnpm e2e:token:google`, open the page it prints and sign in as the Gmail test account. The script writes `E2E_GOOGLE_REFRESH_TOKEN` into `.env.e2e` and does not print it.

### Outlook

1. In Microsoft Entra, open the app registration of the extension, and under **Authentication** turn **Allow public client flows** on. Put the application (client) ID into `E2E_MICROSOFT_CLIENT_ID`.
2. Run `pnpm e2e:token:microsoft`, open the page it names, enter the code and sign in as the Outlook test account. The script writes `E2E_MICROSOFT_REFRESH_TOKEN` into `.env.e2e`.

Microsoft keeps such a refresh token valid for 90 days. When it lapses the Outlook steps fail with the provider's message; run the script again and update the secret.

### Proton

Put the test account's sign-in into `E2E_PROTON_USERNAME` and `E2E_PROTON_PASSWORD`. The account must have no two-factor authentication and no separate mailbox password.

## CI

`.github/workflows/e2e-live.yml` runs the suite on demand (Actions → Live end-to-end → Run workflow). It is not a required check of a pull request: it depends on services this repository does not control. It reads the same names as repository secrets, which `gh` can take straight from the file:

```bash
gh secret set -f .env.e2e -R khasky/mailmingo
gh secret list -R khasky/mailmingo
```

The workflow uploads no report and no trace, since both would hold the content of the test mailboxes.

## Files

| File | What it holds |
| --- | --- |
| `mailbox.spec.ts` | The round trip, run once per provider |
| `global-setup.ts` | Starts the token broker and builds the extension against it |
| `lib/broker.ts` | The stand-in for the Google and Microsoft sign-in pages |
| `lib/extension.ts` | Loads the build into a fresh browser profile and opens the popup |
| `lib/env.ts` | Reads `.env.e2e` and says which settings are missing |
| `tokens/` | The two scripts that obtain the refresh tokens |
