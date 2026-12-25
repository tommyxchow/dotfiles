// The words of a file as the reading view draws them (code-view.js): where each line breaks, what color each word is, and which letter is at
// a spot. Kept apart from the drawing, so Node can test it (code-lines.test.mjs).
//
// It breaks lines where Herdr's own code box does, so nothing moves as you go from reading to typing (gpui-kit's text_wrapper.rs, 0.1.21).

import { breaksIn } from "./shared/code-colors.js";
import { SPOT, colorSpots, isCss } from "./shared/color-spots.js";
import { goesOnIn, longStrings, syntaxFor, tokensIn } from "./shared/syntax.js";

const PLAIN = /^[ -~]*$/;
// A line of only minified code can be a million letters, and Herdr draws a line whole. Past this many, the rest is left out of the drawing.
export const LINE_MOST = 20_000;
// What goes along a line letter by letter takes too long on a longer one, which only minified code has. So that breaks at the edge, and has
// no names to go from (names.js).
export const LONG = 5000;
const INDENT_MOST = 256;
// How long one go at a long file may take, in ms: Herdr draws nothing meanwhile.
const SLICE = 8;

// The letters another font draws, as Changes counts them: Japanese comes out at 1.6 of the code font's letters, an emoji at two.
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6]/,
  NONE = /[\u0300-\u036f\u200b-\u200f\ufe00-\ufe0f]/;
const letterWide = (letter) =>
  letter.length > 1 ? 2 : letter < "\x80" ? 1 : NONE.test(letter) ? 0 : WIDE.test(letter) ? 1.6 : 1;
export const widthOf = (text) => {
  if (PLAIN.test(text)) return text.length;
  let wide = 0;
  for (const letter of text) wide += letterWide(letter);
  return wide;
};

// The last of `sorted` that's at most `at`, or -1.
export function lastUpTo(sorted, at, count = sorted.length) {
  let from = 0,
    to = count;
  while (from < to) {
    const mid = (from + to) >> 1;
    if (sorted[mid] <= at) from = mid + 1;
    else to = mid;
  }
  return from - 1;
}

// Where a line breaks in `columns`: the letter each of its later rows starts at. Those are in as far as the line's own spaces.
export function wrapsOf(text, columns, indent = indentIn(text), keep = (end, _start) => end) {
  const out = [];
  if (widthOf(text) <= columns) return out;
  const plain = PLAIN.test(text),
    places =
      text.length > LONG
        ? []
        : plain
          ? breaksIn(text)
          : [...text.matchAll(/\s+(?=\S)/g)].map((found) => found.index + found[0].length);
  let start = 0;
  for (;;) {
    const room = Math.max(1, start ? columns - indent : columns);
    let fits = start + room;
    if (!plain) {
      fits = start;
      for (let used = 0; fits < text.length;) {
        const letter = String.fromCodePoint(text.codePointAt(fits));
        if ((used += letterWide(letter)) > room && fits > start) break;
        fits += letter.length;
      }
    }
    if (fits >= text.length) return out;
    const last = places[lastUpTo(places, fits)] ?? 0,
      end = keep(last > start && (start || last > indent) ? last : fits, start);
    out.push(end);
    start = end;
  }
}
const indentIn = (text) => Math.min(INDENT_MOST, /^ */.exec(text)[0].length);

export class CodeLines {
  // `tab` is how many letters a tab goes on to, as the file has its own indent (indentOf in edit.js).
  constructor(text, path, tab = 2) {
    this.text = text;
    this.path = path;
    this.tab = tab;
    this.family = syntaxFor(path);
    this.long = longStrings(path);
    this.css = isCss(path);
    this.spots = new Map(); // The colors each line names, which have room before them for a square.
    this.lines = text.split("\n");
    this.tabbed = new Set(); // The lines with a tab in them, since looking for one goes along the whole line.
    this.mixed = new Set(); // The ones with letters of another font, which can be of any width.
    this.count = this.lines.length;
    this.digits = Math.min(9, Math.max(3, String(this.count).length));
    this.wide = new Float32Array(this.count);
    this.states = Array(this.count).fill(false); // What each line starts inside of: a comment, or a string over many lines.
    this.most = 0;
    this.read = 0;
    this.within = false;
    this.wraps = null;
    this.tokens = new Map();
    this.drawn = new Map();
    this.made = new Map();
    this.widths = new Map();
    this.placed = new Map();
  }

