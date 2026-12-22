import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { parseBacklog } from "@/lib/backlogParser";
import {
  buildGallery,
  platformStats,
  sortGallery,
  sumViews,
  toMs,
  topVideos,
  weeklyDelta,
} from "@/lib/videosStats";

// ── parseBacklog ───────────────────────────────────────────────────────

const FIXTURE = [
  "schema: backlog/1",
  "ideas:",
  "  - id: 2026-11-30-tildy-the-brief-debut",
  '    topic: "欧·亨利《蒂尔迪》The Brief Debut of Tildy:醉汉的一吻让她以为自己被爱 约',
  "      1900 词。原文",
  '      1906《四百万》https://en.wikisource.org/wiki/Tildy"',
  "    status: drafted",
  "    created: 2026-11-30",
  "    note: 小餐馆两个女侍:美丽的艾琳人人捧,平凡的蒂尔迪无人问津",
  "      第三天他来道歉",
  "    anchors:",
  "      - 欧·亨利 O. Henry",
  "      - Tildy 蒂尔迪",
  "    duration: 760",
  "    progress:",
  "      make-zh: 2026-12-07 05:17:13.080000+00:00",
  "      publish-yt-zh: 2026-12-08 19:35:20.347000+00:00",
  "    links:",
  "      bili-zh: https://www.bilibili.com/video/BV1AekDz3EmS",
  "      wechat-short-zh: https://weixin.qq.com/sph/Aq0mSmErN",
  "      yt-zh: https://youtu.be/eMpQhS2O7iU",
  "    publish:",
  "      wechat-zh:",
  "        title: 蒂尔迪竖屏版",
  "        topics:",
  "          - 欧亨利",
  "          - 竖屏短片",
  "        durationSec: 179.049",
  "        visible: 1",
  "        publishedAt: 2026-12-11 00:01:41+00:00",
  "    content: |",
  "      # 蒂尔迪",
  "      正文第二行",
  "",
  "      ## 小节",
  "      - 列表项:值",
  "  - id: 2026-12-01-second",
  "    topic: 第二部",
  "    status: idea",
  "    created: 2026-12-01",
].join("\n");

describe("parseBacklog", () => {
  const { schema, ideas } = parseBacklog(FIXTURE);

  test("9a1c02a reads the document header and both idea entries", () => {
    expect(schema).toBe("backlog/1");
    expect(ideas).toHaveLength(2);
    expect(ideas[0].id).toBe("2026-11-30-tildy-the-brief-debut");
    expect(ideas[1].id).toBe("2026-12-01-second");
    expect(ideas[1].topic).toBe("第二部");
  });

  test("c7e3541 folds folded quoted topic and plain note continuations", () => {
    expect(ideas[0].topic).toBe(
      "欧·亨利《蒂尔迪》The Brief Debut of Tildy:醉汉的一吻让她以为自己被爱 约 " +
        "1900 词。原文 1906《四百万》https://en.wikisource.org/wiki/Tildy",
    );
    expect(ideas[0].note).toBe(
      "小餐馆两个女侍:美丽的艾琳人人捧,平凡的蒂尔迪无人问津 第三天他来道歉",
    );
  });

  test("3dd90b5 keeps plain scalars with colons and timestamps intact", () => {
    expect(ideas[0].duration).toBe("760");
    expect(ideas[0].progress["publish-yt-zh"]).toBe(
      "2026-12-08 19:35:20.347000+00:00",
    );
    expect(ideas[0].progress["make-zh"]).toBe(
      "2026-12-07 05:17:13.080000+00:00",
    );
    expect(ideas[0].publish["wechat-zh"].publishedAt).toBe(
      "2026-12-11 00:01:41+00:00",
    );
    expect(ideas[0].publish["wechat-zh"].durationSec).toBe("179.049");
    expect(ideas[0].publish["wechat-zh"].visible).toBe("1");
  });

  test("52b8fa0 parses nested sequences and maps", () => {
    expect(ideas[0].anchors).toEqual(["欧·亨利 O. Henry", "Tildy 蒂尔迪"]);
    expect(ideas[0].links).toEqual({
      "bili-zh": "https://www.bilibili.com/video/BV1AekDz3EmS",
      "wechat-short-zh": "https://weixin.qq.com/sph/Aq0mSmErN",
      "yt-zh": "https://youtu.be/eMpQhS2O7iU",
    });
    expect(ideas[0].publish["wechat-zh"].topics).toEqual([
      "欧亨利",
      "竖屏短片",
    ]);
  });

  test("e41c7dd consumes literal blocks and resumes the next entry", () => {
    expect(String(ideas[0].content)).toContain("正文第二行");
    expect(ideas[1].id).toBe("2026-12-01-second");
  });

  test("8b6d1f9 rejects malformed input instead of guessing", () => {
    expect(() => parseBacklog("")).toThrow();
    expect(() => parseBacklog("schema: backlog/1\nother: []")).toThrow(
      /missing ideas/,
    );
    // A key mis-indented between levels can only be malformed.
    expect(() => parseBacklog("ideas:\n  - a: 1\n   b: 2")).toThrow();
  });
});

