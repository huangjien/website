/**
 * Minimal YAML reader for the ai-video-factory `backlog` export
 * (schema: backlog/1, written by PyYAML-style block dumping).
 *
 * Supports exactly the shapes that exporter emits — nothing more:
 *   - block mappings and block sequences (2-space steps)
 *   - plain scalars with folded continuation lines
 *   - double/single-quoted scalars (folding + basic escapes)
 *   - literal/folded block scalars (`|`, `|-`, `>`, …)
 *   - flat flow collections (`{ a: 1 }`, `[a, b]`)
 *
 * Values come back as strings (or null / arrays / plain objects); the
 * consumer coerces numbers. Malformed input throws — callers degrade.
 */

const BLOCK_STYLES = new Set(["|", "|-", "|+", ">", ">-", ">+"]);
const EMPTY_SCALARS = new Set(["", "~", "null", "Null", "NULL"]);

/** Split raw text into { indent, content, blank } rows. */
function toRows(text) {
  return String(text)
    .split(/\r?\n/)
    .map((raw) => {
      const withoutTabs = raw.replace(/\t/g, "  ");
      const content = withoutTabs.replace(/^[ ]+/, "");
      return {
        indent: withoutTabs.length - content.length,
        content,
        empty: content === "",
        blank: content === "" || content.startsWith("#"),
      };
    });
}

/** `key:` or `key: value`; the colon must end the key or precede space. */
const KEY_PATTERN = /^([^:\s][^:]*):(?:[ \t]+(.*))?$/;

function matchKey(content) {
  const match = KEY_PATTERN.exec(content);
  if (!match) return null;
  return { key: match[1].trimEnd(), value: match[2] };
}

/** Next non-blank row at or after `i`, or null. */
function peek(rows, i) {
  while (i < rows.length) {
    if (!rows[i].blank) return rows[i];
    i += 1;
  }
  return null;
}

function unescapeDouble(raw) {
  return raw.replace(/\\(.)/g, (_, ch) => {
    if (ch === "n") return "\n";
    if (ch === "t") return "\t";
    return ch; // \" \\ and anything the writer never emits
  });
}

/**
 * Quoted scalar that may fold over continuation lines (deeper indent than
 * the key). `text` is the value text on row `i`, starting with the quote.
 * Returns [value, nextIndex].
 */
function readQuoted(rows, i, keyIndent, text, quote) {
  let value = "";
  let line = text;
  let firstLine = true;
  for (;;) {
    let closed = false;
    // The opening line starts with the quote char; folded continuation
    // lines are raw text and start at column 0.
    for (let c = firstLine ? 1 : 0; c < line.length; c += 1) {
      firstLine = false;
      const ch = line[c];
      if (quote === '"' && ch === "\\") {
        value += ch + (line[c + 1] ?? "");
        c += 1;
        continue;
      }
      if (ch === quote) {
        if (quote === "'" && line[c + 1] === "'") {
          value += quote;
          c += 1;
          continue;
        }
        closed = true;
        break;
      }
      value += ch;
    }
    if (closed) {
      return [quote === '"' ? unescapeDouble(value) : value, i + 1];
    }
    // Fold the next, deeper-indented line into this scalar. Inside quotes
    // a `#` line is content (hashtags), so only truly empty rows are
    // skippable here.
    let next = i + 1;
    while (next < rows.length && rows[next].empty) next += 1;
    if (next >= rows.length || rows[next].indent <= keyIndent) {
      throw new Error(`backlogParser: unterminated ${quote} scalar`);
    }
    i = next;
    line = rows[i].content;
    value += " ";
  }
}

/** Literal/folded block scalar (`|`, `|-`, `>`…); content is skipped data. */
function readBlockScalar(rows, i, keyIndent) {
  const collected = [];
  let j = i + 1; // skip the `key: |` row itself
  while (j < rows.length) {
    const row = rows[j];
    if (row.blank) {
      collected.push("");
    } else if (row.indent > keyIndent) {
      collected.push(row.content);
    } else {
      break;
    }
    j += 1;
  }
  while (collected.length && collected[collected.length - 1] === "") {
    collected.pop();
  }
  const indents = collected
    .filter(Boolean)
    .map((line) => line.match(/^[ ]*/)[0].length);
  const minIndent = indents.length ? Math.min(...indents) : 0;
  const body = collected
    .map((line) => (line ? line.slice(minIndent) : ""))
    .join("\n");
  return [body, j];
}

/** Plain scalar with folded continuation lines. Returns [value, nextIndex]. */
function readPlain(rows, i, keyIndent, inline) {
  const parts = [inline];
  let j = i + 1;
  while (j < rows.length) {
    const row = rows[j];
    if (row.blank || row.indent <= keyIndent) break;
    parts.push(row.content);
    j += 1;
  }
  return [parts.join(" "), j];
}

