// Pure helpers for the Files panel, kept apart from main.js so Node can test them
// (files.test.mjs).

export const LIMITS = { matches: 50, searchHits: 2000, searchPerFile: 20, searchText: 300 };

// What a file is, for its icon: the shape says the kind and the color says the group. What runs is teal,
// what gets looked at is magenta, and the rest is gray, with no `color` here, so a long list stays calm.
// Blue is the folders', and amber, green and red are the git letters' beside them. `gray` is how far a
// color is mixed toward it: a picture's icon has twice the ink of <>, so at one strength a folder of
// pictures outweighed the code around it.
const RUNS = { color: "ansi6" },
  LOOKED_AT = { color: "ansi5", gray: 0.5 };
// A file takes the kind with its whole name in `names`, else the one with its longest ending in
// `ends`, so package-lock.json is a lock before it's JSON, and shop.min.css is made before it's CSS.
// Adding a kind is a line here and its icon in this folder (herdr-app/icons.mjs). The shapes stand alone, not inside
// a page or a box, since at 14px what's inside one is a smudge.
export const KINDS = [
  // Made by a tool, so not for editing by hand.
  {
    icon: "lock",
    names: "package-lock.json npm-shrinkwrap.json pnpm-lock.yaml go.sum next-env.d.ts",
    ends: "lock lockb lockfile resolved min.js min.css map snap tsbuildinfo g.dart freezed.dart pb.go",
  },
  // JavaScript, TypeScript and what's written in them.
  { ...RUNS, icon: "code", ends: "js mjs cjs jsx ts mts cts tsx vue svelte astro" },
  // Languages that run as they are.
  {
    ...RUNS,
    icon: "parentheses",
    names: "podfile gemfile rakefile fastfile",
    ends: "py pyi ipynb rb php lua r jl pl ex exs erl clj jq",
  },
  // Languages that build into a program.
  {
    ...RUNS,
    icon: "box",
    ends: "go rs zig swift dart java kt kts gradle groovy scala cs fs vb m mm c h cc cpp cxx hh hpp hs ml metal glsl frag vert comp hlsl wgsl",
  },
  // Run from a terminal.
  {
    ...RUNS,
    icon: "terminal",
    names: "makefile justfile gradlew pre-commit pre-push pre-rebase commit-msg post-checkout post-merge",
    ends: "sh bash zsh fish ps1 psm1 bat cmd mk",
  },
  { ...LOOKED_AT, icon: "globe", ends: "html htm" },
  { ...LOOKED_AT, icon: "palette", ends: "css scss sass less styl" },
  { ...LOOKED_AT, icon: "image", ends: "png jpg jpeg gif webp avif svg ico icns bmp tif tiff heic psd" },
  {
    icon: "file-text",
    names: "readme license licence copying notice notices authors changelog",
    ends: "md mdx markdown txt rst adoc pdf doc docx rtf",
  },
  { icon: "braces", ends: "json jsonc json5 jsonl ndjson arb proto graphql gql" },
  { icon: "database", ends: "sql db sqlite sqlite3 csv tsv parquet prisma" },
  {
    icon: "settings",
    names:
      "dockerfile codeowners config ignore dockerfile.dev requirements.txt requirements-dev.txt cmakelists.txt go.mod go.work pipfile",
    ends: "yaml yml toml ini cfg conf config env properties tf tfvars hcl xml plist xib storyboard xcconfig entitlements",
  },
];
const byName = new Map(),
  byEnd = new Map();
for (const kind of KINDS) {
  for (const name of kind.names?.split(" ") ?? []) byName.set(name, kind);
  for (const end of kind.ends.split(" ")) byEnd.set(end, kind);
}
const SETTINGS = KINDS.find((kind) => kind.icon === "settings"),
  OTHER = { icon: "file" };

// Whether a name ends the way only a file's does, like cart.test.js. One that starts with a dot, or is a word alone, can
// be a folder's too.
export const namesFile = (name) => byEnd.has(/[^.]\.([^.]+)$/.exec(name)?.[1].toLowerCase());

export function kindOf(name) {
  const lower = name.toLowerCase(),
    named = byName.get(lower);
  if (named) return named;
  for (let dot = lower.indexOf("."); dot >= 0; dot = lower.indexOf(".", dot + 1)) {
    const kind = byEnd.get(lower.slice(dot + 1));
    if (kind) return kind;
  }
  // .gitignore, .npmrc, .env.local: a name that starts with a dot is a tool's settings.
  return lower.startsWith(".") ? SETTINGS : OTHER;
}

// What can come right before a word: a separator, or whitespace of any script.
const SEPARATORS = "\\/._-";
const wordStart = (ch) => SEPARATORS.includes(ch) || ((ch <= " " || ch > "\x7f") && /\s/.test(ch));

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

const normalize = (query) => query.toLowerCase().replace(/\s+/g, "");
const run = (start, length) => Array.from({ length }, (_v, i) => start + i);

// A path that fits, but not well enough to be kept.
const LOW = { score: -Infinity };

