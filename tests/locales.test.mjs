import { readFileSync, readdirSync } from "node:fs";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import en from "@/locales/en.json";
import i18n, { languages, ensureLocaleLoaded } from "@/locales/i18n";
import { localeLoaders } from "@/locales/localeLoaders";

// The raw template string a locale ships for the issue.total counter.
// Snapshot en BEFORE any i18n.t() call: the runtime mutates the bundled
// resource object in place once translations resolve, and the loaders'
// copies stay pristine.
const enSnapshot = JSON.parse(JSON.stringify(en));
const translationTotalFor = async (key) => {
  const value =
    key === "en"
      ? enSnapshot.issue.total
      : (await localeLoaders[key]()).default.issue.total;
  return value;
};

test("5f79b9b literal translation calls and the dynamic Write label resolve in every locale", async () => {
  const keys = new Set(["header.write"]);
  for (const file of readdirSync("src", { recursive: true }).filter((file) =>
    /\.jsx?$/.test(file),
  )) {
    const source = readFileSync("src/" + file, "utf8");
    for (const [, key] of source.matchAll(/\bt\(\s*["']([^"']+)["']/g))
      keys.add(key);
  }
  for (const { key: lng } of languages) {
    await ensureLocaleLoaded(lng);
    for (const key of keys) {
      const value = i18n.t(key, { lng });
      expect(value, lng + " " + key).toMatch(/\S/);
      expect(value).not.toBe(key);
    }
  }
});

test("7e6e31c fde21a5 switching languages keeps article totals translated and interpolated", async () => {
  expect(i18n.isInitialized).toBe(true);
  const original = i18n.language;
  try {
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...languages),
        fc.nat(),
        async ({ key }, total) => {
          await ensureLocaleLoaded(key);
          await i18n.changeLanguage(key);
          expect(i18n.t("issue.total")).not.toBe("issue.total");
          expect(i18n.t("issue.total", { total })).toBe(
            (await translationTotalFor(key)).replace(
              "{{total}}",
              String(total),
            ),
          );
          expect(i18n.t("issue.total", { total })).toContain(String(total));
        },
      ),
    );
  } finally {
    await i18n.changeLanguage(original);
  }
});
