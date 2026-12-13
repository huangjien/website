// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";
import { Login, openInNewTab, handleDropdownAction } from "@/components/Login";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import {
  MarkdownContent,
  YouTubeAnchor,
  _YouTubeIframe,
} from "@/components/MarkdownContent";
import YouTubeEmbed from "@/components/YouTubeEmbed";
import PwaRegister from "@/components/PwaRegister";
import { signIn, signOut, useSession } from "next-auth/react";
import { ensureLocaleLoaded, languages as _languages } from "@/locales/i18n";
import { mounted } from "./mounted.mjs";

const settings = { currentLanguage: "en", setCurrentLanguage: vi.fn() };
const i18n = { changeLanguage: vi.fn() };

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key, opts) => opts?.defaultValue ?? key, i18n }),
}));
vi.mock("@/lib/useSettings", () => ({ useSettings: () => settings }));
vi.mock("@/locales/i18n", () => ({
  ensureLocaleLoaded: vi.fn(),
  languages: [
    { key: "en", value: "English" },
    { key: "zh", value: "中文" },
  ],
}));
vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({ data: null, status: "unauthenticated" })),
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  settings.setCurrentLanguage.mockReset();
  i18n.changeLanguage.mockReset();
  ensureLocaleLoaded.mockReset();
  ensureLocaleLoaded.mockResolvedValue(undefined);
  settings.currentLanguage = "en";
  signIn.mockClear();
  signOut.mockClear();
  useSession.mockReturnValue({ data: null, status: "unauthenticated" });
});

const flush = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

test("9a1f30c YouTube link anchors become nocookie iframes titled by the link text", () => {
  fc.assert(
    fc.property(
      fc.constantFrom("abcdefghijk", "A_b-Cd9_2x1"),
      fc.oneof(fc.constant("watch"), fc.constant("shorts")),
      (id, shape) => {
        const href =
          shape === "watch"
            ? `https://www.youtube.com/watch?v=${id}&t=30`
            : `https://youtube.com/shorts/${id}`;
        const html = renderToStaticMarkup(
          <YouTubeAnchor href={href}>My video</YouTubeAnchor>,
        );
        expect(html).toContain(
          `src="https://www.youtube-nocookie.com/embed/${id}"`,
        );
        expect(html).toContain('title="My video"');
        expect(html).toContain('loading="lazy"');
        expect(html).toContain("youtube-nocookie.com/embed/");
        expect(html).not.toContain("<a");
      },
    ),
  );
});

test("6c85b1d non-YouTube links stay plain anchors and non-string link text drops the title", () => {
  const html = renderToStaticMarkup(
    <YouTubeAnchor href='https://example.com/page' target='_blank'>
      external
    </YouTubeAnchor>,
  );
  expect(html).toBe(
    '<a href="https://example.com/page" target="_blank">external</a>',
  );
  const untitled = renderToStaticMarkup(
    <YouTubeAnchor href='https://youtu.be/abcdefghijk'>
      <span>nested</span>
    </YouTubeAnchor>,
  );
  expect(untitled).toContain('title="YouTube video abcdefghijk"');
  expect(untitled).toContain("youtube-nocookie.com/embed/abcdefghijk");
});

test("0d47e2a only YouTube iframes survive raw markdown", () => {
  const kept = renderToStaticMarkup(
    <MarkdownContent>
      {
        '<iframe src="https://www.youtube-nocookie.com/embed/abcdefghijk" title="hello"></iframe>'
      }
    </MarkdownContent>,
  );
  expect(kept).toContain('title="hello"');
  expect(kept).toContain("youtube-nocookie.com/embed/abcdefghijk");
  const dropped = renderToStaticMarkup(
    <MarkdownContent>
      {'<iframe src="https://evil.test/frame" title="nope"></iframe>'}
    </MarkdownContent>,
  );
  expect(dropped).not.toContain("<iframe");
  expect(dropped).not.toContain("evil.test");
});

