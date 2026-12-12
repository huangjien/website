import { parseBacklog, parseBacklogSafe } from "../backlogParser";

const fixture = `schema: backlog/1
ideas:
  - id: idea-1
    status: idea
    topic: Search revamp
    source: harvest:docs/plans/revamp.md
    note: "Quoted note: with colon"
    created: 2026-01-02
    updated: 2026-02-03
    judge:
      score: 47
      rank: 47
      eligible: true
      judged_at: 2026-12-06T11:43:55.198Z
    anchors:
      - "issue-1"
      - issue-2
    links:
      yt-en: https://youtu.be/spec
      bili-zh: https://bilibili.com/notes
    content: |
      First line of content.

      Second paragraph
      continues here.
  - id: 'proposed-2'
    status: proposed
    topic: >
      folded topic line one
      folded line two
    note: plain note
    anchors:
      - anchor-x
    links:
      - https://example.com/dash
  - id: doing-3
    status: doing
    topic: Multi-line topic
      continued on second line
    content: |-
      block with strip chomp
    anchors: []
`;

describe("parseBacklog", () => {
  it("parses schema and all ideas", () => {
    const { schema, ideas } = parseBacklog(fixture);

    expect(schema).toBe("backlog/1");
    expect(ideas).toHaveLength(3);
  });

  it("parses keys, quoted strings, and dates", () => {
    const { ideas } = parseBacklog(fixture);
    const first = ideas[0];

    expect(first.id).toBe("idea-1");
    expect(first.status).toBe("idea");
    expect(first.topic).toBe("Search revamp");
    expect(first.note).toBe("Quoted note: with colon");
    expect(first.created).toBe("2026-01-02");
    expect(first.updated).toBe("2026-02-03");
  });

  it("collects anchors including quoted entries", () => {
    const { ideas } = parseBacklog(fixture);

    expect(ideas[0].anchors).toEqual(["issue-1", "issue-2"]);
    expect(ideas[0].links).toEqual([
      { label: "yt-en", url: "https://youtu.be/spec" },
      { label: "bili-zh", url: "https://bilibili.com/notes" },
    ]);
    expect(ideas[1].links).toEqual([
      { label: "", url: "https://example.com/dash" },
    ]);
    expect(ideas[0].source).toBe("harvest:docs/plans/revamp.md");
    expect(ideas[0].judge).toEqual({
      score: "47",
      rank: "47",
      eligible: "true",
      judged_at: "2026-12-06T11:43:55.198Z",
    });
    expect(ideas[2].links).toEqual([]);
    expect(ideas[1].anchors).toEqual(["anchor-x"]);
    // inline `[]` stays a raw string — faithful to the ported worker parser
    expect(ideas[2].anchors).toBe("[]");
  });

  it("reads block scalar content with blank lines", () => {
    const { ideas } = parseBacklog(fixture);

    expect(ideas[0].content).toBe(
      "First line of content.\n\nSecond paragraph\ncontinues here.",
    );
  });

  it("reads folded multi-line values and continuation lines", () => {
    const { ideas } = parseBacklog(fixture);

    expect(ideas[1].topic).toBe("folded topic line one\nfolded line two");
    expect(ideas[2].topic).toBe("Multi-line topic continued on second line");
    expect(ideas[2].content).toBe("block with strip chomp");
  });

  it("returns empty schema when absent", () => {
    const { schema } = parseBacklog("ideas:\n  - id: x\n");

    expect(schema).toBe("");
  });

  it("parses dotted progress subkeys the video factory stamps", () => {
    // Regression: the factory records mid-run state as `make-<lane>.partial`
    // inside the `progress` block — a dotted key the parser used to reject.
    const doc = `schema: backlog/1
ideas:
  - id: mid-run
    status: doing
    topic: Render in flight
    progress:
      make-zh: "2026-12-08T18:00:00.000Z"
      make-zh.partial: '{"done":["sync-storyboard","generate-visuals"],"stopped":"render-preview","at":"2026-12-08T18:20:36.266Z"}'
`;
    const result = parseBacklog(doc);

    expect(result.ideas).toHaveLength(1);
    // Nested scalars lose their surrounding quotes, so the receipt body is
    // valid JSON for the admin UI to read (`stopped`, `done`, `at`).
    expect(result.ideas[0].progress["make-zh.partial"]).toBe(
      '{"done":["sync-storyboard","generate-visuals"],"stopped":"render-preview","at":"2026-12-08T18:20:36.266Z"}',
    );
    expect(
      JSON.parse(result.ideas[0].progress["make-zh.partial"]).stopped,
    ).toBe("render-preview");
    expect(result.ideas[0].progress["make-zh"]).toBe(
      "2026-12-08T18:00:00.000Z",
    );
  });

  it("parses nested publish blocks and their topic lists", () => {
    // The video factory records a publish map per platform lane; each lane
    // holds its own fields and a dash list of topics — three levels deep.
    const doc = `schema: backlog/1
ideas:
  - id: published
    status: drafted
    topic: 《纪念品》竖屏版
    publish:
      wechat-zh:
        title: 欧亨利短篇纪念品
        description: 一位离开舞台的女演员回到百老汇。
        topics:
          - 欧亨利
          - 经典短篇
        width: 640
        visible: 1
    defects:
      - scene_60 帧内残留模型自绘纹理
    links:
      wechat-zh: https://weixin.qq.com/sph/AkUR2GAl
`;
    const result = parseBacklog(doc);
    const idea = result.ideas[0];

    expect(idea.publish["wechat-zh"].title).toBe("欧亨利短篇纪念品");
    expect(idea.publish["wechat-zh"].topics).toEqual(["欧亨利", "经典短篇"]);
    expect(idea.publish["wechat-zh"].width).toBe("640");
    expect(idea.defects).toEqual(["scene_60 帧内残留模型自绘纹理"]);
    expect(idea.links).toEqual([
      { label: "wechat-zh", url: "https://weixin.qq.com/sph/AkUR2GAl" },
    ]);
  });

  it("throws on unexpected structure", () => {
    expect(() => parseBacklog("no ideas here")).toThrow();
  });
});

describe("parseBacklogSafe", () => {
  it("returns parsed document with null error", () => {
    const result = parseBacklogSafe(fixture);

    expect(result.schema).toBe("backlog/1");
    expect(result.ideas).toHaveLength(3);
    expect(result.error).toBeNull();
  });

  it("returns error envelope with the parser's message on malformed input", () => {
    const result = parseBacklogSafe("::: not yaml [[[");
    // The message carries the failing line number so the admin UI can
    // point at the broken document instead of a generic failure.
    expect(result.error).toContain("no ideas list");
    expect(result).toMatchObject({ schema: "", ideas: [] });
  });
});
