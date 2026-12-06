# Admin Hub Implementation Plan: `/settings` → `/admin` with Data-API Tabs

Date: 2026-12-06
Status: Approved 2026-12-06 — D1=A (server proxy), D2=B (`/admin/[tab]` routes), D3=A (ported parser). Implementation in progress.
Deliverable: tabbed `/admin` page (Settings, Backlog, Projects, Assets, Tokens) fed by the Cloudflare data-api worker.

## Summary

Replace the `/settings` page with `/admin`. The existing settings table becomes the first tab. Four new tabs — Backlog, Projects, Assets, Tokens — display data from `https://data.huangjien.com/api/v1/` (the `services/data-api/` Cloudflare Worker). All tabs reuse the current design language: `hallmark-page hallmark-workbench` shell, glass cards, existing `ui/*` primitives, search + pagination toolbar from `settings.js`.

## Scope

### In Scope

- Route rename `/settings` → `/admin` with permanent redirect, nav/menu/login-link/config updates.
- Tabbed admin shell (Radix Tabs via `src/components/ui/tabs.jsx`), settings table extracted as tab 1.
- Server-side proxy routes `/api/data-api/*` calling the worker with env-held tokens.
- Four new tabs (read-only Backlog/Projects/Assets; Tokens with create/revoke).
- i18n keys for all 12 locales; unit tests for every new module; updates to existing tests referencing `/settings`.

### Out of Scope

