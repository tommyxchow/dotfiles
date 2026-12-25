// The colors of code: which language's rules a file or a block goes by, what each word of a line is, and its color in our
// theme. Changes, its Reader and the code in a doc all go by this, and Files has the same colors in Herdr's own editor.

// Longer lines are plain: thousands of colored pieces in a line would cost every frame.
export const TOKEN_CHARS = 500;

// Which syntax a file gets, by extension; null means drawn plain.
const FAMILY = {
  slash: [
    "js",
    "jsx",
    "mjs",
    "cjs",
    "ts",
    "tsx",
    "mts",
    "cts",
    "java",
    "kt",
    "kts",
    "swift",
    "dart",
    "go",
    "rs",
    "c",
    "h",
    "cc",
    "cpp",
    "hpp",
    "cs",
    "scala",
    "php",
    "zig",
    "css",
    "scss",
    "less",
  ],
  hash: [
    "py",
    "rb",
    "sh",
    "bash",
    "zsh",
    "fish",
    "ps1",
    "yaml",
    "yml",
    "toml",
    "r",
    "pl",
    "nix",
    "tf",
    "dockerfile",
    "mk",
    "makefile",
    "ex",
    "exs",
  ],
  json: ["json", "jsonc", "json5"],
  html: ["html", "htm", "xml", "svg", "vue", "svelte"],
  sql: ["sql"],
  lua: ["lua"],
  markdown: ["md", "markdown", "mdx"],
};
export function syntaxFor(path) {
  const base = path.split("/").pop().toLowerCase();
  const ext = base.includes(".") ? base.split(".").pop() : base;
  for (const [family, exts] of Object.entries(FAMILY)) if (exts.includes(ext)) return family;
  return null;
}

const KEYWORDS = new Set(
  (
    "abstract as async await break case catch class const continue default defer delete do else enum export extends " +
    "final finally fn for from func function get go if impl implements import in instanceof interface is let loop match mod module move mut " +
    "new override package private protected pub public readonly return set static struct super switch this throw throws trait try type " +
    "typeof unsafe use var void where while with yield def elif except lambda pass raise not and or del global nonlocal assert then fi " +
    "done esac echo local begin end unless until module require self"
  ).split(" "),
);
// These two have words of their own, and SQL's are the same in capitals.
const OWN_WORDS = {
  sql: new Set(
    (
      "add all alter and as asc begin between by cascade case check collate column commit conflict constraint create cross database default delete " +
      "desc distinct do drop else end except exists explain filter for foreign from full function grant group having if ilike in index inner insert " +
      "intersect into is join key language lateral left like limit materialized natural not nothing of offset on only or order outer over partition " +
      "policy primary procedure recursive references replace restrict returning returns revoke right rollback row rows schema select sequence set " +
      "table temporary then to transaction trigger truncate union unique update using values view when where window with " +
      "bigint bigserial blob boolean bytea char date decimal double int integer interval json jsonb numeric real serial smallint text time " +
      "timestamp timestamptz uuid varchar"
    ).split(" "),
  ),
  lua: new Set(
    "and break do else elseif end for function goto if in local not or repeat return then until while".split(" "),
  ),
};
const CONSTANTS = new Set("true false null nil none undefined True False None NaN Infinity".split(" "));

// One pattern finds each piece where the last one ended, since cutting off the rest of the line for every word took
// longer the longer the line was. Its groups: a comment that ends, one that goes on, a string, a number, a word, and
// what makes the word a call.
const quoted = (quotes) => [...quotes].map((q) => `${q}(?:[^${q}\\\\]|\\\\[^]?)*${q}?`).join("|");
const NEVER = "$^",
  NUMBER = "0x[0-9a-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?";
const pieces = (comment, open, strings, starts, number = NUMBER) =>
  new RegExp(
    `(${comment})|(${open})|(${strings})|(${number})|([A-Za-z_$][\\w$]*)(?=(\\s*\\()?)|[^${starts}\\w$]+|[^]`,
    "y",
  );
