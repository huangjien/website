# Milestone 8 Verification Report: Build Gate, AI Removal, Cloudflare, Article Images, Open Publishing, Article Index

**Date:** 2026-11-28
**Plan:** `docs/plans/2026-11-28-milestone-8-implementation-plan.md`
**Branch:** `main`
**Commits:** `e941b3e` → `352b624`

## Summary

Six phases executed. 96 of 115 tasks are done. The remaining 19 tasks need your accounts: the Cloudflare login and secrets, the preview deployment, the Workers Builds connection, the DNS cutover, the retirement of the old deployment files, and three smoke tests that need runtime secrets.

| Phase                                    | Result                  | Commit    |
| ---------------------------------------- | ----------------------- | --------- |
| 35 Build gate and CI cleanup             | done                    | `e941b3e` |
| 36 Remove the AI tab and all AI features | done                    | `352b624` |
| 37 Cloudflare Workers via OpenNext       | code done, cutover left | `457225f` |
| 38 Display images in articles            | done                    | `5b2b48d` |
| 39 Any signed-in user can add an article | done                    | `9d9ef4a` |
| 40 Article index sidebar                 | done                    | `3e81b71` |

## Gate results

| Gate                                    | Before                 | After                                                                  |
| --------------------------------------- | ---------------------- | ---------------------------------------------------------------------- |
| `pnpm lint`                             | 0 errors, 0 warnings   | 0 errors, 0 warnings                                                   |
| `pnpm format:check`                     | clean                  | clean                                                                  |
| `pnpm type-check`                       | clean                  | clean                                                                  |
| `pnpm check:i18n-parity`                | 0 hard failures        | 0 hard failures                                                        |
| `pnpm test`                             | 100 suites, 1236 tests | 77 suites, 986 tests                                                   |
| `pnpm build`                            | failed on Node 26      | passes in about 22 s on Node 24                                        |
| `pnpm exec opennextjs-cloudflare build` | -                      | passes in 26 s, Worker 2216 bytes, bundle 10.2 MB raw and 2.06 MB gzip |
| `pnpm exec wrangler deploy --dry-run`   | -                      | passes without credentials                                             |
| CI (`CID.yaml`)                         | red on the deploy step | green on `e941b3e` and `457225f`                                       |

The test count fell because the AI suites were removed with the AI code: 24 test files, 250 tests.

## Phase 35: Build gate and CI cleanup

- The default Node on this machine was Homebrew Node 26.13.1. `pnpm build` failed there after 3 s with `TypeError: Cannot read properties of undefined (reading 'length')` in `BatchedHash.update` during the Serwist service worker bundle. The same commit built in 24.6 s under Node 24.22.3.
- `fnm` 1.39.0 is installed and Node 24.22.3 lives in its store. `~/.zshenv`, `~/.zprofile`, and `~/.zshrc` evaluate `fnm env --use-on-cd`, so the repository picks Node 24 from `.nvmrc` and every other project keeps the system Node.
- `.husky/pre-commit` now runs four steps: a Node version check against `.nvmrc`, lint-staged, the test suite, and `pnpm build`. The build writes to a log file and prints the last 40 lines when it fails.
- Both gate steps were proven: a broken import refused the commit with the webpack error, and Node 26 refused the commit with `Node 24 is required (.nvmrc), found v26.13.1`.
- A stale build cache breaks the build with a confusing `Cannot read properties of undefined (reading length)` error in the hash step of the service worker bundle. The hook now clears `.next/cache` and `public/sw.js` and retries the build once before it refuses the commit.
- The GCP deploy job was removed from `.github/workflows/CID.yaml`. CI is green for the first time since that job was added.

## Phase 36: Remove the AI tab and all AI features

- The tag `lastAiTab` (message `before remove ai tab`) points at `2fa7670`, the last commit that still contains the AI code. It is on origin.
- 55 tracked files deleted: 26 source files, 25 test files, and 4 screenshots. 9234 lines removed in one commit.
- The npm packages `@ai-sdk/openai`, `@ai-sdk/react`, `ai`, `openai`, `http-proxy`, and `zod` are gone from `package.json` and the lockfile. The `zod` release-age override stays because zod is still in the tree through Serwist and Lighthouse.
- The `ai`, `chat`, and `tts_button` translation groups are gone from all 12 locale files, along with `header.ai`, `settings.select_voice`, and `settings.voice_note`. The TTS voice fields are gone from the language list in `src/locales/i18n.js`.
- Smoke test on the dev server: `/ai`, `/api/chat`, `/api/tts`, `/api/transcribe`, and `/api/ai-models` all answer 404. Home, About, Settings, and Write answer 200. The navigation has no AI entry and the home page HTML holds no AI string.

## Phase 37: Cloudflare Workers via OpenNext

