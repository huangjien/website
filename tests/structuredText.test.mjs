import { describe, expect, test } from "vitest";
import { detectStructured } from "@/lib/structuredText";

describe("detectStructured", () => {
  test("04a9b1e pretty-prints valid JSON objects and arrays", () => {
    const result = detectStructured('{"a":1,"b":[2,3]}');
    expect(result.format).toBe("json");
    expect(result.text).toBe('{\n  "a": 1,\n  "b": [\n    2,\n    3\n  ]\n}');
    expect(detectStructured(" [1, 2] ").format).toBe("json");
  });

  test("7c2d3f9 rejects broken JSON and JSON scalars", () => {
    expect(detectStructured('{"a":1')).toBeNull();
    expect(detectStructured("42")).toBeNull();
    expect(detectStructured('"just a string"')).toBeNull();
  });

  test("e5b8a22 detects yaml-shaped blocks", () => {
    const yaml =
      "role: narrator\ntone: warm\nrules:\n  - keep it short\n  - stay factual";
    const result = detectStructured(yaml);
    expect(result.format).toBe("yaml");
    expect(result.text).toBe(yaml);
  });

  test("91f4c07 does not flag prose as yaml", () => {
    const prose =
      "This is a story about heroes.\n\nThey fight, they fall, and the colonel: retired.\nA paragraph follows here with normal sentences.";
    expect(detectStructured(prose)).toBeNull();
  });

  test("33ab8d5 empty and single-line non-json text stay markdown", () => {
    expect(detectStructured("   ")).toBeNull();
    expect(detectStructured("plain sentence")).toBeNull();
  });
});