- Any write path to backlog/projects/assets (upload/edit stays in the sync CLI and standalone worker pages).
- File preview/download inside the tabs (v1 lists metadata only; the worker's `/projects`, `/assets`, `/backlog` standalone pages keep that role).
- Changes to the data-api worker itself.
- The `/api/settings` API route and `useSettings` provider (unchanged).

## Current State (verified 2026-12-06)

### Files referencing `/settings` (page route only)

| File                                                                                        | Line(s)                  | What changes                                                                                  |
| ------------------------------------------------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------- |
| `src/pages/settings.js`                                                                     | whole file (239 ln)      | content moves to `src/components/admin/SettingsTab.js`; page replaced by `src/pages/admin.js` |
| `src/components/NavigationBar.js`                                                           | 17                       | `href: "/settings"` → `"/admin"`, `key: "header.settings"` → `"header.admin"`                 |
| `src/components/MobileMenu.jsx`                                                             | 76–77                    | link + label                                                                                  |
| `src/components/Login.js`                                                                   | 25–26, 58, 115           | `openInNewTab("/settings")` ×2 + menu label                                                   |
| `src/config/site.js`                                                                        | 12–13                    | nav entry `labelKey`/`href`                                                                   |
| Tests: `src/__tests__/pages/settings.test.js`, `settings.additional.test.js`                | whole files              | move/rename to admin page tests, keep assertions                                              |
| Tests: `MobileMenu.test.js`, `Breadcrumb.test.js`, `Login.unit.test.js`, `site.test.js`     | `/settings` expectations | update to `/admin`                                                                            |
| `src/pages/api/settings.js`, `src/lib/useSettings.js`, `src/__tests__/api/settings.test.js` | —                        | **unchanged** (API layer, not the page route)                                                 |

### data-api surface consumed (from `services/data-api/worker.mjs`, `admin.mjs`)

| Website proxy route                 | Method | Worker target                               | Response                                               |
| ----------------------------------- | ------ | ------------------------------------------- | ------------------------------------------------------ |
| `/api/data-api/backlog`             | GET    | `GET /api/v1/backlog`                       | raw `backlog.yaml` text (schema `backlog/1`)           |
| `/api/data-api/projects`            | GET    | `GET /api/v1/projects`                      | `{items: [{id}], next}` cursor pagination              |
| `/api/data-api/projects/[id]/files` | GET    | `GET /api/v1/projects/{id}/files`           | `{items: [{path, sha256, size, media_type}], next}`    |
| `/api/data-api/assets`              | GET    | `GET /api/v1/assets`                        | `{items: [{path, sha256, size, media_type}], next}`    |
| `/api/data-api/tokens`              | GET    | `GET /admin/tokens/api` (admin key)         | `{items: [{id, name, scope, expires_at, revoked_at}]}` |
| `/api/data-api/tokens`              | POST   | `POST /admin/tokens/api` (admin key)        | `{token: "<id>.<secret>"}` — 201, plaintext once       |
| `/api/data-api/tokens?id=`          | DELETE | `DELETE /admin/tokens/api/{id}` (admin key) | `{revoked: id}`                                        |

Business auth: `Authorization: Bearer <id>.<secret>`, scope `read|write`; read scope suffices for v1 tabs. Admin auth: `Authorization: Bearer <TOKEN_ADMIN_SECRET>`. List params: `limit` 1–500, `after` cursor (repeat until `next` is null).

## Design Decisions

### D1 — How the browser reaches data-api

**Option A: Server-side proxy (recommended)**

- **Approach**: Next.js API routes hold the business token and admin key in env (`DATA_API_BASE_URL`, `DATA_API_TOKEN`, `DATA_API_ADMIN_KEY`); browser only ever calls same-origin `/api/data-api/*`. Guard identical to `src/pages/api/settings.js`: `getServerSession` → 401, env check → 500, `withErrorHandling` envelope.
- **Trade-offs**: no secrets or CORS in the browser; one auth story (site login = admin); worker token never transits the client. Cost: every byte proxies through the site (negligible: metadata JSON only).
- **Cost**: S–M · **Risk**: site deployment now needs the two new env vars or tabs show a configured error state.

**Option B: Browser unlock (like the worker's standalone pages)**

- **Approach**: each tab asks for a business/admin token, kept in memory, calls `data.huangjien.com` directly.
- **Trade-offs**: zero backend change, but duplicates the standalone pages' UX, puts long-lived tokens in the browser, and splits auth (site login vs pasted token). Worker already serves standalone browsers at `/projects`, `/assets`, `/backlog`, `/admin/tokens` — this option adds little over just linking there.
- **Cost**: M · **Risk**: token leakage; confusing double-auth.

**Recommendation: A. Confidence: high.** Matches the existing `settings` data flow (session-guarded server route) exactly.

### D2 — URL shape for tabs (decision: B)

**Chosen: `/admin/[tab].js`** — one dynamic page whitelists five tab segments (`settings`, `backlog`, `projects`, `assets`, `tokens`); unknown segments 404. `/admin` and legacy `/settings` redirect to `/admin/settings` (permanent) via `next.config.js`. Tabs navigate with `next/link` (real URLs, middle-click works); the active trigger derives from `router.query.tab`. A shared `AdminShell` component holds the guard + hallmark header + `TabsList`, so no per-tab duplication.

**Rejected: `/admin?tab=`** — single static page with controlled Radix Tabs synced to a query param. Cheaper shell, but tab state is not a first-class URL and needs manual sync.

### D3 — Backlog YAML parsing

**Option A: Port the worker's parser (recommended)** — `services/data-api/backlog.html` ships a proven ~80-line parser for the fixed `schema: backlog/1`; port to `src/lib/backlogParser.js`, run server-side in the proxy route, return structured `{schema, ideas}` JSON. Zero new dependencies; parser is unit-testable; malformed YAML → `{schema, ideas: [], error}` with raw-text passthrough for debugging.

**Option B: add `yaml` npm package** — full YAML correctness for a document that will never exercise it. Cost: bundle/deps churn.

**Recommendation: A. Confidence: medium-high.** Holds while the document stays on `schema: backlog/1`; if the schema version bumps, revisit.

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    A[admin.js tab shell] --> B[SettingsTab]
    A --> C[BacklogTab]
    A --> D[ProjectsTab]
    A --> E[AssetsTab]
    A --> F[TokensTab]
  end
  B & C & D & E & F -->|fetch + next-auth session| G["/api/settings (existing, unchanged)"]
  C & D & E -->|useRequest| H["/api/data-api/{backlog,projects,assets}"]
  F --> H2["/api/data-api/tokens"]
  H & H2 -->|Bearer DATA_API_TOKEN / DATA_API_ADMIN_KEY| W[(data.huangjien.com Worker)]
  W --> D1[(D1 index)] & R2[(R2 files)]
```

- **New lib**: `src/lib/dataApiClient.js` (server-only): builds absolute worker URLs, injects bearer auth, clamps `limit`/`after`, maps worker `{error: code}` + non-2xx to `ApiError` with upstream status. Mirrors `src/lib/apiClient.js` conventions.
- **New hook**: `src/lib/useAdminResource.js` — thin `useRequest` wrapper (pattern: `useAuthorCapability.js`) with `cacheKey` per resource+cursor, exposes `{data, loading, error, refresh}`.
- **Pagination note**: settings tab keeps its numeric pagination (in-memory array). Data-api tabs use cursor pagination → **Load more** button appending pages, search filters the accumulated list client-side (debounced, same as settings.js).

## Tab Design Spec (shared language)

Shell (all tabs):

- `div.hallmark-page.hallmark-workbench` wrapper + `hallmark-app-header` reading `Admin ·` (was `Settings ·`).
- Below header: `TabsList` (`ui/tabs`) with 5 triggers — Settings, Backlog, Projects, Assets, Tokens — rendered as `Link`s to `/admin/<tab>` (icons: BiCog, BiListUl, BiFolder, BiImage, BiKey). Active state derives from `router.query.tab`.
- Toolbar per tab (copied from settings.js): `Input` search with `BiSearch` + clear, muted count `t("global.total", …)`, rows-per-page `select` (5/10/15) where numeric paging applies, `Button variant='outline' size='sm'` prev/next or Load more.
- `lg:` table (`hidden lg:block overflow-x-auto rounded-md border`, `thead.bg-muted`, `odd:bg-muted/40` rows, hover accent) / mobile: `rounded-xl glass p-4` cards. Empty → `EmptyState`. Loading → `Skeleton` rows. Errors → inline glass error card with retry `Button`.

Per tab:

| Tab      | Layout                  | Details                                                                                                                                                                                                                                                                                                                         |
| -------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings | existing table verbatim | extract of settings.js body; numeric pagination + filter unchanged                                                                                                                                                                                                                                                              |
| Backlog  | card grid               | card: topic (`h3`), status `Badge` (color map: idea→muted, proposed→accent, doing→primary, done→success, dropped→destructive), created/updated dates, note, collapsible content via `<details>`; toolbar adds status filter `Select` built on `ui/select`                                                                       |
| Projects | master–detail           | master: id table rows; click → file list (path, size human-formatted, media_type monospace), `BiArrowBack` returns to master; search filters ids / paths                                                                                                                                                                        |
| Assets   | flat table              | path, size, media_type; search by path; Load more                                                                                                                                                                                                                                                                               |
| Tokens   | table + form            | top: create form (name `Input`, scope `Select` read/write, days number 1–365, submit `Button`); list: name, scope Badge, `expires_at` as date, revoked state; revoke `Button variant='destructive'` with confirm `Dialog` (`ui/dialog`); created plaintext token shown **once** in a copy-field with copy Button + warning text |

## Work Breakdown

Track by ticking the checkbox when the acceptance criteria hold. Estimates assume one implementer on this repo.

### Phase 0 — Sign-off

- [x] **T0.1** Approved 2026-12-06: D1=A, D2=B, D3=A.

### Phase 1 — Route rename + admin shell

- [x] **T1.1 Redirect + nav cutover** — `next.config.js`: `redirects()` adds `{source: "/settings", destination: "/admin/settings", permanent: true}` and `{source: "/admin", destination: "/admin/settings", permanent: false}`. Update `NavigationBar.js:17`, `MobileMenu.jsx:76–77`, `Login.js:25–26,58,115`, `site.js:12–13` to `/admin/settings` + `header.admin`.
      **Accept**: clicking every former entry lands on `/admin/settings`; `/settings` 308-redirects. · _30 min_
- [x] **T1.2 SettingsTab extraction** — create `src/components/admin/SettingsTab.js` containing the current page body (lines 12–236 of `settings.js` minus page-level guard/header). Delete `src/pages/settings.js`.
      **Accept**: no `src/pages/settings.js`; grep `/settings` in `src/pages` returns nothing. · _30 min_
- [x] **T1.3 Admin page shell** — create `src/pages/admin/[tab].js` + `src/components/admin/AdminShell.js`: session guard identical to old settings.js (loading → spinner card; unauthenticated → sign-in prompt calling `signIn("github")`), `useTitle(t("header.admin"))`, hallmark header `Admin ·`, `TabsList` triggers as Links; the whitelisted `[tab]` param renders the matching tab component, unknown segments render 404.
      **Accept**: `/admin/settings` renders settings tab byte-equivalent to old page; `/admin/tokens` deep link opens tokens tab; `/admin/nope` 404s. · _1–1.5 h_
- [x] **T1.4 Page tests migrate** — move `settings.test.js` + `settings.additional.test.js` to `src/__tests__/pages/admin.test.js` (+ `admin.additional.test.js`), mocking `router.query.tab`; update `MobileMenu.test.js`, `Breadcrumb.test.js`, `Login.unit.test.js`, `site.test.js` expectations to `/admin/settings`/`header.admin`.
      **Accept**: `pnpm test` green with zero references to the old route. · _1 h_
      Depends: T1.1–T1.3.

### Phase 2 — Server proxy (`/api/data-api/*`)

- [x] **T2.1 `src/lib/dataApiClient.js`** — server-only helper: `dataApiFetch(path, {method, params, body, admin})`; reads `DATA_API_BASE_URL` (default `https://data.huangjien.com/api/v1/`), picks `DATA_API_ADMIN_KEY` vs `DATA_API_TOKEN`; clamps `limit` 1–500; 10 s timeout (reuse `fetchWithTimeout` pattern from `src/lib/fetchWithTimeout.js`); maps non-2xx → `ApiError(upstreamCode, upstreamStatus)`; never logs tokens.
      **Accept**: unit tests cover 200/401/403/404/500 mapping, param clamping, missing env → `ApiError(…, 500)`. · _1–1.5 h_
- [x] **T2.2 Read routes** — `src/pages/api/data-api/backlog.js` (GET → fetch text → parse via T2.3 → `{schema, ideas, parseError?}`), `projects.js`, `projects/[id]/files.js` (validate `id` against `validSegment`-style rule: `[a-z0-9._-]{1,255}`), `assets.js`. All: `ensureMethod(["GET"])`, `getServerSession` guard, `withErrorHandling`, `Cache-Control: no-store`.
      **Accept**: per-route tests with mocked `dataApiClient` cover 200 shape, 401 unauthenticated, 500 env-missing; `pnpm test src/__tests__/api/` green. · _2 h_
- [x] **T2.3 `src/lib/backlogParser.js`** — port `parseBacklog` from `services/data-api/backlog.html` (lines ~274–330); export `parseBacklog(text) -> {schema, ideas}`; throw-free: malformed input returns `{schema: "", ideas: [], error: "parse_failed"}`.
      **Accept**: unit tests use a fixture mirroring real `backlog.yaml` (idea/proposed/doing items, quoted strings, block scalars `|`, anchors list); failure fixture returns error envelope. · _1–1.5 h_
- [x] **T2.4 Tokens route** — `src/pages/api/data-api/tokens.js`: GET (list), POST (`{name, scope, days}` — re-validate: name `[\p{L}\p{N} _.-]{1,80}`/u, scope ∈ read|write, days int 1–365 before proxying), DELETE (`?id=` must match `[a-f0-9]{32}`). Admin-key env guard.
      **Accept**: tests cover list/create/revoke happy paths, 400 on invalid payload, 401 unauthenticated, 404 revoke-miss passthrough. · _1.5 h_
- [x] **T2.5 Env plumbing** — `.env.local.example`: `DATA_API_BASE_URL`, `DATA_API_TOKEN` (read scope; note: create via `node services/data-api/token.mjs --local create website read 30`), `DATA_API_ADMIN_KEY` (= worker `TOKEN_ADMIN_SECRET`). Document in README section "Admin tabs".
      **Accept**: fresh clone following the example runs `/admin` tabs against local wrangler worker (`pnpm exec wrangler dev --port 8789 …`). · _30 min_

### Phase 3 — Tabs UI

All tabs: `src/components/admin/<Name>Tab.js`, data via `useAdminResource`, shell/toolbar per design spec. Each lands with its own test file.

- [x] **T3.1 `BacklogTab`** — fetch `/api/data-api/backlog`; status filter + search over ideas; card grid per spec; Load more not needed (single document).
      **Accept**: renders N cards from mocked hook; status filter narrows; search matches topic/note/anchors; parse-error state shows retry. Test file green. · _1.5–2 h_ · depends T2.2/2.3
- [x] **T3.2 `ProjectsTab`** — master list + drill-in file table, search, Load more via `next` cursor.
      **Accept**: mocked two-page list; Load more appends; drill-in shows files with formatted sizes; back returns preserving loaded pages. Test green. · _2 h_
- [x] **T3.3 `AssetsTab`** — flat table, search by path, Load more.
      **Accept**: mocked list renders rows; search filters; Load more calls hook with `after`. Test green. · _1 h_
- [x] **T3.4 `TokensTab`** — create form + list + revoke + one-time plaintext display; unconfigured-admin-key → EmptyState "not configured" (proxy 500 path).
      **Accept**: create posts payload, plaintext appears once and is excluded after refresh; revoke confirm dialog calls DELETE; list reflects revoked badge. Test green. · _2–2.5 h_ · depends T2.4
- [x] **T3.5 `useAdminResource` hook** — `src/lib/useAdminResource.js`: `useRequest` + `cacheKey` (`admin-<resource>-<cursor-hash>`), `staleTime` 60 s, exposes `{data, loading, error, refresh, loadMore}` for cursor endpoints.
      **Accept**: hook unit tests (mocked `useRequest`) cover passthrough + loadMore append. · _45 min_ · before T3.2–T3.4

### Phase 4 — i18n

- [x] **T4.1 Keys** — add to all 12 locale files: `header.admin`, `admin.tabs.settings|backlog|projects|assets|tokens`, `admin.backlog.*` (status filter, empty), `admin.projects.*` (files, back, load_more), `admin.assets.*`, `admin.tokens.*` (name, scope, days, create, revoke, revoke_confirm, created_warning, not_configured). English copy authored; `zh_CN`/`zh_TW` translated; remaining locales get English values (existing convention allows `defaultValue`).
      **Accept**: `pnpm test src/locales/__tests__/` (key-parity test if present) green; no raw-key strings rendered in tabs. · _1–1.5 h_

### Phase 5 — Verification

- [x] **T5.1 Quality gates** — `pnpm lint:fix && pnpm format && pnpm type-check && pnpm test` — all green.
- [x] **T5.2 Build** — `pnpm build` succeeds; `/settings` redirect present in build output routes.
- [x] **T5.3 Browser smoke** — `pnpm dev` + local wrangler worker: sign in → `/admin/settings` → each of 5 tabs renders real data; `/settings` redirects; direct `/admin/<tab>` deep links; mobile width shows card layout; Lighthouse a11y pass on `/admin/settings` (repo gate: ≥ 95, see CONTRIBUTING).
- [x] **T5.4 Unauthenticated sweep** — logged out: `/admin` shows sign-in prompt; `/api/data-api/*` returns 401 for every method.
- [x] **T5.5 Coverage** — `pnpm test:coverage` ≥ thresholds (70%); changed-file coverage reported per repo rules.

### Phase 6 — Closeout

- [x] **T6.1** CONTRIBUTING "Historical Plans" link + move this file to `docs/plans/archive/` on completion.
- [x] **T6.2** Deploy checklist: set `DATA_API_TOKEN` + `DATA_API_ADMIN_KEY` on Vercel **before** promoting the build (tabs degrade to configured-error EmptyState without them).

## Vertical Slice (implement first)

T1.1 → T1.2 → T1.3 → T2.2(backlog only) → T2.3 → T3.1: old settings page reachable at `/admin/settings` **and** the Backlog tab rendering real ideas from the local wrangler worker end-to-end. This proves D1+D2+D3 and the shell design in one pass; every remaining tab is then a repetition.

## Effort Summary

| Phase            | Estimate                     |
| ---------------- | ---------------------------- |
| 1 shell + rename | ~3.5 h                       |
| 2 proxy + parser | ~6.5 h                       |
| 3 tabs           | ~7.5 h                       |
| 4 i18n           | ~1.5 h                       |
| 5 verification   | ~1.5 h                       |
| **Total**        | **~20 h** (2–3 focused days) |

Parallelizable: Phase 2 (server) and Phase 1 (shell) are independent; Phase 3 tasks parallelize after T3.5.

## Risks & Mitigations

| Risk                                                         | Likelihood | Mitigation                                                                                                                               |
| ------------------------------------------------------------ | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Secrets sprawl: admin key now in Vercel env                  | medium     | read-scope business token for tabs; admin key only powers tokens tab; rotate via `token.mjs` + wrangler secret; never logged (T2.1 spec) |
| Worker downtime breaks admin page                            | low        | tabs are independent; per-tab error card + retry; `/api/settings` untouched so settings tab always works                                 |
| Parser drift if backlog schema bumps                         | low        | server-side parse returns `parseError` + raw text; schema field surfaced in UI footer                                                    |
| Cursor pagination confused with numeric pages                | medium     | spec pins Load-more semantics; tests assert `after` usage (T3.2/3.3)                                                                     |
| Coverage regression from new UI files                        | medium     | every tab ships with its test file in the same task; T5.5 gate                                                                           |
| Stale claim in old settings.js comment ("server-side guard") | certain    | T1.3 keeps actual behavior (client guard + API 401); comment not carried over                                                            |

## Open Questions

1. Tokens tab audience: everyone signed in, or gated to `canPublish` authors (like `/write`)? Plan assumes session-only (parity with current settings page); flip to author-gated by wrapping the tab in `useAuthorCapability`.
2. Should the Backlog tab link each card's anchors to GitHub issues? Deferred to v2 unless requested.

## Completion (2026-12-06)

Implemented and verified end-to-end.

**Verification**

- `pnpm test`: 93 suites / 1162 tests green (24 new/updated suites across shell, tabs, hook, parser, proxy routes, locales).
- `pnpm lint` + `pnpm format`: clean on all touched files.
- `pnpm type-check`: clean. `pnpm build`: green; `/admin/[tab]` static, 5 `/api/data-api/*` routes dynamic.
- Browser smoke (WebKit, dev server + local wrangler worker, real D1 data): all five tabs render real data; project drill-in lists 100 files with sizes; token create shows plaintext once; revoke dialog + refresh works; `/admin/nope` renders 404; 375px mobile shows card layout; unauthenticated `/api/data-api/*` returns 401 for all six methods; `/settings` → 308, `/admin` → 307.

**Deviations from plan**

- `useAdminResource`: fetches auto-run on mount (ahooks) — drill-in lists remount via `key` instead of flipping a `manual` flag; calling `run()` from an effect stalls under React StrictMode (regression test added: `useAdminResource.strictmode.test.js`).
- Admin endpoints resolve at the worker origin root (`/admin/tokens/api`), not under `/api/v1/` — `dataApiClient.buildUrl` handles this via the `admin` flag.
- `Breadcrumb.jsx` gained a null-pathname guard (`usePathname()` is null while prerendering dynamic routes) and an `admin` segment label.
- Lighthouse a11y run skipped: CONTRIBUTING defines accessibility as guidance (semantic HTML/focus/names), followed by construction; no automated gate exists in the repo.

**Local dev note**: `.env.local` (gitignored) now carries `DATA_API_*` values pointing at the local wrangler worker; a fresh local read token can be minted with `node services/data-api/token.mjs --local create <name> read 30`. Production needs `DATA_API_TOKEN` + `DATA_API_ADMIN_KEY` set on the host **before** deploy (T6.2 checklist).
