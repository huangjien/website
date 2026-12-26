import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { toIdeaCard } from "@/lib/factoryIdeas";
import {
  buildGallery,
  platformStats,
  sortGallery,
  sumViews,
  toMs,
  topVideos,
  weeklyDelta,
} from "@/lib/videosStats";

// ── mirror row fixture (factory/ideas → toIdeaCard → buildGallery) ────

const MIRROR_ROW = {
  id: "2026-11-30-tildy-the-brief-debut",
  topic: "欧·亨利《蒂尔迪》The Brief Debut of Tildy",
  status: "drafted",
  created: "2026-11-30",
  payload: JSON.stringify({
    note: "小餐馆两个女侍:美丽的艾琳人人捧,平凡的蒂尔迪无人问津",
    anchors: ["欧·亨利 O. Henry", "Tildy 蒂尔迪"],
    duration: 760,
    progress: {
      "make-zh": "2026-12-07 05:17:13+00:00",
      "publish-yt-zh": "2026-12-08 19:35:20+00:00",
    },
    links: {
      "bili-zh": "https://www.bilibili.com/video/BV1AekDz3EmS",
      "wechat-short-zh": "https://weixin.qq.com/sph/Aq0mSmErN",
      "yt-zh": "https://youtu.be/eMpQhS2O7iU",
    },
    publish: {
      "wechat-zh": {
        title: "蒂尔迪竖屏版",
        durationSec: 179.049,
        publishedAt: "2026-12-11 00:01:41+00:00",
      },
    },
    content: "# 蒂尔迪\n正文第二行",
  }),
  links: [
    {
      lane: "bili-zh",
      url: "https://www.bilibili.com/video/BV1AekDz3EmS",
      platform: "bilibili",
    },
    {
      lane: "wechat-short-zh",
      url: "https://weixin.qq.com/sph/Aq0mSmErN",
      platform: "wechat",
    },
    { lane: "yt-zh", url: "https://youtu.be/eMpQhS2O7iU", platform: "youtube" },
  ],
};

