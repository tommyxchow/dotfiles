// The files a pull request's own description says to read first. Whoever opened it wrote that text, so it only ever picks among the
// files that changed, what it says is shown as plain words, and nothing in it can make this slow: every pattern below either starts at
// one place or stops at the next character it looks for, and files are found by halving a sorted list, never by trying each one.
import { tablesAsLists } from "./focus-table.js";

// GitHub takes 65,536 characters in a description, and an emoji is one of those but two of ours. The rest are for the screen.
const TEXT_MOST = 131_072,
  WHY_MOST = 300,
  PART_MOST = 60;

const TITLE = /^[^\p{L}]*read these first(?:[^\p{L}\p{N}]*$|\s*[(,:;–—-])/iu;
// The title with its files after it on one line, as in "**Read these first:** `a.js`, `b.js`".
const TITLED = /^(\*\*|__)[^\p{L}*_`]{0,9}read these first\s*:?\s*\1\s*:?\s*(?=\S)/iu;
// What starts the files nobody has to read, which some lists end with.
const SKIP =
  /\b(?:you can|you may|safe to|(?:can|may) be)(?: safely)? (?:skip|ignore)|^\W*(?:skip|ignore)(?:ped|d|able)?(?: (?:these|this|them|the rest|all))?\W*$|\b(?:every|any)thing else\b|\bno need to\b|\b(?:don't|do not) (?:need|have|bother)\b/i;
const RULE = /^([-*_])\1{2,}$/;
// A table's row is one too.
const BULLET = /^(?:(?:[-*+•]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?|\|\s*)/;
const URL = String.raw`\([^()]*(?:\([^()]*\)[^()]*)*\)`;
// A path in backticks, bold or a link or neither, what may stand between two of them, and between the last and its why.
const NAME = new RegExp(String.raw`[*_~[]{0,8}(\`+)([^\`]+)\1(?!\`)[*_~]{0,3}(?:\]${URL})?[*_~]{0,3}`, "y");
const JOIN = /\s*(?:(->|=>|→)|,\s*(?:and\b|&)?|and\b|[&+/])\s*/y;
const BEFORE_WHY = /^(?:[\s:,=>→–—|-]|(?:\*\*|__)(?=\s))+/;
// Brackets round all of it, closed or not, and not those of "(new) the search itself".
const IN_BRACKETS = /^\(([^()]*(?:\([^()]*\)[^()]*)*)(?:\)[.\s]*)?$/;
const LINES = /(?::\d{1,7}(?:[-:]\d{1,7}){0,3}|#L\d{1,7}(?:C\d{1,7})?(?:-L?\d{1,7}(?:C\d{1,7})?)?)$/;

const CODE = /(?<!`)(`+)([^`]+)\1(?!`)/g;
// What isn't read as words: a code block, code in a line, which may hold what looks like a comment, and a comment. A block or a comment
// that's never closed goes on to the end.
const END = "(?![^])",
  BLOCK = String.raw`^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?(\`{3,}(?=[^\`\n]*$)|~{3,})[^]*?(?:^[ \t>]*\1[\`~]*[ \t]*$|${END})`,
  INLINE = "(?<!`)(`+)[^`\\n]+\\2(?!`)",
  COMMENT = `<!--(?:-?>|[^]*?(?:-->|${END}))`,
  HIDDEN = new RegExp(`${BLOCK}|${INLINE}|${COMMENT}`, "gm");
const IMAGE = new RegExp(String.raw`!\[[^[\]]*\](?:${URL}|\[[^[\]]*\])`, "g");
const LINK = new RegExp(String.raw`\[([^[\]]*)\]${URL}`, "g");
const TAG = /<\/?[a-z][\w-]*(?=[\s/>])[^<>]*>/gi;
const STARS = /(?<![\w/*])\*+(?=[^\s*])|(?<=[^\s/*])\*+(?![\w*])|~~/g;
const UNDERLINES = /(?<!\w)(_{1,3})(?=\S)([^_]+)\1(?!\w)/g;
// Control characters, zero-width ones and those that turn the reading direction round, and a few letters that show as nothing.
const UNSEEN = /[\p{Cc}\p{Cf}\p{Co}\p{Cs}\u034f\u115f\u1160\u3164\uffa0]/gu;

// Code and escaped marks sit out the cleaning as private characters, which UNSEEN has just taken out of the text itself.
const PRIVATE = 0xe000;
const hide = (words) => words.replace(/[!-/:-@[-`{-~]/g, (mark) => String.fromCharCode(PRIVATE + mark.charCodeAt(0)));
const show = (words) => words.replace(/[\ue000-\ue07f]/g, (mark) => String.fromCharCode(mark.charCodeAt(0) - PRIVATE));

function plain(text, most = Infinity) {
  const marked = text
    .replace(/\s/g, " ")
    .replace(UNSEEN, "")
    .replace(CODE, (_, ticks, words) => hide(words))
    .replace(/\\([!-/:-@[-`{-~])/g, (_, mark) => hide(mark));
  const bare = marked
    .replace(IMAGE, "")
    .replace(LINK, "$1")
    .replace(TAG, "")
    .replace(STARS, "")
    .replace(UNDERLINES, "$2");
  const words = show(bare).replace(/ +/g, " ").trim();
  // Never half of an emoji.
  return words.length > most ? `${words.slice(0, most - 1).replace(/[\ud800-\udbff]$/, "")}…` : words;
}

const whyOf = (text) =>
  plain(text.replace(BEFORE_WHY, "").trimEnd().replace(/\|$/, "").trim().replace(IN_BRACKETS, "$1"), WHY_MOST);

// The lines a reader of the page sees: not what's in a comment or a code block, closed or not. As many as the text has.
const seenLines = (text) =>
  text
    .replace(/\r\n?/g, "\n")
    .replace(HIDDEN, (all, fence, ticks) => (ticks ? all : all.replace(/[^\n]+/g, "")))
    .split("\n")
    .map((line) => line.replace(/^\s*>\s?/, ""));

// The ways a name may fit, best first: a path or a folder, as it is now or was before a rename, then the end of only one path, and then
// both in other letter case. `isEnd` turns a path round, folder by folder, so its end can be looked up like a start.
const WAYS = [false, true].flatMap((anyCase) =>
  [false, true].flatMap((isEnd) => ["path", "oldPath"].map((from) => ({ from, isEnd, anyCase }))),
);

const inOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
function firstFrom(sorted, key) {
  let low = 0,
    high = sorted.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (sorted[mid].key < key) low = mid + 1;
    else high = mid;
  }
  return low;
}

function finder(files) {
  const byPath = files.filter((file) => typeof file?.path === "string").sort((a, b) => inOrder(a.path, b.path));
  const ways = WAYS.map(({ from, isEnd, anyCase }) => {
    const known = new Map();
    let sorted;
    // With a slash after it, a file and all that's in a folder are found the same way.
    const keyOf = (path) => {
      const cased = anyCase ? path.toLowerCase() : path;
      return `${isEnd ? cased.split("/").reverse().join("/") : cased}/`;
    };
    return (path) => {
      // A copy's old path is another file, which this one says nothing about.
      sorted ??= byPath
        .map((file, at) => ({ file, at, was: file[from] }))
        .filter(({ file, was }) => typeof was === "string" && (from === "path" || file.status !== "C"))
        .map((one) => ({ ...one, key: keyOf(one.was) }))
        .sort((a, b) => inOrder(a.key, b.key));
      const key = keyOf(path);
      if (!known.has(key)) {
        // "0" comes right after "/".
        const fit = sorted.slice(firstFrom(sorted, key), firstFrom(sorted, `${key.slice(0, -1)}0`)),
          start = fit[0]?.was.slice(0, path.length),
          isSure = isEnd ? fit.length === 1 : !anyCase || fit.every(({ was }) => was.startsWith(start));
        known.set(key, isSure ? fit.sort((a, b) => a.at - b.at).map(({ file }) => file) : []);
      }
      return known.get(key);
    };
  });
  const lookUp = (names) => {
    for (const way of ways)
      for (const name of names) {
        const found = way(name);
        if (found.length) return found;
      }
    return [];
  };
  return (written) => {
    const name = written.trim(),
      path = newPath(name)
        .replaceAll("\\", "/")
        .replace(/\/{2,}/g, "/"),
      bare = path
        .replace(LINES, "")
        .replace(/^(?:\.?\/)+/, "")
        .replace(/(?:\/\*{0,2}){1,2}$/, "");
    const found = lookUp([name, bare]);
    return found.length || !/^[ab]\//.test(bare) ? found : lookUp([bare.slice(2)]);
  };
}

// Where a rename went, as git writes it: `src/{old => new}/x.js` or `old.js => new.js`.
function newPath(name) {
  const [arrow] = /=>|->|→/.exec(name) ?? [];
  if (!arrow) return name;
  const at = name.indexOf(arrow),
    open = name.lastIndexOf("{", at),
    close = name.indexOf("}", at),
    isPart = open >= 0 && close >= 0,
    to = name.slice(at + arrow.length, isPart ? close : undefined).trim();
  return isPart ? name.slice(0, open) + to + name.slice(close + 1) : to;
}

const looksLikePath = (name) => /[./\\]/.test(name) && !/[\s()]/.test(name);

// The paths a line starts with, what they fit, and the words after them. Null for a line that starts with none.
function namesIn(text, find) {
  const found = [];
  let end = 0,
    isPath = false,
    arrow;
  for (;;) {
    NAME.lastIndex = JOIN.lastIndex;
    const name = NAME.exec(text)?.[2];
    if (!name) break;
    const files = find(name),
      looksIt = looksLikePath(name);
    // After the first, `run()` is what the why starts with.
    if (end && !files.length && !looksIt) break;
    if (arrow && files.length) found.pop();
    if (files.length) found.push(files);
    isPath ||= looksIt;
    end = JOIN.lastIndex = NAME.lastIndex;
    const join = JOIN.exec(text);
    if (!join) break;
    arrow = join[1];
  }
  JOIN.lastIndex = 0;
  return end ? { found, isPath, rest: text.slice(end) } : null;
}

// The one path of a line that gets to it later, as in "Start with `a.js`: the core", where all of its words are the why.
function namedLater(text, find) {
  const names = [...text.matchAll(CODE)].slice(0, 5),
    fits = names.find(([, , name]) => find(name).length === 1);
  if (!fits && !names.some(([, , name]) => looksLikePath(name))) return null;
  const hasWords = fits && /\p{L}/u.test(text.slice(0, fits.index));
  const rest = !fits || hasWords ? text : text.slice(fits.index + fits[0].length);
  return { found: fits ? [find(fits[2])] : [], rest };
}

// What a line that's only bold says.
function boldIn(line) {
  const text = line.replace(/:$/, ""),
    mark = text.slice(0, 2),
    inside = text.slice(2, -2);
  const isBold = (mark === "**" || mark === "__") && text.length > 4 && text.endsWith(mark) && !inside.includes(mark);
  return isBold && /[\p{L}\p{N}]/u.test(inside) ? inside : null;
}

const isTitle = (words, isAlone) => TITLE.test(words) && (isAlone || words.endsWith(":"));

// { items: [{ file, part, why }], unmatched }, or null for a description without such a list. It has to have its paths in backticks. A file
// that's listed again under another part keeps its first place, and has the others in `also`, as { part, why }.
export function listIn(description, files) {
  const list = scan(description, files);
  return list && { items: list.items, unmatched: list.unmatched };
}
// The description without that list, for a page that shows it as files to press.
export function withoutList(description, files) {
  const list = scan(description, files);
  if (!list?.items.length) return description;
  const lines = description.replace(/\r\n?/g, "\n").split("\n");
  return [...lines.slice(0, list.from), ...lines.slice(list.to)].join("\n");
}
const ALSO_MOST = 7;
// A page asks for the same one several times, and a long one takes a while to go through.
const scanned = new WeakMap();
function scan(description, files) {
  if (typeof description !== "string") return null;
  if (!files) return scanNow(description, []);
  if (!scanned.has(files)) scanned.set(files, new Map());
  const known = scanned.get(files);
  if (!known.has(description)) known.set(description, scanNow(description, files));
  return known.get(description);
}
function scanNow(description, files) {
  const find = finder(files),
    items = [],
    taken = new Map(),
    handled = new Set();
  let ends = 0, // The heading level that ends the list, 0 outside one.
    isLoose = false,
    wasSeen = false,
    isBlank = false,
    unmatched = 0,
    part = "",
    entry = null,
    from = 0,
    to = Infinity;
  for (const [at, line] of tablesAsLists(seenLines(description.slice(0, TEXT_MOST))).entries()) {
    const body = line.trim(),
      wasBlank = isBlank;
    isBlank = !body;
    if (isBlank) continue;
    const indent = line.search(/\S/),
      bullet = BULLET.exec(body)?.[0] ?? "",
      titled = !items.length && TITLED.exec(body)?.[0].length,
      said = body.slice(titled || bullet.length),
      level = /^#{1,6}(?!\S)/.exec(body)?.[0].length ?? 0,
      heading = level ? body.slice(level).replace(/\s#+$/, "").trim() : boldIn(said);
    if (titled || isTitle(plain(heading ?? said), heading !== null || /<summary\b/i.test(body))) {
      if (items.length) {
        to = at; // The first list that names a changed file is the one.
        break;
      }
      // Under a title that's no real heading, any heading ends it, and so do words of their own after its files.
      [ends, isLoose, wasSeen, unmatched, part, entry, from] = [level || 6, !level, true, 0, "", null, at];
      if (!titled) continue;
    }
    const isSkip = (heading !== null || (!bullet && (wasBlank || !entry))) && SKIP.test(plain(heading ?? said));
    if ((level && level <= ends) || isSkip) ends = 0;
    if (!ends) {
      if (!items.length) continue;
      to = at;
      break;
    }
    const isDeeper = entry && indent > entry.indent,
      isWhy = isDeeper && !bullet && heading === null,
      later = bullet && !isDeeper && heading === null,
      names = isWhy ? null : (namesIn(level ? heading : said, find) ?? (later ? namedLater(said, find) : null));
    // A group may be called after its folder, so a path that's a heading is a file to read only when it's one file.
    const isEntry =
      names &&
      (bullet ||
        (heading === null
          ? names.found.length || names.isPath
          : names.found.length === 1 && names.found[0].length === 1));
    if (isEntry) {
      entry = { indent, text: names.rest };
      if (!names.found.length) unmatched++;
      for (const found of names.found) {
        if (handled.has(found)) {
          const had = found.length === 1 ? taken.get(found[0]) : null;
          if (had && part && [had, ...had.also].every((one) => one.part !== part) && had.also.length < ALSO_MOST)
            had.also.push({ part, entry });
          continue;
        }
        handled.add(found);
        for (const file of found)
          if (!taken.has(file)) {
            taken.set(file, { file, part, entry, also: [] });
            items.push(taken.get(file));
          }
      }
    } else if (heading !== null) {
      part = plain(heading.replace(/:$/, ""), PART_MOST);
      entry = null;
    } else if (entry && !RULE.test(body) && (bullet ? isDeeper && !entry.text.trim() : isDeeper || !wasBlank))
      entry.text += ` ${said}`;
    else {
      entry = null;
      if (isLoose && !bullet && items.length && plain(said)) {
        to = at;
        break;
      }
    }
  }
  if (!wasSeen) return null;
  const said = ({ part, entry }) => ({ part, why: (entry.why ??= whyOf(entry.text)) });
  return {
    items: items.map((item) => ({
      ...{ file: item.file, ...said(item) },
      ...(item.also.length && { also: item.also.map(said) }),
    })),
    unmatched,
    ...{ from, to },
  };
}
