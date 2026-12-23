/**
 * Detect structured plain-text (JSON/YAML) in a corpus field so it can be
 * shown as preformatted code instead of being mangled by the markdown
 * renderer.
 */

/**
 * Classify a field's text.
 * @param {string} text - Raw field text.
 * @returns {{format: "json"|"yaml", text: string}|null}
 *   `format: "json"` carries the pretty-printed text; `"yaml"` carries the
 *   original; `null` means "not structured" (render as markdown).
 */
export function detectStructured(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  if (/^[{[]/.test(trimmed)) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed !== null && typeof parsed === "object") {
        return { format: "json", text: JSON.stringify(parsed, null, 2) };
      }
    } catch {
      // Not JSON after all; fall through to the YAML heuristic.
    }
  }

  const lines = trimmed.split("\n").filter((line) => line.trim());
  if (lines.length < 2) return null;
  const yamlish = lines.filter((line) =>
    /^(\s*(-\s|[\w.-]+:(\s|$))|\s{2,}\S)/.test(line),
  );
  if (yamlish.length / lines.length >= 0.8) {
    return { format: "yaml", text };
  }
  return null;
}
