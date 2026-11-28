import fs from "node:fs";
import path from "node:path";
import en from "../en.json";

const SRC_DIR = path.join(process.cwd(), "src");

const collectSourceFiles = (dir) => {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      files.push(...collectSourceFiles(full));
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
};

const collectUsedKeys = () => {
  const keys = new Set();
  for (const file of collectSourceFiles(SRC_DIR)) {
    const text = fs.readFileSync(file, "utf8");
    for (const match of text.matchAll(/\bt\(\s*"([a-zA-Z0-9_.]+)"/g)) {
      keys.add(match[1]);
    }
  }
  return keys;
};

const hasKey = (data, key) =>
  key
    .split(".")
    .reduce(
      (value, part) => (value == null ? undefined : value[part]),
      data,
    ) !== undefined;

describe("translation keys", () => {
  it("has an English string for every key used in the code", () => {
    const missing = [...collectUsedKeys()].filter((key) => !hasKey(en, key));

    expect(missing).toEqual([]);
  });
});
