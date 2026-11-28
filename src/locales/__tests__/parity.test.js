import { resources } from "../resources";
import en from "../en.json";
import ar from "../ar.json";
import de from "../de.json";
import es from "../es.json";
import fr from "../fr.json";
import ga from "../ga.json";
import itLocale from "../it.json";
import ja from "../ja.json";
import ko from "../ko.json";
import ru from "../ru.json";
import zh_CN from "../zh_CN.json";
import zh_TW from "../zh_TW.json";

const flattenKeys = (obj, prefix = "") => {
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) {
    return [];
  }

  return Object.entries(obj).flatMap(([key, value]) => {
    const next = prefix ? `${prefix}.${key}` : key;
    if (value != null && typeof value === "object" && !Array.isArray(value)) {
      return flattenKeys(value, next);
    }
    return [next];
  });
};

const locales = {
  ar,
  de,
  es,
  fr,
  ga,
  it: itLocale,
  ja,
  ko,
  ru,
  zh_CN,
  zh_TW,
};

describe("i18n parity", () => {
  it("ensures runtime resources expose all english keys", () => {
    const baseKeys = flattenKeys(resources.en.translation);

    Object.entries(resources).forEach(([_locale, namespace]) => {
      const localeKeys = new Set(flattenKeys(namespace.translation));
      const missing = baseKeys.filter((key) => !localeKeys.has(key));
      expect(missing).toEqual([]);
    });
  });

  it("keeps every locale file in raw key parity with english", () => {
    const baseKeys = flattenKeys(en);

    Object.entries(locales).forEach(([_locale, value]) => {
      const localeKeys = new Set(flattenKeys(value));
      const missing = baseKeys.filter((key) => !localeKeys.has(key));
      expect(missing).toEqual([]);
    });
  });
});
