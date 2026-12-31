// How wide text draws in the UI font, letter by letter, so a row can decide what fits before it
// is drawn: Herdr only says a size after the fact. Allo has a table; the others are
// measured once in the window (interface-font.js).
// It also breaks a sentence into the two lines a row has room for. Herdr cuts text with "…" on one
// line only (its kit has no line clamp), so the break is made here and the second line is
// drawn as a one-line text that Herdr cuts.

import { plainly, pretty } from "./pretty.js";

// Allo's letter widths in em at Regular, rounded up, as [width, the letters that wide]. The
// rounding covers Medium too, which runs under 2% wider.
/** @type {[number, string][]} */
const WIDTHS = [
  [0.25, "ijl’"],
  [0.3, " \u00a0!',.:;I`|·"],
  [0.35, "t{}"],
  [0.4, "()/1[\\]fr"],
  [0.45, '"-_“”'],
  [0.5, "*?–"],
  [0.55, "^ksvxyz"],
  [0.6, "25679FJLacehnou"],
  [0.65, "$+−0348<=>BEKPRSTYZbdgpq~"],
  [0.7, "#&AVX"],
  [0.75, "CDGHNU"],
  [0.8, "OQw"],
  [0.85, "↑↓…"],
  [0.9, "Mm✓✗"],
  [0.95, "%←→©"],
  [1, "@W\u2003"],
  [1.05, "—"],
];
/** @type {Map<string, number>} */
const EM = new Map();
for (const [em, letters] of WIDTHS) for (const c of letters) EM.set(c, em);
let current = EM;
// Measurements kept by other modules last only as long as this width table.
export function forFont(make) {
  let used, value;
  return () => {
    if (used !== current) {
      value = make();
      used = current;
    }
    return value;
  };
}
export const widths = { digitEm: 0.63, monoEm: undefined, proportionalDigits: false };
export function useWidths(sans, mono) {
  if (current === (sans ?? EM) && widths.monoEm === mono) return;
  current = sans ?? EM;
  const digits = sans ? Array.from("0123456789", (c) => sans.get(c)) : [0.63];
  widths.digitEm = Math.max(...digits);
  widths.proportionalDigits = widths.digitEm - Math.min(...digits) > 0.01;
  widths.monoEm = mono;
  for (const cache of [ems, known, inLinesOf, clamps, evens]) cache.clear();
}
// Latin letters with accents and dashes run like the rest; anything past them is drawn wide.
// The rest go by kind: emoji, which Windows draws widest, then Chinese, Japanese and Korean, then
// the capitals and the small letters of other alphabets.
const letter = (c) =>
  current.get(c) ??
  EM.get(c) ??
  (/\p{Emoji_Presentation}/u.test(c) ? 1.4 : c >= "\u2e80" ? 1.1 : /\p{Lu}/u.test(c) ? 0.85 : 0.65);
// Adding the letters up takes Herdr's engine about 0.02ms a name, 2 to 3ms a frame of a long file
// list, and each draw asks about the same names again, so the answers are kept: far more than the
// rows of every list on screen.
const KEPT_EMS = 2000,
  ems = new Map();
// A few percent over what it draws. Only a rare wide letter or symbol, like æ or Ю, draws wider.
export function textEm(text) {
  let em = ems.get(text);
  if (em === undefined) {
    em = 0;
    for (const c of text) em += letter(c);
    if (ems.size >= KEPT_EMS) ems.clear();
    ems.set(text, em);
  }
  return em;
}
// As wide as it draws, where a little too long would show, like a bar in its place.
export const drawnPx = (text, size) => Math.round(textEm(text) * size * 0.957);
export const textPx = (text, size) => Math.ceil(textEm(text) * size);
// Whether text runs past `room` pixels. Before a panel's first layout `room` isn't known, and
// nothing counts as running over.
export const overflows = (text, room, size) => room > 0 && textPx(text, size) > room;
// A folder in `room`, without its first parts where it's too long: "…/customers/invoices". Cut at a slash, so what's
// left is names that exist. Its last part stays however little room there is, for the caller's own ellipsis. `px` says how wide
// it draws, where that isn't in the UI font.
export function folderIn(folder, room, size, px = textPx) {
  let said = folder;
  for (let at = folder.indexOf("/", 1); at > 0 && room > 0 && px(said, size) > room; at = folder.indexOf("/", at + 1))
    said = `…${folder.slice(at)}`;
  return said;
}
// The rounding up makes a sentence measure about 5% long; taking 3% back leaves a little slack.
const SLACK = 0.97;
const px = (c, size) => letter(c) * size * SLACK;
export const wide = (text, size) => textEm(text) * size * SLACK;

