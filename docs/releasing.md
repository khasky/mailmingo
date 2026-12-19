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
- Store submission: the extension is not in the browser stores yet.
