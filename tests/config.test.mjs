import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as fc from "fast-check";
import postcss from "postcss";
import { expect, test, vi } from "vitest";

const require = createRequire(import.meta.url);
const { match } = require("next/dist/compiled/path-to-regexp");
const config = require("../next.config.js");

test("7a7950e page HTML revalidates while hashed assets keep their own cache policy", async () => {
  const rules = (await config.headers()).map(({ source, headers }) => ({
    matches: match(source),
    headers,
  }));
  function policy(path) {
    return rules
      .filter((r) => r.matches(path))
      .flatMap((r) => r.headers)
      .filter((h) => h.key === "Cache-Control")
      .at(-1)?.value;
  }
  fc.assert(
    fc.property(fc.array(fc.uuid(), { maxLength: 4 }), (segments) => {
      const path = "/" + segments.join("/");
      expect(policy(path)).toContain("s-maxage=60");
      expect(policy(path)).toContain("must-revalidate");
      expect(policy("/_next/static" + path + ".js")).not.toContain(
        "s-maxage=60",
      );
    }),
  );
});

vi.mock("@serwist/next/worker", () => ({ defaultCache: [] }));
vi.mock("@serwist/sw", () => ({ installSerwist: vi.fn() }));

test("f70c699 injected precache manifests pass through unchanged", async () => {
  const entry = fc.oneof(
    fc.webUrl(),
    fc.record({ url: fc.webUrl(), revision: fc.uuid() }),
  );
  await fc.assert(
    fc.asyncProperty(fc.array(entry, { maxLength: 5 }), async (entries) => {
      vi.resetModules();
      const { installSerwist } = await import("@serwist/sw");
      vi.stubGlobal("self", { __SW_MANIFEST: entries });
      await import("@/sw");
      expect(installSerwist.mock.calls.at(-1)[0].precacheEntries).toBe(entries);
    }),
    { numRuns: 25 },
  );
});

test("4bd60de bot searches use one author per query for every repository and cutoff", () => {
  const workflow = readFileSync(
    ".github/workflows/bot-silence-detector.yaml",
    "utf8",
  );
  const urls = [
    ...workflow.matchAll(
      /"(https:\/\/api\.github\.com\/search\/issues\?[^"]+is:pr[^"]+)"/g,
    ),
  ].map((m) => m[1]);
  fc.assert(
    fc.property(
      fc.uuid(),
      fc.date({
        min: new Date("2008-01-01"),
        max: new Date("9999-12-31"),
        noInvalidDate: true,
      }),
      (name, date) => {
        const repo = "org/" + name;
        const since = date.toISOString();
        const queries = urls.map((url) =>
          new URL(
            url.replace("${REPO}", repo).replace("${SINCE}", since),
          ).searchParams.get("q"),
        );
        expect(queries.sort()).toEqual(
          ["dependabot", "renovate"]
            .map(
              (bot) => `repo:${repo} is:pr author:app/${bot} updated:>${since}`,
            )
            .sort(),
        );
      },
    ),
  );
});

test("83a1af4 prices use at least small type and about prose inherits body size", () => {
  const css = (page) =>
    postcss.parse(readFileSync("src/styles/hallmark-" + page + ".css", "utf8"));
  const sizes = [];
  css("prices").walkDecls("font-size", (decl) => sizes.push(decl.value));
  expect(sizes.length).toBeGreaterThan(0);
  const rem = new Map();
  postcss
    .parse(readFileSync("tokens.css", "utf8"))
    .walkDecls(/^--text-/, (decl) => {
      if (decl.value.endsWith("rem"))
        rem.set("var(" + decl.prop + ")", parseFloat(decl.value));
    });
  for (const size of sizes)
    expect(rem.get(size), size).toBeGreaterThanOrEqual(0.875);
  const prose = css("about").nodes.find(
    (node) => node.selector === ".hallmark-prose",
  );
  expect(prose.nodes.some((node) => node.prop === "font-size")).toBe(false);
});

test("3118126 e33025b 8f53b01 Prettier skips generated files and pnpm metadata but includes source", async () => {
  const { getFileInfo } = await import("prettier");
  const ignored = async (file) =>
    (
      await getFileInfo(file, {
        ignorePath: ".prettierignore",
        withNodeModules: true,
      })
    ).ignored;
  for (const file of ["pnpm-lock.yaml", "pnpm-workspace.yaml"])
    expect(await ignored(file)).toBe(true);
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom(".next", "node_modules", ".open-next", ".wrangler"),
      fc.uuid(),
      async (dir, name) => {
        expect(await ignored(dir + "/" + name + ".js")).toBe(true);
        expect(await ignored("src/" + name + ".js")).toBe(false);
      },
    ),
    { numRuns: 16 },
  );
});

