const indentOf = (line) => line.match(/^ */)[0].length;

const BLOCK_MARKERS = new Set(["|", "|-", "|+", ">", ">-", ">+"]);

/**
 * Remove one matching pair of surrounding quotes from a scalar value.
 * @param {string} value
 * @returns {string} The value without its surrounding quotes.
 */
const stripQuotes = (value) => {
  const quote = value[0];
  if (
    (quote === '"' || quote === "'") &&
    value.length >= 2 &&
    value.endsWith(quote)
  ) {
    return value.slice(1, -1);
  }
  return value;
};

const fail = (lineNumber, line) =>
  new Error("unexpected line " + (lineNumber + 1) + ": " + line);

/**
 * Read a block scalar (`key: |` / `key: >`) and its indented body.
 * @param {string[]} lines All document lines.
 * @param {number} i Index of the key line.
 * @param {number} end Index past the last readable line.
 * @param {number} indent Indent of the key.
 * @returns {{value: string, next: number}} The scalar and the next line index.
 */
const parseBlockScalar = (lines, i, end, indent, folded) => {
  let j = i + 1;
  let base = null;
  while (j < end) {
    if (!lines[j].trim()) {
      j++;
      continue;
    }
    if (indentOf(lines[j]) <= indent) break;
    base = indentOf(lines[j]);
    break;
  }
  if (base === null) return { value: "", next: i + 1 };
  let value = "";
  let previousWasPlain = false;
  while (j < end) {
    const line = lines[j];
    if (!line.trim()) {
      value += value ? "\n" : "";
      previousWasPlain = false;
      j++;
      continue;
    }
    if (indentOf(line) < base) break;
    const plain = indentOf(line) === base;
    const separator = folded && previousWasPlain && plain ? " " : "\n";
    value += (value ? separator : "") + line.slice(base);
    previousWasPlain = plain;
    j++;
  }
  return { value, next: j };
};

/**
 * Read a scalar value, joining the continuation lines that YAML allows
 * under a plain or quoted value.
 * @param {string[]} lines All document lines.
 * @param {number} i Index of the key line.
 * @param {number} end Index past the last readable line.
 * @param {number} indent Indent of the key.
 * @param {string} raw The value text after the colon.
 * @returns {{value: string, next: number}} The scalar and the next line index.
 */
const parseScalar = (lines, i, end, indent, raw) => {
  const quote = raw[0];
  const quoted = quote === '"' || quote === "'";
  if (quoted && raw.length > 1 && raw.endsWith(quote)) {
    return { value: stripQuotes(raw), next: i + 1 };
  }
  if (quoted) {
    // Quoted value spanning several lines: read until the closing quote.
    const parts = [raw.slice(1)];
    let j = i + 1;
    let closed = false;
    while (j < end) {
      const line = lines[j];
      if (!line.trim()) {
        parts.push("");
        j++;
        continue;
      }
      if (indentOf(line) <= indent) break;
      const text = line.trim();
      if (text.endsWith(quote)) {
        parts.push(text.slice(0, -1));
        closed = true;
        j++;
        break;
      }
      parts.push(text);
      j++;
    }
    if (!closed) {
      throw new Error("unterminated quoted value at line " + (i + 1));
    }
    return { value: parts.join(" ").trim(), next: j };
  }
  // Plain value: deeper-indented lines continue it.
  const parts = [raw];
  let j = i + 1;
  while (j < end) {
    const line = lines[j];
    if (!line.trim()) {
      j++;
      continue;
    }
    if (indentOf(line) <= indent) break;
    parts.push(line.trim());
    j++;
  }
  return { value: parts.join(" ").trim(), next: j };
};

/**
 * Read a dash list (`- item`) at the given indent.
 * @param {string[]} lines All document lines.
 * @param {number} i Index of the first dash line.
 * @param {number} end Index past the last readable line.
 * @param {number} indent Indent of the dash lines.
 * @returns {{value: string[], next: number}} The items and the next line index.
 */
const parseList = (lines, i, end, indent) => {
  const items = [];
  const itemRe = new RegExp("^ {" + indent + "}- (.*)$");
  while (i < end) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const ind = indentOf(line);
    if (ind < indent) break;
    if (ind > indent) throw fail(i, line);
    const match = itemRe.exec(line);
    if (!match) throw fail(i, line);
    items.push(stripQuotes(match[1].trim()));
    i++;
  }
  return { value: items, next: i };
};