// A list draws the same words many times over and measuring them is most of a row's cost, so
// each answer is kept. A few hundred covers every row of a long list at a couple of widths.
const KEPT = 500;
const known = new Map();

// `lead` is how much of the first line something before the text takes.
export function twoLines(text, size, room, lead = 0) {
  const key = `${size}|${room}|${lead}|${text}`;
  if (!known.has(key)) {
    if (known.size >= KEPT) known.clear();
    known.set(key, split(text, size, room, lead, true));
  }
  return known.get(key);
}

// Up to `most` lines broken between words, for a few that stand on their own. What doesn't fit ends in "…" after a whole word.
// They're kept, and everyone's: a row asks for them on every draw.
const inLinesOf = new Map();
export function wordLines(text, size, room, most) {
  const key = `${size}|${room}|${most}|${text}`;
  if (!inLinesOf.has(key)) {
    if (inLinesOf.size >= KEPT) inLinesOf.clear();
    inLinesOf.set(key, Object.freeze(inLines(text, size, room, most)));
  }
  return inLinesOf.get(key);
}
function inLines(text, size, room, most) {
  const out = [];
  for (let left = text; left && out.length < most;) {
    const whole = left,
      evened = twoLines(left, size, room),
      // Past the first line, the last one gets its second word only where that leaves at least half of the one before.
      { first, rest } = out.length && wide(evened.first, size) < room / 2 ? split(left, size, room, 0) : evened;
    out.push(first);
    left = rest;
    if (!left || out.length < most) continue;
    const short = split(whole, size, room - textPx("…", size), 0).first.replace(/[\s,.;:]+$/, "");
    out[out.length - 1] = `${short}…`;
  }
  return out;
}

// A text and one that starts a line of its own after it, in `most` lines between them, and whether that cut either. The second keeps a
// line of them. It's kept, since a row asks for it on every draw.
const clamps = new Map();
export function linesOf(first, second, size, room, most = Infinity) {
  const key = `${size}|${room}|${most}|${first}|${second}`;
  let said = clamps.get(key);
  if (!said) {
    const [one, two] = [first, second].map((text) => wordLines(text, size, room, Infinity)),
      cut = one.length + two.length > most,
      under = cut && two.length ? wordLines(second, size, room, Math.max(1, most - one.length)) : two;
    said = { first: cut ? wordLines(first, size, room, most - under.length) : one, second: under, cut };
    if (clamps.size >= KEPT) clamps.clear();
    clamps.set(key, said);
  }
  return said;
}

