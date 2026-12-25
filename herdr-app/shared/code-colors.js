// The colors of a doc's code. Herdr draws the code as one text that can be selected, commented on and marked, and gives a mod no
// way to color it. So that text is see-through where a language is known, and its words are drawn over it, in the same font at
// the same places. Every letter there is as wide as the next, so a color is one text of the whole block with blanks where the
// other colors go: eight at most, however long the block is, made once and kept with it.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking } from "herdr";
import { codeColors } from "./look.js";
import { cells, codeOf } from "./markdown.js";
import { syntaxFor, tokenize } from "./syntax.js";

const PLAIN = /^[ -~]*$/;

// Where a line may break, as Herdr has it: the Unicode rules (UAX 14) as icu_segmenter 2.4 has them, for the letters code is mostly
// made of. That library's own npm package, `icu`, gave the same places for 150,000 strings (12/24).
const CLASSES = {
  AL: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#&*<=>@^_`~",
  NU: "0123456789",
  SP: " ",
  HY: "-",
  OP: "([{",
  CL: "}",
  CP: ")]",
  EX: "!?",
  SY: "/",
  BA: "|",
  IS: ",.:;",
  QU: "\"'",
  PO: "%",
  PR: "$+\\",
};
const CLASS = Object.fromEntries(Object.entries(CLASSES).flatMap(([name, all]) => [...all].map((c) => [c, name])));
const pairs = (said) => new Set(said.split(" "));
// Two with nothing between them that stay together.
const HOLDS = pairs(
  "ALAL ALNU NUAL NUNU ALPR ALPO PRAL POAL PRNU PONU PROP POOP NUPR NUPO CLPR CLPO CPPR CPPO HYNU ISAL ISNU SYNU ALOP NUOP CPAL CPNU",
);
const NEVER = /^(CL|CP|EX|SY|IS)$/, // No line starts with one of these, and after a space one can start with the next ones.
  CLOSE = /^(QU|BA|HY)$/;

// Each place it may.
export function breaksIn(text) {
  const out = [];
  let before = "",
    spaced = false;
  for (let i = 0; i < text.length; i++) {
    const now = CLASS[text[i]];
    if (now === "SP") {
      spaced = true;
      continue;
    }
    if (
      i > 0 &&
      before !== "OP" &&
      !NEVER.test(now) &&
      (spaced || !(CLOSE.test(now) || before === "QU" || HOLDS.has(before + now)))
    )
      out.push(i);
    spaced = false;
    before = now;
  }
  return out;
}

// A line as the lines it's drawn as in `columns`, or null where only Herdr can say. It breaks at the last place it may
// before the letter that no longer fits, a blank too, and at that letter where there is none.
export function wrapped(text, columns) {
  if (text.length <= columns) return [text];
  if (!PLAIN.test(text) || columns < 1) return null;
  const places = breaksIn(text),
    out = [];
  let from = 0,
    k = 0,
    last = 0;
  for (let i = 0; i < text.length; i++) {
    while (k < places.length && places[k] <= i) last = places[k++];
    if (i - from < columns) continue;
    const at = last > from ? last : i;
    out.push(text.slice(from, at));
    from = at;
  }
  return [...out, text.slice(from)];
}

// A block's code in parts, top to bottom: `{ rows, texts }`, a text for each color, and `{ line, kind }` for a line that Herdr
// has to wrap by itself, all in one color. It's made line by line, by `more()`, which says whether that was the last.
export class Colored {
  constructor(code, family, columns) {
    this.lines = code.split("\n");
    // How many columns it needs for none of its lines to wrap.
    this.needs = this.lines.reduce((most, line) => Math.max(most, PLAIN.test(line) ? line.length : 2 * cells(line)), 0);
    this.family = family;
    this.columns = columns;
    this.start();
  }
  start() {
    this.next = 0;
    this.within = false;
    this.inBlock = false;
    this.parts = [];
    this.part = null;
  }
  more() {
    if (this.within) this.start(); // Herdr cut the last one off within a line, whose colors can be half there.
    this.within = true;
    const line = this.lines[this.next],
      read = tokenize(line, this.family, this.inBlock),
      plain = PLAIN.test(line);
    this.inBlock = read.inBlock;
    // One with a letter of another font in it, or a tab, which can be of any width, is all in one color: a comment's when it's only that.
    const tokens = plain
        ? read.tokens
        : [
            {
              text: line,
              kind: read.tokens.every((one) => one.kind === "comment" || !one.text.trim()) ? "comment" : "plain",
            },
          ],
      rows = plain || cells(line) <= this.columns / 2 ? wrapped(line, this.columns) : null;
    if (rows) this.put(tokens, rows);
    else {
      this.parts.push({ line, kind: tokens.length === 1 ? tokens[0].kind : "plain" });
      this.part = null;
    }
    this.within = false;
    return ++this.next === this.lines.length;
  }
  put(tokens, rows) {
    if (!this.part) this.parts.push((this.part = { rows: 0, texts: new Map() }));
    const { part } = this;
    let row = 0,
      col = 0;
    for (const { text, kind } of tokens)
      for (let i = 0; i < text.length;) {
        if (col === rows[row].length && row + 1 < rows.length) {
          row++;
          col = 0;
        }
        const piece = text.slice(i, i + rows[row].length - col);
        if (piece.trim()) {
          let have = part.texts.get(kind);
          if (!have) part.texts.set(kind, (have = { text: "", row: 0, col: 0 }));
          const at = part.rows + row;
          if (at > have.row) have.col = 0;
          have.text += "\n".repeat(at - have.row) + " ".repeat(col - have.col) + piece;
          have.row = at;
          have.col = col + piece.length;
        }
        i += piece.length;
        col += piece.length;
      }
    part.rows += rows.length;
  }
}