// How a lowercased path fits a normalized query: its score, and either the matched
// characters or where a whole-query run starts (made into hits only for the winners).
// `least` is the score it takes to be worth working out, and
// `length` is the path's own length, which lowercasing can change (İ becomes two).
function match(lower, q, length, least) {
  const nameStart = lower.lastIndexOf("/") + 1;
  const inName = lower.indexOf(q, nameStart);
  if (inName >= 0) {
    const at = inName - nameStart,
      end = inName + q.length;
    const exact = at === 0 && (end === lower.length || lower[end] === ".");
    return { score: 3000 + (exact ? 500 : 0) - at * 10 - length, start: inName };
  }
  const inPath = lower.indexOf(q);
  if (inPath >= 0) return { score: 2000 - inPath - length, start: inPath };
  // Most paths miss: one scan of the whole path rules them out. Letters that all fit in
  // the file name are marked there, not on the first match in a folder.
  const anywhere = subsequence(lower, q);
  if (!anywhere) return null;
  // The most it could score, where the ones kept all do better.
  if (1200 - length + 30 * q.length < least) return LOW;
  const inNameHits = anywhere[0] >= nameStart ? anywhere : subsequence(lower, q, nameStart);
  const hits = inNameHits ?? anywhere;
  let score = 1000 - length + (inNameHits ? 200 : 0);
  for (let i = 0; i < hits.length; i++) {
    const at = hits[i];
    if (i > 0 && hits[i - 1] === at - 1) score += 15;
    if (at === 0 || wordStart(lower[at - 1])) score += 10;
    if (at >= nameStart) score += 5;
  }
  return { score, hits };
}

// Lowercased copies of a file list, made once per list rather than on every keystroke.
const lowered = new WeakMap();
function lowerPaths(paths) {
  let lower = lowered.get(paths);
  if (!lower) lowered.set(paths, (lower = paths.map((p) => p.toLowerCase())));
  return lower;
}

// The paths the last query fitted, by list. A longer query that starts with it can only fit some of those, so typing on
// looks at those alone.
const fitted = new WeakMap();

const ahead = (a, b) => a.score > b.score || (a.score === b.score && a.path < b.path);

// The best quick-open matches for a query, best first, with the matched characters for
// highlighting. A query found whole in the file name beats one found whole in a folder,
// which beats letters scattered along the path; within each, an earlier and tighter
// match and a shorter path win. Only the best `limit` are kept while scanning, since a
// one-letter query can match nearly every file.
export function rankFiles(paths, query, limit = LIMITS.matches) {
  const q = normalize(query);
  if (!q || limit < 1) return [];
  const lower = lowerPaths(paths),
    last = fitted.get(paths),
    among = last && q.startsWith(last.q) ? last.fits : null,
    count = among ? among.length : paths.length,
    fits = [],
    best = [];
  for (let k = 0; k < count; k++) {
    const i = among ? among[k] : k,
      m = match(lower[i], q, paths[i].length, best.length === limit ? best[limit - 1].score : -Infinity);
    if (!m) continue;
    fits.push(i);
    if (m === LOW) continue;
    m.path = paths[i];
    if (best.length === limit && !ahead(m, best[limit - 1])) continue;
    let lo = 0,
      hi = best.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ahead(best[mid], m)) lo = mid + 1;
      else hi = mid;
    }
    best.splice(lo, 0, m);
    if (best.length > limit) best.pop();
  }
  fitted.set(paths, { q, fits });
  return best.map((m) => ({ path: m.path, score: m.score, hits: m.hits ?? run(m.start, q.length) }));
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
// file in git's order, capped at `limit` hits; a very long line is cut to the part around its first match.
export function parseGrep(stdout, limit = LIMITS.searchHits, query = "") {
  const groups = [];
  let count = 0,
    limited = false,
    group = null;
  for (const record of stdout.split("\n")) {
    if (!record) continue;
    const first = record.indexOf("\0"),
      second = record.indexOf("\0", first + 1);
    if (first < 0 || second < 0) continue;
    if (count >= limit) {
      limited = true;
      break;
    }
    const path = record.slice(0, first),
      line = Number(record.slice(first + 1, second));
    let text = record.slice(second + 1).replace(/\r$/, "");
    if (text.length > LIMITS.searchText) {
      const from = Math.max(0, text.toLowerCase().indexOf(query.toLowerCase()) - LIMITS.searchText / 2);
      text =
        (from ? "…" : "") +
        text.slice(from, from + LIMITS.searchText) +
        (from + LIMITS.searchText < text.length ? "…" : "");
    }
    if (group?.path !== path) groups.push((group = { path, hits: [] }));
    group.hits.push({ line, text });
    count++;
  }
  return { groups, count, limited };
}

