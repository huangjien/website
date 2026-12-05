import { createHash } from "node:crypto";
import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { join, resolve, sep } from "node:path";
import { isMediaSidecar, projectMediaType, validSegment } from "./policy.mjs";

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
  !["project", "asset"].includes(kind) ||
  (kind === "project" && pieces.length !== 1) ||
  pieces.some((part) => !validSegment(part)) ||
  (endpoint.protocol !== "https:" && !local) ||
  !endpoint.pathname.endsWith("/")
) {
  console.error(
    "Usage: DATA_API_TOKEN=… node sync.mjs <factory-root> project <id> | asset [relative-path]",
  );
  process.exit(2);
}

const root = await realpath(sourceRoot);
const source = join(
  root,
  kind === "project" ? "projects" : "assets",
  ...pieces,
);
if (
  (await realpath(source)) !== resolve(source) ||
  !source.startsWith(root + sep)
) {
  throw new Error(
    "Source must be inside the factory directory without symlinks",
  );
}
const project = kind === "project";
const prefix = project
  ? `projects/${encodeURIComponent(target)}/files`
  : "assets";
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

async function* files(directory, parts = []) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    if (!validSegment(entry.name) || entry.isSymbolicLink()) continue;
    const next = [...parts, entry.name];
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) yield* files(absolute, next);
    if (entry.isFile()) yield { absolute, parts: next };
  }
}

const stat = await lstat(source);
if (!stat.isDirectory() && (project || !stat.isFile()))
  throw new Error("Invalid source type");
const remote = new Map();
let after = null;
do {
  const page = await (
    await request(
      after === null ? prefix : `${prefix}?after=${encodeURIComponent(after)}`,
    )
  ).json();
  for (const item of page.items) remote.set(item.path, item.sha256);
  after = page.next;
} while (after !== null);

const summary = { uploaded: 0, unchanged: 0, skipped: 0 };
for await (const { absolute, parts } of stat.isDirectory()
  ? files(source, project ? [] : pieces)
  : [{ absolute: source, parts: pieces }]) {
  const path = parts.join("/");
  if (project && parts.includes("runs")) {
    // Pipeline run records and render artifacts are local state.
    summary.skipped++;
    continue;
  }
  if (project && isMediaSidecar(path)) {
    summary.skipped++;
    continue;
  }
  if (project && !projectMediaType(path)) {
    summary.skipped++;
    continue;
  }
  const mediaType = execFileSync("file", ["-b", "--mime-type", absolute], {
    encoding: "utf8",
  }).trim();
  if (project && /^(image|video)\//.test(mediaType)) {
    summary.skipped++;
    continue;
  }
  const body = await readFile(absolute);
  const digest = createHash("sha256").update(body).digest("hex");
  if (remote.get(path) === digest) {
    summary.unchanged++;
    continue;
  }
  await request(`${prefix}/${parts.map(encodeURIComponent).join("/")}`, {
    method: "PUT",
    body,
    headers: { "Content-Type": mediaType, "X-Content-SHA256": digest },
  });
  summary.uploaded++;
}
console.log(JSON.stringify(summary));
