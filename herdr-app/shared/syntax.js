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
const CONSTANTS = new Set("true false null nil none undefined True False None NaN Infinity".split(" "));

// One pattern finds each piece where the last one ended, since cutting off the rest of the line for every word took
// longer the longer the line was. Its groups: a comment that ends, one that goes on, a string, a number, a word, and
// what makes the word a call.
const pieces = (comment, open, quotes, rest) => {
  const strings = [...quotes].map((q) => `${q}(?:[^${q}\\\\]|\\\\[^]?)*${q}?`).join("|");
  const number = "0x[0-9a-fA-F_]+|\\d[\\d_]*(?:\\.\\d+)?(?:e[+-]?\\d+)?",
    word = "([A-Za-z_$][\\w$]*)(?=(\\s*\\()?)";
  return new RegExp(`(${comment})|(${open})|(${strings})|(${number})|${word}|[^${rest}${quotes}\\w$]+|[^]`, "y");
};
const NEVER = "$^";
const PIECES = {
  slash: pieces("//[^]*|/\\*[^]*?\\*/", "/\\*[^]*", "\"'`", "/"),
  hash: pieces("#[^]*", NEVER, "\"'", "#"),
  json: pieces(NEVER, NEVER, "\"'", ""),
};

// One line's tokens, carrying "inside a block comment" from the line before.
// Returns { tokens: [{ text, kind }], inBlock } with kind one of plain, keyword,
// string, comment, number, type, function, constant.
export function tokenize(text, family, inBlock = false) {
  if (!family || text.length > TOKEN_CHARS) return { tokens: [{ text, kind: "plain" }], inBlock: false };
  const tokens = [],
    pattern = PIECES[family];
  let last = null,
    at = 0;
  if (inBlock) {
    const close = text.indexOf("*/");
    if (close < 0) return { tokens: [{ text, kind: "comment" }], inBlock: true };
    at = close + 2;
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
              ? wordKind(word, call, family, () => inName(text, at, at + part.length, family))
              : "plain";
    if (last?.kind === kind) last.text += part;
    else tokens.push((last = { text: part, kind }));
    if (open) return { tokens, inBlock: true };
    at += part.length;
  }
  return { tokens, inBlock: false };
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
  if (CONSTANTS.has(word)) return inName() ? "plain" : "constant";
  if (family === "json") return "plain";
  if (KEYWORDS.has(word) && !inName()) return "keyword";
  if (call && !(word === "$" && family === "hash")) return "function"; // In a shell, `$(date)` calls date.
  return /^[A-Z][a-z0-9]/.test(word) ? "type" : "plain";
}
