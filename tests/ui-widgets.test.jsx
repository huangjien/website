// @vitest-environment jsdom
import { act, useState } from "react";
import fc from "fast-check";
import { beforeEach, expect, test, vi } from "vitest";
import { mounted } from "./mounted.mjs";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import Input from "@/components/ui/input";
import LoadingSpinner from "@/components/ui/loading-spinner";
import Skeleton from "@/components/ui/skeleton";
import FileTree, { buildTree } from "@/components/admin/FileTree";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key) => key }),
}));

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

function ControlledDialog({ onOpenChange, children }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        onOpenChange?.(v);
      }}
    >
      <DialogTrigger>
        <button type='button' data-testid='open-btn'>
          open
        </button>
      </DialogTrigger>
      {open ? children : null}
    </Dialog>
  );
}

test("a3f1c2d DialogTrigger toggles the dialog open and reports the change", async () => {
  const onOpenChange = vi.fn();
  await mounted(
    <ControlledDialog onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>Hi</DialogTitle>
      </DialogContent>
    </ControlledDialog>,
    async (host, _root) => {
      expect(document.querySelector('[role="dialog"]')).toBeNull();
      await act(async () =>
        host
          .querySelector('[data-testid="open-btn"]')
          .dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
      expect(onOpenChange).toHaveBeenCalledWith(true);
      expect(
        document.querySelector('[role="dialog"]').getAttribute("aria-modal"),
      ).toBe("true");
      expect(
        document.querySelector('[data-testid="modal"]').hasAttribute("hidden"),
      ).toBe(true);
    },
  );
});

test("b4e2d3c closing the dialog restores focus to the previously active element", async () => {
  await mounted(
    <ControlledDialog>
      <DialogContent>
        <DialogTitle>Hi</DialogTitle>
      </DialogContent>
    </ControlledDialog>,
    async (host, _root) => {
      const opener = host.querySelector('[data-testid="open-btn"]');
      await act(async () => opener.focus());
      await act(async () =>
        opener.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
      expect(document.activeElement).not.toBe(opener);
      await act(async () =>
        document
          .querySelector('[role="dialog"]')
          .dispatchEvent(
            new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
          ),
      );
      await act(async () => new Promise((r) => setTimeout(r, 5)));
      expect(document.activeElement).toBe(opener);
    },
  );
});

test("c5b3e4f dialog part wrappers render their class names and content", async () => {
  await mounted(
    <Dialog open>
      <DialogContent className='extra-cls' data-case='k1'>
        <DialogHeader className='hdr-cls'>Head</DialogHeader>
        <DialogTitle className='ttl-cls'>T</DialogTitle>
        <DialogDescription className='desc-cls'>D</DialogDescription>
        <DialogBody className='body-cls' data-case='k2'>
          Body
        </DialogBody>
        <DialogFooter className='foot-cls' data-case='k3'>
          <button type='button'>OK</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>,
    () => {
      const content = document.querySelector('[data-testid="modal-content"]');
      expect(content.className).toContain("extra-cls");
      expect(content.getAttribute("data-case")).toBe("k1");
      expect(
        document.querySelector('[data-testid="dialog-body"]').className,
      ).toContain("body-cls");
      expect(
        document
          .querySelector('[data-testid="dialog-body"]')
          .getAttribute("data-case"),
      ).toBe("k2");
      expect(
        document.querySelector('[data-testid="dialog-footer"]').className,
      ).toContain("foot-cls");
      expect(
        document
          .querySelector('[data-testid="dialog-footer"]')
          .getAttribute("data-case"),
      ).toBe("k3");
      expect(
        document.querySelector('[role="dialog"]').getAttribute("role"),
      ).toBe("dialog");
      expect(document.body.textContent).toContain("Head");
      expect(document.body.textContent).toContain("Body");
      expect(document.querySelector(".ttl-cls").textContent).toBe("T");
      expect(document.querySelector(".desc-cls").textContent).toBe("D");
      expect(document.querySelector(".hdr-cls").textContent).toBe("Head");
    },
  );
});

test("d6c4f5a DialogTrigger passes asChild through to radix", async () => {
  await mounted(
    <Dialog open>
      <DialogTrigger asChild={false}>
        <button type='button' data-testid='trigger-btn'>
          go
        </button>
      </DialogTrigger>
    </Dialog>,
    (host) => {
      const btn = host.querySelector('[data-testid="trigger-btn"]');
      expect(btn.tagName).toBe("BUTTON");
      expect(btn.closest("button") === btn).toBe(true);
    },
  );
});

test("e7d5a6b Input renders label, id wiring and start content", async () => {
  const onChange = vi.fn();
  await mounted(
    <Input
      label='Name'
      value='abc'
      onChange={onChange}
      startContent={<span data-testid='start'>@</span>}
      data-case='in1'
    />,
    (host) => {
      const wrapper = host.querySelector('[data-testid="input-wrapper"]');
      expect(wrapper.className).toContain("grid");
      const label = host.querySelector('[data-testid="input-label"]');
      const input = host.querySelector('[data-testid="input"]');
      expect(input.id).toBe(label.htmlFor);
      expect(input.getAttribute("aria-label")).toBe("Name");
      expect(input.value).toBe("abc");
      expect(host.querySelector('[data-testid="start"]').textContent).toBe("@");
      expect(input.className).toContain("pl-10");
      expect(input.getAttribute("data-case")).toBe("in1");
    },
  );
});

test("f8a6b7c clearable input shows the clear button only with a value and clears on click", async () => {
  const onClear = vi.fn();
  await mounted(
    <Input value='text' isClearable onClear={onClear} aria-label='q' />,
    async (host, _root) => {
      const btn = host.querySelector('button[aria-label="global.clear"]');
      expect(btn).not.toBeNull();
      await act(async () =>
        btn.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
      expect(onClear).toHaveBeenCalledTimes(1);
    },
  );
  await mounted(<Input value='' isClearable />, (host) => {
    expect(host.querySelector('button[aria-label="global.clear"]')).toBeNull();
  });
});

test("a9b7c8d LoadingSpinner spin variant applies size and color classes with an aria label", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom("sm", "md", "lg"),
      fc.constantFrom("primary", "secondary", "current"),
      async (size, variant) => {
        await mounted(
          <LoadingSpinner size={size} variant={variant} className='custom' />,
          (host) => {
            const el = host.firstElementChild;
            expect(el.tagName).toBe("DIV");
            expect(el.className).toContain("animate-spin-slow");
            expect(el.className).toContain("custom");
            const variantClass = {
              primary: "border-primary",
              secondary: "border-secondary",
              current: "border-foreground",
            }[variant];
            expect(el.className).toContain(variantClass);
            expect(el.className).toContain("border-t-transparent");
            expect(el.className).toContain(
              `h-${{ sm: 4, md: 6, lg: 8 }[size]}`,
            );
            expect(el.getAttribute("aria-label")).toBe(
              "loading_spinner.loading",
            );
          },
        );
      },
    ),
    { numRuns: 9 },
  );
});