// ── videosStats ────────────────────────────────────────────────────────

describe("videosStats", () => {
  test("f13a5c7 toMs handles factory timestamp shapes", () => {
    expect(toMs("2026-12-08 19:35:20.347000+00:00")).toBe(
      Date.parse("2026-12-08T19:35:20.347+00:00"),
    );
    expect(toMs("2026-12-01")).toBe(Date.parse("2026-12-01"));
    expect(toMs("")).toBeNaN();
    expect(toMs(null)).toBeNaN();
  });

  test("c2d94e8 sumViews totals cumulative views", () => {
    expect(sumViews([{ views: 10 }, { views: 5 }, { views: "7" }, {}])).toBe(
      22,
    );
  });

  const rows = [
    {
      platform: "youtube",
      id: "a",
      title: "长片 A",
      views: 100,
      likes: 2,
      comments: 3,
      retentionPct: 50,
      publishedAt: "2026-12-01",
    },
    {
      platform: "youtube",
      id: "b",
      title: "长片 B",
      views: 0,
      likes: 0,
      comments: 0,
      retentionPct: 10,
      publishedAt: "2026-12-20",
    },
    {
      platform: "youtube",
      id: "c",
      title: "长片 C",
      views: 400,
      likes: 0,
      comments: 0,
      retentionPct: 20,
      publishedAt: "2026-12-10",
    },
    {
      platform: "bilibili",
      id: "d",
      title: "B 站",
      views: 50,
      likes: 1,
      comments: 0,
      publishedAt: "2026-12-01",
    },
    {
      platform: "wechat",
      id: "e",
      title: "视频号",
      views: 30,
      likes: 0,
      comments: 0,
      publishedAt: "2026-12-01",
    },
    {
      platform: "youtube",
      id: "f",
      title: "Shorts 混排 #Shorts",
      views: 300,
      likes: 6,
      comments: 0,
      publishedAt: "2026-12-01",
    },
  ];

  test("63ab910 platformStats computes engagement and views-weighted retention", () => {
    const stats = platformStats(rows);
    const yt = stats.find((s) => s.key === "youtube");
    const bili = stats.find((s) => s.key === "bilibili");
    const wechat = stats.find((s) => s.key === "wechat");
    // views: 800 including the shorts row; interactions: 5 + 6
    expect(yt.views).toBe(800);
    expect(yt.videos).toBe(4);
    expect(yt.engagementPct).toBe(1.4);
    // retention: (100×50 + 400×20) / 500 = 26; 0-view row excluded
    expect(yt.retentionPct).toBe(26);
    expect(bili.engagementPct).toBe(2);
    // completion rate only exists on YouTube
    expect(bili.retentionPct).toBeNull();
    expect(wechat.retentionPct).toBeNull();
  });

  test("8e07c1f topVideos ranks by views/day after the 3-day floor", () => {
    const nowMs = Date.parse("2026-12-21T00:00:00Z");
    const top = topVideos(rows, { nowMs, limit: 10 });
    // B (age 1 < 3) is excluded; C 400/11 ≈ 36.4 leads, then A 5, D 2.5, E 1.5.
    expect(top.longform.map((r) => r.id)).toEqual(["c", "a", "d", "e"]);
    expect(top.longform[0].viewsPerDay).toBe(36.4);
    expect(top.longform[0].ageDays).toBe(11);
    // Shorts rank separately
    expect(top.shorts.map((r) => r.id)).toEqual(["f"]);
    expect(top.shorts[0].viewsPerDay).toBe(15);
  });

  test("0af6d21 weeklyDelta subtracts per-platform snapshot sums", () => {
    const prev = [
      { platform: "youtube", views: 100 },
      { platform: "wechat", views: 30 },
    ];
    expect(weeklyDelta(rows, prev)).toEqual([
      { key: "youtube", views: 700 },
      { key: "bilibili", views: 50 },
      { key: "wechat", views: 0 },
    ]);
    expect(weeklyDelta(rows, undefined)).toBeNull();
  });

  test("d95a1cb buildGallery keeps linked ideas, thumbs, dates and order", () => {
    const gallery = buildGallery(parseBacklog(FIXTURE).ideas);
    expect(gallery).toHaveLength(1);
    const card = gallery[0];
    expect(card.topic).toContain("蒂尔迪");
    expect(card.links.map((l) => l.platform)).toEqual([
      "bilibili",
      "wechat",
      "youtube",
    ]);
    expect(card.thumb).toBe("https://i.ytimg.com/vi/eMpQhS2O7iU/hqdefault.jpg");
    // duration from the idea; publish date is the latest publish receipt
    expect(card.durationSec).toBe(760);
    expect(card.publishedAt).toBe("2026-12-11");
    expect(card.sortMs).toBe(Date.parse("2026-12-11T00:01:41+00:00"));
  });

  test("5c3ef04 buildGallery falls back to publish receipts for duration and sorts newest first", () => {
    const gallery = buildGallery([
      {
        id: "old",
        topic: "旧片",
        links: { "yt-zh": "https://youtu.be/eMpQhS2O7iU" },
        publish: {
          "yt-zh": {
            durationSec: 753.6,
            publishedAt: "2026-12-01 00:00:00+00:00",
          },
        },
        created: "2026-11-01",
      },
      {
        id: "newer",
        topic: "新片",
        links: { "bili-zh": "https://www.bilibili.com/video/BV1pqkDzuEy6" },
        progress: { "publish-bili-zh": "2026-12-15 10:00:00+00:00" },
        created: "2026-11-02",
      },
    ]);
    expect(gallery.map((c) => c.id)).toEqual(["newer", "old"]);
    expect(gallery[1].durationSec).toBe(754);
    expect(gallery[1].publishedAt).toBe("2026-12-01");
    expect(gallery[0].publishedAt).toBe("2026-12-15");
    expect(gallery[0].thumb).toBeNull();
  });

  test("buildGallery extracts category and enriches analytics metrics from rows", () => {
    const ideas = [
      {
        id: "vid-1",
        topic: "Video 1",
        category: "科幻",
        links: { "yt-zh": "https://youtu.be/yt123" },
      },
      {
        id: "vid-2",
        topic: "Video 2",
        anchors: ["文学作家"],
        links: { "bili-zh": "https://www.bilibili.com/video/BV1test" },
      },
    ];
    const snapshotRows = [
      {
        platform: "youtube",
        id: "yt123",
        views: 500,
        likes: 25,
        comments: 5,
      },
      {
        platform: "bilibili",
        id: "BV1test",
        views: 200,
        likes: 10,
        comments: 2,
      },
    ];
    const gallery = buildGallery(ideas, snapshotRows);
    expect(gallery[0].category).toBe("科幻");
    expect(gallery[0].views).toBe(500);
    expect(gallery[0].likes).toBe(25);
    expect(gallery[0].comments).toBe(5);
    expect(gallery[0].interactions).toBe(30);

    expect(gallery[1].category).toBe("文学作家");
    expect(gallery[1].views).toBe(200);
    expect(gallery[1].likes).toBe(10);
    expect(gallery[1].comments).toBe(2);
    expect(gallery[1].interactions).toBe(12);
  });
});