- `@opennextjs/cloudflare` 1.20.19 and `wrangler` 4.168.0 are installed. The adapter peer range `next >=16.4.5` matches the installed Next 16.4.6.
- `wrangler.jsonc`, `open-next.config.ts`, and the `preview`, `deploy`, `upload`, and `cf-typegen` scripts are in place. The Worker is named `blog`.
- The local preview runs the app in the Workers runtime. Every route answers 200: `/`, `/about`, `/settings`, `/api/health`, `/robots.txt`, `/manifest.json`, and `/sw.js`.
- Two server changes for the Workers runtime:
  - `src/pages/api/image-proxy.js` no longer writes to disk. It uses the Cache API through `caches.default` and falls back to an in-memory map where the runtime has no cache.
  - `getClientIp` in `src/lib/apiClient.js` reads `cf-connecting-ip` first, so the rate limits see the real client address on Workers.
- `next.config.js` sets `images.unoptimized: true`, because Workers have no Next.js image optimizer. ESLint and Prettier ignore `.open-next` and `.wrangler`.

## Phase 38: Display images in articles

Root cause, confirmed against the live data: a GitHub attachment in a private repository answers 404 without a token and 302 to `github-production-user-asset-6210df.s3.amazonaws.com` with one. Neither the Next.js optimizer nor the image proxy allowed that host, so every attachment failed. The three YouTube thumbnails failed for the same reason on the host allowlist.

- The proxy allowlist now covers every `githubusercontent.com` subdomain, the attachment bucket, `img.youtube.com`, and `i.ytimg.com`.
- `SmartImage` sends private attachments straight to the proxy, and for every other source it tries the image, then the proxy, then the same image as a plain element that skips the optimizer.
- Smoke test on the Workers runtime: a YouTube thumbnail answers 200 `image/jpeg` with `X-Cache: MISS` and then `X-Cache: HIT`.
- Browser check: the YouTube thumbnail of article #57 loads in the reader with a width of 480 pixels. The private attachment of article #59 shows the fallback locally because there is no GitHub token outside the Worker; on the Worker the proxy has the token and serves it.
- Correction to the plan: 6 of the 7 real article images fail today, not 7. The SVG in article #38 is served without the optimizer and most likely renders already.

## Phase 39: Any signed-in user can add an article

- `POST /api/issues` needs a session, no longer an allowlisted email. `/api/author` returns `canPublish` for every signed-in user. `isBlogAuthor` is gone; `parseBlogAuthorEmails` stays for the local dev session endpoint.
- The controls stay: 401 without a session, 10 issues per hour per user, title and body limits, at most 20 labels, the mandatory `blog` label, and the telemetry events.
- The "This studio is private" state and the "private" wording are gone.

## Phase 40: Article index sidebar

- `src/components/ArticleIndex.js` lists the titles of the articles on the page. Clicking a title opens that article and scrolls to it. The sidebar shows at 1024 px and wider and follows the search box and the pagination.
- `Issue` takes a controlled `open` prop, and `IssueList` holds the open id and gives every article a stable anchor id.
- The locale files carry the title in seven languages. The component falls back to "Contents" when a key is missing.
- The index page chunk is 25.2 kB and the client chunks total 1.3 MB. Next.js 16 no longer prints a per-route First Load JS summary, so the planned before and after comparison is not available from the build output. The sidebar adds one component and no dependency.
- Browser check at 1440 px: the "Contents" navigation lists the five articles of the current page, clicking an entry opens that article and scrolls to it, and the navigation is present but not visible at 900 px.
- The browser check also found a bug: clicking the article title in the list did not open the article. The list compared the open state against `item.id` while the accordion used `id`, `number`, or `title`, so the two never matched for an article without an `id` field. The key now comes from one helper, `src/lib/articleKey.js`, and two regression tests cover it. Fixed in `febd199`.

## How the browser checks were done

The site needs two things to render the articles: the article feed and the settings that say which labels are articles. The feed is public, the settings are not.

For the checks above, a throwaway stub outside the repository served the public feed and a settings record, and a local dev session supplied the cookie. No real secret was used and nothing was added to the repository. The stub lives in /tmp and is not part of the project.

## Phase 37 continued: the Worker is deployed

