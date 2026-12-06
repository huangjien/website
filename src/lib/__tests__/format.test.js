import { formatFileSize, formatUnixTime } from "../format";

describe("formatFileSize", () => {
  it("returns dash for invalid input", () => {
    expect(formatFileSize(-1)).toBe("-");
    expect(formatFileSize(NaN)).toBe("-");
    expect(formatFileSize(undefined)).toBe("-");
    expect(formatFileSize("1024")).toBe("-");
  });

  it("formats bytes below 1 KiB", () => {
    expect(formatFileSize(0)).toBe("0.0 B");
    expect(formatFileSize(500)).toBe("500 B");
  });

  it("formats larger units with one decimal", () => {
    expect(formatFileSize(1024)).toBe("1.0 KB");
    expect(formatFileSize(1536)).toBe("1.5 KB");
    expect(formatFileSize(1024 * 1024 * 1.4)).toBe("1.4 MB");
  });

  it("rounds values of 10 and above", () => {
    expect(formatFileSize(10 * 1024)).toBe("10 KB");
    expect(formatFileSize(23 * 1024 * 1024 * 1024)).toBe("23 GB");
  });

  it("clamps at the largest unit", () => {
    expect(formatFileSize(5 * 1024 ** 5)).toBe("5120 TB");
  });
});

describe("formatUnixTime", () => {
  it("returns dash for invalid input", () => {
    expect(formatUnixTime(0)).toBe("-");
    expect(formatUnixTime(-5)).toBe("-");
    expect(formatUnixTime(undefined)).toBe("-");
  });

  it("formats a unix timestamp as a local date", () => {
    const seconds = Date.UTC(2026, 11, 5) / 1000;
    const expected = new Date(seconds * 1000).toLocaleDateString();
    expect(formatUnixTime(seconds)).toBe(expected);
  });
});
