# Corpus API contract (data-api worker)

The novel corpus (wst reference corpus: `story_lines`, `character_templates`,
`scene_templates`, `writing_patterns`, `prompts`) lives in two places:

- **Cloud (source of truth)** — D1 tables `corpus_*` plus a Vectorize index
  (`corpus-index`, 1024-dim cosine, embeddings from Workers AI
  `@cf/baai/bge-m3`), served by this worker under `/api/v1/corpus/*`.
- **Consumers** — the `ai-video-factory` CLI pushes snapshot rows up and
  searches; `novel-scribe` syncs a local read-only mirror (see its
  `docs/corpus-cloud-sync.md`).

## Auth

Bearer tokens, scope in the `tokens` D1 table: `read` (GET endpoints) and
`write` (mutating endpoints). `Authorization: Bearer <id>.<secret>`.
Mint via the admin API or a direct D1 insert (hash = sha256 of the secret).

## The vector guarantee

Every mutating path keeps D1 rows and Vectorize vectors consistent
without caller involvement:

| Operation                              | What happens to the vector                                                                                                                                                                                                                                                                                                             |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUT corpus/import` / `PUT corpus/row` | The worker rebuilds the row's embedding text (`embeddingText`: embed columns in registry order), hashes it into `content_sha`, and re-embeds **only when the hash changed**. A write touching no embed column costs no embedding call. Writes that omit `content_sha`/`embedded_at` (they are not source columns) can never desync it. |
| `DELETE corpus/row`                    | Removes the D1 row **and** the Vectorize vector, whose id derives from the row id alone (`<code>:sha256(id)[0:24]`), so deletion needs no lookup and is idempotent. No row, no embedding, ever.                                                                                                                                        |
| Read paths                             | Never touch vectors.                                                                                                                                                                                                                                                                                                                   |

## Endpoints

| Method + path                    | Scope | Purpose                                                                                                                                                                                  |
| -------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET corpus/schema`              | any   | Registry: tables, D1 names, source columns, embed columns.                                                                                                                               |
| `GET corpus/export?tables=a,b`   | read  | NDJSON of every row (`{"table","row"}`), source columns only. Exactly the shape `corpus/import` accepts — sync-to-local is a pull of this.                                               |
| `GET corpus/row?table=T&id=I`    | read  | One row (source columns) or 404. Omit `id` for the whole table.                                                                                                                          |
| `PUT corpus/row`                 | write | JSON `{"table","row"}` single-row upsert, embed-on-change (see guarantee).                                                                                                               |
| `DELETE corpus/row?table=T&id=I` | write | Row + vector deletion. Returns `{deleted, vectorId}`; `deleted:false` means the row was already gone (the vector is still cleared).                                                      |
| `PUT corpus/import`              | write | Bulk NDJSON; same embed-on-change per row. `X-Corpus-Tables` header declares covered tables; `X-Corpus-Embed-All: 1` re-embeds everything sent (repair path for metadata-index changes). |
| `POST corpus/search`             | read  | `{query, k, table}` → embed query → Vectorize top-K → D1 rows, best score first, with a 200-char snippet.                                                                                |

Full request/response shapes: `GET /api/v1/openapi.json` (source:
`openapi.mjs`).

## Consistency notes

- **Vectorize reads are eventually consistent**: a row searched seconds
  after its first embed may not surface yet. The D1 row is already
  readable via `corpus/row`. Nothing to fix — plan UX accordingly.
- **Metadata filtering**: the `table` metadata index is live; filtered
  searches use `{"table": {"$eq": T}}`. Vectors upserted before a
  metadata index was created are not filterable — the repair path is
  `PUT corpus/import` with `X-Corpus-Embed-All: 1` (the factory CLI's
  `video corpus push --force`).

## Quick reference

```bash
# sync a local mirror (novel-scribe does this; raw form:)
curl -H "Authorization: Bearer $TOKEN" \
  "$URL/corpus/export" -o corpus.ndjson

# upsert one row; embed fires only if an embed column changed
curl -X PUT "$URL/corpus/row" -H "Authorization: Bearer $WRITE_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"table":"writing_patterns","row":{"id":"…","title":"…",…}}'

# delete row + vector
curl -X DELETE "$URL/corpus/row?table=writing_patterns&id=…" \
  -H "Authorization: Bearer $WRITE_TOKEN"
```

Schema changes: extend `corpus.mjs` `CORPUS_TABLES` + a D1 migration +
`ai-video-factory/packages/cli/src/corpus-command.ts` (`CORPUS_TABLES`
drives the push side), then `video corpus push --force` once to backfill
embeddings.