/**
 * Read a mapping at the given indent. Keys sit at `indent`; a key with an
 * empty value opens a nested block (mapping or list) of its own.
 * @param {string[]} lines All document lines.
 * @param {number} i Index of the first key line.
 * @param {number} end Index past the last readable line.
 * @param {number} indent Indent of the keys.
 * @returns {{value: Object, next: number}} The mapping and the next line index.
 */
const parseMapping = (lines, i, end, indent) => {
  const result = {};
  const keyRe = new RegExp("^ {" + indent + "}([^:\\s][^:]*):(.*)$");
  while (i < end) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const ind = indentOf(line);
    if (ind < indent) break;
    if (ind > indent) throw fail(i, line);
    const match = keyRe.exec(line);
    if (!match) throw fail(i, line);
    const key = match[1].trim();
    const raw = match[2].trim();
    if (BLOCK_MARKERS.has(raw)) {
      const block = parseBlockScalar(
        lines,
        i,
        end,
        indent,
        raw.startsWith(">"),
      );
      result[key] = block.value;
      i = block.next;
      continue;
    }
    if (raw === "") {
      // Nested block: a mapping or a dash list one level deeper.
      let j = i + 1;
      while (j < end && !lines[j].trim()) j++;
      if (j >= end || indentOf(lines[j]) <= indent) {
        result[key] = {};
        i = j;
        continue;
      }
      const childIndent = indentOf(lines[j]);
      const nested = /^\s*- /.test(lines[j])
        ? parseList(lines, j, end, childIndent)
        : parseMapping(lines, j, end, childIndent);
      result[key] = nested.value;
      i = nested.next;
      continue;
    }
    const scalar = parseScalar(lines, i, end, indent, raw);
    result[key] = scalar.value;
    i = scalar.next;
  }
  return { value: result, next: i };
};

/**
 * Normalize the `links` block into the `{label, url}` list the admin UI
 * renders. The document stores either a `label: url` mapping or a dash list.
 * @param {Object} item
 * @returns {void}
 */
const normalizeLinks = (item) => {
  if (Array.isArray(item.links)) {
    item.links = item.links.map((entry) =>
      typeof entry === "string" ? { label: "", url: entry } : entry,
    );
  } else if (item.links && typeof item.links === "object") {
    item.links = Object.entries(item.links).map(([label, url]) => ({
      label,
      url,
    }));
  }
};

/**
 * Minimal parser for `schema: backlog/1`: a top-level `ideas:` list of
 * two-space-indented entries whose keys sit at four spaces. A key with an
 * empty value opens a nested block, to any depth — `publish.<lane>` maps
 * hold their own keys and `topics` holds a dash list. Block scalars (`|`,
 * `>`) and quoted values may span several lines. Anything unexpected aborts
 * parsing; parseBacklogSafe turns that into an error envelope.
 */
export function parseBacklog(text) {
  const lines = text.split(/\r?\n/);
  const schemaLine = lines.find((line) => /^schema: ?/.test(line));
  let i = lines.findIndex((line) => line === "ideas:");
  if (i < 0) throw new Error("no ideas list");
  i++;
  const itemStart = /^ {2}- id:(.*)$/;
  const ideas = [];
  while (i < lines.length) {
    const header = itemStart.exec(lines[i]);
    if (!header) {
      if (!lines[i].trim() || lines[i].trimStart().startsWith("#")) {
        i++;
        continue;
      }
      if (indentOf(lines[i]) === 0) break;
      throw fail(i, lines[i]);
    }
    const rawId = header[1].trim();
    if (
      !rawId ||
      ((rawId[0] === '"' || rawId[0] === "'") &&
        (rawId.length < 2 || !rawId.endsWith(rawId[0])))
    ) {
      throw fail(i, lines[i]);
    }
    const item = { id: stripQuotes(rawId), anchors: [], links: [] };
    const body = parseMapping(lines, i + 1, lines.length, 4);
    Object.assign(item, { ...body.value, id: item.id });
    normalizeLinks(item);
    i = body.next;
    ideas.push(item);
  }
  return { schema: schemaLine ? schemaLine.slice(8).trim() : "", ideas };
}

export function parseBacklogSafe(text) {
  try {
    return { ...parseBacklog(text), error: null };
  } catch (e) {
    // Keep the parser's line-numbered message — the admin UI surfaces it so
    // a broken document is debuggable instead of a bare "parse failed".
    return { schema: "", ideas: [], error: e?.message || "parse_failed" };
  }
}
