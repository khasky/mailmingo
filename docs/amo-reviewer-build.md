# Building the Firefox package from source

For the reviewer of a Firefox Add-ons submission: how to turn the attached source archive into the submitted package.

## Environment

| Tool | Version |
| --- | --- |
| Operating system | Any that runs Node.js; the release is built on Ubuntu |
| Node.js | 24, as `.nvmrc` says |
| pnpm | The version in the `packageManager` field of `package.json`; `corepack` installs it |

## Build steps

From the root of the unpacked source archive:

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build:firefox
```

## Output and verification

The build writes the extension to `.output/firefox-mv2/`. `pnpm zip:all` also packs it as `.output/mailmingo-<version>-firefox.zip`, next to the source archive `mailmingo-<version>-sources.zip`.

The files are minified by Vite, which WXT runs. No other transformation is applied: there is no obfuscation, and no code is fetched at build time beyond the npm packages pinned in `pnpm-lock.yaml`.

## Linter warnings

`web-ext lint` on the built package reports no errors and two warnings:

| Warning | Why it is there |
| --- | --- |
| `KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION` | `data_collection_permissions` reaches Firefox for Android in a later version than desktop. The extension is a toolbar popup and a sidebar and is submitted for desktop only |
| `UNSAFE_VAR_ASSIGNMENT` (innerHTML) | Inside Preact, the interface library. The extension's own code never assigns `innerHTML`: a message's HTML goes into a sandboxed frame |

## OAuth client IDs

The submitted package carries default OAuth client IDs for Google and Microsoft, read at build time from the environment variables `WXT_GOOGLE_CLIENT_ID` and `WXT_MICROSOFT_CLIENT_ID`. They are public identifiers, not secrets, and are named in `.env.example`. A build without them differs from the submitted one only by those two strings, and works the same once a client ID is entered in the extension's settings.

## Third-party code

| Library | Used for |
| --- | --- |
| Preact | The interface |
| OpenPGP.js | Decrypting and encrypting Proton Mail messages |

Both come unmodified from npm.

## Data collection permissions

The manifest declares `authenticationInfo` and `personalCommunications` under `browser_specific_settings.gecko.data_collection_permissions`. Sign-in data and mail travel between the browser and the user's own mail provider, and nowhere else: there is no Mailmingo server. See [permissions.md](permissions.md).