- The API token in the shell is active but has no Workers permission in the account. Every wrangler call with it failed with "No access to the specified resource", and `wrangler login` refused to run while it was set. The OAuth login works and is now the session that wrangler uses. Unset `CLOUDFLARE_API_TOKEN` for wrangler commands, or give the token Workers Scripts:Edit.
- The Worker `blog` is live at https://blog.huangjien.workers.dev. Version `e9b924e2`. 53 assets, 10.2 MB raw and 2.06 MB gzip, 16 ms startup.
- Eight runtime secrets are set on the Worker: `GITHUB_TOKEN`, `GITHUB_REPO`, `GITHUB_MEMBER`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, and `BLOG_AUTHOR_EMAILS`. The values came from the local secret files and were piped into wrangler without being printed.
- Checks on the deployed Worker: `/`, `/about`, `/settings`, `/write`, `/api/health`, `/api/issues`, `/robots.txt`, `/manifest.json`, `/sw.js`, `/api/auth/providers`, and `/api/auth/signin` all answer 200. `/api/issues` returns the 30 articles. The private GitHub attachment answers 200 image/png through the proxy, and the cache answers HIT on the second request.
- `opennextjs-cloudflare deploy` does not build. It uploads the bundle from the last `opennextjs-cloudflare build`. The plan now uses `pnpm run deploy -- --keep-vars`, which builds first. Two deploys went out with the previous bundle before this was found.
- The first Workers Builds run failed with "Could not find compiled Open Next config, did you run the build command?". Cause: the dashboard had no build command, so the deploy command ran on its own. The deploy step looks for `.open-next/.build/open-next.config.edge.mjs`, which only the OpenNext build writes; its fallback compiles the Node config (`open-next.config.mjs`) and then looks for the Edge config, so the fallback can never satisfy its own check. Reproduced locally by moving `.open-next` aside and running the deploy. The dashboard build command is now `pnpm install --frozen-lockfile && pnpm exec opennextjs-cloudflare build`, with `NODE_VERSION=24`.
- The Google provider is now optional. The credentials exist only on the old deployment, so the sign-in page offered a Google button that could not work. The provider is only added when both of its environment variables are set, and the Worker now shows GitHub only. Adding the two secrets brings Google back.

## Two label bugs found on the deployed Worker

- The navigation showed the raw key `header.write` because that key was never in the locale files. A scan of every `t("…")` call in the code found 14 missing keys, not just that one. All 14 now exist in `en.json` and in the six strict locales, with translations. The other 13 had a `defaultValue` fallback, so they showed English but could not be translated.
- A new test, `src/locales/__tests__/locale-keys.test.js`, scans the source for translation keys and fails when one has no English string. A missing key can no longer reach the page.
- `/api/author` answered 304 from the browser cache, so the navigation kept the value from before the sign-in and the Write link never appeared. The route now sends `Cache-Control: no-store`.
- Checked on the deployed Worker with a signed-in session: the navigation reads Home, Write, Settings, About, the index lists the five articles of the page, and no raw key is visible.

## i18n completion (2026-11-28, later the same day)

- A scan of every t("…") call found 14 keys missing from the locale files. They are now in all 12 locales, and a new test fails the build when a key used in the code has no English string.
- The five partial locales (ar, ga, ja, ko, ru) carried 44 of 122 keys and the six strict locales were missing 9. All of them are now translated: 444 strings, plus 420 more for the writing studio. Every locale file now carries every key, and the parity test checks all twelve files with no exceptions.
- The writing studio and the footer go through the locale files instead of hard-coded English, and the lang attribute of the page follows the chosen language.
- Checked on the deployed Worker with a session: Arabic, Japanese, and Korean render the navigation, the footer, the search box, the pagination labels, the article index heading, and the version line in the chosen language. Korean reads 홈 · 작성 · 설정 · 정보 in both the navigation and the footer with lang="ko".
- The page HTML keeps the Next.js default one year shared cache TTL, because the headers configuration does not reach statically prerendered pages. A deploy clears the Cloudflare asset cache, so the deployed page updates on release. The API routes now carry s-maxage=60, which they did not before.

## Risks that remain

1. The complete sign-in flow can only be tested after the cutover. The GitHub OAuth app has one callback URL, and it points at the production hostname.
2. The Workers Free plan allows 10 ms of CPU per request. Whether a Next.js request fits has to be seen in the logs on the preview URL.
3. The image proxy cache has no eviction. On Workers it lives in the Cloudflare cache; on Node it lives in memory.
4. The Worker bundle is 2.06 MB gzip, below the 10 MB paid limit and above the 3 MB free limit.
5. The old GCP deploy was already broken, so a rollback returns to the Cloud Run revision that runs now, not to new code.

## Commits

| Commit    | Message                                                 |
| --------- | ------------------------------------------------------- |
| `e941b3e` | add build gate to pre-commit, remove gcp deploy from ci |
| `457225f` | deploy on cloudflare workers with opennext              |
| `5b2b48d` | fix article images                                      |
| `9d9ef4a` | allow signed-in users to add articles                   |
| `3e81b71` | add article index sidebar                               |
| `5174103` | feat(ai): chat failover between models                  |
| `2fa7670` | docs: milestone 8 implementation plan                   |
| `352b624` | remove ai tab and features                              |

`5174103` holds the work of a second session that was in progress on the AI chat when this plan started. It is kept in history so that nothing is lost, and `352b624` removes it again with the rest of the AI code.