test("b8c9dae LoadingSpinner dots render three delayed bouncing dots", async () => {
  await mounted(<LoadingSpinner animationType='dots' size='sm' />, (host) => {
    const dots = host.querySelectorAll("span[aria-hidden='true']");
    expect(dots.length).toBe(3);
    expect(dots[0].className).toContain("animate-bounce-subtle");
    expect(dots[0].className).toContain("h-1");
    expect(dots[2].style.animationDelay).toBe("300ms");
  });
});

test("c9daebf LoadingSpinner pulse variant colors per variant and labels loading", async () => {
  await mounted(
    <LoadingSpinner animationType='pulse' variant='secondary' size='lg' />,
    (host) => {
      const el = host.firstElementChild;
      expect(el.className).toContain("animate-pulse-slow");
      expect(el.className).toContain("bg-secondary");
      expect(el.className).toContain("h-8");
      expect(el.getAttribute("aria-label")).toBe("loading_spinner.loading");
    },
  );
});

test("daebf0a Skeleton rectangle and circle variants shape themselves and hide from a11y", async () => {
  await mounted(
    <>
      <Skeleton width='w-32' height='h-8' data-case='r' />
      <Skeleton variant='circle' className='extra' as='span' data-case='c' />
    </>,
    (host) => {
      const rect = host.querySelector('[data-case="r"]');
      expect(rect.className).toContain("w-32");
      expect(rect.className).toContain("h-8");
      expect(rect.className).toContain("animate-shimmer");
      expect(rect.getAttribute("aria-hidden")).toBe("true");
      const circle = host.querySelector("span[data-case='c']");
      expect(circle.tagName).toBe("SPAN");
      expect(circle.className).toContain("rounded-full");
      expect(circle.className).toContain("extra");
    },
  );
});

test("ebfca1b Skeleton text variant renders one placeholder per line with a short last line", async () => {
  await mounted(<Skeleton variant='text' lines={4} as='span' />, (host) => {
    const outer = host.firstElementChild;
    expect(outer.tagName).toBe("SPAN");
    expect(outer.children.length).toBe(4);
    expect(outer.children[0].className).toContain("w-full");
    expect(outer.children[3].className).toContain("w-3/4");
    expect(outer.children[0].className).toContain("h-4");
  });
});

