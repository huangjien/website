import fc from "fast-check";
import { expect, test, vi } from "vitest";
import { capabilityChains, modelPrices } from "@/config/modelPrices";
import { siteConfig } from "@/config/site";
import { parseBacklog, parseBacklogSafe } from "@/lib/backlogParser";
import { sanitizeMarkdown } from "@/lib/markdown-utils";
import { getMutationErrorMessage } from "@/lib/mutationError";
import { resources } from "@/locales/resources";

test("ff36e72 dotted receipts coexist with the completed lane after unquoting", () => {
  fc.assert(
    fc.property(
      fc.array(fc.stringMatching(/^[a-z0-9_-]{1,12}$/), {
        minLength: 1,
        maxLength: 4,
      }),
      fc.array(fc.uuid()),
      (parts, done) => {
        const lane = "make-" + parts.join(".");
        const receipt =
          "'" + JSON.stringify({ done, stopped: "preview" }) + "'";
        const doc = `schema: backlog/1
ideas:
  - id: video
    progress:
      ${lane}: "complete"
      ${lane}.partial: ${receipt}
`;
        expect(parseBacklog(doc).ideas[0].progress).toEqual({
          [lane]: "complete",
          [lane + ".partial"]: receipt.slice(1, -1),
        });
      },
    ),
  );
});

test("83a1af4 any available TTS subset respects configured priority with Edge last", () => {
  const configured = modelPrices.prices.filter((p) => p.capability === "tts");
  const chain = capabilityChains.find((c) => c.capability === "tts").steps;
  expect(chain.at(-1).provider).toBe("edge");
  expect(chain).toEqual(configured);
  fc.assert(
    fc.property(fc.subarray(configured.slice(0, -1)), (available) => {
      const eligible = chain.filter(
        (p) => available.includes(p) || p.provider === "edge",
      );
      expect(eligible[0]).toEqual(available[0] ?? configured.at(-1));
    }),
  );
});

test("53eae03 5b2b48d HTML and backtick-wrapped attachment URLs preserve alt text and target", () => {
  fc.assert(
    fc.property(
      fc.uuid(),
      fc.stringMatching(/^[a-zA-Z0-9 _-]{0,40}$/),
      (id, alt) => {
        const url = "https://github.com/user-attachments/assets/" + id;
        const expected = `![${alt}](${url})`;
        for (const input of [
          expected,
          `<img alt="${alt}" src=" ${url} ">`,
          `![${alt}](\`${url}\`)`,
        ])
          expect(sanitizeMarkdown(input)).toBe(expected);
      },
    ),
  );
});

test("4d27371 rate limit messages prefer a rounded positive payload delay over the header", () => {
  fc.assert(
    fc.property(
      fc.option(fc.double({ min: -10, max: 10000, noNaN: true })),
      fc.integer({ min: 1, max: 999 }),
      (retryAfter, header) => {
        const seconds = getMutationErrorMessage({
          response: {
            status: 429,
            headers: new Headers({ "Retry-After": String(header) }),
          },
          payload: { retryAfter },
          t: (_, opts) => opts.seconds,
        });
        expect(seconds).toBe(
          retryAfter === null ? header : Math.max(1, Math.ceil(retryAfter)),
        );
      },
    ),
  );
});

test("cff9ad0 5bcaffb e03e027 footer and action keys resolve in every shipped language", () => {
  const keys = [
    ...siteConfig.navItems.map((item) => item.labelKey),
    "header.message",
    "header.logout",
    "header.login",
    "global.send",
    "global.sending",
    "global.unauthorized",
    "comment.avatar",
    "comment.create_error",
    "comment.placeholder",
    "layout.footer_nav",
    "comment.add",
    "layout.skip_to_content",
  ];
  for (const { translation } of Object.values(resources)) {
    for (const key of keys)
      expect(
        key.split(".").reduce((o, k) => o?.[k], translation),
        key,
      ).toMatch(/\S/);
  }
});

test("fd2a4f2 malformed backlog documents report the offending line without partial results", () => {
  fc.assert(
    fc.property(
      fc.array(fc.uuid(), { maxLength: 20 }),
      fc.uuid(),
      (ids, bad) => {
        const lines = [
          "ideas:",
          ...ids.map((id) => "  - id: " + id),
          "  - id: last",
          "    " + bad,
        ];
        const result = parseBacklogSafe(lines.join("\n"));
        expect(result.ideas).toEqual([]);
        expect(result.error).toContain(
          "line " + lines.length + ": " + lines.at(-1),
        );
      },
    ),
  );
});

test("686ad8e pending upstream requests abort at the deadline and settled requests release timers", async () => {
  const { fetchWithTimeout } = await import("@/lib/fetchWithTimeout");
  vi.useFakeTimers();
  try {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 60000 }),
        fc.boolean(),
        async (delay, settles) => {
          const fetch = vi.fn((_, { signal }) =>
            settles
              ? Promise.resolve("ok")
              : new Promise((_, reject) =>
                  signal.addEventListener("abort", () => reject(signal.reason)),
                ),
          );
          vi.stubGlobal("fetch", fetch);
          const result = fetchWithTimeout(
            "https://example.test",
            {},
            delay,
          ).catch((e) => e.name);
          await vi.advanceTimersByTimeAsync(delay - 1);
          const signal = fetch.mock.calls[0][1].signal;
          expect(signal.aborted).toBe(false);
          expect(vi.getTimerCount()).toBe(settles ? 0 : 1);
          await vi.advanceTimersByTimeAsync(1);
          expect(await result).toBe(settles ? "ok" : "AbortError");
          expect(vi.getTimerCount()).toBe(0);
        },
      ),
    );
  } finally {
    vi.useRealTimers();
  }
});
