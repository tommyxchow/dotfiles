// "Read these first" written as a table: its rows as the lines of a list, so focus-list.js reads both the same way. Each line stays in
// its place, since the list is cut out of the description by its lines.

const PATHS = /^(?:files?|paths?|where|read these first)\b/i,
  WHYS = /\b(?:why|reasons?|because|notes?)\b/i;
// The line under a table's head, like "|---|:-:|". It's one only with both marks in it.
const isUnderHead = (line) => /^[\s|:-]+$/.test(line) && line.includes("|") && line.includes("-");
// A path that stands alone in its cell, with no backticks or as a link's words. A stranger wrote it, so nothing here tries a letter twice.
const ALONE = /^\[?([^\s`|[\]()<>*]+)(?:\]\([^\s()]*\))?$/;
const aloneIn = (cell) => {
  const name = ALONE.exec(cell)?.[1];
  return name && /[./]/.test(name) ? name : null;
};
const hasWords = (cell) => /\p{L}/u.test(cell);

// A bar with a backslash before it is one of the cell's own words.
function cellsOf(line) {
  const cells = line.replaceAll("\\|", "\0").split("|");
  if (!cells[0].trim()) cells.shift();
  if (cells.length && !cells.at(-1).trim()) cells.pop();
  return cells.map((cell) => cell.replaceAll("\0", "|").trim());
}

const codeIn = (cell) => {
  const alone = aloneIn(cell);
  return alone ? `\`${alone}\`` : cell;
};

function rowIn(line, { path, why }) {
  const cells = cellsOf(line);
  // One whose other cells are empty names the part the rows under it are in.
  if (cells.filter(Boolean).length === 1 && /^(\*\*|__).+\1$/.test(cells.find(Boolean))) return cells.find(Boolean);
  const at =
      path >= 0
        ? path
        : Math.max(
            0,
            cells.findIndex((cell) => cell.includes("`") || aloneIn(cell)),
          ),
    others = cells.filter((cell, i) => i !== at && hasWords(cell)),
    says = why >= 0 ? cells[why] : others.at(-1);
  return `- ${codeIn(cells[at] ?? "")}: ${says ?? ""}`;
}

// The same lines, with those of each table as a list's.
export function tablesAsLists(lines) {
  const out = [...lines];
  for (let i = 1; i < lines.length; i++) {
    if (!isUnderHead(lines[i]) || !lines[i - 1].includes("|")) continue;
    const head = cellsOf(lines[i - 1]).map((cell) => cell.replace(/^[*_`\s]+/, "")),
      path = head.findIndex((name) => PATHS.test(name)),
      columns = { path, why: head.findIndex((name, at) => at !== path && WHYS.test(name)) };
    // A head that has the list's own title is that title.
    const isTitle = /^read these first\b/i.test(head[path] ?? "");
    out[i - 1] = isTitle ? "**Read these first**" : "";
    out[i] = "";
    for (i++; i < lines.length && lines[i].includes("|"); i++) out[i] = rowIn(lines[i], columns);
  }
  return out;
}