const PIECES = {
  slash: pieces("//[^]*|/\\*[^]*?\\*/", "/\\*[^]*", quoted("\"'`"), "/\"'`"),
  hash: pieces("#[^]*", NEVER, quoted("\"'"), "#\"'"),
  json: pieces(NEVER, NEVER, quoted("\"'"), "\"'"),
  // Only a value is a string here, since the words between tags have apostrophes and quotes of their own.
  html: pieces("<!--[^]*?-->", "<!--[^]*", "(?<==)(?:\"[^\"]*\"?|'[^']*'?)", "<\"'", NEVER),
  // A backslash is only a letter in a string, and '' is one quote.
  sql: pieces("--[^]*|/\\*[^]*?\\*/", "/\\*[^]*", "'[^']*'?", "/'\\-"),
  lua: pieces("--\\[\\[[^]*?\\]\\]|--(?!\\[\\[)[^]*", "--\\[\\[[^]*", quoted("\"'"), "\"'\\-"),
};
// What starts a comment that can go on over lines, and what ends it.
const BLOCKS = { slash: ["/*", "*/"], sql: ["/*", "*/"], html: ["<!--", "-->"], lua: ["--[[", "]]"] };

// One line's tokens, carrying "inside a block comment" from the line before.
// Returns { tokens: [{ text, kind }], inBlock } with kind one of plain, keyword,
// string, comment, number, type, function, constant.
export function tokenize(text, family, inBlock = false) {
  if (!family || text.length > TOKEN_CHARS) return { tokens: [{ text, kind: "plain" }], inBlock: false };
  if (family === "markdown") return markdown(text, inBlock);
  const tokens = [],
    pattern = PIECES[family];
  let last = null,
    at = 0;
  if (inBlock) {
    const [, end] = BLOCKS[family],
      close = text.indexOf(end);
    if (close < 0) return { tokens: [{ text, kind: "comment" }], inBlock: true };
    at = close + end.length;
    tokens.push((last = { text: text.slice(0, at), kind: "comment" }));
  }
  while (at < text.length) {
    pattern.lastIndex = at;
    const [part, comment, open, string, number, word, call] = pattern.exec(text);
    const kind =
      comment || open
        ? "comment"
        : string
          ? "string"
          : number
            ? "number"
            : word
              ? family === "html"
                ? text[at - 1] === "&" && text[at + part.length] === ";"
                  ? "constant"
                  : "plain"
                : wordKind(word, call, family, () => inName(text, at, at + part.length, family))
              : "plain";
    if (last?.kind === kind) last.text += part;
    else tokens.push((last = { text: part, kind }));
    if (open) return { tokens, inBlock: true };
    at += part.length;
  }
  return { tokens, inBlock: false };
}
// tokenize's inBlock for a line, read without cutting the line up unless a comment's start might be inside a string.
export function goesOn(text, family, inBlock) {
  if (text.length > TOKEN_CHARS) return false;
  if (family === "markdown") return FENCE.test(text) ? markdown(text, inBlock).inBlock : inBlock;
  if (!BLOCKS[family]) return false;
  const [start, end] = BLOCKS[family],
    open = text.lastIndexOf(start);
  // Whatever opened has closed by the last end, when no start comes after it.
  if (text.indexOf(end, open < 0 ? 0 : open + start.length) >= 0) return false;
  if (open < 0 || (inBlock && !text.includes(end))) return inBlock;
  return tokenize(text, family, inBlock).inBlock;
}

// ---- a file read from its top

// A change shows pieces of a file, where nobody can say whether a lone ` starts a string or ends one. A file read from its top can (the
// reading view in Files), so there a string over many lines keeps its color. What each language starts and ends one with; in Go's no
// backslash keeps it open.
/** @type {[RegExp, { marks: string[], js?: boolean, raw?: boolean }][]} */
const LONG = [
  [/\.(?:[cm]?[jt]sx?)$/i, { marks: ["`"], js: true }],
  [/\.go$/i, { marks: ["`"], raw: true }],
  [/\.(?:pyi?|toml|dart)$/i, { marks: ['"""', "'''"] }],
  [/\.(?:java|kts?|swift|scala|cs)$/i, { marks: ['"""'] }],
];
export const longStrings = (path) => LONG.find(([ext]) => ext.test(path))?.[1] ?? null;