  // Reads every line once, a few milliseconds at a time. `goes` says whether anybody still wants it.
  async ready(cx, goes = () => true) {
    while (!this.reads()) {
      await cx.sleep(1);
      if (!goes()) return false;
    }
    return true;
  }
  reads() {
    const until = Date.now() + SLICE;
    while (this.read < this.count) {
      if (this.raw(this.read).includes("\t")) this.tabbed.add(this.read);
      if (this.family) {
        const spots = colorSpots(this.raw(this.read).slice(0, LINE_MOST), this.css);
        if (spots.length) this.spots.set(this.read, spots);
      }
      const line = this.line(this.read),
        wide = widthOf(line);
      if (!PLAIN.test(line)) this.mixed.add(this.read);
      this.wide[this.read] = wide;
      this.most = Math.max(this.most, wide);
      this.states[this.read] = this.within;
      this.within = goesOnIn(line, this.family, this.within, this.long);
      this.read++;
      if (this.read % 50 === 0 && Date.now() > until) return false;
    }
    return true;
  }

  // The same file with no room for squares, as Herdr's box has it.
  plain() {
    if (!this.spots.size) return this;
    if (this.bare?.of === this.wraps) return this.bare;
    const { columns } = this.wraps,
      bare = Object.assign(Object.create(CodeLines.prototype), this, {
        spots: new Map(),
        tokens: new Map(),
        drawn: new Map(),
        made: new Map(),
        widths: new Map(),
        placed: new Map(),
      });
    bare.of = this.wraps;
    if (columns && [...this.spots.keys()].some((i) => this.wide[i] > columns)) {
      bare.wide = this.wide.slice();
      for (const i of this.spots.keys()) bare.wide[i] = widthOf(bare.line(i));
      Object.assign(bare, { wraps: null, next: null });
      bare.wrap(columns);
    }
    return (this.bare = bare);
  }

  // A line as it's drawn: no line ending, its tabs as spaces, and room before each color.
  raw(i) {
    const line = this.lines[i] ?? "";
    return line.endsWith("\r") ? line.slice(0, -1) : line;
  }
  line(i) {
    const raw = this.raw(i),
      line = raw.length > LINE_MOST ? raw.slice(0, LINE_MOST) : raw;
    if (!this.spots.has(i) && !this.tabbed.has(i)) return line;
    return this.madeOf(i, line).text;
  }
  // One with tabs or squares. Past each of those the drawn letters are further along than the file's: from `raws[k]` on, a letter of the file, they
  // start at `starts[k]`, with the `wide[k]` before that taken by a tab, as `tabs[k]` says, or a square. Kept, since one drawing asks for it many times over.
  madeOf(i, line = this.raw(i).slice(0, LINE_MOST)) {
    let made = this.made.get(i);
    if (made) return made;
    const raws = [],
      starts = [],
      wide = [],
      tabs = [];
    let text = "",
      from = 0,
      tab = this.tabbed.has(i) ? line.indexOf("\t") : -1;
    const upTo = (to) => {
      for (; tab >= 0 && tab < to; tab = line.indexOf("\t", from)) {
        text += line.slice(from, tab);
        wide.push(this.tab - (text.length % this.tab));
        text += " ".repeat(wide.at(-1));
        tabs.push(true);
        raws.push((from = tab + 1));
        starts.push(text.length);
      }
      text += line.slice(from, to);
      from = to;
    };
    for (const { at } of this.spots.get(i) ?? NO_BREAKS) {
      upTo(at);
      text += ROOM;
      tabs.push(false);
      raws.push(at);
      starts.push(text.length);
      wide.push(SPOT);
    }
    upTo(line.length);
    made = { text, raws, starts, wide, tabs };
    if (this.made.size > 1500) this.made.clear();
    this.made.set(i, made);
    return made;
  }
  untab(raw, out = "") {
    let from = 0;
    for (let at; (at = raw.indexOf("\t", from)) >= 0; from = at + 1) {
      out += raw.slice(from, at);
      out += " ".repeat(this.tab - (out.length % this.tab));
    }
    return out + raw.slice(from);
  }
  // The letter of the file at one of the drawn line, and the other way round.
  rawAt(i, at) {
    const raw = this.raw(i);
    if (!this.spots.has(i) && !this.tabbed.has(i)) return Math.min(at, raw.length);
    const { raws, starts, wide, tabs } = this.madeOf(i),
      k = lastUpTo(starts, at),
      next = starts[k + 1];
    // On what stands before the next one: a tab is one letter, whose nearer side it is, and a square none.
    if (next !== undefined && at >= next - wide[k + 1])
      return tabs[k + 1] && at - (next - wide[k + 1]) <= next - at ? raws[k + 1] - 1 : raws[k + 1];
    return Math.min(k < 0 ? at : raws[k] + at - starts[k], raw.length);
  }
  drawnAt(i, at) {
    if (!this.spots.has(i) && !this.tabbed.has(i)) return at;
    const { raws, starts } = this.madeOf(i),
      end = Math.min(at, this.raw(i).length),
      k = lastUpTo(raws, end);
    return k < 0 ? end : starts[k] + end - raws[k];
  }

