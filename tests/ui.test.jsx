// @vitest-environment jsdom
import { act } from "react";

import { renderToStaticMarkup } from "react-dom/server";
import * as fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";
import { useSession } from "next-auth/react";
import { Login } from "@/components/Login";
import { Comment } from "@/components/Comment";
import { applyDesignStyleToDocument, DESIGN_STYLES } from "@/lib/ui-ux-pro-max";
import { IssueList } from "@/components/IssueList";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { MarkdownContent } from "@/components/MarkdownContent";
import { NavigationBar } from "@/components/NavigationBar";
import { useAuthorCapability } from "@/lib/useAuthorCapability";
import { SmartImage } from "@/components/SmartImage";
import { getIssues } from "@/lib/Requests";
import { useGithubContent } from "@/lib/useGithubContent";
import { localeLoaders } from "@/locales/localeLoaders";
import { mounted } from "./mounted.mjs";

const settings = {
  currentLanguage: "en",
  getSetting: (key) =>
    ({
      "blog.labels": "blog",
      "blog.content": "title,id,created_at,updated_at",
    })[key],
};
const i18n = { changeLanguage: vi.fn() };
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key, i18n }),
}));
vi.mock("@/lib/useSettings", () => ({ useSettings: () => settings }));
vi.mock("@/locales/i18n", () => ({
  languages: [],
  ensureLocaleLoaded: async () => {},
}));
vi.mock("@/lib/Requests", async (original) => ({
  ...(await original()),
  getIssues: vi.fn(),
}));
vi.mock("@/components/Joke", () => ({ Joke: () => null }));

vi.mock("@/lib/useAuthorCapability", () => ({ useAuthorCapability: vi.fn() }));
vi.mock("next/router", () => ({ useRouter: () => ({ pathname: "/" }) }));
vi.mock("next-auth/react", () => ({
  useSession: vi.fn(() => ({ data: null, status: "unauthenticated" })),
}));
vi.mock("@/components/StyleSwitch", () => ({ StyleSwitch: () => null }));
vi.mock("@/components/ThemeSwitch", () => ({ ThemeSwitch: () => null }));
vi.mock("next/link", () => ({ default: "a" }));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

test("88b6a05 3352f2e febd199 967f0ca list and index open the same article and agree after each toggle", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.option(fc.nat()),
      fc.option(fc.nat()),
      fc.array(fc.boolean(), { maxLength: 4 }),
      async (id, number, actions) => {
        const article = {
          id,
          number,
          title: "article-" + actions.length,
          created_at: "today",
          updated_at: "today",
        };
        await mounted(
          <IssueList
            ComponentName='Issue'
            data={[article, { ...article, id: "second", title: "other" }]}
          />,
          async (host) => {
            const row = document.getElementById(
              "article-" +
                (id != null
                  ? String(id)
                  : number != null
                    ? `number:${number}`
                    : `title:${article.title}`),
            );
            expect(
              row.closest('[role="list"]').getAttribute("aria-label"),
            ).toBe("navigation.list");
            expect(row.querySelector("h2").classList.contains("text-xl")).toBe(
              true,
            );
            row.scrollIntoView = vi.fn();
            document.getElementById("article-second").scrollIntoView = vi.fn();
            expect(
              row
                .querySelector('[data-testid="accordion-item"]')
                .getAttribute("aria-label"),
            ).toBe(article.title);
            const index = host.querySelector(
              '[data-testid="article-index"] button',
            );
            const trigger = row.querySelector("button");
            const other = host.querySelectorAll(
              '[data-testid="article-index"] button',
            )[1];
            await act(async () => other.click());
            expect(trigger.getAttribute("aria-expanded")).toBe("false");
            let open = false;
            for (const viaIndex of [false, true, ...actions]) {
              await act(async () => (viaIndex ? index : trigger).click());
              open = viaIndex || !open;
              expect(trigger.getAttribute("aria-expanded")).toBe(String(open));
              expect(index.getAttribute("aria-expanded")).toBe(String(open));
              expect(other.getAttribute("aria-expanded")).toBe("false");
            }
            expect(row.scrollIntoView).toHaveBeenCalled();
          },
        );
      },
    ),
    { numRuns: 20 },
  );
});

test("8f5ebbb 41bd92b 8f36e45 hide cached content until mount and retain every label on matching issues", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(fc.uuid(), { minLength: 1, maxLength: 6 }),
      fc.nat(),
      async (names, n) => {
        const labels = [...names];
        labels.splice(n % (names.length + 1), 0, "blog");
        localStorage.setItem("issues", JSON.stringify([{ title: "stale" }]));
        getIssues.mockResolvedValue(
          JSON.stringify([
            { id: 1, title: "match", labels: labels.map((name) => ({ name })) },
            { id: 2, title: "skip", labels: names.map((name) => ({ name })) },
          ]),
        );
        const renders = [];
        function Probe() {
          const { issues } = useGithubContent({ withReadme: false });
          renders.push(issues);
          return null;
        }
        await mounted(<Probe />, () => {
          expect(renders[0]).toBeUndefined();
          expect(JSON.parse(localStorage.getItem("issues"))).toEqual(
            renders.at(-1),
          );
          expect(renders.at(-1)).toMatchObject([
            { title: "match", "labels.name": labels },
          ]);
        });
      },
    ),
    { numRuns: 25 },
  );
});

test("5bcaffb the document and translator follow locale changes", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(fc.constantFrom("en", ...Object.keys(localeLoaders)), {
        minLength: 2,
        maxLength: 5,
      }),
      async (languages) => {
        await mounted(null, async (_, root) => {
          for (const lang of languages) {
            settings.currentLanguage = lang;
            await act(async () => root.render(<LanguageSwitch />));
            expect(document.documentElement.lang).toBe(lang);
            expect(i18n.changeLanguage).toHaveBeenLastCalledWith(lang);
          }
        });
      },
    ),
    { numRuns: 12 },
  );
});

