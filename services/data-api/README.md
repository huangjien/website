# AI Video Factory Data API

The standalone Cloudflare Worker serves files at
`https://data.huangjien.com/api/v1/`. D1 stores the index and token hashes, and
a private R2 bucket stores file contents by SHA-256.

## Run locally

Run the commands from the website repository root. The sync CLI uses Node.js
and the system `file` command.

```sh
pnpm exec wrangler d1 migrations apply DB --local --config services/data-api/wrangler.jsonc
pnpm exec wrangler dev --port 8789 --config services/data-api/wrangler.jsonc
```

In a second terminal, run the smoke test against the local Worker. It syncs
`the-last-leaf` and `brand/icon.png`, verifies downloads and permissions, and
revokes the temporary tokens.

```sh
node services/data-api/verify.mjs --local ~/workspace/ai-video-factory
```

## Deploy to Cloudflare

Enable the account's R2 subscription under **Storage & databases → R2 →
Overview** in the Cloudflare Dashboard before creating the bucket. Use a
Wrangler login with access to D1, R2, Workers, and the domain. If an expired
`CLOUDFLARE_API_TOKEN` overrides a valid Wrangler OAuth login, unset that
variable in the deployment shell.

```sh
pnpm exec wrangler r2 bucket create ai-video-data
pnpm exec wrangler d1 migrations apply DB --remote --config services/data-api/wrangler.jsonc
pnpm exec wrangler deploy --config services/data-api/wrangler.jsonc
node services/data-api/verify.mjs --remote ~/workspace/ai-video-factory
```

Create the bucket once. The configured production database is `ai-video-data`.
Keep the bucket private. Wrangler binds the custom domain during deployment.

## Manage access and sync files

```sh
node services/data-api/token.mjs --remote create website read 30
node services/data-api/token.mjs --remote list
node services/data-api/token.mjs --remote revoke <token-id>
```

Creation prints the plaintext token once. Store it in the caller's secret
store and send it as `Authorization: Bearer <token>`. Create a separate
`write` token for the sync script and load it as `DATA_API_TOKEN`. A write
token can also read. The CLI defaults to 30 days and accepts 1–365 days. To
rotate a token, create and verify its replacement before revoking the old ID.

```sh
node services/data-api/sync.mjs ~/workspace/ai-video-factory project the-last-leaf
node services/data-api/sync.mjs ~/workspace/ai-video-factory asset brand/icon.png
node services/data-api/sync.mjs ~/workspace/ai-video-factory asset
```

`restore.mjs` pulls in the other direction — rebuild a factory checkout from
the index (a `read` token suffices):

```sh
node services/data-api/restore.mjs ~/workspace/ai-video-factory asset
node services/data-api/restore.mjs ~/workspace/ai-video-factory project the-last-leaf
node services/data-api/restore.mjs ~/workspace/ai-video-factory all
```

The sync CLI skips project images, videos, and WAV, MP3, and FLAC files, as well as hidden
entries, symlinks, and unchanged files. Project types are defined in `policy.mjs`. Full asset sync
recurses under `assets/` and includes media. The per-file upload limit is
25 MiB. Local deletions do not delete remote files.

## API routes

| Method         | Path relative to `/api/v1/`                   | Purpose                                                     |
| -------------- | --------------------------------------------- | ----------------------------------------------------------- |
| GET            | `health`                                      | Public liveness check                                       |
| GET            | `openapi.json`                                | OpenAPI 3.1 spec for this API                               |
| GET            | `projects`, `projects/{id}/files`, `assets`   | List records                                                |
| GET, HEAD, PUT | `projects/{id}/files/{path}`, `assets/{path}` | Download, inspect or upload a file                          |
| GET, HEAD, PUT | `backlog`                                     | Read, inspect or replace the single `backlog.yaml` document |
| GET            | `factory/schema`                              | The factory mirror's manifest: mirrored tables and columns  |
| GET            | `factory/ideas`                               | The mirrored ideas with their links and the import's state  |
| PUT            | `factory/import`                              | Replace the mirrored tables (NDJSON rows, write scope)      |

Lists accept `limit` (1–500) and `after`. Pass the returned `next` value as
`after` until it is null. URL-encode file path segments individually. Uploads
take a raw body, `Content-Length`, `Content-Type` and `X-Content-SHA256`.
Downloads return `X-Content-SHA256` for verification.

### The factory mirror

`data/factory.db` in the AI Video Factory repo is the authority for the
website's backlog tab; the mirror (`factory_ideas`, `factory_links`,
`factory_mirror`, see migrations) is its copy in D1. `video db push` in
that repo reads `factory/schema`, exports the manifest's tables from its
local database, and PUTs them to `factory/import` as NDJSON with the
`X-Factory-Tables` and `X-Factory-Schema-Version` headers. Each declared
table converges on the payload exactly, one transaction per table, and the
import (source schema version, timestamp, row counts) is recorded last. The
website reads `factory/ideas` and refuses a mirror whose recorded schema
version is newer than it understands.

## Manage tokens in the browser

The management page is at `/admin/tokens`. Set a separate, randomly generated
administrator key with at least 32 bytes of entropy. To generate a key and save
it in your password manager, run `openssl rand -hex 32`. Store it as a Worker
secret using Wrangler's interactive input after deploying the updated Worker.

```sh
pnpm exec wrangler secret put TOKEN_ADMIN_SECRET --config services/data-api/wrangler.jsonc
```

For local development set `TOKEN_ADMIN_SECRET` in
`services/data-api/.dev.vars`. The page holds the key in memory until you sign
out or reload. Business tokens issued in the browser use the same D1 registry
as CLI tokens.

## Browse projects

Open [the project browser](https://data.huangjien.com/projects) and unlock it
with a business token. A read-only token is sufficient. Search by project ID,
filter by file path, preview text files up to 1 MiB, play stored audio, and
download original files. The page keeps the token in memory until you lock it
or reload.

## Browse assets

Open [the assets browser](https://data.huangjien.com/assets) and unlock it
with a business token. A read-only token is sufficient. Shared assets are one
flat namespace under `assets/`, so the page lists paths with size and media
type, filters by path, and downloads originals. The page keeps the token in
memory until you lock it or reload.

## View the backlog

Open [the backlog viewer](https://data.huangjien.com/backlog) and unlock it
with a business token. It renders each idea in `backlog.yaml` as a card
(topic, status, dates, note, anchors, collapsible content), with search and a
status filter. The page remembers the token in `localStorage` for a sliding
30-minute session, so reloads stay unlocked; **Lock** clears it. Replace the
document from a machine with a write token:

```sh
SHA=$(shasum -a 256 ~/workspace/ai-video-factory/backlog.yaml | awk '{print $1}')
curl -X PUT -H "Authorization: Bearer $DATA_API_TOKEN" \
  -H "Content-Type: application/yaml" -H "X-Content-SHA256: $SHA" \
  --data-binary @~/workspace/ai-video-factory/backlog.yaml \
  https://data.huangjien.com/api/v1/backlog
```