  // ---- rows: a line that's too long is several

  // Works out the rows for `columns` letters, 0 for lines that never break. False while there's more to do than `ms` allows, and the ones
  // from before hold until then.
  wrap(columns, ms = Infinity) {
    if (this.wraps?.columns === columns) return true;
    if (this.next?.columns !== columns)
      this.next = { columns, at: 0, row: 0, starts: new Int32Array(this.count + 1), breaks: new Map() };
    const { next } = this,
      until = Date.now() + ms;
    while (next.at < this.count) {
      const i = next.at++;
      next.starts[i] = next.row++;
      if (!columns || this.wide[i] <= columns) continue;
      const line = this.line(i),
        breaks = wrapsOf(line, columns, this.raw(i).startsWith("\t") ? 0 : undefined, this.keepSpots(i));
      if (breaks.length) next.breaks.set(i, breaks);
      next.row += breaks.length;
      if (Date.now() > until) return false;
    }
    next.starts[this.count] = next.row;
    this.wraps = next;
    this.next = null;
    this.drawn.clear();
    this.placed.clear();
    return true;
  }
  // A square stays on its color's row, so a break between the two moves to before it.
  keepSpots(i) {
    const colors = this.spots.get(i)?.map(({ at }) => this.drawnAt(i, at));
    if (!colors) return undefined;
    return (end, start) => {
      const color = colors[lastUpTo(colors, end - 1) + 1];
      return color - SPOT < end && color - SPOT > start ? color - SPOT : end;
    };
  }
  // The squares on the rows `from` up to `to`, as { row, across, color }.
  squares(from, to) {
    if (!this.spots.size) return [];
    const out = [];
    for (let i = this.lineAt(from); i < this.count && this.rowOf(i) < to; i++)
      if (this.spots.has(i)) out.push(...this.squaresOf(i).filter(({ row }) => row >= from && row < to));
    return out;
  }
  // A line's, once: minified styles have hundreds in one.
  squaresOf(i) {
    let all = this.placed.get(i);
    if (all) return all;
    all = this.spots.get(i).map(({ at, color }) => {
      const { row, across } = this.placeOf(i, this.drawnAt(i, at));
      return { row, across: across - SPOT, color };
    });
    this.placed.set(i, all);
    return all;
  }
  get rows() {
    return this.wraps?.starts[this.count] ?? 0;
  }
  rowOf(i) {
    return this.wraps.starts[Math.min(i, this.count)];
  }
  lineAt(row) {
    return lastUpTo(this.wraps.starts, row, this.count);
  }
  breaksOf(i) {
    return this.wraps.breaks.get(i) ?? NO_BREAKS;
  }
  // What of a line one of its rows has, and how far in it stands.
  part(i, nth) {
    const breaks = this.breaksOf(i);
    return {
      from: nth ? breaks[nth - 1] : 0,
      to: breaks[nth] ?? Infinity,
      indent: nth ? (this.raw(i).startsWith("\t") ? 0 : indentIn(this.line(i))) : 0,
    };
  }

  // How many steps of `size` a line is in. An empty one is in as far as the last one over it that isn't.
  deepAt(i, size) {
    for (let at = i; at >= Math.max(0, i - 50); at--) {
      const raw = this.raw(at);
      if (raw) return Math.ceil(indentIn(this.untab(/^[ \t]*/.exec(raw)[0])) / size);
    }
    return 0;
  }

  // How many letters in its own words start.
  deepIn(i) {
    return indentIn(this.line(i));
  }