test("5f9c4b3 markdown renders code, tables, links and images through the overrides", () => {
  const md = [
    "# Title",
    "",
    "```js",
    'const x = "v";',
    "```",
    "",
    "| a | b |",
    "|---|---|",
    "| 1 | 2 |",
    "",
    "[site](https://example.com)",
    "",
    "![alt text](https://example.test/pic.png)",
  ].join("\n");
  const html = renderToStaticMarkup(
    <MarkdownContent className='prose'>{md}</MarkdownContent>,
  );
  expect(html.startsWith('<div class="prose">')).toBe(true);
  expect(html).toContain("<h1>Title</h1>");
  expect(html).toContain("<pre><code");
  expect(html).toContain("&quot;v&quot;");
  expect(html).toContain("<table>");
  expect(html).toMatch(/<a href="https:\/\/example\.com"[^>]*>site<\/a>/);
  expect(html).toContain('data-testid="smart-image"');
  expect(html).toContain('alt="alt text"');
  expect(html).toContain('src="https://example.test/pic.png"');
});

test("d84e5c6 a failing markdown image retries through the proxy before giving up", async () => {
  await mounted(
    <MarkdownContent>{"![pic](https://example.test/pic.png)"}</MarkdownContent>,
    async (host) => {
      const image = host.querySelector('[data-testid="smart-image"]');
      expect(image.getAttribute("src")).toBe("https://example.test/pic.png");
      await act(async () => image.dispatchEvent(new Event("error")));
      expect(image.getAttribute("src")).toBe(
        `/api/image-proxy?url=${encodeURIComponent("https://example.test/pic.png")}`,
      );
      await act(async () => image.dispatchEvent(new Event("error")));
      expect(image.getAttribute("src")).toBe("https://example.test/pic.png");
      await act(async () => image.dispatchEvent(new Event("error")));
      expect(host.querySelector('[data-testid="smart-image"]')).toBe(null);
      await act(async () => image.dispatchEvent(new Event("load")));
    },
  );
});

test("e7b23d8 YouTubeEmbed renders a nocookie lazy iframe with title fallback", () => {
  const custom = renderToStaticMarkup(
    <YouTubeEmbed id='abcdefghijk' title='Demo' />,
  );
  expect(custom).toContain(
    'src="https://www.youtube-nocookie.com/embed/abcdefghijk"',
  );
  expect(custom).toContain('title="Demo"');
  expect(custom).toContain('allowFullScreen=""');
  expect(custom).toContain("accelerometer");
  const fallback = renderToStaticMarkup(<YouTubeEmbed id='A_b-Cd9_2x1' />);
  expect(fallback).toContain('title="YouTube video A_b-Cd9_2x1"');
});

test("b40a617 PwaRegister purges stale service workers and caches in dev", async () => {
  sessionStorage.clear();
  history.replaceState({}, "", "/article/1");
  const unregister = vi.fn().mockResolvedValue(undefined);
  navigator.serviceWorker = {
    getRegistrations: vi.fn().mockResolvedValue([{ unregister }]),
  };
  const keys = vi.fn().mockResolvedValue(["workbox-precache", "site"]);
  const cacheDelete = vi.fn().mockResolvedValue(undefined);
  window.caches = { keys, delete: cacheDelete };
  await mounted(<PwaRegister />, async () => {
    await flush();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(cacheDelete).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem("pwa:dev-purged")).toBe("1");
    expect(navigator.serviceWorker.register).toBeUndefined();
  });
  delete navigator.serviceWorker;
  delete window.caches;
});

test("88e1c44 PwaRegister without serviceWorker support is a no-op and returns null", async () => {
  delete navigator.serviceWorker;
  const html = await new Promise((resolve) => {
    let out;
    void import("react-dom/server").then(async ({ renderToStaticMarkup }) => {
      out = renderToStaticMarkup(<PwaRegister />);
      resolve(out);
    });
  });
  expect(html).toBe("");
});

