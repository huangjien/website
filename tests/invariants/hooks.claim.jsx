// @vitest-environment jsdom
import { act } from "react";
import { beforeEach, expect, test, vi } from "vitest";
import { useAdminResource } from "@/lib/useAdminResource";
import { useAuthorCapability } from "@/lib/useAuthorCapability";
import { mounted } from "../mounted.mjs";
import { SessionProvider } from "next-auth/react";

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

test("C19 remounting navigation after sign-in reads the new capability", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ canPublish: false }))
    .mockResolvedValueOnce(Response.json({ canPublish: true }));
  vi.stubGlobal("fetch", fetch);
  function Nav() {
    return String(useAuthorCapability().canPublish);
  }
  await mounted(
    <SessionProvider session={null}>
      <Nav />
    </SessionProvider>,
    (host) => expect(host.textContent).toBe("false"),
  );
  await mounted(
    <SessionProvider session={{ user: { email: "writer@example.test" } }}>
      <Nav />
    </SessionProvider>,
    (host) => expect(host.textContent).toBe("true"),
  );
});

test("C20 refreshing a paginated list cannot duplicate the last page", async () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(100);
  vi.stubGlobal("fetch", async (url) =>
    Response.json(
      url.includes("after=a")
        ? { items: ["b"], next: null }
        : { items: ["a"], next: "a" },
    ),
  );
  let list;
  function Probe() {
    list = useAdminResource("assets");
    return null;
  }
  await mounted(<Probe />, async () => {
    clock.mockReturnValue(101);
    await act(async () => list.loadMore());
    expect(list.items).toEqual(["a", "b"]);
    clock.mockReturnValue(102);
    await act(async () => list.refresh());
    expect(new Set(list.items).size).toBe(list.items.length);
  });
});

test("C21 loadMore works within the same millisecond as the first response", async () => {
  vi.spyOn(Date, "now").mockReturnValue(200);
  vi.stubGlobal("fetch", async (url) =>
    Response.json(
      url.includes("after=a")
        ? { items: ["b"], next: null }
        : { items: ["a"], next: "a" },
    ),
  );
  let list;
  function Probe() {
    list = useAdminResource("projects");
    return null;
  }
  await mounted(<Probe />, async () => {
    expect(list.items).toEqual(["a"]);
    await act(async () => list.loadMore());
    expect(list.items).toEqual(["a", "b"]);
  });
});

test("C26 newly loaded root folders start expanded", async () => {
  const { default: FileTree } = await import("@/components/admin/FileTree");
  await mounted(<FileTree items={[]} />, async (host, root) => {
    await act(async () =>
      root.render(<FileTree items={[{ path: "notes/today.md" }]} />),
    );
    expect(
      host
        .querySelector('[data-testid="tree-folder"]')
        .getAttribute("aria-expanded"),
    ).toBe("true");
  });
});

test("C29 a successful empty settings response clears the previous settings", async () => {
  const { ProvideSettings, useSettings } = await import("@/lib/useSettings");
  sessionStorage.setItem(
    "application_settings",
    JSON.stringify([{ name: "blog.labels", value: "old" }]),
  );
  const fetch = vi.fn().mockResolvedValue(Response.json({ result: "" }));
  vi.stubGlobal("fetch", fetch);
  function Probe() {
    return useSettings().getSetting("blog.labels") ?? "unset";
  }
  await mounted(
    <SessionProvider session={{ user: { name: "editor" } }}>
      <ProvideSettings>
        <Probe />
      </ProvideSettings>
    </SessionProvider>,
    (host) => {
      expect(fetch.mock.calls.some(([url]) => url === "/api/settings")).toBe(
        true,
      );
      expect(host.textContent).toBe("unset");
    },
  );
});
