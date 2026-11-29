import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [, , environment, factoryRoot] = process.argv;
assert.ok(
  ["--local", "--remote"].includes(environment) && factoryRoot,
  "Usage: node verify.mjs --local|--remote <factory-root>",
);
const directory = fileURLToPath(new URL(".", import.meta.url));
const endpoint =
  process.env.DATA_API_URL ??
  (environment === "--local"
    ? "http://localhost:8789/api/v1/"
    : "https://data.huangjien.com/api/v1/");
const project = "the-last-leaf";
const asset = "brand/icon.png";
const cli = (script, args, env = process.env) =>
  execFileSync(process.execPath, [join(directory, script), ...args], {
    env,
    encoding: "utf8",
  }).trim();
const tokens = [];
function token(scope) {
  const value = cli("token.mjs", [
    environment,
    "create",
    "verification",
    scope,
    "1",
  ]);
  tokens.push(value);
  return value;
}
function revoke(value) {
  cli("token.mjs", [environment, "revoke", value.split(".")[0]]);
  tokens.splice(tokens.indexOf(value), 1);
}
function request(path, value, options = {}) {
  return fetch(new URL(path, endpoint), {
    ...options,
    redirect: "error",
    headers: {
      ...(value && { Authorization: `Bearer ${value}` }),
      ...options.headers,
    },
    signal: AbortSignal.timeout(120_000),
  });
}
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
async function verifyFile(path, source, value, checksum) {
  const response = await request(path, value);
  assert.equal(response.status, 200, path);
  const expected = digest(await readFile(join(factoryRoot, source)));
  assert.equal(response.headers.get("x-content-sha256"), expected, path);
  if (checksum) assert.equal(checksum, expected, path);
  assert.equal(
    digest(Buffer.from(await response.arrayBuffer())),
    expected,
    path,
  );
}

try {
  const reader = token("read");
  const writer = token("write");
  const env = {
    ...process.env,
    DATA_API_TOKEN: writer,
    DATA_API_URL: endpoint,
  };
  const sync = (kind, path) =>
    JSON.parse(cli("sync.mjs", [factoryRoot, kind, path], env));
  const projectSync = sync("project", project);
  assert.ok(projectSync.skipped > 0);
  const assetSync = sync("asset", asset);
  const repeat = sync("project", project);
  assert.equal(repeat.uploaded, 0);
  assert.ok(repeat.unchanged > 0);
  const projectList = await request("projects", reader);
  assert.equal(projectList.status, 200);
  assert.ok((await projectList.json()).items.some(({ id }) => id === project));

  let after = "";
  let count = 0;
  let audio = false;
  const prefix = `projects/${project}/files`;
  do {
    const page = await request(
      `${prefix}?limit=30&after=${encodeURIComponent(after)}`,
      reader,
    );
    assert.equal(page.status, 200);
    const { items, next } = await page.json();
    for (const item of items) {
      assert.doesNotMatch(item.path, /\.(png|jpe?g|mp4|webm)$/i);
      audio ||= /\.(wav|mp3)$/i.test(item.path);
      const path = item.path.split("/").map(encodeURIComponent).join("/");
      await verifyFile(
        `${prefix}/${path}`,
        `projects/${project}/${item.path}`,
        reader,
        item.sha256,
      );
      count++;
    }
    after = next;
  } while (after !== null);
  assert.equal(count, repeat.unchanged);
  assert.ok(audio);
  await verifyFile(`assets/${asset}`, `assets/${asset}`, reader);
  assert.equal((await request("projects", null)).status, 401);
  assert.equal(
    (await request(`assets/${asset}`, reader, { method: "PUT" })).status,
    403,
  );
  for (const extension of ["png", "mp4"]) {
    assert.equal(
      (
        await request(`${prefix}/excluded.${extension}`, writer, {
          method: "PUT",
        })
      ).status,
      415,
    );
  }
  assert.equal(
    (
      await request(`${prefix}/article.md`, writer, {
        method: "PUT",
        body: "different data",
        headers: { "X-Content-SHA256": "0".repeat(64) },
      })
    ).status,
    422,
  );
  await verifyFile(
    `${prefix}/article.md`,
    `projects/${project}/article.md`,
    reader,
  );
  revoke(reader);
  assert.equal((await request("projects", reader)).status, 401);
  console.log(
    JSON.stringify({
      project,
      projectSync,
      asset,
      assetSync,
      filesVerified: count + 1,
    }),
  );
} finally {
  for (const value of [...tokens]) revoke(value);
}
