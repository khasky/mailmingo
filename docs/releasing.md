# Releasing

Maintainer-only. The version and `CHANGELOG.md` are derived from the commits on `main` since the last tag, which is why every commit follows the [convention](../CONTRIBUTING.md#commit-messages).

## Cut a release

```bash
git switch main && git pull
pnpm check        # the whole gate, on the commit being released
pnpm release      # bumps package.json, writes CHANGELOG.md, commits and tags v<version>
git push --follow-tags origin main
```

`pnpm release` runs [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) with `.versionrc.json`: a breaking change bumps major, `feat` minor, anything else patch. Pass `--dry-run` to see the version and the changelog entry without writing anything.

The manifest version comes from `package.json`, so the bump reaches every browser build.

## What the tag starts

Pushing a `v*` tag runs `.github/workflows/release.yml`. It:

1. checks that the tag looks like `v1.2.3` and matches the version in `package.json`;
2. repeats the gate that can still differ at a tag: `pnpm compile`, `pnpm lint`, `pnpm test`;
3. packages every browser with `pnpm zip:all`: `mailmingo-<version>-chrome.zip`, `-edge.zip`, `-firefox.zip`, `-safari.zip`, and `-sources.zip`, the source archive addons.mozilla.org asks for;
4. checks that each manifest carries the released version and that all five archives exist;
5. writes the release notes from that version's section of `CHANGELOG.md` (`scripts/release-notes.mjs`);
6. creates a **draft** GitHub release with the archives attached, or updates the one that already exists for the tag.

The release stays a draft until it is published by hand on the [releases page](https://github.com/khasky/mailmingo/releases).

To package a tag again, run the workflow manually (Actions → Release Extension Builds → Run workflow) and give it the existing tag.

## Default OAuth client IDs

A build bakes in `WXT_GOOGLE_CLIENT_ID` and `WXT_MICROSOFT_CLIENT_ID` when they are set. The workflow reads them from repository **variables** of the same names (Settings → Secrets and variables → Actions → Variables): they are public identifiers, not secrets. Left unset, the release ships without a default, and each user enters a client ID of their own in the settings.

## Not automated

- Publishing the draft release.
- Store submission: see below.

## Store submission

The listing text is in [store-listing-copy.md](store-listing-copy.md), its translations in [store-listing-translations.md](store-listing-translations.md), and the privacy policy the listings link to is <https://mailmingo.org/privacy>, which repeats [PRIVACY.md](../PRIVACY.md).

| Store | Package | Notes |
| --- | --- | --- |
| [Chrome Web Store](https://chromewebstore.google.com/detail/mailmingo/bilhmihhmbbbdhdobidgbhijijnppgbn) | `mailmingo-<version>-chrome-store.zip` | Published. From `pnpm zip:store` |
| [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/mailmingo/ecgneonmbalokiohhggeffbibmfmjmnm) | `mailmingo-<version>-edge-store.zip` | Published. From `pnpm zip:store` |
| [Thunderbird Add-ons](https://addons.thunderbird.net/thunderbird/addon/mailmingo/) | `mailmingo-<version>-firefox.zip` and `-sources.zip` | Published. The Firefox package, under the same add-on ID |
| [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/mailmingo/) | `mailmingo-<version>-firefox.zip` and `-sources.zip` | Published. From the release; the reviewer's build steps are in [amo-reviewer-build.md](amo-reviewer-build.md) |
| Opera add-ons | A Chromium package | In review |

When a review ends, update the store table in [README.md](../README.md#from-the-stores) and `stores` in `src/data/site.ts` of the website repository.

`pnpm zip:store` builds the Chromium packages without the manifest `key`. The Chrome Web Store and Edge Add-ons assign their own extension ID and refuse a package that carries a key, while every other build keeps it so that an unpacked copy has a stable ID. Run it on the released tag, with the two client ID variables set in `.env`.

### OAuth redirect URIs

Sign-in returns to `https://<extension id>.chromiumapp.org/` in Chromium browsers, and to the address `identity.getRedirectURL()` gives in Firefox. Each store assigns a different ID, so each one adds a redirect URI that has to be registered before sign-in works in the published extension:

- in the Google Cloud OAuth client, under "Authorized redirect URIs";
- in the Microsoft Entra app registration, under the single-page application platform.

| Install | Extension ID |
| --- | --- |
| Chrome Web Store | `bilhmihhmbbbdhdobidgbhijijnppgbn` |
| Edge Add-ons | `ecgneonmbalokiohhggeffbibmfmjmnm` |
| Unpacked Chromium build | `eaknhkfmeheceiemlggiilgbocimjjmb` |
| Firefox and Thunderbird | `mailmingo@khasky.github.io` |

The settings page of the installed extension shows the exact address. The store assigns the ID when the first package is uploaded as a draft, so the URIs can be registered before the listing goes public.

### Provider approval

- **Google:** `gmail.modify` is a restricted scope. Until Google verifies the OAuth app's data access, sign-in with the default client ID shows an "unverified app" page first and is limited to 100 accounts over the lifetime of the project. After that, people need their own client ID in the settings. Google may also ask for a yearly security assessment.
- **Microsoft:** the Graph permissions in use need no admin consent for personal accounts. Publisher verification removes the "unverified" label on the consent screen; it needs a verified Microsoft partner account. The publisher domain is confirmed by `/.well-known/microsoft-identity-association.json` on mailmingo.org.
- **Proton:** the extension uses the API of Proton's web app, which Proton does not offer to third parties. The listing and the settings page say so.

### Not in the repository

Screenshots and promotional images for the listings.
