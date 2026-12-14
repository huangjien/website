# Factory database as the admin tabs' data source (2026-12-14)

Status: **In progress** — vertical slice implemented; later slices pending.

## 1. Problem

`~/workspace/ai-video-factory/data/factory.db` (SQLite, `schema_version = 3`) is the
factory's authority: the backlog (`ideas`), the published links, the videos, their
daily metrics, the publish receipts, the pipeline runs, the judge verdicts, the
lessons. The website's admin tabs read something else:

| Tab        | Current source                                                                                                                           |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `settings` | GitHub issues labelled `settings` (`/api/settings`)                                                                                      |
| `backlog`  | `backlog.yaml` fetched from the data-api worker's `backlog` namespace, parsed by `src/lib/backlogParser.js` (a hand-written YAML subset) |
| `projects` | the data-api worker's D1 file index (`/projects`, `/projects/{id}/files`)                                                                |
| `assets`   | the same file index (`/assets`)                                                                                                          |
| `tokens`   | the worker's D1 token registry (`/admin/tokens/api`)                                                                                     |

`backlog.yaml` is now an **export** of the database, not the store (the factory
writes the database and generates the YAML from it). Parsing a derived YAML
document in the website, while the authoritative rows sit in SQLite, is the thing
this plan removes.

## 2. The constraint that decides the architecture

The website deploys to Cloudflare Workers (`opennextjs-cloudflare` →
`wrangler.jsonc`, `nodejs_compat`), and the data-api worker is a Worker too.
In the Workers runtime `node:sqlite` is a **non-functional stub**: Cloudflare's
own workerd test asserts `new sqlite.DatabaseSync()` throws `Illegal
constructor`. Neither runtime can open `factory.db` and run the recipes in
`factory-db-reference.md`.

D1 is the only SQL engine available to a Worker, and D1 _is_ SQLite. So the
database's rows are mirrored into D1, and the worker answers the recipes in
SQL.

## 3. Architecture

```
ai-video-factory                     data-api worker              website worker
──────────────                      ──────────────              ──────────────
data/factory.db  ── video db push ──▶ PUT  /api/v1/factory/import
   (authoritative)   (NDJSON rows)      └─ D1 tables: factory_ideas,
                                            factory_links, factory_mirror
                                              │
                              GET /api/v1/factory/schema ──────▶ (manifest)
                              GET /api/v1/factory/ideas  ────────▶ /api/data-api/factory/ideas
                                                                    (session-guarded)
                                                                        │
                                                                  BacklogTab
```

### 3.1 D1 mirror (`services/data-api`)