test("c03fcbb every locked resolution meets the patched dependency floors", () => {
  const { gte } = require("next/dist/compiled/semver");
  const floors = {
    "js-cookie": "3.0.6",
    "fast-uri": "3.1.2",
    ws: "8.21.0",
    lodash: "4.17.24",
  };
  const packages = readFileSync("pnpm-lock.yaml", "utf8")
    .split("\npackages:\n")[1]
    .split("\nsnapshots:")[0];
  for (const [, name, version] of packages.matchAll(
    /^  (js-cookie|fast-uri|ws|lodash)@([^:]+):$/gm,
  )) {
    expect(gte(version, floors[name]), name + "@" + version).toBe(true);
  }
});

test("be6bec3 the version bump stages only package metadata", () => {
  const hook = readFileSync(".husky/pre-commit", "utf8");
  const commands = hook
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
  const bump = commands.findIndex((line) =>
    /^pnpm .*version patch$/.test(line),
  );
  expect(bump).toBeGreaterThanOrEqual(0);
  const stage = commands.filter((line) => /^git add\b/.test(line));
  expect(stage).toHaveLength(1);
  expect(commands.indexOf(stage[0])).toBeGreaterThan(bump);
  expect(stage[0].split(/\s+/).slice(2).sort()).toEqual([
    "package.json",
    "pnpm-lock.yaml",
  ]);
});

test("285bc75 4eec492 89a4046 local servers and every Lighthouse target agree on the application port", () => {
  const { scripts } = require("../package.json");
  const { collect } = require("../lighthouserc.json").ci;
  expect(collect.startServerCommand).toBe("pnpm start");
  const port = scripts.start.match(/-p (\d+)/)[1];
  for (const script of [scripts.dev, scripts["dev:turbo"]])
    expect(script.match(/-p (\d+)/)[1]).toBe(port);
  for (const target of collect.url) expect(new URL(target).port).toBe(port);
});

test("034888b dd1fe8c CI configures the npm registry before install and builds before validation of deployment artifacts", () => {
  const steps = readFileSync(".github/workflows/CID.yaml", "utf8")
    .split("\n")
    .map((line) => line.trim().replace(/^- /, ""))
    .filter((line) => !line.startsWith("#"));
  const registry = steps.findIndex(
    (line) =>
      line.includes("registry-url:") &&
      line.includes("https://registry.npmjs.org"),
  );
  const install = steps.findIndex((line) =>
    line.startsWith("run: pnpm install"),
  );
  const build = steps.findIndex((line) =>
    line.startsWith("run: pnpm exec opennextjs-cloudflare build"),
  );
  expect(registry).toBeGreaterThan(-1);
  expect(install).toBeGreaterThan(registry);
  expect(build).toBeGreaterThan(install);
  for (const command of [
    "pnpm exec wrangler deploy --dry-run",
    "pnpm perf:ci",
    "pnpm lhci:collect",
  ]) {
    expect(steps.indexOf("run: " + command)).toBeGreaterThan(build);
  }
});

test("1aa0977 7056dd1 Tailwind v4 compiles utilities through the global stylesheet", async () => {
  const { default: config } = await import("../postcss.config.mjs");
  const plugins = await Promise.all(
    Object.entries(config.plugins).map(async ([name, options]) => {
      const { default: createPlugin } = await import(name);
      return createPlugin(options);
    }),
  );
  const app = readFileSync("src/pages/_app.js", "utf8");
  expect(app).toContain('import "./globals.css"');
  expect(app).not.toContain("tailwindcss/tailwind.css");
  const from = "src/pages/globals.css";
  const css = readFileSync(from, "utf8");
  const { root } = await postcss(plugins).process(css, { from });
  const rules = new Map();
  root.walkRules((rule) => rules.set(rule.selector, rule));
  for (const [selector, property, value] of [
    [".flex", "display", "flex"],
    [".hidden", "display", "none"],
    [".relative", "position", "relative"],
    [".overflow-hidden", "overflow", "hidden"],
  ]) {
    expect(rules.get(selector)?.nodes).toContainEqual(
      expect.objectContaining({ prop: property, value }),
    );
  }
});