test("2f7d95a prod PwaRegister removes foreign workers, prunes caches and registers sw.js", async () => {
  vi.stubEnv("NODE_ENV", "production");
  localStorage.clear();
  history.replaceState({}, "", "/");
  const foreign = { active: { scriptURL: "https://cdn.test/old-sw.js" } };
  const ours = { active: { scriptURL: "https://site.test/sw.js" } };
  const waiting = { waiting: { scriptURL: "not a url" } };
  const unregister = vi.fn().mockResolvedValue(undefined);
  foreign.unregister = unregister;
  const waitingUnregister = vi.fn().mockResolvedValue(undefined);
  waiting.unregister = waitingUnregister;
  const getRegistrations = vi.fn().mockResolvedValue([foreign, ours, waiting]);
  navigator.serviceWorker = {
    getRegistrations,
    register: vi
      .fn()
      .mockResolvedValue({ update: vi.fn().mockResolvedValue(undefined) }),
  };
  const cacheDelete = vi.fn().mockResolvedValue(undefined);
  window.caches = {
    keys: vi
      .fn()
      .mockResolvedValue(["workbox-precache-v2", "next-pwa-x", "keep-me"]),
    delete: cacheDelete,
  };
  await mounted(<PwaRegister />, async (_host) => {
    await flush();
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(waitingUnregister).toHaveBeenCalledTimes(1);
    expect(ours.unregister).toBeUndefined();
    expect(cacheDelete).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem("pwa:sw-cleanup-v2")).toBe("1");
    expect(navigator.serviceWorker.register).toHaveBeenCalledWith("/sw.js", {
      scope: "/",
    });
    window.dispatchEvent(new Event("sw:update"));
    await flush();
  });
  expect(
    navigator.serviceWorker.register.mock.results[0].value.update,
  ).toBeUndefined();
  const reg = await navigator.serviceWorker.register.mock.results[0].value;
  expect(reg.update).toHaveBeenCalledTimes(1);
  // second mount with the flag set skips cleanup entirely
  getRegistrations.mockClear();
  await mounted(<PwaRegister />, async () => {
    await flush();
    expect(getRegistrations).not.toHaveBeenCalled();
    expect(navigator.serviceWorker.register).toHaveBeenCalledTimes(2);
  });
  delete navigator.serviceWorker;
  delete window.caches;
  vi.unstubAllEnvs();
});

test("c31da20 prod PwaRegister prefers window.serwist.register over the classic API", async () => {
  vi.stubEnv("NODE_ENV", "production");
  localStorage.setItem("pwa:sw-cleanup-v2", "1");
  const serwistRegister = vi.fn().mockResolvedValue(undefined);
  window.serwist = { register: serwistRegister };
  navigator.serviceWorker = {
    register: vi.fn(),
    getRegistrations: vi.fn().mockResolvedValue([]),
  };
  await mounted(<PwaRegister />, async () => {
    await flush();
    expect(serwistRegister).toHaveBeenCalledTimes(1);
    expect(navigator.serviceWorker.register).not.toHaveBeenCalled();
  });
  delete window.serwist;
  delete navigator.serviceWorker;
  vi.unstubAllEnvs();
});

test("a6513f9 prod PwaRegister survives cleanup and register failures silently", async () => {
  vi.stubEnv("NODE_ENV", "production");
  localStorage.clear();
  navigator.serviceWorker = {
    getRegistrations: vi.fn().mockRejectedValue(new Error("boom")),
    register: vi.fn().mockRejectedValue(new Error("nope")),
  };
  await mounted(<PwaRegister />, async () => {
    await flush();
    expect(navigator.serviceWorker.register).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem("pwa:sw-cleanup-v2")).toBe(null);
  });
  // cleanup failure must still reach register via finally
  expect(navigator.serviceWorker.register.mock.calls[0][0]).toBe("/sw.js");
  delete navigator.serviceWorker;
  vi.unstubAllEnvs();
});

