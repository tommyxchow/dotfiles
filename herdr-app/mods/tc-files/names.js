// Where a name in code is defined, and where it's used, from the words alone: no server knows the language here. A line's shape says whether it
// defines a name, and how far in it stands says who can see that, which holds for any code that's been formatted. What it can't tell it says
// nothing about, since a wrong place is worse than none.
//
// `code` is a CodeLines (code-lines.js) whose lines have been read. Lines and letters count from 0. Finding the other files is name-peek.js's.

import { LONG } from "./code-lines.js";
import { tokenize, tokensIn, syntaxFor } from "./shared/syntax.js";

const any = (words) => `(?:${words.split(" ").join("|")})`;
const TYPES = any(
  "class interface enum struct trait mixin extension typedef record object protocol typealias union namespace",
);
// What a language starts a definition with, where W is the name. `strong` is for names seen in all of their block, `member` for what belongs to
// a class, and `first` says a line's first words can be a type, as in `int count = 0`. `words` can't be names.
const LANGS = [
  {
    exts: "js jsx mjs cjs ts tsx mts cts vue svelte astro",
    js: true,
    strong: String.raw`\b(?:(?:async\s+)?function\s*\*?|class|interface|enum|namespace|type|const|let|var)\s+W(?![\w$])(?!\s+from\b)|\bfunction\s*\*\s*W(?![\w$])`,
    words: any(
      "async await break case catch class const continue debugger default delete do else export extends false finally for function if import in " +
        "instanceof new null return super switch this throw true try typeof undefined var void while with yield let static",
    ),
  },
  {
    exts: "py pyi",
    strong: String.raw`^\s*(?:async\s+)?(?:def|class)\s+W\b|^\s*W\s*(?::[^=]+)?=(?!=)|\bfor\s+(?:\w+\s*,\s*)*W\b|\bas\s+W\b`,
    member: String.raw`^\s*self\.W\s*(?::[^=]+)?=(?!=)`,
    header: ":",
  },
  {
    exts: "go",
    strong: String.raw`^\s*(?:type|var|const)\s+W\b|^func\s+(?:\([^)]*\)\s*)?W\b|^[^"=]*\bW\b[^"=]*:=`,
    member: String.raw`^\s+W\s+[\w*\[]`,
  },
  {
    exts: "rs",
    strong: String.raw`\b(?:fn|struct|enum|trait|type|mod|union|macro_rules!)\s+W\b|\b(?:let|const|static)\s+(?:mut\s+)?W\b`,
    member: String.raw`^\s*(?:pub(?:\([^)]*\))?\s+)?W\s*:(?!:)`,
  },
  {
    exts: "dart java kt kts swift cs c h cc cpp hpp scala php zig",
    strong: String.raw`\b${TYPES}\s+W\b|\b(?:fun|func|fn|function|def|val|var|let|const|final)\s+(?:[\w<>?,.\[\]]+\s+)?W(?![\w$])`,
    first: true,
  },
  { exts: "sh bash zsh", strong: String.raw`^\s*(?:function\s+)?W\s*\(\)|(?:^|[;\s])W\+?=|\bfor\s+W\b`, shell: true },
  { exts: "rb", strong: String.raw`^\s*(?:def\s+(?:self\.)?|class\s+|module\s+)W\b|^\s*W\s*=(?!=)` },
].map((lang) => ({ ...lang, exts: lang.exts.split(" "), words: lang.words && new RegExp(`^${lang.words}$`) }));

export const langOf = (path) => LANGS.find(({ exts }) => exts.includes(path.toLowerCase().split(".").pop())) ?? null;
// Which files can use what's defined in one like this.
export const globsOf = (lang) => lang.exts.map((ext) => `*.${ext}`);

// ---- reading a line

