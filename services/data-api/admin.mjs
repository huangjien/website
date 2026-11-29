import page from "./admin.html";
import { sha256 } from "./policy.mjs";

const headers = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  "Referrer-Policy": "no-referrer",
};
const json = (body, status = 200) => Response.json(body, { status, headers });
const hex = (size) =>
  Array.from(crypto.getRandomValues(new Uint8Array(size)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
const encode = (value) => new TextEncoder().encode(value);

export async function tokenAdmin(request, env, path) {
  if (!env.TOKEN_ADMIN_SECRET) return json({ error: "管理功能尚未启用" }, 404);
  if (path === "/admin/tokens" && request.method === "GET") {
    return new Response(page, {
      headers: { ...headers, "Content-Type": "text/html; charset=utf-8" },
    });
  }
  const provided = request.headers.get("Authorization") ?? "";
  const expected = await sha256(encode(`Bearer ${env.TOKEN_ADMIN_SECRET}`));
  const actual = await sha256(encode(provided));
  let difference = 0;
  for (let i = 0; i < expected.length; i++)
    difference |= expected.charCodeAt(i) ^ actual.charCodeAt(i);
  if (difference) return json({ error: "管理员密钥无效" }, 401);
  const now = Math.floor(Date.now() / 1000);
  if (path === "/admin/tokens/api" && request.method === "GET") {
    const { results } = await env.DB.prepare(
      "SELECT id, name, scope, expires_at, revoked_at FROM tokens ORDER BY expires_at DESC, id",
    ).all();
    return json({ items: results });
  }
  if (path === "/admin/tokens/api" && request.method === "POST") {
    const data = await request.json().catch(() => null);
    const { name, scope, days } = data ?? {};
    if (
      typeof name !== "string" ||
      !/^[\p{L}\p{N} _.-]{1,80}$/u.test(name) ||
      !["read", "write"].includes(scope) ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 365
    ) {
      return json({ error: "请检查名称、权限和有效期（1–365 天）" }, 400);
    }
    const id = hex(16);
    const secret = hex(32);
    await env.DB.prepare(
      "INSERT INTO tokens (id, name, hash, scope, expires_at) VALUES (?, ?, ?, ?, ?)",
    )
      .bind(id, name, await sha256(encode(secret)), scope, now + days * 86400)
      .run();
    return json({ token: `${id}.${secret}` }, 201);
  }
  const id = /^\/admin\/tokens\/api\/([a-f0-9]{32})$/.exec(path)?.[1];
  if (id && request.method === "DELETE") {
    const { meta } = await env.DB.prepare(
      "UPDATE tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL",
    )
      .bind(now, id)
      .run();
    return meta.changes
      ? json({ revoked: id })
      : json({ error: "Token 不存在或已撤销" }, 404);
  }
  return json({ error: "接口不存在" }, 404);
}