// Which files a search reads lines from, from `git grep --count -z` (path NUL count, one
// file a line): files in git's order until their hits, at most `perFile` each, reach
// `limit`. They come in batches whose paths fit in `maxChars`, counting quotes and a
// space for each, so every command line stays under Windows' 32,767-character limit.
// `capped` lists the files read that have more hits than `perFile`, so their rows can say so.
export function grepPlan(stdout, limit = LIMITS.searchHits, maxChars = 24000, perFile = LIMITS.searchPerFile) {
  const batches = [],
    capped = [];
  let hits = 0,
    batch = null,
    chars = 0;
  for (const record of stdout.split("\n")) {
    const nul = record.indexOf("\0");
    if (nul < 0) continue;
    const path = record.slice(0, nul),
      all = Number(record.slice(nul + 1)) || 0,
      count = Math.min(all, perFile);
    if (hits >= limit) return { batches, limited: true, capped };
    if (all > perFile) capped.push(path);
    hits += count;
    if (!batch || chars + path.length + 3 > maxChars) {
      batches.push((batch = []));
      chars = 0;
    }
    batch.push(path);
    chars += path.length + 3;
  }
  return { batches, limited: hits > limit, capped };
}

// Where a search hit's query sits in its line, ignoring case like the search did.
// With `whole` only where it's a word by itself, in its own capitals.
export function matchRanges(text, query, whole = false) {
  if (whole && query)
    return [...text.matchAll(new RegExp(`(?<![\\w$])${query.replaceAll("$", "\\$")}(?![\\w$])`, "g"))].map(
      ({ index }) => [index, index + query.length],
    );
  const lower = text.toLowerCase(),
    q = query.toLowerCase(),
    out = [];
  if (!q) return out;
  for (let at = lower.indexOf(q); at >= 0; at = lower.indexOf(q, at + q.length)) out.push([at, at + q.length]);
  return out;
}

// The code font's columns a text takes, a wide glyph like 漢 or an emoji counting two.
const isWide = /[\u1100-\u115f\u2e80-\ud7a3\uf900-\uffef]|\p{Extended_Pictographic}/u;
const columnsOf = (text) =>
  Array.from(text).reduce((sum, glyph) => sum + (glyph.length === 2 || isWide.test(glyph) ? 2 : 1), 0);

// A line shifts to its match once fewer columns than this would show after it.
const AFTER_HIT = 6;
// A search hit's line cut to `columns`, with a "…" at each end that lost text, so the first match
// is on screen whole, with what's around it on both sides, since that is what tells one hit from the
// next, and the row never ends mid-letter. A line that fits stays as it is.
export function hitText(text, query, columns, whole = false) {
  if (!(columns > 2) || columnsOf(text) <= columns) return text;
  const [from, to] = matchRanges(text, query, whole)[0] ?? [0, 0];
  // The room besides the match, its half and what the line has after it.
  const spare = columns - 2 - columnsOf(text.slice(from, to)),
    after = Math.min(Math.floor(spare / 2), columnsOf(text.slice(to)));
  let start = 0;
  if (columnsOf(text.slice(0, to)) + Math.min(AFTER_HIT, after) >= columns) {
    // Up to 16 columns before the match, and at least half of the room after it, or all the line has.
    let room = Math.min(16, spare - after);
    start = from;
    for (const glyph of Array.from(text.slice(0, from)).reverse()) {
      room -= columnsOf(glyph);
      if (room < 0) break;
      start -= glyph.length;
    }
  }
  const shown = (start ? "…" : "") + text.slice(start);
  if (columnsOf(shown) <= columns) return shown;
  let end = 0,
    used = 0;
  for (const glyph of shown) {
    used += columnsOf(glyph);
    if (used > columns - 1) break;
    end += glyph.length;
  }
  return shown.slice(0, end) + "…";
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

// The program and arguments that open a file at a line in VS Code, run without a
// shell. On Windows, VS Code puts a .cmd launcher on PATH, so it's named with the
// extension. A file in a Linux inside Windows opens there through VS Code's own part for that, by its address (`wslAddress`).
export const wslAddress = (distro, file, line) =>
  `vscode://vscode-remote/wsl+${encodeURIComponent(distro)}${file.split("/").map(encodeURIComponent).join("/")}${line ? `:${line}` : ""}`;
export function editorCommand(file, line, windows) {
  const at = line ? `${file}:${line}` : file;
  return { cmd: windows ? "code.cmd" : "code", args: ["-g", at] };
}

// Where line `line` of `before` is in `after`: the same number above the first change and as far from the end below the
// last one. Between two changes it goes by the nearest line that is in each just once, so two edits don't lose the place.
export function lineNow(before, after, line) {
  const [old, now] = [before, after].map((text) => text.split("\n")),
    least = Math.min(old.length, now.length);
  let top = 0,
    foot = 0;
  while (top < least && old[top] === now[top]) top++;
  while (foot < least - top && old.at(-1 - foot) === now.at(-1 - foot)) foot++;
  if (line <= top) return line;
  if (line > old.length - foot) return line + now.length - old.length;
  const once = (lines) => {
    const at = new Map();
    lines.forEach((text, i) => at.set(text, at.has(text) ? -1 : i));
    return at;
  };
  const was = once(old),
    is = once(now),
    inside = (n) => Math.max(1, Math.min(n, now.length));
  for (let away = 0; away < old.length; away++) {
    for (const i of [line - 1 - away, line - 1 + away]) {
      if (was.get(old[i]) === i && is.get(old[i]) >= 0) return inside(is.get(old[i]) + line - i);
    }
  }
  return inside(line);
}