const WORDY = /[\p{L}\p{N}_$]/u;
const escaped = (word) => word.replace(/[$\\^*+?.()|{}[\]]/g, "\\$&");
const shapes = new Map();
function shaped(shape, word) {
  const key = `${word} ${shape}`;
  if (!shapes.has(key)) {
    if (shapes.size > 200) shapes.clear();
    shapes.set(
      key,
      new RegExp(
        shape.replaceAll("W", () => escaped(word)),
        "d",
      ),
    );
  }
  return shapes.get(key);
}
// Each place a name stands is looked at along its whole line, so there's nothing in a line that's too long for that.
const rawOf = (code, i) => {
  const raw = code.raw(i);
  return raw.length > LONG ? "" : raw;
};
// Where a line has the word on its own, whatever it is there.
function placesOf(text, word) {
  const out = [];
  for (let at = text.indexOf(word); at >= 0; at = text.indexOf(word, at + word.length))
    if (!WORDY.test(text[at - 1] ?? " ") && !WORDY.test(text[at + word.length] ?? " ")) out.push(at);
  return out;
}
const indentIn = (code, i) => {
  const raw = rawOf(code, i),
    space = /^[ \t]*/.exec(raw)[0];
  if (space.length === raw.length) return null; // An empty line is in as far as you like.
  return space.includes("\t") ? space.replaceAll("\t", " ".repeat(code.tab)).length : space.length;
};
// The colored piece a letter is in. A string with a hole in it, as in `${name}`, has code there.
function pieceAt(tokens, at) {
  let from = 0;
  for (const { text, kind } of tokens) {
    if (at < from + text.length) return { kind, text, from };
    from += text.length;
  }
  return { kind: "plain", text: "", from };
}
function isCode(tokens, at) {
  const { kind, text, from } = pieceAt(tokens, at);
  if (kind === "comment") return false;
  if (kind !== "string") return true;
  const hole = text.lastIndexOf("${", at - from);
  return hole >= 0 && !text.slice(hole, at - from).includes("}");
}
const tokensOf = (code, i) => tokensIn(rawOf(code, i), code.family, code.states[i], code.long);
const inCode = (code, i, word) => {
  const places = placesOf(rawOf(code, i), word);
  if (!places.length) return places;
  const tokens = tokensOf(code, i);
  return places.filter((at) => isCode(tokens, at));
};