  // The drawn letter `across` letters into a row.
  letterAt(row, across) {
    const i = this.lineAt(row),
      { from, to, indent } = this.part(i, row - this.rowOf(i)),
      line = this.line(i).slice(from, to),
      left = Math.max(0, across - indent);
    if (PLAIN.test(line))
      return { line: i, at: from + Math.min(line.length, Math.round(left)), over: left < line.length };
    let used = 0,
      at = 0;
    for (const letter of line) {
      const wide = letterWide(letter);
      if (used + wide / 2 > left) break;
      used += wide;
      at += letter.length;
    }
    return { line: i, at: from + at, over: left < widthOf(line) };
  }
  // Where a drawn letter is, as its row and how many letters in.
  placeOf(i, at) {
    const breaks = this.breaksOf(i),
      nth = lastUpTo(breaks, at) + 1,
      { from, indent } = this.part(i, nth);
    const end = Math.min(at, this.line(i).length),
      widths = this.mixed.has(i) ? this.widthsOf(i) : null;
    return { row: this.rowOf(i) + nth, across: indent + (widths ? widths[end] - widths[from] : end - from) };
  }
  // How wide a line with letters of another font is up to each of its letters.
  widthsOf(i) {
    let widths = this.widths.get(i);
    if (widths) return widths;
    const line = this.line(i);
    widths = new Float64Array(line.length + 1);
    let at = 0;
    for (const letter of line) {
      const wide = widths[at] + letterWide(letter);
      if (letter.length > 1) widths[at + 1] = wide;
      widths[(at += letter.length)] = wide;
    }
    if (this.widths.size > 200) this.widths.clear();
    this.widths.set(i, widths);
    return widths;
  }

  // ---- words and colors

  tokensOf(i) {
    let tokens = this.tokens.get(i);
    if (tokens) return tokens;
    tokens = tokensIn(this.line(i), this.family, this.states[i], this.long);
    if (this.tokens.size > 1500) this.tokens.clear();
    this.tokens.set(i, tokens);
    return tokens;
  }
  // The rows `from` up to `to` as one text a color, with blanks where the others go, so many lines cost as much to draw as one. A line with a
  // letter of another font, which can be of any width, comes in `odd` as its pieces instead. Kept, since each step of a scroll asks again.
  texts(from, to) {
    const key = `${from}-${to}`,
      had = this.drawn.get(key);
    if (had) return had;
    const texts = new Map(),
      odd = [],
      numbers = [];
    let row = from,
      i = this.lineAt(from);
    while (row < to) {
      const first = this.rowOf(i),
        breaks = this.breaksOf(i),
        line = this.line(i),
        plain = PLAIN.test(line);
      const tokens = this.tokensOf(i);
      for (let nth = row - first; nth <= breaks.length && row < to; nth++, row++) {
        numbers.push(nth ? "" : String(i + 1).padStart(this.digits));
        const part = this.part(i, nth),
          pieces = cut(tokens, part);
        if (!plain) {
          odd.push({ row: row - from, indent: part.indent, pieces });
          continue;
        }
        let col = part.indent;
        for (const { text, kind } of pieces) {
          if (text.trim()) {
            let have = texts.get(kind);
            if (!have) texts.set(kind, (have = { text: "", row: 0, col: 0 }));
            const at = row - from;
            if (at > have.row) have.col = 0;
            have.text += "\n".repeat(at - have.row) + " ".repeat(col - have.col) + text;
            have.row = at;
            have.col = col + text.length;
          }
          col += text.length;
        }
      }
      i++;
    }
    const drawn = { texts: [...texts].map(([kind, { text }]) => [kind, text]), odd, numbers: numbers.join("\n") };
    if (this.drawn.size > 60) this.drawn.clear();
    this.drawn.set(key, drawn);
    return drawn;
  }

  // ---- what's picked: from one letter of the file to another, as { line, at }

  words(a, b) {
    const [from, to] = inOrder(a, b);
    if (from.line === to.line) return this.raw(from.line).slice(from.at, to.at);
    return [
      this.raw(from.line).slice(from.at),
      ...Array.from({ length: to.line - from.line - 1 }, (_, k) => this.raw(from.line + 1 + k)),
      this.raw(to.line).slice(0, to.at),
    ].join("\n");
  }
  end() {
    return { line: this.count - 1, at: this.raw(this.count - 1).length };
  }
  // The word around a letter, as { from, to, word }, or null between words.
  wordAt({ line, at }) {
    const raw = this.raw(line);
    let from = at,
      to = at;
    while (from > 0 && WORD.test(raw[from - 1])) from--;
    while (to < raw.length && WORD.test(raw[to])) to++;
    return to > from ? { line, from, to, word: raw.slice(from, to) } : null;
  }
  // The same place as a letter of the whole text, and back.
  offsetOf({ line, at }) {
    let start = 0;
    for (let i = 0; i < line; i++) start += this.lines[i].length + 1;
    return start + at;
  }
  placeIn(offset) {
    let line = 0,
      left = offset;
    while (line < this.count - 1 && left > this.lines[line].length) left -= this.lines[line++].length + 1;
    return { line, at: Math.min(left, this.raw(line).length) };
  }
}
const NO_BREAKS = [],
  ROOM = " ".repeat(SPOT);