describe("sortGallery", () => {
  const cards = [
    {
      id: "b",
      topic: "Beta 10",
      sortMs: 200,
      durationSec: 100,
      views: 100,
      interactions: 10,
    },
    {
      id: "a",
      topic: "Alpha 2",
      sortMs: 300,
      durationSec: 400,
      views: 50,
      interactions: 25,
    },
    {
      id: "c",
      topic: "Gamma",
      sortMs: 100,
      durationSec: 0,
      views: 300,
      interactions: 5,
    },
    {
      id: "d",
      topic: "Beta 9",
      sortMs: 300,
      durationSec: 50,
      views: 300,
      interactions: 15,
    },
  ];

  test("mostViews and mostInteractions sort descending with date tiebreak", () => {
    expect(sortGallery(cards, "mostViews").map((c) => c.id)).toEqual([
      "d", // views 300, sortMs 300
      "c", // views 300, sortMs 100
      "b", // views 100
      "a", // views 50
    ]);
    expect(sortGallery(cards, "mostInteractions").map((c) => c.id)).toEqual([
      "a", // interactions 25
      "d", // interactions 15
      "b", // interactions 10
      "c", // interactions 5
    ]);
  });

  test("a71b5d0 newest/oldest order by sortMs with id tiebreak", () => {
    expect(sortGallery(cards, "newest").map((c) => c.id)).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
    expect(sortGallery(cards, "oldest").map((c) => c.id)).toEqual([
      "c",
      "b",
      "a",
      "d",
    ]);
  });

  test("cb30e77 longest/shortest park cards without duration at the end", () => {
    expect(sortGallery(cards, "longest").map((c) => c.id)).toEqual([
      "a",
      "b",
      "d",
      "c",
    ]);
    expect(sortGallery(cards, "shortest").map((c) => c.id)).toEqual([
      "d",
      "b",
      "a",
      "c",
    ]);
  });

  test("9df2a41 titleAz uses numeric compare and unknown falls back to newest", () => {
    expect(sortGallery(cards, "titleAz").map((c) => c.id)).toEqual([
      "a",
      "d",
      "b",
      "c",
    ]);
    expect(sortGallery(cards, "nope").map((c) => c.id)).toEqual(
      sortGallery(cards, "newest").map((c) => c.id),
    );
  });

  test("3f9c8a2 sorting copies instead of mutating the input", () => {
    const input = [...cards];
    sortGallery(input, "oldest");
    expect(input.map((c) => c.id)).toEqual(["b", "a", "c", "d"]);
  });
});

