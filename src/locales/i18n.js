import i18n, { use } from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./en.json";
import { localeLoaders } from "./localeLoaders";

export const languages = [
  {
    key: "en",
    value: "English",
  }, //英语					    English
  { key: "ar", value: "عربي" }, //阿拉伯语				                عربي
  {
    key: "ja",
    value: "日本語",
  }, //日语				    日本語
  {
    key: "ko",
    value: "한국어",
  }, //韩语					    한국어
  {
    key: "zh_CN",
    value: "中文(简体)",
  }, //中文(简体)
  {
    key: "zh_TW",
    value: "中文(繁體)",
  }, //中文(繁體)
  {
    key: "fr",
    value: "Français",
  }, //法国语				    Français
  {
    key: "de",
    value: "Deutsche Sprache",
  }, //德语			    Deutsche Sprache
  { key: "ga", value: "Gaeilge" }, //爱尔兰语				Gaeilge
  {
    key: "it",
    value: "lingua italiana",
  }, //意大利语		lingua italiana
  {
    key: "ru",
    value: "Русский язык",
  }, //俄语				Русский язык
  {
    key: "es",
    value: "Español",
  }, //西班牙语				    Español
];

const localeBackend = {
  type: "backend",
  read(language, _namespace, callback) {
    const load = localeLoaders[language];
    if (typeof load !== "function" || !Object.hasOwn(localeLoaders, language)) {
      callback(null, {});
      return;
    }
    load().then((module) => callback(null, module.default), callback);
  },
};

use(localeBackend)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    fallbackLng: "en",
    lng: "en",
    debug: false,
    interpolation: {
      escapeValue: false, // React escapes text.
    },
  });

export const ensureLocaleLoaded = (language) => i18n.loadLanguages(language);

export default i18n;