/** Flat flow collection `{ a: 1, b: 2 }` / `[a, b]`. */
function readFlow(inline) {
  const body = inline.slice(1, -1).trim();
  if (body === "") return inline.startsWith("{") ? {} : [];
  const items = [];
  let depth = 0;
  let current = "";
  for (const ch of body) {
    if (ch === "{" || ch === "[") depth += 1;
    if (ch === "}" || ch === "]") depth -= 1;
    if (ch === "," && depth === 0) {
      items.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  items.push(current.trim());
  if (inline.startsWith("{")) {
    const out = {};
    for (const item of items) {
      const pair = item.indexOf(":");
      if (pair < 0) throw new Error("backlogParser: bad flow map entry");
      out[item.slice(0, pair).trim()] = coerceFlowValue(
        item.slice(pair + 1).trim(),
      );
    }
    return out;
  }
  return items.map(coerceFlowValue);
}

function coerceFlowValue(text) {
  return /^["'].*["']$/.test(text) ? text.slice(1, -1) : text;
}

/** Value that starts on the key line at rows[i]; returns [value, nextIndex]. */
function readInlineValue(rows, i, keyIndent, text) {
  const trimmed = text.trim();
  if (EMPTY_SCALARS.has(trimmed)) return [null, i + 1];
  if (BLOCK_STYLES.has(trimmed)) return readBlockScalar(rows, i, keyIndent);
  const first = trimmed[0];
  if (first === '"' || first === "'") {
    return readQuoted(rows, i, keyIndent, trimmed, first);
  }
  if (first === "{" || first === "[") return [readFlow(trimmed), i + 1];
  return readPlain(rows, i, keyIndent, trimmed);
}

/** Value that continues on following lines (key had no inline value). */
function readNestedValue(rows, i, keyIndent) {
  const next = peek(rows, i);
  if (!next) return [null, i];
  if (next.indent > keyIndent) {
    return next.content.startsWith("- ")
      ? readSeq(rows, i, next.indent)
      : readMap(rows, i, next.indent);
  }
  if (next.indent === keyIndent && next.content.startsWith("- ")) {
    return readSeq(rows, i, next.indent);
  }
  return [null, i];
}

/** Block sequence at `seqIndent`. Returns [array, nextIndex]. */
function readSeq(rows, i, seqIndent) {
  const out = [];
  for (;;) {
    const row = peek(rows, i);
    if (!row) break;
    if (row.indent < seqIndent) break;
    if (row.indent > seqIndent || !row.content.startsWith("-")) {
      throw new Error(
        `backlogParser: bad sequence item at indent ${row.indent}`,
      );
    }
    const rest =
      row.content === "-" ? "" : row.content.slice(1).replace(/^[ \t]+/, "");
    if (rest === "") {
      i += 1;
      const next = peek(rows, i);
      if (next && next.indent > seqIndent) {
        const [value, j] = readNestedValue(rows, i, next.indent - 1);
        out.push(value);
        i = j;
      } else {
        out.push(null);
      }
      continue;
    }
    const key = matchKey(rest);
    if (key) {
      // Sequence of maps: the first entry rides on the dash line; the
      // following keys align with the dash-line content column.
      const itemIndent = seqIndent + (row.content.length - rest.length);
      const [map, j] = readMap(rows, i + 1, itemIndent, key);
      out.push(map);
      i = j;
    } else {
      const [value, j] = readInlineValue(rows, i, seqIndent, rest);
      out.push(value);
      i = j;
    }
  }
  return [out, i];
}

/** Block mapping at `mapIndent`. Returns [object, nextIndex]. */
function readMap(rows, i, mapIndent, first) {
  const out = {};
  let pending = first ?? null;
  for (;;) {
    const row = peek(rows, i);
    if (!row) break;
    if (row.indent < mapIndent) break;
    if (pending) {
      // First entry of a sequence-of-maps; its key/value rode on the dash
      // line, so the continuation scan starts from the dash row (i - 1).
      const [value, j] =
        pending.value === undefined || pending.value.trim() === ""
          ? readNestedValue(rows, i, mapIndent)
          : readInlineValue(rows, i - 1, mapIndent, pending.value);
      out[pending.key] = value;
      pending = null;
      i = j;
      continue;
    }
    if (row.indent > mapIndent) {
      throw new Error(`backlogParser: unexpected indent ${row.indent}`);
    }
    if (row.content.startsWith("- ")) break; // sibling sequence item
    const key = matchKey(row.content);
    if (!key) {
      throw new Error(
        `backlogParser: expected a mapping key, got "${row.content}"`,
      );
    }
    i += 1;
    if (key.value === undefined || key.value.trim() === "") {
      const [value, j] = readNestedValue(rows, i, mapIndent);
      out[key.key] = value;
      i = j;
    } else {
      const [value, j] = readInlineValue(rows, i - 1, mapIndent, key.value);
      out[key.key] = value;
      i = j;
    }
  }
  return [out, i];
}

/**
 * Parse a backlog/1 document.
 * @param {string} text - The YAML document
 * @returns {{schema: string|null, ideas: Array}} The parsed document
 */
export function parseBacklog(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("backlogParser: empty document");
  }
  const rows = toRows(text);
  const [doc] = readMap(rows, 0, 0);
  const ideas = doc.ideas;
  if (!Array.isArray(ideas)) {
    throw new Error("backlogParser: missing ideas list");
  }
  return { schema: typeof doc.schema === "string" ? doc.schema : null, ideas };
}
