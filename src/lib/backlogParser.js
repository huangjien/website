const unquote = (value) => {
  const quote = value[0];
  return quote === '"' || quote === "'" ? value.slice(1, -1) : value;
};

/**
 * Minimal parser for `schema: backlog/1`: a top-level `ideas:` list of
 * two-space-indented entries whose keys sit at four spaces, `anchors` is
 * a six-space dash list, an empty-valued key (e.g. `judge:` or `links:`)
 * opens a six-space nested block (`subkey: value` pairs, or `- url` lines
 * under `links:`), and
 * `content: |` holds an indented block scalar. Anything unexpected aborts
 * parsing; parseBacklogSafe turns that into an error envelope.
 */
export function parseBacklog(text) {
  const lines = text.split("\n");
  const schemaLine = lines.find((line) => /^schema: ?/.test(line));
  let i = lines.findIndex((line) => line === "ideas:");
  if (i < 0) throw new Error("no ideas list");
  i++;
  const itemStart = /^ {2}- id:(.*)$/;
  const keyLine = /^ {4}([A-Za-z][\w]*):(.*)$/;
  const anchorLine = /^ {6}- (.+)$/;
  const ideas = [];
  while (i < lines.length) {
    const header = itemStart.exec(lines[i]);
    if (!header) {
      i++;
      continue;
    }
    const item = { id: unquote(header[1].trim()), anchors: [], links: [] };
    let key = "id";
    let nested = null;
    let block = false;
    let quote = "";
    const closeQuote = (value) => {
      if (quote && value.endsWith(quote)) {
        quote = "";
        return value.slice(0, -1);
      }
      return value;
    };
    i++;
    while (i < lines.length && !itemStart.test(lines[i])) {
      const line = lines[i];
      const kv = keyLine.exec(line);
      const anchor = anchorLine.exec(line);
      // Nested subkeys carry dotted stage receipts the video factory
      // stamps into `progress` (e.g. `make-zh.partial: '{…}'`).
      const sub = nested
        ? /^ {6}([\w-]+(?:\.[\w-]+)*): ?(.*)$/.exec(line)
        : null;
      const indent = line.match(/^ */)[0].length;
      if (kv) {
        key = kv[1];
        const raw = kv[2].trim();
        block = ["|", "|-", ">", ">-"].includes(raw);
        nested = null;
        if (key === "anchors" && !raw) item.anchors = [];
        else if (key === "links" && !raw) {
          item.links = [];
          nested = "links";
        } else if (!raw && !block) {
          item[key] = {};
          nested = key;
        } else if (/^["']/.test(raw)) {
          quote = raw[0];
          item[key] = closeQuote(raw.slice(1));
        } else item[key] = block ? "" : raw;
      } else if (/^\s*$/.test(line) && !block) {
        // skip
      } else if (block && (/^\s*$/.test(line) || indent >= 6)) {
        item[key] += (item[key] ? "\n" : "") + line.slice(6);
      } else if (nested && sub) {
        if (nested === "links") {
          item.links.push({ label: sub[1], url: sub[2].trim() });
        } else {
          item[nested][sub[1]] = sub[2].trim();
        }
      } else if (anchor) {
        block = quote = "";
        if (nested === "links") {
          item.links.push({ label: "", url: unquote(anchor[1].trim()) });
        } else {
          item.anchors.push(unquote(anchor[1].trim()));
        }
      } else if (nested && indent >= 6) {
        throw new Error("unexpected nested line " + (i + 1) + ": " + line);
      } else if (!block && indent >= 6) {
        item[key] = closeQuote((item[key] + " " + line.trim()).trim());
      } else {
        throw new Error("unexpected line " + (i + 1) + ": " + line);
      }
      i++;
    }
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