const AFTER_DOT = /(?:^|[^.])(?:\.|->|::)\s*#?$/;
const isMember = (text, at) => AFTER_DOT.test(text.slice(0, at));
// `name:` in an object or a type, which names a part of that and not something of its own.
const isKey = (text, at, word) =>
  /^\s*\??:(?!:)/.test(text.slice(at + word.length)) && /(?:^\s*|[{,(;]\s*)(?:readonly\s+)?$/.test(text.slice(0, at));

// The other end of the bracket at `at`, or -1 when it's not on this line.
const PAIRS = { "(": ")", "[": "]", "{": "}" };
function endOf(text, at) {
  const [open, close] = [text[at], PAIRS[text[at]]];
  for (let i = at, deep = 0; i < text.length; i++) {
    if (text[i] === open) deep++;
    else if (text[i] === close && --deep === 0) return i;
  }
  return -1;
}
function openBefore(text, at) {
  for (let i = at - 1, deep = 0; i >= 0; i--) {
    if (text[i] === ")") deep++;
    else if (text[i] === "(" && deep-- === 0) return i;
  }
  return -1;
}

// ---- the name under the pointer

// { word, line, from, to, isMember, of }: `of` is what stands before its dot. Or { spec, line, from, to } for the file an import names. Null
// for anything else.
export function nameAt(code, place) {
  const lang = langOf(code.path),
    found = lang && code.wordAt(place);
  if (!found) return null;
  const raw = rawOf(code, place.line),
    { line } = place;
  if (!raw) return null;
  let { from, to, word } = found;
  const { kind } = pieceAt(tokensOf(code, line), from);
  if (kind === "string" && lang.js) {
    for (const one of raw.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)(["'])([^"']+)\1/g)) {
      const start = one.index + one[0].length - 1 - one[2].length;
      if (from >= start && to <= start + one[2].length)
        return { spec: one[2], line, from: start, to: start + one[2].length };
    }
  }
  if (!isCode(tokensOf(code, line), from)) return null;
  if (lang.shell && word.startsWith("$")) ((word = word.slice(1)), from++);
  const member = isMember(raw, from);
  if (!word || /^\d/.test(word) || kind === "number" || (!member && isWord(lang, word, kind))) return null;
  const of = member ? ofIn(raw.slice(0, from)) : null;
  return { word, line, from, to, isMember: member, of: of ?? null };
}
const isWord = (lang, word, kind) => (lang.words ? lang.words.test(word) : kind === "keyword" || kind === "constant");

// ---- what a line defines

// How surely a line defines `word` as part of a class or an object: 3 for a method, 2 for a field with a value, 1 for a key. `goesOn` is for a
// method whose head ends on a later line. Null when it doesn't.
const MODIFIERS = String.raw`^\s*(?:(?:export|default|static|async|get|set|public|private|protected|readonly|override|abstract|declare)\s+)*\*?\s*#?W(?![\w$])`;
export function partIn(text, word, lang) {
  if (!lang.js) {
    const found =
      (lang.member && shaped(lang.member, word).exec(text)) ||
      shaped(lang.strong, word).exec(text) ||
      (lang.first ? typed(text, word) : null);
    return found ? { at: found.at ?? wordIn(found, word), sure: found.sure ?? 3 } : null;
  }
  const own = shaped(String.raw`^\s*this\.#?W\s*=(?!=|>)`, word).exec(text);
  if (own) return { at: wordIn(own, word), sure: 1 };
  const found = shaped(MODIFIERS, word).exec(text);
  if (!found || lang.words.test(word)) return null;
  const at = wordIn(found, word),
    rest = text
      .slice(at + word.length)
      .replace(/^\s*<[^()]*>(?=\()/, "")
      .trimStart();
  if (rest[0] === "(") {
    const end = endOf(rest, 0);
    if (end < 0) return { at, sure: 3, goesOn: true };
    const after = rest.slice(end + 1);
    return /^\s*(?::[^;=]*)?\{/.test(after)
      ? { at, sure: 3 }
      : /^\s*:[^;=]*;?\s*$/.test(after)
        ? { at, sure: 1 }
        : null;
  }
  if (/^\??:(?!:)/.test(rest))
    return { at, sure: /^\??:\s*(?:async\s*)?(?:function\b|\([^)]*\)\s*=>|[\w$]+\s*=>)/.test(rest) ? 3 : 1 };
  return /^(?::[^=]+)?=(?!=|>)/.test(rest) ? { at, sure: 2 } : null;
}
const wordIn = (found, word) => {
  const at = found[0].lastIndexOf(word);
  return found.index + at;
};
// `Type name(` or `Type name =`, for languages that say the type first.
const NOT_TYPES =
  /^\s*(?:return|new|await|throw|else|yield|in|is|as|case|goto|import|using|package|delete|if|while|for|switch|assert|print|echo)\b/;
function typed(text, word) {
  if (NOT_TYPES.test(text)) return null;
  const found = shaped(String.raw`^\s*(?:@\w+\s+)*(?:[\w<>\[\]?,.*&:]+\s+)+[*&]*W\s*(?:[=;({]|$)`, word).exec(text);
  if (!found) return null;
  const isCall = /\(\s*$/.test(found[0]),
    end = isCall ? endOf(text, found.index + found[0].length - 1) : -1;
  if (!isCall) return { at: wordIn(found, word), sure: 2 };
  return { at: wordIn(found, word), sure: end < 0 || /[{>]\s*$|^\s*async/.test(text.slice(end + 1)) ? 3 : 2 };
}

const LOOP = /^\s*(?:\}\s*else\s+)?(?:for|while|if|switch|with)\b/,
  DECLARES = /^\s*(?:export\s+)?(?:const|let|var)\b/,
  NOT_HEADS = /(?:^|[^\w$])(?:if|while|switch|for|with|return|await|typeof|and|or|not|elif)\s*$/;
const headerEnd = (lang) =>
  lang.header ? /^\s*(?:->[^:]*)?:/ : lang.js ? /^\s*(?::[^={]+)?\s*(?:=>|\{)/ : /^[^(){};="]*(?:=>|\{)/;

// What a line makes of a name others can see by itself: { at, how } with `how` as "own" for the block it stands in, "in" for the block it starts,
// or "import". It can be several, as in `const t = all.find((t) => t.on)`. `out` is how far in that block's own lines are, where the line goes on from another.
function* bindsAt(code, i, word, lang, upTo = Infinity) {
  const raw = rawOf(code, i),
    places = inCode(code, i, word).filter((at) => at <= upTo && !isMember(raw, at));
  if (!places.length) return;
  const indent = indentIn(code, i),
    isIn = (from, to) => places.find((at) => at >= from && at < to && !isKey(raw, at, word));
  if (lang.js) {
    const imports = importIn(code, i, word, places);
    if (imports) yield { ...imports, out: 0 };
  }
  // The last one before the pointer is the one it can see.
  for (const at of [...places].reverse()) {
    const open = openBefore(raw, at),
      after = raw.slice(at + word.length);
    if (lang.js && /^\s*=>/.test(after)) yield { at, how: "in", out: indent };
    if (open >= 0 && !/^\s*[.([]/.test(after) && !isKey(raw, at, word)) {
      const end = endOf(raw, open);
      if (end > 0 && !NOT_HEADS.test(raw.slice(0, open)) && headerEnd(lang).test(raw.slice(end + 1)))
        yield { at, how: "in", out: indent };
    }
    // `(name: Type) =>` looks like a key.
    if (open >= 0 && isKey(raw, at, word) && !raw.slice(open, at).includes("{")) {
      const end = endOf(raw, open);
      if (end > 0 && headerEnd(lang).test(raw.slice(end + 1))) yield { at, how: "in", out: indent };
    }
  }
  const strong = shaped(lang.strong, word).exec(raw);
  if (strong && places.includes(wordIn(strong, word)))
    yield { at: wordIn(strong, word), how: LOOP.test(raw) ? "in" : "own", out: indent };
  if (!lang.js) {
    const part = partIn(raw, word, lang);
    if (part && places.includes(part.at)) yield { at: part.at, how: "own", out: indent };
    const param = paramOf(code, i, word, places, lang);
    if (param) yield param;
    return;
  }
  // Several in one line, or some taken out of an object.
  const says = /\b(?:const|let|var)\s+/.exec(raw);
  if (says) {
    const from = says.index + says[0].length;
    let at = null;
    if (raw[from] === "{" || raw[from] === "[") {
      const end = endOf(raw, from);
      if (end > 0) at = isIn(from, end);
    }
    at ??= places.find(
      (one) =>
        one > from &&
        /,\s*$/.test(raw.slice(0, one)) &&
        /^\s*(?:=(?!=|>)|[,;]|$)/.test(raw.slice(one + word.length)) &&
        openBefore(raw, one) < 0 &&
        !/[{[][^}\]]*$/.test(raw.slice(from, one)),
    );
    if (at !== undefined && at !== null) yield { at, how: LOOP.test(raw) ? "in" : "own", out: indent };
  }
  const head = headOf(code, i);
  if (head < 0) return;
  const said = rawOf(code, head),
    out = indentIn(code, head);
  if (DECLARES.test(said)) {
    // The names of an object, one a line, or the next of a list of names.
    if (/(?:const|let|var)\s*[{[]\s*$/.test(said)) {
      const at = isIn(0, raw.length);
      if (at !== undefined) yield { at, how: "own", out };
      return;
    }
    const lead = raw.length - raw.trimStart().length;
    if (/^\s*[{[]/.test(raw)) {
      const end = endOf(raw, lead),
        at = end > 0 && /^\s*=(?!=|>)/.test(raw.slice(end + 1)) ? isIn(lead, end) : undefined;
      if (at !== undefined) yield { at, how: "own", out };
      return;
    }
    if (
      places[0] === lead &&
      !/[({[]\s*$|=>\s*$/.test(said) &&
      /^\s*(?::[^=]+)?(?:=(?!=|>)|[,;]\s*$)/.test(raw.slice(lead + word.length))
    )
      yield { at: lead, how: "own", out };
  }
  const param = paramOf(code, i, word, places, lang, head);
  if (param) yield param;
}
// A name on a line of its own in a function's head, which goes on over several.
function paramOf(code, i, word, places, lang, head = headOf(code, i)) {
  if (head < 0 || !/[({]\s*$/.test(rawOf(code, head)) || !rawOf(code, head).includes("(")) return null;
  if (NOT_HEADS.test(rawOf(code, head).replace(/\(\s*\{?\s*$/, ""))) return null;
  const raw = rawOf(code, i),
    out = indentIn(code, head),
    at = places.find(
      (one) =>
        /(?:^\s*|[{,(\w>\]?*&]\s*|\.\.\.)$/.test(raw.slice(0, one)) &&
        /^\s*(?:[,=:?)}]|$)/.test(raw.slice(one + word.length)),
    );
  if (at === undefined) return null;
  for (let k = i + 1; k < Math.min(code.count, i + 60); k++) {
    const deep = indentIn(code, k);
    if (deep === null || deep > out) continue;
    const close = /^\s*[}\]]*\)/.exec(rawOf(code, k));
    return deep === out && close && headerEnd(lang).test(rawOf(code, k).slice(close[0].length))
      ? { at, how: "in", out }
      : null;
  }
  return null;
}
// The line above that this one goes on from.
function headOf(code, i) {
  const deep = indentIn(code, i);
  for (let k = i - 1; k >= Math.max(0, i - 200); k--) {
    const at = indentIn(code, k);
    if (at !== null && at < deep) return k;
  }
  return -1;
}

// `import { name as word } from "./there.js"`, on one line or many, `export { word } from`, or the same of `await import(…)` and `require(…)`.
function importIn(code, i, word, places) {
  let first = i;
  const raw = rawOf(code, i),
    starts = (line) =>
      /^\s*(?:import\b(?!\s*\()|export\s*(?:type\s*)?[{*])/.test(line) || /^\s*(?:const|let|var)\s*[{\w]/.test(line);
  if (!starts(raw)) {
    first = headOf(code, i);
    if (first < 0 || !starts(rawOf(code, first)) || !/\{\s*$/.test(rawOf(code, first))) return null;
  }
  let whole = "";
  for (let k = first; k < Math.min(code.count, first + 80); k++) {
    whole += `${rawOf(code, k)}\n`;
    const path = /\bfrom\s*(["'])([^"']+)\1|=\s*(?:await\s+import|require)\(\s*(["'])([^"']+)\3/.exec(whole);
    if (!path) {
      if (k > i && /;\s*$/.test(rawOf(code, k))) return null;
      continue;
    }
    const names = whole.slice(0, path.index),
      [, orig] = shaped(String.raw`([\w$]+)\s*(?:\bas\b|:)\s*W(?![\w$])`, word).exec(names) ?? [];
    const isAll = shaped(String.raw`\*\s+as\s+W(?![\w$])|(?:const|let|var)\s+W\s*$`, word).test(names),
      isDefault = !isAll && shaped(String.raw`\bimport\s+(?:type\s+)?W(?![\w$])`, word).test(names);
    if (!placesOf(names, word).length) return null;
    return {
      at: places.at(-1),
      how: "import",
      from: {
        spec: path[2] ?? path[4],
        name: isAll ? null : isDefault ? "default" : orig && orig !== "type" ? orig : word,
      },
    };
  }
  return null;
}

// ---- in one file

// Where the name at a place is made, as far as that place can see: { line, at, how, out, from }, or null. Up first, then what comes later in a
// block around it, as a function can.
export function bindingOf(code, { word, line, from }, lang = langOf(code.path)) {
  let least = indentIn(code, line) ?? 0;
  const [own] = bindsAt(code, line, word, lang, from);
  if (own) return { line, ...own };
  const goesOn = /^\s*[)\]}]/;
  for (let i = line - 1; i >= 0; i--) {
    const deep = indentIn(code, i);
    if (deep === null) continue;
    if (rawOf(code, i).includes(word))
      for (const has of bindsAt(code, i, word, lang))
        if (has.how === "import" || (has.how === "own" ? has.out <= least : has.out < least))
          return { line: i, ...has };
    // The end of a head over many lines is as far out as its start, and the block is still what's after it.
    if (deep < least && !(goesOn.test(rawOf(code, i)) && /[{(]\s*$|=>\s*$/.test(rawOf(code, i)))) least = deep;
  }
  least = indentIn(code, line) ?? 0;
  for (let i = line + 1; i < code.count; i++) {
    const deep = indentIn(code, i);
    if (deep === null) continue;
    if (deep < least) least = deep;
    if (rawOf(code, i).includes(word))
      for (const has of bindsAt(code, i, word, lang))
        if (has.how !== "in" && has.out <= least) return { line: i, ...has };
  }
  return null;
}
// Where a class or an object in this file has a part by that name, the surest first and then the nearest.
export function partOf(code, { word, line }, lang = langOf(code.path)) {
  let best = null;
  for (let i = 0; i < code.count; i++) {
    if (!rawOf(code, i).includes(word)) continue;
    const part = partIn(rawOf(code, i), word, lang);
    if (!part || !isCode(tokensOf(code, i), part.at) || (part.goesOn && !endsAsHead(code, i, lang))) continue;
    const near = Math.abs(i - line);
    if (!best || part.sure > best.sure || (part.sure === best.sure && near < best.near))
      best = { line: i, ...part, near };
  }
  return best;
}
export function endsAsHead(code, i, lang) {
  const out = indentIn(code, i);
  for (let k = i + 1; k < Math.min(code.count, i + 60); k++) {
    const deep = indentIn(code, k);
    if (deep === null || deep > out) continue;
    const close = /^\s*[}\]]*\)/.exec(rawOf(code, k));
    return Boolean(deep === out && close && headerEnd(lang).test(rawOf(code, k).slice(close[0].length)));
  }
  return false;
}
// What the file has by that name for others, for one that's imported from it.
export function exportOf(code, name, lang = langOf(code.path)) {
  for (let i = 0; i < code.count; i++) {
    const raw = rawOf(code, i);
    if (name === "default") {
      const found = /^\s*export\s+default\s+(?:async\s+)?(?:(?:function\s*\*?|class)\s+)?/.exec(raw);
      if (!found) continue;
      const word = /^[\w$]+/.exec(raw.slice(found[0].length))?.[0];
      return (
        (word && bindingOf(code, { word, line: i, from: raw.length }, lang)) || {
          line: i,
          at: found[0].length,
          how: "own",
          out: 0,
        }
      );
    }
    if (!raw.includes(name)) continue;
    for (const has of bindsAt(code, i, name, lang)) if (has.how !== "in" && has.out === 0) return { line: i, ...has };
  }
  return null;
}
// Whether other files can have it too. A language other than JavaScript doesn't say so in a way that's worth reading.
export function isShared(code, { line, out, how }, word, lang = langOf(code.path)) {
  if (how === "in" || out > 0) return false;
  if (!lang.js) return true;
  for (let i = line; i >= Math.max(0, line - 200); i--)
    if (indentIn(code, i) === 0) {
      if (/^\s*export\b/.test(rawOf(code, i))) return true;
      break;
    }
  return shaped(
    String.raw`\bexport\s*\{[^}]*(?<![\w$])W(?![\w$])|\bexport\s+default\s+W(?![\w$])|\bexports\b[^;]*(?<![\w$])W(?![\w$])`,
    word,
  ).test(code.text);
}
// The lines that can see it, `from` up to `to`.
export function reachOf(code, { line, out, how }) {
  if (how === "own" && out === 0) return { from: 0, to: code.count };
  let from = line,
    to = line + 1;
  const isOut = (i) => {
    const deep = indentIn(code, i);
    return deep !== null && (how === "in" ? deep <= out && !/^\s*[)\]}]/.test(rawOf(code, i)) : deep < out);
  };
  if (how === "own") while (from > 0 && !isOut(from - 1)) from--;
  while (to < code.count && !isOut(to)) to++;
  return { from, to };
}
// The places in a line that mean the name: as a part of something, or as itself.
export function usesIn(
  text,
  word,
  { member = false, js = true } = {},
  tokens = tokenize(text, js ? "slash" : syntaxFor("a.py")).tokens,
) {
  return placesOf(text, word).filter((at) => {
    if (!isCode(tokens, at)) return false;
    if (!js) return true;
    const dotted = isMember(text, at),
      part = isKey(text, at, word) || partIn(text, word, langOf("a.js"))?.at === at;
    return member ? dotted || part : !dotted && !(isKey(text, at, word) && !/\?[^:]*$/.test(text.slice(0, at)));
  });
}
// Every place in this file that means the one `binding` is, as { line, at }. A name taken again further in is another one.
export function* usesHere(code, word, binding, lang = langOf(code.path)) {
  const { from, to } = reachOf(code, binding);
  for (let i = from; i < to; i++) {
    if (!rawOf(code, i).includes(word)) continue;
    for (const at of usesIn(rawOf(code, i), word, { js: Boolean(lang.js) }, tokensOf(code, i))) {
      if (i === binding.line && at === binding.at) continue;
      const seen = bindingOf(code, { word, line: i, from: at }, lang);
      if (seen?.line === binding.line && seen.at === binding.at) yield { line: i, at };
    }
    yield null; // A place to stop for a draw.
  }
}

// Whether lines of another file, as { text }, make something of their own by that name.
export function makesOwn(hits, word, lang) {
  return hits.some(({ text }) => {
    if (/^\s*(?:import|export\s*\{)/.test(text) || (!text.trim() ? 0 : /^\s*/.exec(text)[0].length)) return false;
    return shaped(lang.strong, word).test(text);
  });
}

// ---- in other files

// The file an import means, out of `paths` from the folder on, or null for a package. What a build puts elsewhere, or a short name like "@/lib", is
// found by its end.
const ENDS = [
  "",
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".mts",
  ".cjs",
  ".vue",
  ".svelte",
  "/index.ts",
  "/index.tsx",
  "/index.js",
  "/index.jsx",
  "/index.mjs",
];
export function fileOf(spec, from, paths) {
  const isNear = /^\.{1,2}(?:\/|$)/.test(spec);
  if (!isNear && !/^[@~#]?\//.test(spec)) return null;
  const has = paths instanceof Set ? paths : new Set(paths),
    tries = (path) => {
      const bare = path.replace(/\.[cm]?jsx?$/, ""); // TypeScript imports a .ts by the name it will have.
      return [...ENDS.map((end) => path + end), ...(bare === path ? [] : [`${bare}.ts`, `${bare}.tsx`])];
    };
  if (isNear) {
    const steps = from.split("/").slice(0, -1);
    for (const step of spec.split("/")) {
      if (step === "..") steps.pop();
      else if (step !== ".") steps.push(step);
    }
    const found = tries(steps.join("/")).find((path) => has.has(path));
    if (found) return found;
  }
  const end = spec.replace(/^(?:\.{1,2}\/)+|^[@~#]?\//, "");
  if (!end || !end.includes("/")) return null;
  if (!byEnd.has(has)) byEnd.set(has, new Map());
  const known = byEnd.get(has);
  if (!known.has(end)) {
    const ends = tries(end).map((path) => `/${path}`),
      stem = end
        .split("/")
        .pop()
        .replace(/\.[^.]*$/, ""),
      all = [...has].filter((path) => path.includes(stem) && ends.some((one) => `/${path}`.endsWith(one)));
    known.set(end, all.sort((a, b) => a.length - b.length)[0] ?? null);
  }
  return known.get(end);
}
const byEnd = new WeakMap(); // Going through every path takes a while, and many files import the same one.
// The files a JavaScript file has a name from, as its imports say them.
const TAKES =
  /\b(?:import|export)\b([^;"']*)\bfrom\s*["']([^"']+)|(\{[^{}]*\})\s*=\s*(?:await\s+import|require)\(\s*["']([^"']+)/g;
export const specsOf = (text, word) =>
  [...text.matchAll(TAKES)]
    .filter(([, names, , taken]) => placesOf(names ?? taken, word).length)
    .map(([, , from, , of]) => from ?? of);
const same = (word) => word.toLowerCase().replace(/[^a-z0-9]/g, "");
// What's before the dot often has the name of its file, as `history.open` is from history.js.
function isNamedAs(of, path) {
  const own = same(of ?? ""),
    name = same(
      path
        .split("/")
        .pop()
        .replace(/\.[^.]*$/, ""),
    );
  return own.length > 2 && name.length > 2 && (name.startsWith(own) || name.endsWith(own) || own.endsWith(name));
}
// Whether a line has the part of what's in the file at `path`, by what's before its dot.
export const isPartOf = (text, word, path) =>
  placesOf(text, word).some((at) => isMember(text, at) && isNamedAs(ofIn(text.slice(0, at)), path));
const ofIn = (before) => /([\w$]+)(?:\([^()]*\))?\??(?:\.|->|::)\s*#?$/.exec(before)?.[1];
// Which of the lines that may define a part is the one meant, best first. A part any list or text has too, like `map`, needs that.
export function rankParts(hits, { word, of, path }, lang) {
  const folder = path.split("/").slice(0, -1).join("/"),
    isCommon =
      lang.js &&
      [Array, String, Object, Map, Promise, RegExp, Function].some((type) => word in type.prototype || word in type);
  return hits
    .map((hit) => {
      const part = partIn(hit.text, word, lang);
      if (!part) return null;
      const isNamed = isNamedAs(of, hit.path);
      if (part.sure < 2 || (isCommon && !isNamed)) return null;
      const score =
        part.sure * 10 +
        (isNamed ? 25 : 0) +
        (hit.path.startsWith(`${folder}/`) ? 6 : 0) +
        (hit.path === path ? 4 : 0) -
        (/(?:^|[/.])(?:tests?|__tests__|spec|fake[\w-]*)(?:[/.]|$)/.test(hit.path) ? 12 : 0) -
        (part.goesOn ? 5 : 0);
      return { ...hit, ...part, score, isNamed };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score);
}

// ---- what it looks like

const COMMENT = /^\s*(?:\/\/|\/\*|\*|#(?!!)|"""|--)/;
// The lines to show of a definition: its first `most`, as far in as they are, after what's said right over it, which is `said` lines of them.
export function linesOf(code, { line: head }, most = 8) {
  let from = head;
  while (from > 0 && head - from < SAID_MOST && COMMENT.test(rawOf(code, from - 1))) from--;
  if (from > 0 && COMMENT.test(rawOf(code, from - 1))) from = head; // It would start in the middle.
  const out = indentIn(code, head) ?? 0;
  let to = head + 1;
  while (to < code.count && to - head < most) {
    const deep = indentIn(code, to);
    if (deep !== null && deep <= out) {
      const isEnd = /^\s*[)\]}]/.test(rawOf(code, to));
      if (isEnd) to++;
      if (!/[({[]\s*$|=>\s*$/.test(rawOf(code, to - 1))) break;
      if (isEnd) continue;
      // Right under a line that opens something it's in there, however far in it is.
    }
    to++;
  }
  while (to > head + 1 && !rawOf(code, to - 1).trim()) to--;
  const cut = Array.from({ length: to - from }, (_, i) => rawOf(code, from + i)),
    strip = Math.min(...cut.filter((text) => text.trim()).map((text) => /^\s*/.exec(text)[0].length));
  return { said: head - from, lines: cut.map((text) => text.slice(strip)) };
}
const SAID_MOST = 6;
