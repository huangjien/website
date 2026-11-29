import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";

const [, , environment, action, nameOrId, scope, days = "30"] = process.argv;
const config = fileURLToPath(new URL("wrangler.jsonc", import.meta.url));
const ttl = Number(days);
const now = Math.floor(Date.now() / 1000);
const quote = (value) => "'" + value.replaceAll("'", "''") + "'";
let sql;
let token;
if (
  action === "create" &&
  /^[\p{L}\p{N} _.-]{1,80}$/u.test(nameOrId ?? "") &&
  ["read", "write"].includes(scope) &&
  Number.isInteger(ttl) &&
  ttl >= 1 &&
  ttl <= 365
) {
  const id = randomBytes(16).toString("hex");
  const secret = randomBytes(32).toString("hex");
  const hash = createHash("sha256").update(secret).digest("hex");
  token = `${id}.${secret}`;
  sql = `INSERT INTO tokens (id, name, hash, scope, expires_at) VALUES ('${id}', ${quote(nameOrId)}, '${hash}', '${scope}', ${now + ttl * 86400})`;
} else if (action === "list" && nameOrId === undefined) {
  sql =
    "SELECT id, name, scope, expires_at, revoked_at FROM tokens ORDER BY expires_at, id";
} else if (action === "revoke" && /^[a-f0-9]{32}$/.test(nameOrId ?? "")) {
  sql = `UPDATE tokens SET revoked_at = ${now} WHERE id = '${nameOrId}' AND revoked_at IS NULL`;
}
if (!sql || !["--local", "--remote"].includes(environment)) {
  console.error(
    "Usage: node token.mjs --local|--remote create <name> read|write [days] | list | revoke <id>",
  );
  process.exit(2);
}

const result = spawnSync(
  "pnpm",
  [
    "exec",
    "wrangler",
    "d1",
    "execute",
    "DB",
    "--config",
    config,
    environment,
    "--json",
    "--yes",
    "--command",
    sql,
  ],
  { encoding: "utf8" },
);
if (result.status !== 0) {
  console.error(result.stderr || result.error || "Wrangler failed");
  process.exit(1);
}
const rows = JSON.parse(result.stdout);
if (!rows.length || rows.some((row) => !row.success)) {
  console.error("D1 did not report success");
  process.exit(1);
}
if (action === "revoke" && rows[0].meta.changes === 0) {
  console.error("Token not found or already revoked");
  process.exit(1);
}
console.log(
  token ??
    JSON.stringify(
      action === "list" ? rows[0].results : { revoked: nameOrId },
      null,
      2,
    ),
);