test("7cd21ab LanguageSwitch applies selection, updates html lang and swallows failures", async () => {
  await mounted(null, async (_, root) => {
    await act(async () => root.render(<LanguageSwitch />));
    await flush();
    const host = document.body;
    const trigger = host.querySelector("button");
    expect(trigger.getAttribute("aria-label")).toBe("Switch language");
    await act(async () =>
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    const items = [...host.querySelectorAll('[role="menuitem"]')];
    expect(items.map((el) => el.textContent)).toEqual(["English✓", "中文"]);
    expect(items[0].getAttribute("aria-current")).toBe("true");
    await act(async () => items[1].click());
    expect(settings.setCurrentLanguage).toHaveBeenCalledWith("zh");
    // re-render with the stored language so the locale-loading effect runs
    settings.currentLanguage = "zh";
    await act(async () => root.render(<LanguageSwitch />));
    await flush();
    expect(document.documentElement.lang).toBe("zh");
    expect(i18n.changeLanguage).toHaveBeenCalledWith("zh");
    // selection error path: throwing setter is logged, not raised
    settings.setCurrentLanguage.mockImplementation(() => {
      throw new Error("boom");
    });
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    await act(async () =>
      trigger.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    const first = [...host.querySelectorAll('[role="menuitem"]')][0];
    await act(async () => first.click());
    expect(errorSpy).toHaveBeenCalledWith(
      "Failed to change language",
      expect.any(Error),
    );
    errorSpy.mockRestore();
  });
});

test("de90c12 LanguageSwitch effect failure still switches the translator and sets lang", async () => {
  ensureLocaleLoaded.mockRejectedValue(new Error("load fail"));
  settings.currentLanguage = "zh";
  await mounted(<LanguageSwitch />, async () => {
    await flush();
    expect(i18n.changeLanguage).toHaveBeenCalledWith("zh");
    expect(document.documentElement.lang).toBe("zh");
  });
});

test("f31ab55 signed-out Login renders the login button and default handlers use next-auth", async () => {
  await mounted(<Login />, async (host) => {
    const button = host.querySelector("button");
    expect(button.getAttribute("aria-label")).toBe("Login");
    expect(button.textContent).toContain("Login");
    await act(async () => button.click());
    expect(signIn).toHaveBeenCalledWith("github");
  });
});

test("9f5c2e1 signed-in Login shows the account menu and handles settings and logout", async () => {
  useSession.mockReturnValue({
    status: "authenticated",
    data: {
      user: {
        name: "Jane",
        email: "jane@test.dev",
        image: "https://img.test/a.png",
      },
    },
  });
  const onSettings = vi.fn();
  const onLogout = vi.fn();
  await mounted(
    <Login onSettings={onSettings} onLogout={onLogout} />,
    async (host) => {
      const trigger = host.querySelector("button");
      expect(trigger.textContent).toContain("Jane");
      expect(trigger.textContent).toContain("jane@test.dev");
      await act(async () =>
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        ),
      );
      const items = [...host.querySelectorAll('[role="menuitem"]')];
      expect(items).toHaveLength(2);
      expect(items[0].textContent).toContain("Admin");
      expect(items[1].textContent).toContain("Logout");
      await act(async () => items[0].click());
      expect(onSettings).toHaveBeenCalledTimes(1);
      // menu closed after the first selection; reopen for logout
      await act(async () =>
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        ),
      );
      const logoutItem = [...host.querySelectorAll('[role="menuitem"]')][1];
      await act(async () => logoutItem.click());
      expect(onLogout).toHaveBeenCalledTimes(1);
    },
  );
});

test("41ab7cc openInNewTab detaches the opener and null-safes the helpers", () => {
  const opened = { opener: {} };
  const openSpy = vi.spyOn(window, "open").mockReturnValue(opened);
  expect(openInNewTab("/admin/settings")).toBe(opened);
  expect(opened.opener).toBe(null);
  expect(openSpy).toHaveBeenCalledWith(
    "/admin/settings",
    "_blank",
    "noopener,noreferrer",
  );
  openSpy.mockReturnValue(null);
  expect(openInNewTab("/x")).toBe(null);
  openSpy.mockRestore();
  expect(handleDropdownAction("logout")).toBe(true);
  expect(signOut).toHaveBeenCalledTimes(1);
  const open2 = vi.spyOn(window, "open").mockReturnValue({});
  expect(handleDropdownAction("settings")).toBe(true);
  expect(open2).toHaveBeenCalledWith(
    "/admin/settings",
    "_blank",
    "noopener,noreferrer",
  );
  open2.mockRestore();
  expect(handleDropdownAction("other")).toBe(false);
});

test("be89d17 user display helpers normalize missing or odd values", async () => {
  const {
    getUserInitials,
    getUserDisplayName,
    getUserDisplayEmail,
    getUserImage,
  } = await import("@/components/Login");
  expect(getUserInitials("Jane")).toBe("J");
  expect(getUserInitials("")).toBe("?");
  expect(getUserInitials(null)).toBe("?");
  expect(getUserInitials(42)).toBe("?");
  expect(getUserDisplayName(null)).toBe("");
  expect(getUserDisplayName({ name: "Sam" })).toBe("Sam");
  expect(getUserDisplayName({})).toBe("");
  expect(getUserDisplayEmail(null)).toBe("");
  expect(getUserDisplayEmail({ email: "a@b.c" })).toBe("a@b.c");
  expect(getUserImage(null)).toBe("");
  expect(getUserImage({ image: "https://i.test/x.png" })).toBe(
    "https://i.test/x.png",
  );
});