// ── invariants ─────────────────────────────────────────────────────────

test("5f8b3a3 DATA_API_TOKEN never leaves the server-only client module", () => {
  const offenders = readdirSync("src", { recursive: true })
    .filter((file) => /\.(js|jsx|json|css)$/.test(String(file)))
    .filter((file) => file !== "lib/dataApiClient.js")
    .filter((file) =>
      readFileSync("src/" + file, "utf8").includes("DATA_API_TOKEN"),
    );
  expect(offenders).toEqual([]);
});

test("44bb2c0 every literal videos.* key on the page exists in en and zh_CN", () => {
  const flatten = (obj, prefix = "") =>
    Object.entries(obj).flatMap(([key, value]) =>
      value && typeof value === "object"
        ? flatten(value, prefix + key + ".")
        : [prefix + key],
    );
  const en = JSON.parse(readFileSync("src/locales/en.json", "utf8"));
  const zh = JSON.parse(readFileSync("src/locales/zh_CN.json", "utf8"));
  const enKeys = new Set(flatten(en));
  const zhKeys = new Set(flatten(zh));
  const source = readFileSync("src/pages/videos.js", "utf8");
  const literalKeys = [
    ...source.matchAll(/\bt\(\s*["'](videos\.[^"']+)["']/g),
  ].map((m) => m[1]);
  // Keys resolved through the platform/variant maps, not t("...") literals.
  const mapKeys = [
    "videos.platform.youtube",
    "videos.platform.bilibili",
    "videos.platform.wechat",
    "videos.platform.other",
    "videos.variant.zh",
    "videos.variant.en",
    "videos.variant.short",
  ];
  for (const key of [...literalKeys, ...mapKeys]) {
    expect(enKeys.has(key), `en ${key}`).toBe(true);
    expect(zhKeys.has(key), `zh_CN ${key}`).toBe(true);
  }
});
