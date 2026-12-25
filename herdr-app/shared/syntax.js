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