const WORD = /[\p{L}\p{N}_$]/u;

export const inOrder = (a, b) => (a.line < b.line || (a.line === b.line && a.at <= b.at) ? [a, b] : [b, a]);

// The pieces of `tokens` from one letter up to another.
function cut(tokens, { from, to }) {
  if (!from && to === Infinity) return tokens;
  const out = [];
  let at = 0;
  for (const { text, kind } of tokens) {
    const a = Math.max(from, at),
      b = Math.min(to, at + text.length);
    if (b > a) out.push({ text: text.slice(a - at, b - at), kind });
    at += text.length;
    if (at >= to) break;
  }
  return out;
}

// ---- where the rows are, with what stands between them

// How many rows one piece of the list has: enough that a tall panel is a few pieces, since each is some texts to draw.
const PIECE = 16,
  PIECES_MOST = 9000; // Herdr takes 10,000 in a list.

export class Layout {
  // `under` is what stands under some of the lines, as [{ line, height }] in order. `top` and `foot` are the room over and under all of it.
  constructor(code, pitch, { under = [], top = 0, foot = 0 } = {}) {
    this.code = code;
    this.pitch = pitch;
    this.top = top;
    this.foot = foot;
    let added = 0;
    this.under = under.map((one) => {
      const row = code.rowOf(one.line + 1) - 1,
        at = top + (row + 1) * pitch + added;
      added += one.height;
      return { ...one, row, at, added };
    });
    this.total = top + code.rows * pitch + added + foot;
    this.each = Math.max(PIECE, Math.ceil(code.rows / PIECES_MOST)) * pitch;
  }
  // The last of what stands under the lines over `test`'s place.
  lastUnder(isOver) {
    let from = 0,
      to = this.under.length;
    while (from < to) {
      const mid = (from + to) >> 1;
      if (isOver(this.under[mid])) from = mid + 1;
      else to = mid;
    }
    return this.under[from - 1] ?? null;
  }
  // Where a row starts.
  topOf(row) {
    return this.top + row * this.pitch + (this.lastUnder((one) => one.row < row)?.added ?? 0);
  }
  topOfLine(i) {
    return this.topOf(this.code.rowOf(i));
  }
  // The row at a height, with `under` for what stands there instead.
  at(y) {
    const over = this.lastUnder((one) => one.at <= y),
      last = this.code.rows - 1;
    if (over && y < over.at + over.height) return { row: over.row, under: over, down: y - over.at };
    const row = Math.floor((y - this.top - (over?.added ?? 0)) / this.pitch);
    return { row: Math.max(0, Math.min(last, row)), under: null, past: row > last };
  }
  // Cuts all of it into the pieces Herdr's list has, each [from, to) in px. Herdr scrolls only to a whole piece, so a small one of its own
  // stands around `middle`, and scrolling that one to the middle of the view puts the view at an exact place.
  pieces(middle = null) {
    const ends = [];
    for (let y = this.top + this.each; y < this.total; y += this.each) ends.push(y);
    ends.push(this.total);
    let target = null;
    if (middle !== null) {
      const from = Math.max(0, Math.min(this.total - 2, Math.round(middle) - 1)),
        k = lastUpTo(ends, from) + 1;
      const cuts = [from, from + 2].filter((y) => y > 0 && y < this.total && !ends.includes(y));
      // One that would be cut in two by an end of its own is what's between its cuts, however many ends that has.
      const inside = ends.slice(k).findIndex((y) => y >= from + 2),
        rest = ends.slice(k + (inside < 0 ? 0 : inside));
      ends.splice(k, Infinity, ...cuts, ...rest.filter((y) => !cuts.includes(y)));
      target = ends.indexOf(from + 2);
      if (target < 0) target = ends.length - 1;
    }
    const starts = [0, ...ends.slice(0, -1)];
    return { starts, sizes: ends.map((end, i) => end - starts[i]), target };
  }
}
