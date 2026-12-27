// A chart leaves its table intact. Search, old words, comments and copying all refer to the same cells.
import { plain, tableCells } from "./shared/markdown.js";

export function chartNote(line) {
  const match = /^ {0,3}<!--\s*chart:\s*(line|bar|stacked)(?:,\s*unit:\s*([^<>,]+?))?\s*-->\s*$/.exec(line);
  return match && { kind: match[1], unit: match[2]?.trim() ?? "" };
}

const number = /^[+−-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)$/;
const label = (cell) => plain(cell.trim().replace(/\\\|/g, "|"));

export function chartOf(block, note) {
  const lines = block.text.split("\n");
  if (lines.length < 4) return null;
  const [axis, ...headers] = tableCells(lines[0]).map(label),
    rule = tableCells(lines[1]);
  if (
    !headers.length ||
    headers.some((s) => !s) ||
    rule.length !== headers.length + 1 ||
    !rule.every((s) => /^:?-+:?$/.test(s.trim()))
  )
    return null;
  const names = [],
    parts = headers.map((name) => ({ name, values: [], cells: [] }));
  let rows = 0;
  for (let i = 2; i < lines.length; i++) {
    const row = tableCells(lines[i]);
    if (row.length !== rule.length || !row[0].trim()) return null;
    names.push(label(row[0]));
    let filled = false;
    for (const [k, part] of parts.entries()) {
      const cell = row[k + 1].trim();
      // A value too wide to show in full beside its name is better left in the table.
      if (cell.length > 32 || (cell && !number.test(cell))) return null;
      const value = cell ? Number(cell.replaceAll(",", "").replace("−", "-")) : null;
      if (value !== null) {
        if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER || (value === 0 && /[1-9]/.test(cell)))
          return null;
        filled = true;
      }
      part.values.push(value);
      part.cells.push(cell);
    }
    if (filled) rows++;
  }
  return rows >= 2 ? { ...note, axis, names, parts } : null;
}
