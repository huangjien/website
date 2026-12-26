// @vitest-environment jsdom
import * as fc from "fast-check";
import { expect, test, vi } from "vitest";
import { mounted } from "./mounted.mjs";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => "/") }));
import { usePathname } from "next/navigation";
import { Breadcrumb } from "@/components/Breadcrumb";

const links = (host) => [...host.querySelectorAll("a")];

test("a6c9d04 prerender and root render a lone Home link marked as the current page", async () => {
  for (const pathname of [null, "/", ""]) {
    usePathname.mockReturnValueOnce(pathname);
    await mounted(<Breadcrumb />, (host) => {
      const all = links(host);
      expect(all).toHaveLength(1);
      expect(all[0].getAttribute("href")).toBe("/");
      expect(all[0].textContent).toBe("header.home");
      expect(all[0].getAttribute("aria-current")).toBe("page");
      expect(host.querySelectorAll("svg")).toHaveLength(0);
    });
  }
});

test("b1f5e27 segments keep raw labels and accumulate hrefs in path order", async () => {
  await fc.assert(
    fc.property(
      // "issues" is excluded: it is the first segment only on issue
      // pages, which also render the back-to-list link (covered in
      // d7e2b93) and would break the counting below.
      fc.array(fc.constantFrom("posts", "videos", "tools", "archives"), {
        minLength: 1,
        maxLength: 5,
      }),
      async (segments) => {
        usePathname.mockReturnValueOnce("/" + segments.join("/"));
        await mounted(<Breadcrumb />, (host) => {
          const all = links(host);
          expect(all).toHaveLength(segments.length + 1);
          expect(all[0].getAttribute("href")).toBe("/");
          segments.forEach((segment, index) => {
            expect(all[index + 1].getAttribute("href")).toBe(
              "/" + segments.slice(0, index + 1).join("/"),
            );
            expect(all[index + 1].textContent).toBe(segment);
          });
          expect(
            all.filter((a) => a.getAttribute("aria-current") === "page"),
          ).toHaveLength(1);
          expect(all.at(-1).getAttribute("aria-current")).toBe("page");
          // One chevron between every pair of links.
          expect(host.querySelectorAll("svg")).toHaveLength(all.length - 1);
          expect(all.at(-1).className).toContain("font-medium");
          expect(all[0].className).toContain("hover:text-foreground");
        });
      },
    ),
  );
});

test("c3d8a61 reserved segments translate through i18n keys", async () => {
  for (const [segment, key] of [
    ["admin", "header.admin"],
    ["settings", "header.settings"],
    ["about", "header.about"],
  ]) {
    usePathname.mockReturnValueOnce(`/${segment}/sub`);
    await mounted(<Breadcrumb />, (host) => {
      const all = links(host);
      expect(all[1].textContent).toBe(key);
      expect(all[2].textContent).toBe("sub");
    });
  }
});

test("d7e2b93 issue pages get a back-to-list link; other paths do not", async () => {
  usePathname.mockReturnValueOnce("/issues/42");
  await mounted(<Breadcrumb />, (host) => {
    const back = host.querySelector('a[aria-label="navigation.back_to_list"]');
    expect(back).toBeTruthy();
    expect(back.getAttribute("href")).toBe("/");
    expect(back.getAttribute("title")).toBe("navigation.back_to_list");
    expect(back.querySelector("svg")).toBeTruthy();
    expect(host.querySelector("nav").getAttribute("aria-label")).toBe(
      "breadcrumb.breadcrumb",
    );
  });
  usePathname.mockReturnValueOnce("/videos");
  await mounted(<Breadcrumb />, (host) => {
    expect(
      host.querySelector('a[aria-label="navigation.back_to_list"]'),
    ).toBeNull();
  });
});
