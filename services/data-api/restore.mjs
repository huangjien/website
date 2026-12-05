import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { validSegment } from "./policy.mjs";

const [, , sourceRoot, kind, target] = process.argv;
const token = process.env.DATA_API_TOKEN;
const endpoint = new URL(
  process.env.DATA_API_URL ?? "https://data.huangjien.com/api/v1/",
);
const local =
  endpoint.protocol === "http:" &&
  ["127.0.0.1", "localhost"].includes(endpoint.hostname);
const pieces = target?.split("/") ?? [];
if (
  !sourceRoot ||
  !token ||
  !["project", "asset", "all"].includes(kind) ||
  (kind === "project" && pieces.length !== 1) ||
  (kind === "all" && target !== undefined) ||
  pieces.some((part) => !validSegment(part)) ||
  (endpoint.protocol !== "https:" && !local) ||
  !endpoint.pathname.endsWith("/")
) {
  console.error(
    "Usage: DATA_API_TOKEN=… node restore.mjs <factory-root> project <id> | asset [relative-path] | all",
  );
  process.exit(2);
}

const root = await realpath(sourceRoot);
const headers = { Authorization: `Bearer ${token}` };

async function request(path, options = {}) {
  const response = await fetch(new URL(path, endpoint), {
    ...options,
    redirect: "error",
    headers: { ...headers, ...options.headers },
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok)
    throw new Error(
      `${options.method ?? "GET"} ${path}: HTTP ${response.status} ${await response.text()}`,
    );
  return response;
}

const localDigest = async (absolute) => {
  try {
    return createHash("sha256")
      .update(await readFile(absolute))
      .digest("hex");
  } catch (cause) {
    if (cause.code === "ENOENT") return null;
    throw cause;
  }
};

const save = async (absolute, body, expected, summary) => {
  if ((await localDigest(absolute)) === expected) {
    summary.unchanged++;
    return;
  }
  const digest = createHash("sha256").update(body).digest("hex");
  if (digest !== expected) throw new Error(`Checksum mismatch for ${absolute}`);
  await mkdir(dirname(absolute), { recursive: true });
  await writeFile(absolute, body);
  summary.downloaded++;
};

// Runs `worker` over `items` with at most 8 in flight; the first
// rejection settles the pool (reruns are idempotent, so a failed
// restore just resumes).
async function pool(items, worker, limit = 8) {
  let index = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (index < items.length) await worker(items[index++]);
    }),
  );
}

// Downloads every file of one remote namespace (e.g. "assets" or
// "projects/<id>/files") into `base`, skipping files whose local
// SHA-256 already matches the index.
async function pullNamespace(prefix, base) {
  const remote = new Map();
  let after = null;
  do {
    const query = after === null ? "" : `?after=${encodeURIComponent(after)}`;
    const page = await (await request(`${prefix}${query}`)).json();
    for (const item of page.items) remote.set(item.path, item.sha256);
    after = page.next;
  } while (after !== null);
  const summary = { files: remote.size, downloaded: 0, unchanged: 0 };
  const entries = [...remote];
  for (const [path] of entries)
    if (!path.split("/").every(validSegment))
      throw new Error(`Unsafe remote path: ${prefix}/${path}`);
  await pool(entries, async ([path, sha256]) => {
    const encoded = path.split("/").map(encodeURIComponent).join("/");
    await save(
      join(base, ...path.split("/")),
      Buffer.from(await (await request(`${prefix}/${encoded}`)).arrayBuffer()),
      sha256,
      summary,
    );
  });
  return summary;
}

async function pullAsset(pieces) {
  const summary = { files: 1, downloaded: 0, unchanged: 0 };
  const encoded = pieces.map(encodeURIComponent).join("/");
  const response = await request(`assets/${encoded}`);
  const sha256 = response.headers.get("X-Content-SHA256");
  if (!/^[a-f0-9]{64}$/.test(sha256 ?? ""))
    throw new Error(`Missing X-Content-SHA256 for assets/${encoded}`);
  await save(
    join(root, "assets", ...pieces),
    Buffer.from(await response.arrayBuffer()),
    sha256,
    summary,
  );
  return summary;
}

const report = (namespace, summary) =>
  console.log(JSON.stringify({ namespace, ...summary }));

if (kind === "asset" && target !== undefined) {
  report("assets", await pullAsset(pieces));
} else if (kind !== "project") {
  report("assets", await pullNamespace("assets", join(root, "assets")));
}
if (kind === "project") {
  if (!validSegment(target)) throw new Error(`Unsafe project id: ${target}`);
  report(
    `projects/${target}`,
    await pullNamespace(
      `projects/${encodeURIComponent(target)}/files`,
      join(root, "projects", target),
    ),
  );
} else if (kind === "all") {
  let after = null;
  do {
    const query = after === null ? "" : `?after=${encodeURIComponent(after)}`;
    const page = await (await request(`projects${query}`)).json();
    for (const { id } of page.items) {
      if (!validSegment(id)) throw new Error(`Unsafe project id: ${id}`);
      report(
        `projects/${id}`,
        await pullNamespace(
          `projects/${encodeURIComponent(id)}/files`,
          join(root, "projects", id),
        ),
      );
    }
    after = page.next;
  } while (after !== null);
}
