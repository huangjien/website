import { parseYouTubeVideoId } from "../youtube";

describe("parseYouTubeVideoId", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=30s", "dQw4w9WgXcQ"],
    ["https://youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://m.youtube.com/watch?v=dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://youtu.be/dQw4w9WgXcQ?t=10", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
    ["https://www.youtube.com/live/dQw4w9WgXcQ", "dQw4w9WgXcQ"],
  ])("parses %s", (url, expected) => {
    expect(parseYouTubeVideoId(url)).toBe(expected);
  });

  it.each([
    ["https://example.com/watch?v=dQw4w9WgXcQ"],
    ["https://evil.com/embed/dQw4w9WgXcQ"],
    ["https://youtube.com.evil.com/embed/dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch"],
    ["https://www.youtube.com/watch?v=tooshort"],
    ["https://www.youtube.com/embed/"],
    ["https://www.youtube.com/playlist?list=PL123"],
    ["javascript:alert(1)"],
    [""],
    [null],
    [undefined],
    [42],
  ])("rejects %s", (url) => {
    expect(parseYouTubeVideoId(url)).toBeNull();
  });
});
