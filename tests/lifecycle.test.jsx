// @vitest-environment jsdom
import { act } from "react";
import * as fc from "fast-check";
import { useSession } from "next-auth/react";
import { beforeEach, expect, test, vi } from "vitest";
import { AdminShell } from "@/components/admin/AdminShell";
import { Joke } from "@/components/Joke";
import Login from "@/components/Login";
import PwaRegister from "@/components/PwaRegister";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { getIssues } from "@/lib/Requests";
import { useGithubContent } from "@/lib/useGithubContent";
import { ProvideSettings, useSettings } from "@/lib/useSettings";
import i18n, { languages } from "@/locales/i18n";
import RootLayout from "@/pages/layout";
import { mounted } from "./mounted.mjs";

vi.mock("next-auth/react", () => ({ useSession: vi.fn() }));
vi.mock("next/router", () => ({ useRouter: () => ({ pathname: "/" }) }));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/components/NavigationBar", () => ({ NavigationBar: () => null }));
vi.mock("@/components/Breadcrumb", () => ({ default: () => null }));
vi.mock("@/lib/Requests", async (original) => ({
  ...(await original()),
  getIssues: vi.fn(),
}));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  useSession.mockReturnValue({ status: "unauthenticated" });
});

test("8635057 dialog attributes stay on the inner content without overriding modal semantics", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      fc.constantFrom("article", "region", "group"),
      async (id, role) => {
        await mounted(
          <Dialog open>
            <DialogContent data-case={id} role={role}>
              <DialogTitle>Title</DialogTitle>
              <DialogDescription>Details</DialogDescription>
            </DialogContent>
          </Dialog>,
          () => {
            const dialog = document.querySelector('[role="dialog"]');
            expect(dialog.getAttribute("aria-modal")).toBe("true");
            expect(dialog.hasAttribute("data-case")).toBe(false);
            expect(
              dialog
                .querySelector('[data-testid="modal-content"]')
                .getAttribute("data-case"),
            ).toBe(id);
          },
        );
      },
    ),
    { numRuns: 10 },
  );
});

test("23c9d4e development removes stale workers and caches without registering a replacement", async () => {
  const serviceWorker = { register: vi.fn(), getRegistrations: vi.fn() };
  vi.stubGlobal("navigator", { serviceWorker });
  vi.stubEnv("NODE_ENV", "development");
  await fc.assert(
    fc.asyncProperty(
      fc.uniqueArray(fc.uuid()),
      fc.nat({ max: 6 }),
      async (names, count) => {
        const registrations = Array.from({ length: count }, () => ({
          unregister: vi.fn(),
        }));
        serviceWorker.getRegistrations.mockResolvedValue(registrations);
        const remove = vi.fn();
        vi.stubGlobal("caches", { keys: async () => names, delete: remove });
        await mounted(<PwaRegister />, () => {
          expect(serviceWorker.register).not.toHaveBeenCalled();
          for (const worker of registrations)
            expect(worker.unregister).toHaveBeenCalledTimes(1);
          expect(remove.mock.calls.map(([name]) => name).sort()).toEqual(
            [...names].sort(),
          );
        });
      },
    ),
    { numRuns: 20 },
  );
});

test("23c9d4e the footer exposes the running version", async () => {
  await fc.assert(
    fc.asyncProperty(fc.tuple(fc.nat(), fc.nat(), fc.nat()), async (parts) => {
      const version = parts.join(".");
      vi.stubEnv("NEXT_PUBLIC_APP_VERSION", version);
      await mounted(
        <ProvideSettings>
          <RootLayout />
        </ProvideSettings>,
        (host) => {
          expect(
            host.querySelector('[role="contentinfo"]').textContent,
          ).toContain("Version " + version);
        },
      );
    }),
    { numRuns: 10 },
  );
});

