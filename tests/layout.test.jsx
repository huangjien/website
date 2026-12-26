// @vitest-environment jsdom
import { act } from "react";
import { expect, test, vi } from "vitest";
import { mounted } from "./mounted.mjs";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/router", () => ({
  useRouter: vi.fn(() => ({ pathname: "/issues/12" })),
}));
vi.mock("@/components/NavigationBar", () => ({
  NavigationBar: () => <div data-testid='navbar' />,
}));
vi.mock("@/components/Breadcrumb", () => ({ default: () => <nav /> }));
vi.mock("@/components/ui/button", () => ({ default: "button" }));
vi.mock("@/lib/ui-ux-pro-max", () => ({
  applyDesignStyleToDocument: vi.fn(),
}));
vi.mock("@/lib/useSettings", () => ({
  useSettings: vi.fn(() => ({ currentStyle: "liquidglass" })),
}));
import { useRouter } from "next/router";
import { applyDesignStyleToDocument } from "@/lib/ui-ux-pro-max";
import { useSettings } from "@/lib/useSettings";
import { siteConfig } from "@/config/site";
import RootLayout from "@/pages/layout";

const scrollY = (value) => {
  Object.defineProperty(window, "scrollY", {
    value,
    configurable: true,
  });
};

test("d4a6e08 the skip link targets the main landmark on every route", async () => {
  for (const pathname of ["/issues/12", "/_error"]) {
    useRouter.mockReturnValueOnce({ pathname });
    await mounted(
      <RootLayout>
        <p>content</p>
      </RootLayout>,
      (host) => {
        const skip = host.querySelector('a[href="#main"]');
        expect(skip).toBeTruthy();
        expect(skip.textContent).toBe("layout.skip_to_content");
        expect(host.querySelector("main#main").textContent).toContain(
          "content",
        );
      },
    );
  }
});

test("e9b5f13 the navigation bar disappears on error routes only", async () => {
  for (const [pathname, expected] of [
    ["/issues/12", true],
    ["/videos", true],
    ["/_error", false],
    ["/auth/error", false],
    ["/auth/error/oauth", false],
  ]) {
    useRouter.mockReturnValueOnce({ pathname });
    await mounted(
      <RootLayout>
        <span />
      </RootLayout>,
      (host) => {
        expect(Boolean(host.querySelector('[data-testid="navbar"]'))).toBe(
          expected,
        );
      },
    );
  }
});

test("f1c7a25 the design style application follows the configured style", async () => {
  useSettings.mockReturnValueOnce({ currentStyle: "liquidglass" });
  await mounted(
    <RootLayout>
      <span />
    </RootLayout>,
    () => {
      expect(applyDesignStyleToDocument).toHaveBeenCalledWith(
        document,
        "liquidglass",
      );
    },
  );
  useSettings.mockReturnValueOnce({ currentStyle: "minimal" });
  await mounted(
    <RootLayout>
      <span />
    </RootLayout>,
    () => {
      expect(applyDesignStyleToDocument).toHaveBeenLastCalledWith(
        document,
        "minimal",
      );
    },
  );
});

test("a2d9e64 the scroll-to-top control tracks the scroll position and scrolls smoothly", async () => {
  scrollY(0);
  await mounted(
    <RootLayout>
      <span />
    </RootLayout>,
    async (host, root) => {
      expect(
        host.querySelector('button[aria-label="layout.scroll_to_top"]'),
      ).toBeNull();

      scrollY(150);
      await act(async () => {
        window.dispatchEvent(new Event("scroll"));
      });
      const button = root.current
        ? null
        : host.querySelector('button[aria-label="layout.scroll_to_top"]');
      expect(button).toBeTruthy();
      expect(button.getAttribute("title")).toBe("layout.scroll_to_top");
      expect(button.querySelector("svg")).toBeTruthy();

      window.scrollTo = vi.fn();
      await act(async () => {
        button.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
      });
      expect(window.scrollTo).toHaveBeenCalledWith({
        top: 0,
        behavior: "smooth",
      });

      scrollY(50);
      await act(async () => {
        window.dispatchEvent(new Event("scroll"));
      });
      expect(
        host.querySelector('button[aria-label="layout.scroll_to_top"]'),
      ).toBeNull();
    },
  );
});

test("b8e3f70 the footer lists every configured route with version and year", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "7.2.1");
  useRouter.mockReturnValueOnce({ pathname: "/issues/12" });
  await mounted(
    <RootLayout>
      <span />
    </RootLayout>,
    (host) => {
      const footerNav = host.querySelector(
        'nav[aria-label="layout.footer_nav"]',
      );
      expect(footerNav).toBeTruthy();
      const links = [...footerNav.querySelectorAll("a")];
      expect(links).toHaveLength(siteConfig.navItems.length);
      siteConfig.navItems.forEach((item, index) => {
        expect(links[index].getAttribute("href")).toBe(item.href);
        expect(links[index].textContent).toBe(item.labelKey);
      });
      const note = host.querySelector("footer p");
      expect(note.textContent).toContain(new Date().getFullYear());
      expect(note.textContent).toContain("7.2.1");
      expect(note.textContent).toContain("layout.version");
    },
  );
});

test("c5a1b96 the version falls back to 1.0.0 without the build env", async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "");
  useRouter.mockReturnValueOnce({ pathname: "/issues/12" });
  await mounted(
    <RootLayout>
      <span />
    </RootLayout>,
    (host) => {
      expect(host.querySelector("footer p").textContent).toContain("1.0.0");
    },
  );
});