const SHORT = "\"(?:[^\"\\\\]|\\\\.)*\"?|'(?:[^'\\\\]|\\\\.)*'?";
// All that can hold such a mark without it being one. A pattern like /`/ is told from a division by what's before it.
const HIDES = {
  slash: `//.*|/\\*.*?\\*/|/\\*.*|${SHORT}|(?<=(?:^|[=(,:[!&|?{};]|\\breturn)\\s*)/(?![*/])(?:[^/\\\\[]|\\\\.|\\[(?:[^\\]\\\\]|\\\\.)*\\])+/`,
  hash: `#.*|${SHORT}`,
};
const scans = new Map();
function scanOf(family, long) {
  const key = `${family} ${long.marks}`;
  if (!scans.has(key)) scans.set(key, new RegExp(`(${long.marks.join("|")})|${HIDES[family]}`, "g"));
  return scans.get(key);
}
function endOf(text, mark, from, { raw, js }) {
  if (js) return endOfTemplate(text, from);
  for (let at = text.indexOf(mark, from); at >= 0; at = text.indexOf(mark, at + 1)) {
    let slashes = 0;
    while (!raw && text[at - 1 - slashes] === "\\") slashes++;
    if (slashes % 2 === 0) return at + mark.length;
  }
  return -1;
}
// One of JavaScript's can have more of them inside its ${}. Where that goes on past the line, its marks count as they come.
function endOfTemplate(text, from) {
  for (let at = from; at < text.length; at++) {
    if (text[at] === "\\") at++;
    else if (text[at] === "`") return at + 1;
    else if (text[at] === "$" && text[at + 1] === "{") {
      const end = endOfHole(text, at + 2);
      if (end > 0) at = end - 1;
    }
  }
  return -1;
}
function endOfHole(text, from) {
  for (let at = from, deep = 1; at < text.length; at++) {
    const letter = text[at];
    if (letter === "{") deep++;
    else if (letter === "}") {
      if (--deep === 0) return at + 1;
    } else if (letter === "`") {
      const end = endOfTemplate(text, at + 1);
      if (end < 0) return -1;
      at = end - 1;
    } else if (letter === '"' || letter === "'") {
      const end = endOfQuote(text, at);
      if (end > 0) at = end;
    }
  }
  return -1;
}
function endOfQuote(text, from) {
  for (let at = from + 1; at < text.length; at++) {
    if (text[at] === "\\") at++;
    else if (text[at] === text[from]) return at;
  }
  return -1;
}
// A line's pieces as [text, whether it's such a string], and what the next line starts within: false, true for a comment, or the mark
// that ends the string.
function cutLong(text, family, within, long) {
  const out = [];
  let at = 0;
  if (typeof within === "string") {
    const end = endOf(text, within, 0, long);
    if (end < 0) return { out: [[text, true]], within };
    out.push([text.slice(0, end), true]);
    at = end;
  }
  const scan = scanOf(family, long);
  scan.lastIndex = at;
  if (within === true) {
    const close = text.indexOf(BLOCKS[family]?.[1]);
    if (close < 0) return { out: [[text, false]], within };
    scan.lastIndex = close + BLOCKS[family][1].length;
  }
  for (let found; (found = scan.exec(text));) {
    const [part, mark] = found;
    if (!mark) {
      if (part.startsWith("/*") && !(part.length > 3 && part.endsWith("*/")))
        return { out: [...out, [text.slice(at), false]], within: true };
      // A pattern is a string too, or a quote in one would color what's after it.
      if (!/^\/[^/*]/.test(part)) continue;
      if (found.index > at) out.push([text.slice(at, found.index), false]);
      out.push([part, true]);
      at = scan.lastIndex;
      continue;
    }
    const end = endOf(text, mark, found.index + mark.length, long);
    if (found.index > at) out.push([text.slice(at, found.index), false]);
    if (end < 0) return { out: [...out, [text.slice(found.index), true]], within: mark };
    out.push([text.slice(found.index, end), true]);
    scan.lastIndex = at = end;
  }
  if (at < text.length || !out.length) out.push([text.slice(at), false]);
  return { out, within: false };
}
const hasLong = (text, within, long) =>
  long &&
  (typeof within === "string" ||
    (text.length <= TOKEN_CHARS &&
      (long.marks.some((mark) => text.includes(mark)) || (long.js && text.includes("/")))));
// What the line after this one starts within, and this one's colored pieces, each with `long` from `longStrings`.
export const goesOnIn = (text, family, within, long) =>
  hasLong(text, within, long) ? cutLong(text, family, within, long).within : goesOn(text, family, within);
export function tokensIn(text, family, within, long) {
  if (!hasLong(text, within, long)) return tokenize(text, family, within).tokens;
  return cutLong(text, family, within, long).out.flatMap(([part, isLong], i) =>
    isLong ? [{ text: part, kind: "string" }] : tokenize(part, family, i === 0 && within === true).tokens,
  );
}

const FENCE = /^\s*(?:```+|~~~+)/;
const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(?<=\]\()([^)\s]+)|(https?:\/\/[^\s)>\]]+)/g;
// Markdown goes by where a line starts. In a change that starts within a block of code, the fence that ends it would look like one that
// starts, and turn the rest of the page around, so only one that names its language starts a block.
function markdown(text, inBlock) {
  const fence = FENCE.exec(text)?.[0],
    after = fence ? text.slice(fence.length) : "";
  if (inBlock) return { tokens: [{ text, kind: "string" }], inBlock: !(fence && !after.trim()) };
  if (fence) {
    const tokens = [{ text: fence, kind: "string" }];
    if (after) tokens.push({ text: after, kind: "constant" });
    return { tokens, inBlock: Boolean(after.trim()) && !after.includes("`") };
  }
  const whole = /^\s{0,3}#{1,6}\s/.test(text) ? "keyword" : /^\s*>/.test(text) ? "comment" : null;
  if (whole) return { tokens: [{ text, kind: whole }], inBlock: false };
  const tokens = [],
    put = (words, kind) => words && tokens.push({ text: words, kind }),
    mark = /^\s*(?:[-*+]|\d+[.)])(?=\s)/.exec(text)?.[0] ?? "";
  put(mark, "keyword");
  let at = mark.length;
  for (const found of text.matchAll(INLINE)) {
    if (found.index < at) continue;
    put(text.slice(at, found.index), "plain");
    put(found[0], found[1] ? "string" : found[2] ? "keyword" : "function");
    at = found.index + found[0].length;
  }
  put(text.slice(at), "plain");
  return { tokens: tokens.length ? tokens : [{ text, kind: "plain" }], inBlock: false };
}
// Whether a word is a piece of a longer name, as in `wait-for`, `--default`, `/dev/null` and `flex-end`. After a minus only a
// word that starts a value is the language's own, as in `a-this.b`, `--this.left` and `x-new Date()`.
function inName(text, from, to, family) {
  const before = text[from - 1],
    joined =
      (before === "-" && /[\w-]/.test(text[from - 2] ?? "")) ||
      (text[to] === "-" && /[A-Za-z]/.test(text[to + 1] ?? "")) ||
      (family === "hash" && before === "/" && /\w/.test(text[from - 2] ?? ""));
  if (!joined) return false;
  const rest = text.slice(from, to + 2);
  return !(family === "slash" ? /^(?:(?:this|super)[.[]|(?:new|typeof|await) [A-Za-z_$(])/ : /^self\./).test(rest);
}
function wordKind(word, call, family, inName) {
  const own = OWN_WORDS[family],
    low = family === "sql" ? word.toLowerCase() : word;
  if (own) return CONSTANTS.has(low) ? "constant" : own.has(low) ? "keyword" : call ? "function" : "plain";
  if (CONSTANTS.has(word)) return inName() ? "plain" : "constant";
  if (family === "json") return "plain";
  if (KEYWORDS.has(word) && !inName()) return "keyword";
  if (call && !(word === "$" && family === "hash")) return "function"; // In a shell, `$(date)` calls date.
  return /^[A-Z][a-z0-9]/.test(word) ? "type" : "plain";
}
