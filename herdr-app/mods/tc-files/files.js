// Pure helpers for the Files panel, kept apart from main.js so Node can test them
// (files.test.mjs).

export const LIMITS = { matches: 50, searchHits: 2000, searchText: 300 };

const WORD_START = /[\\/._\-\s]/;

// Where each query character lands in `text`, left to right, or null when it doesn't fit.
function subsequence(text, query, from = 0) {
  const hits = [];
  let at = from;
  for (const ch of query) {
    at = text.indexOf(ch, at);
    if (at < 0) return null;
    hits.push(at++);
  }
  return hits;
}

// How well one path fits a quick-open query, with the matched characters for
// highlighting. A query found whole in the file name beats one found whole in a
// folder, which beats letters scattered along the path; within each, an earlier and
// tighter match and a shorter path win.
export function scorePath(path, query) {
  const lower = path.toLowerCase(), q = query.toLowerCase().replace(/\s+/g, "");
  if (!q) return null;
  const nameStart = lower.lastIndexOf("/") + 1, name = lower.slice(nameStart);
  const run = (start) => Array.from(q, (_c, i) => start + i);
  const inName = name.indexOf(q);
  if (inName >= 0) {
    const exact = name === q || name.startsWith(q + ".");
    return { score: 3000 + (exact ? 500 : 0) - inName * 10 - path.length, hits: run(nameStart + inName) };
  }
  const inPath = lower.indexOf(q);
  if (inPath >= 0) return { score: 2000 - inPath - path.length, hits: run(inPath) };
  // Letters that all fit in the file name are marked there, not on the first match in a folder.
  const inNameHits = subsequence(lower, q, nameStart);
  const hits = inNameHits ?? subsequence(lower, q);
  if (!hits) return null;
  let score = 1000 - path.length + (inNameHits ? 200 : 0);
  hits.forEach((at, i) => {
    if (i > 0 && hits[i - 1] === at - 1) score += 15;
    if (at === 0 || WORD_START.test(lower[at - 1])) score += 10;
    if (at >= nameStart) score += 5;
  });
  return { score, hits };
}

// The best quick-open matches for a query, best first.
export function rankFiles(paths, query, limit = LIMITS.matches) {
  const out = [];
  for (const path of paths) {
    const m = scorePath(path, query);
    if (m) out.push({ path, ...m });
  }
  return out.sort((a, b) => b.score - a.score || (a.path < b.path ? -1 : 1)).slice(0, limit);
}

// `git ls-files -o -i --exclude-standard --directory` names ignored folders with a
// trailing slash: anything at or under one of them is ignored, as is a listed file.
export function isIgnored(path, dir, ignored) {
  if (!ignored.size) return false;
  if (ignored.has(dir ? `${path}/` : path)) return true;
  for (let at = path.indexOf("/"); at >= 0; at = path.indexOf("/", at + 1)) {
    if (ignored.has(path.slice(0, at + 1))) return true;
  }
  return false;
}

// `git grep -n -z` output (path NUL line NUL text, one hit a line) as hits grouped by
// file in git's order, capped at `limit` hits; very long lines are cut.
export function parseGrep(stdout, limit = LIMITS.searchHits) {
  const groups = [];
  let count = 0, limited = false, group = null;
  for (const record of stdout.split("\n")) {
    if (!record) continue;
    const first = record.indexOf("\0"), second = record.indexOf("\0", first + 1);
    if (first < 0 || second < 0) continue;
    if (count >= limit) { limited = true; break; }
    const path = record.slice(0, first), line = Number(record.slice(first + 1, second));
    let text = record.slice(second + 1).replace(/\r$/, "");
    if (text.length > LIMITS.searchText) text = text.slice(0, LIMITS.searchText) + "…";
    if (group?.path !== path) groups.push(group = { path, hits: [] });
    group.hits.push({ line, text });
    count++;
  }
  return { groups, count, limited };
}

// Where a search hit's query sits in its line, ignoring case like the search did.
export function matchRanges(text, query) {
  const lower = text.toLowerCase(), q = query.toLowerCase(), out = [];
  if (!q) return out;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, at + q.length)) out.push([at, at + q.length]);
  return out;
}

// A line's start and end as UTF-16 offsets (what EditorState selections take), so a
// file opened from a search hit can select that line. Past the end, the last line.
export function lineRange(text, line) {
  let start = 0;
  for (let n = 1; n < line; n++) {
    const next = text.indexOf("\n", start);
    if (next < 0) break;
    start = next + 1;
  }
  let end = text.indexOf("\n", start);
  if (end < 0) end = text.length;
  if (end > start && text[end - 1] === "\r") end--;
  return { start, end };
}

export const EDITORS = { code: "VS Code", cursor: "Cursor", zed: "Zed" };

// The program and arguments that open a file at a line in an editor, run without a
// shell. On Windows, VS Code and Cursor put .cmd launchers on PATH, so those are
// named with the extension.
export function editorCommand(editor, file, line, windows) {
  const at = line ? `${file}:${line}` : file;
  if (editor === "zed") return { cmd: "zed", args: [at] };
  const cmd = editor === "cursor" ? "cursor" : "code";
  return { cmd: windows ? `${cmd}.cmd` : cmd, args: ["-g", at] };
}
