# Regression properties

See the [invariant audit](invariants/INVARIANTS.md) for proof assumptions, exhaustive checks and the separate counterexample suite.

Run `pnpm test` with the Node version in `.nvmrc`. CI runs the same command.
The short hashes in the test names refer to the fixes. Select a test by name
and use the seed and shrinking path printed by fast-check to replay a failure.

```sh
pnpm test -t ff36e72
FC_SEED=123 pnpm test -t ff36e72
```

For an exact replay, also set `FC_PATH` to the reported path and select just
one property. By default each run generates fresh cases. Finite checks visit
all configured locales, roles, typography declarations or matching lockfile
entries. The suite uses jsdom, mocked upstreams and local configuration.
It does not measure rendered pixel positions or contact deployed services.

## History reviewed

The baseline is `883a1ec` (569 commits reachable from main). That commit
deleted the old suite. The initial candidate list was generated with

```sh
git log 883a1ec --no-merges --format='%h %s' |
  grep -Ei 'fix|bug|regression' | grep -vi debug
```

The list has 85 subjects. Test names reference 53 of these plus four
additional commits found through diffs and commit bodies. A reference covers
the behavior named in the test, not necessarily every edit in that commit.
For example, the auth tests cover configuration and startup, not a live OAuth
exchange. The backlog parser now unquotes scalars (`c5443d2`), so the dotted
key property compares the JSON inside the quotes. Translation checks use the
same English fallback as the site.

| File               | Behaviors                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| api.test.mjs       | Session caching, mutation validation and normalization, GitHub headers, bounded comment requests, image validation and redirects                       |
| auth.test.mjs      | Provider availability, canonical URL and secret whitespace, missing production configuration                                                           |
| config.test.mjs    | Page cache rules, precaching, bot queries, typography, formatting exclusions, locked versions, hook staging                                            |
| content.test.mjs   | Dotted progress receipts, parser diagnostics, speech order, image cleanup, translations, retry delays, request deadlines                               |
| ui.test.jsx        | Opening articles, label selection, hydration, local storage, locale changes, Markdown, image retries, navigation, style selection, logout and comments |
| lifecycle.test.jsx | Dialog props, service worker cleanup, version display, settings load order, session changes, joke retries, saved language and login                    |
| locales.test.mjs   | Literal translation keys, dynamic Write label, initialization and interpolation                                                                        |

## Second review of the 52 exclusions

Reviewing the diffs identified 20 commits with behavior that still applies.
Run a test by passing its hash to `pnpm test -t`. Some older fixes have only
a partial equivalent today. The table names exactly which part is tested.

| Commits                   | Current property                                                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4c65833, 3218919          | Reloading auth under different test credentials leaves the previous configuration intact. A GitHub avatar survives token refresh and reaches the session. The AI endpoints and Jest setup are gone. |
| 8635057                   | Caller attributes land on the inner content while the outer dialog retains its role and modal semantics.                                                                                            |
| 9e9068c, bb7a0e5          | The saved language is restored. The issue filter works whichever request finishes first. Comment reads retain the issue number, data and error handling.                                            |
| 5e7108a                   | Logging out hides admin content immediately. The current shell offers sign-in instead of redirecting.                                                                                               |
| 377789a                   | The shared IP helper honors the edge header and first forwarded address. The old IP route remains retired.                                                                                          |
| 23c9d4e                   | Development removes stale registrations and caches. The footer displays the configured version.                                                                                                     |
| 665d91d                   | Static rendering and the runtime about API request the same website README.                                                                                                                         |
| 77f8a1b                   | Joke responses have a stable shape, errors allow retries and login actions use the current language.                                                                                                |
| 5f79b9b, 7e6e31c, fde21a5 | Translation initialization and language changes preserve interpolation. Literal calls and the dynamic Write label resolve. The earlier author test covers the other bug in 5f79b9b.                 |
| 7056dd1, 1aa0977          | The global CSS entry compiles representative utilities through the installed PostCSS plugins.                                                                                                       |
| 034888b, dd1fe8c          | The current CI workflow configures the registry before installing and builds before checking deployment artifacts.                                                                                  |
| 285bc75, 4eec492, 89a4046 | The local server commands and Lighthouse targets agree on the port. No container or Cloud Run startup is exercised.                                                                                 |

## Remaining 32 exclusions

| Commits                                     | Why no current regression property was added                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| f6e1972, 722aba2                            | OpenAI key aliases and chat streaming were removed. The accompanying visual edits in 722aba2 were styling changes.                                      |
| 2a10cec, 1e27fb5, fd05525, 6db3942, fb3db7c | The chat composer, prompt history, audio capture, model picker and AI settings panel are gone. The old Jest Markdown stubs are unnecessary with Vitest. |
| bec2e52, 40f1922, b60a873                   | The notification component, password login dialog and stored message hook were removed.                                                                 |
| 52e2f81                                     | e3bdb03 deliberately re-enabled navigation preload. The earlier disabled flag would conflict with current behavior.                                     |
| 4bb2cf9, 1990e14                            | The Compose env file and Docker hostname binding no longer exist.                                                                                       |
| 4997884, 0cf72b2, 839ce10, 2d4dbb2          | The old proxy smoke check, SOCKS relay and Cloud Run sidecars are gone.                                                                                 |
| 5d7b52a, 000be88, a41bf85                   | CI no longer publishes a Docker image or manages Cloud Run secrets.                                                                                     |
| 291cd1c, 5cb0b27, c397109, 1dc5a6d          | The GCR, Google authentication and Docker login steps were removed.                                                                                     |
| e2627d3, 7f45fe3                            | CI now intentionally supports pull requests and manual dispatch. The Vercel functions configuration was removed.                                        |
| 0eb0390, f3f2568, 5471d03, bae535a, 35911a9 | Report, source and test formatting or lint cleanup. CI runs Prettier and ESLint.                                                                        |
| 0ee334d                                     | The diff changes only the application version and supplies no dependency floor to test. The separate c03fcbb check covers documented minimum versions.  |
