// A chart leaves its table intact. Search, old words, comments and copying all refer to the same cells.
import { plain, tableCells } from "./shared/markdown.js";
import { markedBar } from "./shared/chart-math.js";

export function chartNote(line) {
  const match = /^ {0,3}<!--\s*chart:\s*(line|bar|stacked)\s*([^<>]*)-->\s*$/.exec(line);
  if (!match) return null;
  const [, kind, options] = match;
  const note = { kind, unit: "" };
  const [extra, ...fields] = options.split(",");
  if (extra.trim()) return null;
  for (const field of fields) {
    const option = /^(unit|event|limit|mark):\s*(.+)$/.exec(field.trim());
    if (!option || note[option[1]]) return null;
    if (option[1] !== "unit" && kind !== (option[1] === "mark" ? "bar" : "line")) return null;
    note[option[1]] = option[2];
  }
  return note;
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
  if (note.limit) {
    const limits = parts.filter(({ name }) => name === note.limit);
    if (limits.length !== 1) return null;
    limits[0].limit = true;
  }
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
      if (part.limit && (value === null || (part.values.length && value !== part.values[0]))) return null;
      if (value !== null) {
        if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER || (value === 0 && /[1-9]/.test(cell)))
          return null;
        if (!part.limit) filled = true;
      }
      part.values.push(value);
      part.cells.push(cell);
    }
    if (filled) rows++;
  }
  if (rows < 2) return null;
  const chart = { kind: note.kind, unit: note.unit, axis, names, parts };
  if (note.mark) {
    const marked = { ...chart, mark: note.mark };
    return markedBar(marked) < 0 ? null : marked;
  }
  if (note.event) {
    // An event belongs to a row, even if nothing was measured there.
    const [row, ...rest] = note.event.split("=");
    const words = rest.join("=").trim();
    const at = names.indexOf(row.trim());
    if (!words || at < 0 || names.lastIndexOf(row.trim()) !== at) return null;
    chart.event = { at, words };
  }
  return chart;
}