test("9e9068c bb7a0e5 articles reflect the settings filter in either response order without refetching", async () => {
  function Articles() {
    const { issues } = useGithubContent({ withReadme: false });
    return <span>{issues?.map((issue) => issue.title).join(",")}</span>;
  }
  await fc.assert(
    fc.asyncProperty(fc.uuid(), fc.uuid(), async (label, title) => {
      for (const settingsFirst of [true, false]) {
        sessionStorage.clear();
        localStorage.clear();
        useSession.mockReturnValue({ status: "authenticated" });
        let finishSettings, finishIssues;
        const settings = new Promise((resolve) => {
          finishSettings = () =>
            resolve(
              Response.json({
                result: "blog.labels=" + label + "\nblog.content=title",
              }),
            );
        });
        const issues = new Promise((resolve) => {
          finishIssues = () =>
            resolve(
              JSON.stringify([
                { title, labels: [{ name: label }] },
                { title: "other", labels: [{ name: "other" }] },
              ]),
            );
        });
        getIssues.mockReset().mockReturnValue(issues);
        const fetch = vi.fn(() => settings);
        vi.stubGlobal("fetch", fetch);
        await mounted(
          <ProvideSettings>
            <Articles />
          </ProvideSettings>,
          async (host) => {
            expect(host.textContent).toBe("");
            expect(fetch).toHaveBeenCalledWith("/api/settings", {
              method: "GET",
            });
            await act(async () =>
              settingsFirst ? finishSettings() : finishIssues(),
            );
            expect(host.textContent).toBe("");
            await act(async () =>
              settingsFirst ? finishIssues() : finishSettings(),
            );
            expect(fetch).toHaveBeenCalledTimes(1);
            expect(host.textContent).toBe(title);
            expect(getIssues).toHaveBeenCalledTimes(1);
          },
        );
      }
    }),
    { numRuns: 12 },
  );
});

test("77f8a1b a failed joke request can be retried from the same refresh control", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      fc.integer({ min: 400, max: 599 }),
      async (joke, status) => {
        const fetch = vi
          .fn()
          .mockResolvedValueOnce({ ok: false, status })
          .mockResolvedValueOnce(Response.json({ joke }));
        vi.stubGlobal("fetch", fetch);
        await mounted(<Joke />, async (host) => {
          const refresh = host.querySelector("button");
          expect(refresh.disabled).toBe(false);
          expect(refresh.getAttribute("aria-label")).toBeTruthy();
          await act(async () => refresh.click());
          expect(host.textContent).toContain(joke);
          expect(fetch).toHaveBeenCalledTimes(2);
        });
      },
    ),
    { numRuns: 10 },
  );
});

test("5e7108a admin content disappears immediately when a session ends", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.uuid(),
      fc.constantFrom("settings", "tokens", "assets", "projects", "backlog"),
      async (value, tab) => {
        const page = () => <AdminShell tab={tab}>{value}</AdminShell>;
        useSession.mockReturnValue({
          status: "authenticated",
          data: { user: { name: "editor" } },
        });
        await mounted(page(), async (host, root) => {
          expect(host.textContent).toContain(value);
          for (const status of ["loading", "unauthenticated"]) {
            useSession.mockReturnValue({ status, data: null });
            await act(async () => root.render(page()));
            expect(host.textContent).not.toContain(value);
            expect(host.querySelector("nav")).toBeNull();
          }
          expect(host.querySelector("button")).toBeTruthy();
        });
      },
    ),
    { numRuns: 12 },
  );
});

test("9e9068c a saved locale is restored on mount", async () => {
  function CurrentLanguage() {
    return <output>{useSettings().currentLanguage}</output>;
  }
  for (const { key } of languages) {
    sessionStorage.setItem("Language", JSON.stringify(key));
    await mounted(
      <ProvideSettings>
        <CurrentLanguage />
      </ProvideSettings>,
      (host) => {
        expect(host.querySelector("output").textContent).toBe(key);
      },
    );
  }
});

test("77f8a1b signed-out and pending sessions get the translated login action", async () => {
  const initial = i18n.language;
  try {
    for (const { key } of languages) {
      await i18n.changeLanguage(key);
      for (const status of ["loading", "unauthenticated"]) {
        useSession.mockReturnValue({ status, data: null });
        await mounted(<Login />, (host) => {
          const button = host.querySelector("button");
          expect(button.textContent).toBe(
            i18n.getResource(key, "translation", "header.login"),
          );
          expect(button.getAttribute("aria-label")).toBe(button.textContent);
          expect(host.querySelector('[role="dialog"]')).toBeNull();
        });
      }
    }
  } finally {
    await i18n.changeLanguage(initial);
  }
});