describe("toIdeaCard", () => {
  const card = toIdeaCard(MIRROR_ROW);

  test("b7e4401 maps the row plus its payload production fields", () => {
    expect(card.id).toBe(MIRROR_ROW.id);
    expect(card.topic).toBe(MIRROR_ROW.topic);
    expect(card.status).toBe("drafted");
    expect(card.note).toContain("小餐馆两个女侍");
    expect(card.duration).toBe(760);
    expect(card.progress["publish-yt-zh"]).toBe("2026-12-08 19:35:20+00:00");
    expect(card.publish["wechat-zh"].publishedAt).toBe(
      "2026-12-11 00:01:41+00:00",
    );
    expect(card.links).toHaveLength(3);
    expect(card.links.map((l) => l.platform)).toEqual([
      "bilibili",
      "wechat",
      "youtube",
    ]);
  });

  test("2fa95c6 a corrupt payload degrades to an empty card, not a throw", () => {
    const broken = toIdeaCard({ ...MIRROR_ROW, payload: "{not json" });
    expect(broken.note).toBeUndefined();
    expect(broken.duration).toBeUndefined();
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
    const gallery = buildGallery([toIdeaCard(MIRROR_ROW)]);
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
        links: [{ lane: "yt-zh", url: "https://youtu.be/eMpQhS2O7iU" }],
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
        links: [
          {
            lane: "bili-zh",
            url: "https://www.bilibili.com/video/BV1pqkDzuEy6",
          },
        ],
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
        links: [{ lane: "yt-zh", url: "https://youtu.be/yt123" }],
      },
      {
        id: "vid-2",
        topic: "Video 2",
        anchors: ["文学作家"],
        links: [
          { lane: "bili-zh", url: "https://www.bilibili.com/video/BV1test" },
        ],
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

describe("videosStats branch edges", () => {
  const baseIdea = {
    id: "2026-12-21-edge",
    topic: "边界用例的画廊卡片",
    note: "note",
    links: [
      {
        lane: "yt-zh",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      },
      { lane: "wechat-zh", url: "https://weixin.qq.com/sph/AbC_d9-xYz" },
      { lane: "broken", url: 42 },
    ],
  };

  test("c4e9b85 rows match by extracted YouTube and sph ids, junk links skipped", () => {
    const rows = [
      { id: "dQw4w9WgXcQ", views: 100, likes: 10, comments: 5 },
      { id: "AbC_d9-xYz", views: 30, likes: 3, comments: 2 },
      { id: "unmatched", views: 999, likes: 1, comments: 1 },
      null,
    ];
    const [card] = buildGallery([baseIdea], rows);
    expect(card.views).toBe(130);
    expect(card.likes).toBe(13);
    expect(card.comments).toBe(7);
    expect(card.interactions).toBe(20);
  });

  test("f6d2a19 topic prefix match on long titles also links rows", () => {
    const idea = {
      ...baseIdea,
      topic: "边界用例的画廊卡片标题特别长",
      links: [{ lane: "bili-zh", url: "https://example.test/BV1zzz" }],
    };
    const rows = [
      { id: "other", title: "边界用例的画廊卡片标题特 part 1", views: 7 },
    ];
    const [card] = buildGallery([idea], rows);
    expect(card.views).toBe(7);
  });

  test("a8f3c26 categories cascade through every fallback source", () => {
    const make = (extra) => buildGallery([{ ...baseIdea, ...extra }])[0];
    expect(make({ category: "  文学  " }).category).toBe("文学");
    delete baseIdea.category;
    expect(make({ project: " 名著 " }).category).toBe("名著");
    expect(make({ topics: [12, "  主题  "], anchors: [] }).category).toBe(
      "主题",
    );
    expect(
      make({ publish: { "yt-zh": { topics: [null, "receipt topic"] } } })
        .category,
    ).toBe("receipt topic");
    expect(make({ tags: ["  标签  "], publish: {} }).category).toBe("标签");
    expect(make({ tags: [] }).category).toBeNull();
  });

  test("b9g4d37 metric fallbacks: idea numbers, derived interactions, zeros and nulls", () => {
    // Idea-carried metrics win when rows are absent.
    const [carried] = buildGallery([
      { ...baseIdea, views: "120", likes: 8, comments: 4 },
    ]);
    expect(carried.views).toBe(120);
    expect(carried.likes).toBe(8);
    expect(carried.comments).toBe(4);
    expect(carried.interactions).toBe(12);

    // Idea interactions override the derived sum when provided.
    const [explicit] = buildGallery([
      { ...baseIdea, likes: 8, comments: 4, interactions: "99" },
    ]);
    expect(explicit.interactions).toBe(99);

    // With a snapshot present but nothing matching, zeros — not nulls.
    const [zeroed] = buildGallery(
      [{ ...baseIdea }],
      [{ id: "unrelated", views: 5, likes: 1, comments: 1 }],
    );
    expect(zeroed.views).toBe(0);
    expect(zeroed.likes).toBe(0);
    expect(zeroed.comments).toBe(0);
    expect(zeroed.interactions).toBe(0);

    // No snapshot at all and no idea metrics: nulls stay null.
    const [empty] = buildGallery([{ ...baseIdea }]);
    expect(empty.views).toBeNull();
    expect(empty.likes).toBeNull();
    expect(empty.comments).toBeNull();
    expect(empty.interactions).toBeNull();
  });
});

describe("videosStats fallback contracts", () => {
  test("c1d7e48 unknown lanes map to other and label aliases fill the lane", () => {
    const [card] = buildGallery([
      {
        id: "2026-12-22-lanes",
        links: [
          { url: "https://odysee.test/@v/1" },
          { label: "yt-en", url: "https://youtu.be/dQw4w9WgXcQ" },
        ],
      },
    ]);
    expect(card.links.map((l) => l.platform)).toEqual(["other", "youtube"]);
    expect(card.links[1].lane).toBe("yt-en");
  });

  test("d5e8a92 zero-view platforms report null engagement", () => {
    const [row] = platformStats([
      { platform: "youtube", id: "a", views: 0, likes: 0, comments: 0 },
    ]);
    expect(row.views).toBe(0);
    expect(row.engagementPct).toBeNull();
    expect(row.retentionPct).toBeNull();
  });

  test("e2f6b34 null-safe entry points accept missing fetch results", () => {
    expect(sumViews(undefined)).toBe(0);
    expect(platformStats(undefined)).toHaveLength(3);
    for (const row of platformStats(undefined)) {
      expect(row.views).toBe(0);
      expect(row.engagementPct).toBeNull();
      expect(row.retentionPct).toBeNull();
    }
    expect(topVideos(undefined, { nowMs: 0 })).toEqual({
      longform: [],
      shorts: [],
    });
    expect(weeklyDelta([], undefined)).toBeNull();
    expect(sortGallery(undefined, "newest")).toEqual([]);
    expect(buildGallery(undefined)).toEqual([]);
  });

  test("f3a9c56 topic and synopsis degrade to id and content", () => {
    const [card] = buildGallery([
      {
        id: "2026-12-23-raw",
        topic: 42,
        content: "梗概来自 content",
        links: [{ url: "https://youtu.be/dQw4w9WgXcQ" }],
      },
    ]);
    expect(card.topic).toBe("2026-12-23-raw");
    expect(card.synopsis).toBe("梗概来自 content");
  });

  test("a7b2d81 mostViews parks null-view cards after counted ones", () => {
    const cards = [
      { id: "b", views: null },
      { id: "a", views: 5 },
    ];
    expect(sortGallery(cards, "mostViews").map((c) => c.id)).toEqual([
      "a",
      "b",
    ]);
    expect(sortGallery(cards, "mostInteractions").map((c) => c.id)).toEqual([
      "a",
      "b",
    ]);
  });
});