// The same text over as few lines as it takes, all of them about as long, for a box that's as wide as its longest line: broken as they fill up,
// the last one often has a word or two and the box a hole beside them. `px` says how wide a piece draws, where that isn't in the UI font.
const evens = new Map();
export function evenLines(text, size, room, px = (words) => wide(words, size)) {
  const all = text.replace(/\s+/g, " ").trim();
  if (!all || px(all) <= room) return all ? [all] : [];
  const key = `${px.name}|${size}|${room}|${all}`;
  let lines = evens.get(key);
  if (!lines) {
    if (evens.size >= KEPT) evens.clear();
    evens.set(key, (lines = level(all, room, px)));
  }
  return lines;
}
// What a word too long for any line is broken into: at a path's or a name's own marks, and only then between letters.
function pieces(word, room, px) {
  const out = [];
  for (const part of word.split(/(?<=[/\\._-])/)) {
    if (px(part) <= room) {
      out.push(part);
      continue;
    }
    let one = "";
    for (const letter of part) {
      if (one && px(one + letter) > room) {
        out.push(one);
        one = "";
      }
      one += letter;
    }
    out.push(one);
  }
  return out;
}
// The breaks that leave the least room unused, counted so that one short line costs more than two a little short.
function level(all, room, px) {
  const space = px(" "),
    words = all.split(" ").flatMap((word, i) =>
      (px(word) > room ? pieces(word, room, px) : [word]).map((text, j) => ({
        text,
        wide: px(text),
        before: i && !j ? " " : "", // What stands between it and the one before, on the same line.
      })),
    ),
    gap = (i) => (words[i].before ? space : 0),
    n = words.length;
  // How few lines it takes, and then, for each count of lines, the best way to end one at each word.
  let few = 1;
  for (let i = 0, used = 0; i < n; i++) {
    const both = used && used + gap(i) + words[i].wide;
    if (both > room) few += 1;
    used = !both || both > room ? words[i].wide : both;
  }
  let last = Array.from({ length: n + 1 }, (_, i) => ({ cost: i ? Infinity : 0, from: null, at: 0 }));
  for (let line = 1; line <= few; line++) {
    const next = Array.from({ length: n + 1 }, () => ({ cost: Infinity, from: null, at: 0 }));
    for (let end = line; end <= n; end++)
      for (let at = end - 1, used = 0; at >= line - 1; at--) {
        used += words[at].wide + (at < end - 1 ? gap(at + 1) : 0);
        if (used > room && at < end - 1) break; // One letter wider than the room still gets a line.
        const cost = last[at].cost + (room - used) ** 2;
        if (cost < next[end].cost) next[end] = { cost, from: last[at], at };
      }
    last = next;
  }
  const out = [];
  for (let one = last[n], end = n; one?.from; end = one.at, one = one.from)
    out.unshift(
      words
        .slice(one.at, end)
        .map(({ text, before }, i) => (i ? before : "") + text)
        .join(""),
    );
  return out;
}

// With `isWhole` the words after the break are drawn too, and the last line never holds one of them alone (pretty.js). What's cut with "…"
// is cut where it always was.
function split(text, size, room, lead, isWhole = false) {
  const plain = text.replace(/\s+/g, " ").trim();
  if (!isWhole) return broken(plain, size, room, lead);
  const said = broken(pretty(plain, room / (size * SLACK)), size, room, lead);
  return { ...said, first: plainly(said.first), rest: plainly(said.rest) };
}
function broken(all, size, room, lead) {
  if (!all || wide(all, size) <= room - lead) return { first: all, rest: "", cut: false };
  let used = 0,
    end = 0,
    space = -1;
  for (const c of all) {
    used += px(c, size);
    if (used > room - lead && c !== " ") break;
    if (c === " ") space = end;
    end += c.length;
  }
  // A first word that only fits without what leads the line goes under it, whole.
  if (space < 0 && lead) return { first: "", rest: all, cut: wide(all, size) > room };
  // One too long for any line, like a path, breaks where this line ends instead of leaving it half empty: after a slash
  // or a dash where it has one there, or else after a whole letter or emoji.
  const next = space > 0 ? all.slice(space + 1).split(" ", 1)[0] : all,
    mark = Math.max(...["/", "\\", "-"].map((c) => all.lastIndexOf(c, end - 1))) + 1;
  const at = space > 0 && wide(next, size) <= room ? space : mark > space + 1 ? mark : end || [...all][0].length,
    rest = all.slice(at).trimStart();
  return { first: all.slice(0, at), rest, cut: wide(rest, size) > room };
}
