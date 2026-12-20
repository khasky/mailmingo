# Contributing

Contributions are welcome: bug reports, feature requests, and pull requests.

- **To report a bug**, open a [bug report issue](https://github.com/khasky/mailmingo/issues/new?template=bug_report.md).
- **Anything else** goes in a [feature request](https://github.com/khasky/mailmingo/issues/new?template=feature_request.md) or a [question](https://github.com/khasky/mailmingo/issues/new?template=question.md).
- **Security problems never go in a public issue**: see [SECURITY.md](./SECURITY.md).
- **Never paste mail, addresses, tokens or passwords** into an issue or a pull request. A redacted excerpt is enough.

Set up your local build first: [Build from source and development](README.md#build-from-source-and-development). Every PR branches off `main` the [way described below](#branches-and-pull-requests), runs the [gates](#pre-pr-gates), and follows the [commit convention](#commit-messages). Participation is covered by the [Code of Conduct](./CODE_OF_CONDUCT.md). By contributing you agree your work is licensed under [GPL-3.0-or-later](./LICENSE).

## Where each guide lives

[docs/README.md](docs/README.md) indexes every guide with what each one covers, so it stays the one place that list is maintained.

## Where a test belongs

The pre-PR gates talk to no real mail provider: a real mailbox cannot be reset, and a provider's API answers differently from one day to the next. `test/mock-server.mjs` stands in for all of them, and it is the only fake there is. Whether the providers still answer the way the mock does is checked separately, by the live suite below.

- **Unit tests (`src/**/*.test.ts`, Vitest)** cover the provider modules against the mock, and the logic that needs no browser: MIME building and parsing, the SRP math against published vectors, the merged-inbox horizon, link building.
- **The end-to-end check (`scripts/smoke.mjs`, Playwright)** builds the extension against the mock, loads it into Chromium and drives the popup. Everything that depends on the extension platform belongs here: sign-in through `launchWebAuthFlow`, storage, the badge, notifications, drafts, paging, the theme.
- **The live suite (`e2e/`, Playwright Test)** drives the same build against the real Gmail, Microsoft Graph and Proton APIs on test accounts: send, receive, read, flag, reply, trash. It runs on a schedule and on demand, not on a pull request; [e2e/README.md](./e2e/README.md) covers the accounts and the settings.

A change to how a provider answers is made in the mock first, with the provider's real response as the reference, so the unit tests and the end-to-end check keep agreeing on it.

## Fixing a bug

### Codebase map

- `src/providers/`: one module per provider (`gmail.ts`, `outlook.ts`, `proton/`). Each turns the provider's API into the shared types and knows nothing about the extension.
- `src/background/`: everything the UI can ask for (`mailbox.ts`), the browser's web auth flow (`oauth.ts`) and storage (`store.ts`). All provider traffic goes through here.
- `src/shared/`: the types, the typed message layer between the UI and the background (`rpc.ts`), MIME helpers and the merged-inbox rule (`inbox.ts`).
- `src/ui/`: the Preact app both the popup and the side panel render.
- `src/entrypoints/`: WXT entrypoints: `background.ts`, `popup/`, `sidepanel/`.
- `test/`: the mock server and the SRP test vectors. `scripts/smoke.mjs` is the end-to-end check.
- `e2e/`: the live suite against the real providers.

### The fix → verify loop

1. Reproduce it. For a provider bug, capture what the provider really returned (DevTools → the service worker's Network tab), with tokens and personal data removed.
2. Make the mock return that shape, and write the test that fails on it.
3. Fix the cause, then run the narrow gates: `pnpm test`, `pnpm compile`, `pnpm lint`.
4. Rebuild, reload the extension and check the original scenario by hand.

## Branches and pull requests

`main` is the permanent branch: every change lands there first, and every release is tagged on it. There is no `develop` branch.

Outside contributors work in a fork; the branches in this repo belong to the maintainer and to Dependabot. The flow is the same either way:

```bash
git switch -c fix/outlook-reply-subject main
# commits following the convention below
pnpm check
git push -u origin fix/outlook-reply-subject
```

- **Name the branch after the commit type it carries**: `feat/...`, `fix/...`, `docs/...`, `refactor/...`, `perf/...`, `ci/...`, `chore/...`.
- **One branch, one change**, opened as a PR while it is still small.
- **Target `main`**: it is the only branch that takes pull requests.

PRs land as a **squash merge**, so `main` keeps a linear history where 1 PR is 1 commit and 1 line in `CHANGELOG.md`. That squashed commit takes its message from the **PR title**, not from the commits inside the branch, so the title itself has to follow [the convention](#commit-messages) (`fix(outlook): keep the edited subject in a reply`) even when every commit in the branch already does.

## Pre-PR gates

`pnpm check` runs the whole gate in one command; CI (`.github/workflows/ci.yml`) runs the same list on every PR, and it must be green:

```bash
pnpm compile     # tsc --noEmit
pnpm compile:e2e # the same for the live suite in e2e/
pnpm lint        # biome check --error-on-warnings (format check + lint + import order; warnings fail too)
pnpm lint:docs   # markdownlint over every tracked .md (biome does not read Markdown)
pnpm test        # vitest run
pnpm build       # wxt build, chrome + firefox
pnpm smoke       # the end-to-end check in Chromium (one-time: pnpm exec playwright install chromium)
```

`pnpm format` (`biome format --write .`) fixes what `pnpm lint` reports as formatting; it is not part of the gate, and `pnpm lint` still has to pass after it.

The commit hooks are the other half. `commit-msg` runs commitlint; `pre-commit` runs [gitleaks](https://github.com/gitleaks/gitleaks) over the staged diff, but only when the binary is on `PATH`. An absent one skips silently rather than making the repo uncommittable, so a machine without it commits with that filter off. `security.yml` scans the full history on every PR either way.

## What CI runs, and when

| Workflow | Cadence | Watches |
| --- | --- | --- |
| `ci.yml` | every PR + every push to `main` that touches more than prose | this repo's own code: the gate above |
| `security.yml` | every PR, and daily | OSV Scanner, Gitleaks, Semgrep |
| `release.yml` | every `v*` tag, or by hand for an existing tag | the gate again, then the browser archives on a draft GitHub release: [docs/releasing.md](docs/releasing.md) |

## Commit messages

This repo follows [Conventional Commits](https://www.conventionalcommits.org/). A `commit-msg` hook (husky + commitlint, installed automatically on `pnpm install`) rejects messages that don't parse, so the format never drifts and the changelog and version are derived straight from history.

Shape: `type(scope)?: subject`:

```text
feat(outlook): add adapter
fix(proton): open a message in the right web session
docs: explain the commit convention
```

Types: `feat`, `fix`, `perf`, `refactor`, `docs`, `style`, `test`, `build`, `ci`, `chore`, `revert`. The version bump derives from the commits since the last release: a breaking change bumps major, `feat` minor, anything else patch. `feat`, `fix`, `perf`, `refactor`, and `revert` show up in `CHANGELOG.md`; the rest (`docs`, `style`, `test`, `build`, `ci`, `chore`) are hidden from it. The header and the body lines are capped at 100 characters (commitlint enforces both). Footer lines are not.

**`chore` and `style` are hidden from the changelog, so nothing a user can see may hide behind them.** A changed UI string, a moved button, a colour, a security hardening: those are `fix` or `feat` with the scope of the area, however small the diff.

Scope is the provider or the area touched, and it is optional. `commitlint` carries the list of scopes already in use and **warns** on anything else: the warning is there to catch a typo or a second name for an area that has one, not to block a new area. A scope that's genuinely new lands with the warning, and the list grows in `commitlint.config.js`.

Commitlint enforces 2 footers outright:

- **`revert` needs `Refs: <sha>`** naming the commit it undoes.
- **A `!` header needs a `BREAKING CHANGE: <what breaks>` footer.** The footer is the line that lands under **Breaking Changes** in `CHANGELOG.md`.

PRs land as a squash merge, so what reaches `main` is the **PR title**. The `commit-msg` hook can't see it, and `ci.yml` validates its shape instead. Keep one concern per commit and per PR: a title that needs a comma-separated list of changes is two PRs.
