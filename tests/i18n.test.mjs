import en from "@/locales/en.json";
import zhCN from "@/locales/zh_CN.json";
import { expect, test } from "vitest";
import i18n, { ensureLocaleLoaded, languages } from "@/locales/i18n";
import { localeLoaders } from "@/locales/localeLoaders";

const atPath = (node, path) =>
  path.split(".").reduce((acc, key) => acc?.[key], node);

const leafPaths = (node, prefix = "") =>
  Object.entries(node ?? {}).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return value && typeof value === "object" && !Array.isArray(value)
      ? leafPaths(value, path)
      : [path];
  });

test("d1e6b30 the runtime registers every loader plus bundled English", () => {
  // en is bundled into the i18n init, so localeLoaders holds only the
  // other 11 languages; the languages list must cover all of both.
  expect(languages).toHaveLength(12);
  expect(new Set(languages.map((l) => l.key))).toEqual(
    new Set([...Object.keys(localeLoaders), "en"]),
  );
  expect(languages.every((l) => typeof l.value === "string")).toBe(true);
});

test("e3b7d41 a missing leaf falls back to English at runtime", async () => {
  await ensureLocaleLoaded("ga");
  const ga = await loadLocale("ga");
  const absent = leafPaths(en).find((path) => atPath(ga, path) === undefined);
  expect(absent, "ga.json must miss at least one en leaf").toBeTruthy();
  expect(i18n.t(absent, { lng: "ga" })).toBe(atPath(en, absent));
});

test("f9a2c58 a translated leaf beats the English fallback", async () => {
  await ensureLocaleLoaded("zh_CN");
  const override = leafPaths(en).find(
    (path) =>
      atPath(zhCN, path) !== undefined &&
      atPath(zhCN, path) !== atPath(en, path),
  );
  expect(override, "zh_CN must override at least one en leaf").toBeTruthy();
  expect(i18n.t(override, { lng: "zh_CN" })).toBe(atPath(zhCN, override));
});

test("a4c8d72 switching languages updates the resolved translation", async () => {
  await ensureLocaleLoaded("zh_CN");
  const before = i18n.t("header.home", { lng: "en" });
  const after = i18n.t("header.home", { lng: "zh_CN" });
  expect(before).toBe(atPath(en, "header.home"));
  expect(after).toBe(zhCN.header.home);
  expect(after).not.toBe(before);
});

async function loadLocale(locale) {
  return (await localeLoaders[locale]()).default;
}
