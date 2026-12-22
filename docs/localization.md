# Localization

The interface follows the browser's language. Every string lives in `public/_locales/<locale>/messages.json`, in the WebExtensions format, and the browser picks the file when the extension loads; a key the chosen language lacks falls back to English, the manifest's `default_locale`. There is no language setting in the extension.

## Shipped locales

`bn`, `da`, `de`, `en`, `es`, `et`, `fi`, `fr`, `hi`, `hu`, `it`, `ja`, `ko`, `lt`, `ms`, `nb`, `nl`, `pl`, `pt_BR`, `ru`, `sv`, `th`, `uk`, `vi`, `zh_CN`, `zh_TW`.

## In code

`t(key, substitutions)` from `src/shared/i18n.ts` wraps `browser.i18n.getMessage`. The key type comes from the English file, so a key that does not exist fails the type check. Outside an extension, which means under Vitest, `t` answers from the English file; the build drops that fallback from the bundles.

Not translated: the product name, provider names, and the reason a provider's API gives for an error. That reason is shown inside a translated message (`errorProvider`, `errorSignInFailed`), while the common failures (sign-in cancelled, no connection, too many requests, service unavailable, wrong Proton credentials) have messages of their own and never show the browser's or the provider's text.

## Add or change a string

1. Add the key to `public/_locales/en/messages.json` with a `description` that tells a translator where the text appears. A value that changes goes in as a `$NAME$` placeholder with a `placeholders` entry.
2. Add the same key, with the same placeholders, to every other locale. The other locales carry no `description`.
3. Run `pnpm test`: `src/shared/i18n.test.ts` fails when a locale misses a key, has an extra one, or uses a placeholder differently from English. A placeholder without its definition stops the extension from loading in that language.

The browser's message format has no plural forms, so a message with a number is worded to need none ("New messages: 3").

## The store description

`extDescription` is the one-line description in the browser's extension list and in the stores, 132 characters at most in every locale. The longer listing text is in [store-listing-copy.md](store-listing-copy.md) and [store-listing-translations.md](store-listing-translations.md).