test("53eae03 raw HTML renders as markup inside Markdown", () => {
  fc.assert(
    fc.property(fc.uuid(), (text) => {
      expect(
        renderToStaticMarkup(
          <MarkdownContent>{`<strong>${text}</strong>`}</MarkdownContent>,
        ),
      ).toContain(`<strong>${text}</strong>`);
    }),
  );
});

test("5b2b48d private attachments use only the proxy and public images retry in order", async () => {
  await fc.assert(
    fc.asyncProperty(fc.boolean(), fc.uuid(), async (attachment, id) => {
      const src =
        (attachment
          ? "https://github.com/user-attachments/assets/"
          : "https://example.test/") +
        id +
        "?a=1&b=2";
      const proxy = "/api/image-proxy?url=" + encodeURIComponent(src);
      await mounted(
        <p>
          <SmartImage src={src} alt='image' />
        </p>,
        async (host) => {
          for (const url of attachment ? [proxy] : [src, proxy, src]) {
            const img = host.querySelector("p img");
            expect(img.getAttribute("src")).toBe(url);
            await act(async () => img.dispatchEvent(new Event("error")));
          }
          expect(host.querySelector("img")).toBeNull();
        },
      );
    }),
    { numRuns: 25 },
  );
});

test("83a1af4 5c95754 mobile trigger controls a portaled menu with settings for either role", async () => {
  for (const canPublish of [false, true]) {
    useAuthorCapability.mockReturnValue({ canPublish });
    await mounted(<NavigationBar />, async (host) => {
      expect(host.querySelector('a[href="/admin/settings"]')).toBeTruthy();
      expect(!!host.querySelector('a[href="/write"]')).toBe(canPublish);
      const trigger = host.querySelector("button");
      await act(async () =>
        trigger.dispatchEvent(
          new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
        ),
      );
      const menu = document.getElementById(
        trigger.getAttribute("aria-controls"),
      );
      expect(menu.getAttribute("role")).toBe("menu");
      expect(host.contains(menu)).toBe(false);
      expect(menu.querySelector('a[href="/admin/settings"]')).toBeTruthy();
      expect(!!menu.querySelector('a[href="/write"]')).toBe(canPublish);
    });
  }
});

test("0407291 inline comments render before comment settings arrive", async () => {
  await fc.assert(
    fc.asyncProperty(fc.uuid(), fc.nat(), async (body, id) => {
      const list = [
        {
          id,
          body,
          created_at: "today",
          updated_at: "today",
          user: { login: "reader" },
        },
      ];
      await mounted(<Comment list={list} />, (host) => {
        expect(host.textContent).toContain(body);
        expect(host.textContent).toContain("reader");
      });
    }),
    { numRuns: 12 },
  );
});

test("95afcd2 normalized design choices apply the canonical HTML attribute", () => {
  expect(DESIGN_STYLES.map((style) => style.key)).toContain("liquidglass");
  fc.assert(
    fc.property(
      fc.constantFrom(...DESIGN_STYLES),
      fc.boolean(),
      ({ key }, upper) => {
        applyDesignStyleToDocument(
          document,
          " " + (upper ? key.toUpperCase() : key) + " ",
        );
        expect(document.documentElement.dataset.designStyle).toBe(key);
      },
    ),
  );
});

test("40c3b82 cff9ad0 selecting logout closes the account menu and signs out once", async () => {
  await fc.assert(
    fc.asyncProperty(fc.emailAddress(), fc.uuid(), async (email, name) => {
      useSession.mockReturnValueOnce({
        status: "authenticated",
        data: { user: { name, email } },
      });
      const logout = vi.fn();
      await mounted(<Login onLogout={logout} />, async (host) => {
        const trigger = host.querySelector("button");
        expect(trigger.getAttribute("aria-label")).toBe("header.message");
        await act(async () =>
          trigger.dispatchEvent(
            new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
          ),
        );
        const item = [...host.querySelectorAll('[role="menuitem"]')].find(
          (el) => el.textContent.includes("header.logout"),
        );
        await act(async () => item.click());
        expect(logout).toHaveBeenCalledTimes(1);
        expect(trigger.getAttribute("aria-expanded")).toBe("false");
      });
    }),
    { numRuns: 8 },
  );
});

test("4d27371 repeated submit clicks send one comment until the request settles", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      fc.integer({ min: 2, max: 8 }),
      async (body, count) => {
        let finish;
        const pending = new Promise((resolve) => {
          finish = resolve;
        });
        const fetch = vi
          .fn()
          .mockResolvedValue({ json: async () => [] })
          .mockReturnValueOnce(pending);
        vi.stubGlobal("fetch", fetch);
        await mounted(<Comment issue_id={1} list={[]} />, async (host) => {
          const input = host.querySelector("textarea");
          const send = host.querySelector("button");
          expect(send.disabled).toBe(true);
          await act(async () => {
            Object.getOwnPropertyDescriptor(
              HTMLTextAreaElement.prototype,
              "value",
            ).set.call(input, body);
            input.dispatchEvent(new Event("input", { bubbles: true }));
          });
          await act(async () => {
            for (let i = 0; i < count; i++) send.click();
          });
          expect(fetch).toHaveBeenCalledTimes(1);
          expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ body });
          await act(async () => finish({ ok: true }));
          expect(input.value).toBe("");
        });
      },
    ),
    { numRuns: 12 },
  );
});