// The colors of a page's blocks. `at` gives a block's, or null while there are none, and asks for them, which `tick` makes a
// little at a time between draws, in the order the page drew the blocks: what's on screen comes first.
const WORKS = 6,
  STARTS_MS = 3000,
  OFTEN = 250, // The whole page is drawn for them, and one that has just opened gets its blocks a few at a time.
  LONGEST = 5000; // One step makes a line at the least, and Herdr cuts off a long step, so a block with a longer one stays plain.
// A pane that turns wider or narrower changes nothing in one whose lines all fit both ways.
const fits = (has, columns) => has.columns === columns || has.needs <= Math.min(columns, has.columns);
export class CodeColors {
  constructor() {
    this.kept = new WeakMap(); // Each page's own, since two can show one doc at two widths.
    this.asked = new Set(); // By the draw now, and `wanted` by the one before it.
    this.wanted = new Set();
    this.drew = false;
    this.waits = false;
    this.shown = 0; // When it last had the page draw, and `late` while it's to do so again.
    this.late = false;
    this.fresh = false; // Whether some were made since the last draw, whoever asked for that.
    this.before = null; // What the copy before an update had `kept`, shown until this one has made its own.
    this.until = null; // And at most until then.
  }
  at(block, columns) {
    let has = this.kept.get(block);
    if (!has || !fits(has, columns)) {
      const { language, file, code, longest } = codeOf(block),
        family = syntaxFor(language || file || "");
      if (!family || !(columns >= 1) || longest > LONGEST) return null;
      this.kept.set(block, (has = new Colored(code, family, columns)));
    }
    if (has.next === has.lines.length) return has.parts;
    this.asked.add(has);
    const was = this.before?.get(block);
    return was && was.next === was.lines.length && fits(was, columns) ? was.parts : null;
  }
  // Called within each draw, before or after it asks for any.
  draws(cx) {
    this.drew = true;
    this.fresh = false;
    if (!this.waits && cx?.timer?.after && !checking()) this.wait(cx);
  }
  wait(cx) {
    cx.timer.after(1, (cx) => this.tick(cx));
    this.waits = true; // Only now, since Herdr can refuse one.
  }
  tick(cx) {
    const until = Date.now() + WORKS;
    let done = false;
    this.waits = false;
    if (this.drew) {
      this.wanted = this.asked;
      this.asked = new Set();
      this.drew = false;
    }
    for (const one of this.wanted) {
      while (Date.now() < until && one.next < one.lines.length) one.more();
      if (one.next < one.lines.length) break;
      this.wanted.delete(one);
      done = true;
    }
    if (done) this.show(cx);
    if (this.wanted.size) this.wait(cx);
    // It asks for a page's blocks over a few draws, and past those the last copy's would only take memory.
    else if (this.before && Date.now() > (this.until ??= Date.now() + STARTS_MS)) this.before = null;
  }
  show(cx) {
    this.fresh = true;
    if (this.late) return;
    const since = Date.now() - this.shown;
    if (since >= OFTEN || since < 0) return this.shows(cx);
    try {
      cx.timer.after(OFTEN - since, (cx) => {
        this.late = false;
        if (this.fresh) this.shows(cx);
      });
      this.late = true;
    } catch {
      this.shows(cx); // Herdr can refuse one, and nothing else may draw the page by then.
    }
  }
  shows(cx) {
    this.shown = Date.now();
    cx.notify();
  }
}

// The same colors as a diff's and Files', in the shades a diff has on a tinted line, as the code's box is one.
export const colorOf = (t, kind) => codeColors(t, true)[kind] ?? t.foreground;

export function drawColors(t, parts) {
  return v_flex().children(
    parts.map((part) =>
      part.texts
        ? div()
            .relative()
            // As tall as Herdr makes that many lines, each a whole number of the screen's pixels.
            .child(div().opacity(0).child(Array(part.rows).fill("0").join("\n")))
            .children(
              [...part.texts].map(([kind, { text }]) =>
                div().absolute().top(0).left(0).whitespace_nowrap().text_color(colorOf(t, kind)).child(text),
              ),
            )
        : div().text_color(colorOf(t, part.kind)).child(part.line),
    ),
  );
}