- Migration `0003_factory.sql` creates `factory_ideas`, `factory_links` and
  `factory_mirror` (the mirror's own state: source schema version, import time).
- `factory.mjs` holds the registry: which source tables are mirrored, their
  columns, their keys. Adding a table to the mirror = one DDL block + one
  registry entry; the import and the manifest follow automatically.
- `PUT /api/v1/factory/import` (write scope) takes NDJSON, one
  `{"table": ..., "row": {...}}` per line — the same shape as
  `video db export --jsonl`. The `X-Factory-Tables` header declares the covered
  tables and `X-Factory-Schema-Version` declares the source schema version
  (headers, not body fields: a missing version would otherwise parse as 0 and
  be silently accepted). Each declared table converges on the payload exactly —
  a delete then chunked inserts (≤ 100 bound parameters and ≤ 64 KiB of bound
  bytes per statement) — one transaction per table, and the mirror state is
  recorded last, alone in its transaction, so a mirror never claims an import
  it did not finish.
- `GET /api/v1/factory/schema` (read scope) returns the manifest: the source
  schema version the mirror implements and the tables it mirrors, each with the
  source table it comes from. The CLI reads it and pushes only those tables
  with exactly those columns, so no unsupported table ever reaches the import.
- `GET /api/v1/factory/ideas` (read scope) returns the ideas ordered by
  `ordinal, id` with their payload text and their links joined; the website
  parses the payload.

### 3.2 Schema version gate

`factory-db-reference.md`: _"The website should read `schema_version` and
refuse (unreadable) rather than guess when it is higher than this document."_

Two gates, both enforced:

- the worker refuses an import whose source `schema_version` is newer than the
  one its registry implements (`409 unsupported_schema_version`);
- the website refuses to render a mirror whose `schema_version` is newer than
  `SUPPORTED_SCHEMA_VERSION` in `src/lib/factorySchema.js` (`409`), instead of
  rendering a shape it does not understand.

### 3.3 Website

- `src/lib/factorySchema.js` — `SUPPORTED_SCHEMA_VERSION = 3` and the gate.
- `src/lib/factoryIdeas.js` — turns mirror rows into the card shape the tab
  renders (`toIdeaCards`).
- `src/pages/api/data-api/factory/ideas.js` — session-guarded proxy, reusing
  `dataApiRoute` and `dataApiFetch`.
- `src/components/admin/BacklogTab.js` — reads the new route. The card shape is
  unchanged, so the rendering code barely moves; `links` now carry their
  `platform`, and the tab states how old the mirror is.
- **Cutover**: `src/lib/backlogParser.js` and `src/pages/api/data-api/backlog.js`
  are deleted, with their tests, the invariant claims that pinned the YAML
  parser, and the now-unused `admin.backlog.parse_error` translation. The
  data-api worker keeps serving `backlog.yaml` for its own backlog viewer; only
  the website stops consuming it.

### 3.4 CLI

- `video db push` — reads the worker's manifest, exports exactly those tables
  from the local database, and PUTs them as NDJSON to
  `/api/v1/factory/import` with the write token.

## 4. Data the site must not invent

- `video_metrics` are cumulative snapshots, one row per pull — not per day.
  "Latest day" is `max(observed_at)`.
- YouTube leaves `coins`, `danmaku` NULL; Bilibili and WeChat do not. Compare
  within a platform only.
- `links.platform` / `links.video_id` are NULL for WeChat short links (37 rows
  today). Those ideas have no video to join to — the site says "unlinked"
  rather than inventing a join.
- `judge_rankings` holds one row per (run, idea); the current verdict is
  `ideas.judge_score` / `judge_rank` / `judged_at`.
- Timestamps come in two shapes: `2026-12-10 23:01:32+00:00` (receipts, events)
  and `2026-11-25` (videos). `julianday()` reads both; string comparison does
  not.

## 5. Slices

1. **Vertical slice (done)**: mirror `ideas` + `links`; the backlog tab reads
   the mirror; the YAML path is deleted. The judge verdict comes from the
   ideas columns (the doc's "current verdict"); `payload.progress` still
   drives the receipts/partials chips; the card sort is `created` desc,
   stable over the mirror's ordinal order — the tab's behaviour is
   unchanged. Freshness: `video db push` is explicit for now; the tab shows
   the mirror's `imported_at`, so staleness is visible, not hidden. Wiring
   the push into the factory pipeline's quiet sync is slice 6.
2. Mirror `videos` + `video_metrics`; a channel tab with the lanes table and
   the post-publish curve of one idea.
3. Mirror `run_steps`; a cost tab (per project, per provider, failures by
   stage).
4. Mirror `judge_runs` + `judge_rankings`; a judge tab (current verdict,
   retells).
5. Mirror `lessons`, `idea_events`, `publish_receipts`; an idea detail page
   with the full timeline.
6. Push the mirror automatically where the factory pipeline already pushes
   `backlog.yaml` (the quiet sync), so the tab stays as fresh as the YAML
   path was.

## 6. Verification

- Website: `pnpm lint`, `pnpm format:check`, `pnpm type-check`, `pnpm test`,
  `pnpm check:i18n-parity`.
- CLI: `pnpm lint`, `pnpm format:check`, `pnpm test`.
- End to end, locally: apply the D1 migration, run the data-api worker, push
  the real database with `video db push`, then read the mirror back through the
  worker's manifest and ideas endpoints.