test("fcafb2c buildTree groups flat paths into folders and files", () => {
  const root = buildTree([
    { path: "docs/readme.md" },
    { path: "docs/api/intro.md" },
    { path: "top.md" },
    { path: "" },
    {},
  ]);
  expect([...root.folders.keys()].sort()).toEqual(["docs"]);
  expect(root.files.map((f) => f.path)).toEqual(["top.md"]);
  const docs = root.folders.get("docs");
  expect([...docs.folders.keys()]).toEqual(["api"]);
  expect(docs.files.map((f) => f.path)).toEqual(["docs/readme.md"]);
  expect([...docs.folders.get("api").files.map((f) => f.path)]).toEqual([
    "docs/api/intro.md",
  ]);
});

test("dbfcba3d FileTree expands root folders by default, renders nested folders closed", async () => {
  const items = [
    { path: "a/one.md" },
    { path: "a/b/two.md" },
    { path: "z/three.md" },
  ];
  await mounted(
    <FileTree items={items} selectedPath={null} onSelect={() => {}} />,
    (host) => {
      const folders = [...host.querySelectorAll('[data-testid="tree-folder"]')];
      const byPath = Object.fromEntries(
        folders.map((f) => [f.dataset.path, f.getAttribute("aria-expanded")]),
      );
      expect(Object.keys(byPath).sort()).toEqual(["a/", "a/b/", "z/"]);
      expect(byPath["a/"]).toBe("true");
      expect(byPath["z/"]).toBe("true");
      expect(byPath["a/b/"]).toBe("false");
      const files = [...host.querySelectorAll('[data-testid="tree-file"]')];
      expect(files.map((f) => f.dataset.path).sort()).toEqual([
        "a/one.md",
        "z/three.md",
      ]);
      expect(host.textContent).not.toContain("two.md");
    },
  );
});

test("ecafcb4e clicking a nested folder expands it; two clicks collapse a root folder", async () => {
  const items = [{ path: "a/b/two.md" }, { path: "a/one.md" }];
  await mounted(<FileTree items={items} />, async (host) => {
    const folder = (p) =>
      host.querySelector(`[data-testid="tree-folder"][data-path="${p}"]`);
    const click = (el) =>
      act(async () =>
        el.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
    // Root folders start open and collapse on the first click.
    await click(folder("a/"));
    expect(folder("a/").getAttribute("aria-expanded")).toBe("false");
    expect(
      host.querySelector('[data-testid="tree-folder"][data-path="a/b/"]'),
    ).toBeNull();
    expect(
      host.querySelector('[data-testid="tree-file"][data-path="a/one.md"]'),
    ).toBeNull();
    // One more click reopens it, then the nested folder expands on first click.
    await click(folder("a/"));
    const nested = folder("a/b/");
    expect(nested).not.toBeNull();
    expect(nested.getAttribute("aria-expanded")).toBe("false");
    expect(
      host.querySelector('[data-testid="tree-file"][data-path="a/b/two.md"]'),
    ).toBeNull();
    await click(nested);
    expect(nested.getAttribute("aria-expanded")).toBe("true");
    expect(
      host.querySelector('[data-testid="tree-file"][data-path="a/b/two.md"]'),
    ).not.toBeNull();
  });
});

test("fdabcda5f clicking a file reports its full path and the selection is highlighted", async () => {
  const onSelect = vi.fn();
  const items = [{ path: "x/first.md" }, { path: "x/second.md" }];
  await mounted(
    <FileTree items={items} selectedPath='x/second.md' onSelect={onSelect} />,
    async (host) => {
      const second = host.querySelector(
        '[data-testid="tree-file"][data-path="x/second.md"]',
      );
      expect(second.getAttribute("aria-current")).toBe("true");
      expect(second.className).toContain("font-medium");
      const first = host.querySelector(
        '[data-testid="tree-file"][data-path="x/first.md"]',
      );
      expect(first.getAttribute("aria-current")).toBeNull();
      expect(first.className).not.toContain("font-medium");
      expect(first.title).toBe("x/first.md");
      await act(async () =>
        first.dispatchEvent(new MouseEvent("click", { bubbles: true })),
      );
      expect(onSelect).toHaveBeenCalledWith("x/first.md");
    },
  );
});

test("aefcdae6b newest files render first within a level, alphabetical path breaks ties", async () => {
  const items = [
    { path: "old.md", updated_at: 100 },
    { path: "new.md", updated_at: 200 },
    { path: "alpha.md" },
    { path: "beta.md" },
  ];
  await mounted(<FileTree items={items} />, (host) => {
    const paths = [...host.querySelectorAll('[data-testid="tree-file"]')].map(
      (f) => f.dataset.path,
    );
    // Newest (200) first; the two without updated_at follow by path.
    expect(paths).toEqual(["new.md", "old.md", "alpha.md", "beta.md"]);
  });
});
