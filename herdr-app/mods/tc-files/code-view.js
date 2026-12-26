// The open file as you read it in Files, drawn line by line, since nothing can stand on or between the lines of Herdr's own code box. That
// one is only there while you type (code-place.js). To the rest of the panel this is a box too: it has the same words, selection and end.
//
// Herdr's list draws what's near the view, 16 rows at a time as one text a color, so a long file costs what a short one does.

import { div } from "gpui-kit";
import { VirtualListScrollHandle, h_flex, v_flex, v_virtual_list } from "gpui-base";
import { checking, settings } from "herdr";
import { codeFont } from "./shared/code-font.js";
import { SQUARE, SQUARE_IN, colorSquare } from "./shared/color-square.js";
import { codeColors, lookOf } from "./shared/look.js";
import { NEXT } from "./shared/motion.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { CODE_LINE, codeMark, freeCorners, lineShape } from "./shared/soft-marks.js";
import { indentOf } from "./edit.js";
import { CodeLines, Layout, inOrder } from "./code-lines.js";

// Where Herdr's box has its numbers and its code, so nothing moves as it takes this one's place: `LEFT` and `TOP` are the room we give both.
export const LEFT = 10,
  TOP = 6;
const GAP = 6, // Between the numbers and the code.
  RIGHT = 10; // Kept free at the end of a line that wraps.
// How long one go at the line breaks of a long file takes, between two draws.
const WRAP_MS = 8;
// While you drag past an edge, a step this often.
const PULL_MS = 40;

// The first of them that ends past this letter or on a later line.
const firstFrom = (hits, line, at) => {
  let from = 0,
    to = hits.length;
  while (from < to) {
    const mid = (from + to) >> 1;
    if (hits[mid].line < line || (hits[mid].line === line && hits[mid].to <= at)) from = mid + 1;
    else to = mid;
  }
  return from;
};

const zoom = () => settings().zoom ?? 1;
// A row's height. Herdr draws each line of a text on whole pixels of the screen, so with the app zoomed, or on a screen that Windows scales,
// a row is a whole number of those too, or what's drawn behind the words would slip further from them on each row. Only the ruler below can
// tell how the screen scales, and until it has said, this goes by the zoom.
const rowAsked = () => Math.round(settings().font_size * (18 / 14) * (Number(settings().terminal_line_height) || 1));
const rowOf = () => [rowAsked(), zoom()].join();
export const codePitch = () => (measured.row === rowOf() ? measured.pitch : Math.round(rowAsked() * zoom()) / zoom());
// How wide a letter is and how tall a row, once the first file has been drawn. Herdr says it only when it changes, so the next file has to be
// told.
let measured = { font: "", letter: 0, row: "", pitch: 0 };
const fontNow = () => {
  const { font_family, font_weight, font_size } = settings();
  return [font_family, font_weight, font_size].join();
};
const RULER = "0".repeat(100),
  ROWS = 20,
  RULED = [RULER, ...Array(ROWS - 1).fill("0")].join("\n");

export class CodeView {
  constructor(text, path, { wraps = true, width = 0 } = {}) {
    this.text = text;
    this.wraps = wraps;
    this.indent = indentOf(text).size;
    this.code = new CodeLines(text, path, this.indent);
    this.scroll = VirtualListScrollHandle.new();
    this.letter = measured.font === fontNow() ? measured.letter : settings().font_size * 0.6;
    this.anchor = this.caret = { line: 0, at: 0 }; // What's picked, from one to the other.
    this.went = null; // The caret as something here put it, and not a press.
    this.goal = null; // Where the next draw goes: { y } or { line }.
    this.middle = null;
    this.room = 0;
    this.left = 0; // How far it's scrolled sideways, where lines don't wrap.
    this.width = width;
    this.under = [];
    this.lit = null; // The line a card is about, from 0.
    this.waves = []; // Letters something is wrong with, as { line, at, to, isWarning }.
    this.marks = null; // What a search found, as { hits: [{ line, from, to }], at }.
    this.points = false; // Whether the pointer is on something else to press.
    this.link = null; // The name a click would go from, as { line, from, to }.
  }

  // ---- what Herdr's box can be asked too

  value() {
    return this.text;
  }
  selected_range() {
    const [from, to] = inOrder(this.anchor, this.caret);
    return { start: this.code.offsetOf(from), end: this.code.offsetOf(to) };
  }
  // Picks these letters, and brings them into view if they aren't.
  set_selected_range(range) {
    this.pick(range);
    this.went = this.caret;
    if (!this.sees(this.anchor.line)) this.goal = { line: this.anchor.line };
  }
  pick({ start, end }) {
    this.anchor = this.code.placeIn(start);
    this.caret = this.code.placeIn(end);
  }
  set_soft_wrap(wraps) {
    this.wraps = wraps;
    this.left = 0;
  }
  release() {
    this.gone = true;
    this.scroll.release();
  }

  // Reads the words and lays them out before the first draw, a few milliseconds at a time. False once `goes` says nobody waits any more.
  async ready(cx, goes = () => true) {
    if (!(await this.code.ready(cx, goes))) return false;
    while (!this.code.wrap(this.columns(), WRAP_MS)) {
      await cx.sleep(1);
      if (!goes()) return false;
    }
    return true;
  }

  // ---- its place

  get y() {
    return this.goal?.y ?? this.scroll.offset().y;
  }
  get height() {
    return this.scroll.viewport_size().height || this.room;
  }
  // Whether a line's first row is whole on screen, with `less` of the view's foot covered.
  sees(line, less = 0) {
    if (!this.layout || this.goal) return false;
    const top = this.layout.topOfLine(line);
    return top >= this.y && top + this.layout.pitch <= this.y + this.height - less;
  }
  // The line you picked, from 1, in view or not.
  get pickedLine() {
    const { line, at } = inOrder(this.anchor, this.caret)[0];
    return line > 0 || at > 0 ? line + 1 : null;
  }
  // The line you're on, from 1: the one you picked while it's in view, else the first one that is. Null at the top of a file with none picked.
  get line() {
    const picked = this.pickedLine;
    if (!this.layout || this.goal || (picked && this.sees(picked - 1))) return picked;
    return this.y > TOP ? this.firstSeen() + 1 : null;
  }
  // Which that is, with `covered` px of the top out of sight.
  firstSeen(covered = 0) {
    const { row } = this.layout.at(this.y + covered + this.layout.pitch - 1),
      line = this.code.lineAt(row);
    return this.code.rowOf(line) < row && line < this.code.count - 1 ? line + 1 : line;
  }
  // Where a line starts and ends in the view, in px from its top.
  // With `at`, only the row that letter is in.
  boxOf(line, at = null) {
    const { layout, code } = this;
    if (at !== null) {
      const top = layout.topOf(code.placeOf(line, code.drawnAt(line, at)).row) - this.y;
      return { top, foot: top + layout.pitch };
    }
    const top = layout.topOfLine(line) - this.y;
    return { top, foot: top + (code.rowOf(line + 1) - code.rowOf(line)) * layout.pitch };
  }
  // How much stands under it.
  underOf(line) {
    return this.under.find((one) => one.line === line)?.height ?? 0;
  }
  // And from which px to which some of its letters are.
  wordBox(line, from, to) {
    const { across } = this.code.placeOf(line, this.code.drawnAt(line, from)),
      left = this.codeLeft + across * this.letter - this.left;
    return { left, right: left + (to - from) * this.letter };
  }
  // Brings these letters into view, and moves nothing if they're there.
  reveal(line, from, to) {
    if (!this.sees(line)) this.goal = { line };
    if (this.wraps) return;
    const { left, right } = this.wordBox(line, from, to),
      most = this.width - RIGHT - 4 * this.letter;
    if (left < this.codeLeft || right > most)
      this.left = Math.max(0, Math.min(this.furthest(), Math.round(this.left + left - (this.codeLeft + most) / 2)));
  }
  goTo(y) {
    this.goal = { y: Math.max(0, y) };
  }
  // How far down Herdr's box has to be for `line` to be at the same height there, and the other way round. It has nothing between its lines,
  // and no squares, which can move a line's break.
  boxY(line, y = this.y) {
    return Math.max(0, y - this.layout.topOfLine(line) + TOP + this.code.plain().rowOf(line) * this.layout.pitch);
  }
  goToBox(y, line) {
    this.goTo(y + this.layout.topOfLine(line) - TOP - this.code.plain().rowOf(line) * this.layout.pitch);
  }
  // The line at the top and how much of it is past the edge, which holds when the width or the words change.
  top() {
    if (!this.layout) return null;
    const { row, under, down } = this.layout.at(Math.max(TOP, this.y)),
      line = this.code.lineAt(row),
      { from } = this.code.part(line, row - this.code.rowOf(line));
    return { line, at: from, past: under ? this.layout.pitch + down : this.y - this.layout.topOf(row) };
  }
  // `line` is for when that one is another by now.
  stayAt(place, line = place?.line) {
    if (place) this.goal = { top: { ...place, line } };
  }
  // Takes the place of `old`, whose words were others: `now` says which line of these one of those is, both from 1.
  follow(old, now) {
    const there = ({ line, at }) => {
      const next = Math.min(this.code.count, now(line + 1) ?? 1) - 1;
      return { line: next, at: Math.min(at, this.code.raw(next).length) };
    };
    this.left = old.left;
    this.room = old.height;
    this.anchor = there(old.anchor);
    this.caret = there(old.caret);
    if (old.wholeLine() !== null) this.went = this.caret;
    const top = old.top();
    if (top) this.stayAt(top, there({ line: top.line, at: 0 }).line);
  }
  settleGoal() {
    const { goal, layout, code } = this;
    if (!goal) return null;
    if (goal.y !== undefined) return goal.y;
    if (goal.top) {
      const line = Math.min(goal.top.line, code.count - 1),
        { row } = code.placeOf(line, line === goal.top.line ? Math.min(goal.top.at, code.line(line).length) : 0);
      return layout.topOf(row) + goal.top.past;
    }
    return layout.topOfLine(Math.min(goal.line, code.count - 1)) - (this.height - layout.pitch) / 2;
  }

  // ---- drawing

  get codeLeft() {
    return LEFT + this.code.digits * this.letter + GAP;
  }
  columns() {
    if (!this.wraps || !this.width) return 0;
    return Math.max(8, Math.floor((this.width - this.codeLeft - RIGHT) / this.letter + 0.001));
  }
  // The rows for this width. A long file's come a few milliseconds at a time, and until then it stands as it did.
  lay(cx) {
    const { code } = this,
      pitch = codePitch(),
      columns = this.columns();
    while (!code.reads());
    if (code.wraps?.columns !== columns) {
      const top = this.goal ? null : this.top();
      if (!code.wrap(columns, code.wraps && !checking() ? WRAP_MS : Infinity)) cx.timer.after(1, (cx) => cx.notify());
      else {
        if (top) this.stayAt(top);
        this.layout = null;
      }
    }
    // Without a height yet there's hardly any room past the end, and a place down there would be cut short.
    const hasRoom = this.height > 0;
    if (this.layout?.pitch === pitch && this.laid === this.under && (this.hadRoom || !hasRoom)) return;
    const top = this.layout && !this.goal ? this.top() : null;
    // Herdr's box scrolls on for half its height past the end, and so does this.
    this.layout = new Layout(code, pitch, {
      under: this.under,
      top: TOP,
      foot: Math.max(3 * pitch, Math.round((this.height - TOP) / 2)),
    });
    this.laid = this.under;
    this.hadRoom = hasRoom;
    if (top) this.stayAt(top);
  }
  // What stands under some of the lines, as [{ line, height, draw }], in order.
  setUnder(under) {
    this.under = under;
  }

  // `press`, `clicked` and `moved` are what the panel does with those: a click is a press that picked nothing, and says its line. `scrolled` hears
  // the code go up or down, `over` gives what stands over it, and `takes` says whether a press was for something else than the words.
  draw(
    t,
    cx,
    {
      width,
      press = (_e, _cx) => {},
      clicked = (_line, _cx) => {},
      moved = (_e, _cx) => {},
      scrolled = (_cx) => {},
      over = (_view) => [],
      takes = (_e, _cx) => false,
    },
  ) {
    this.width = width;
    this.lay(cx);
    const { layout } = this,
      font = codeFont(),
      size = settings().font_size,
      colors = codeColors(t),
      { goal } = this,
      y = this.settleGoal();
    if (y !== null) {
      this.middle = y + this.height / 2;
      this.pieces = null;
    }
    if (!this.pieces || this.pieces.of !== layout)
      this.pieces = Object.assign(layout.pieces(this.middle), { of: layout });
    const { sizes, starts, target } = this.pieces;
    if (y !== null && target !== null) this.scroll.scroll_to_item(target, "center");
    this.goal = null;
    const look = { t, colors, font, size, pitch: layout.pitch };
    return v_flex()
      .id("code")
      .flex_1()
      .min_h(0)
      .relative()
      .overflow_hidden()
      .map((el) => (this.link || this.points ? el.cursor_pointer() : el.cursor_text()))
      .on_size_change((now, cx) => {
        const room = now.height / zoom();
        if (Math.abs(room - this.room) < 0.5) return;
        const first = !this.room;
        this.room = room;
        if (first) this.goal ??= goal; // Without its height nobody knew where that is.
        cx.notify();
      })
      .on_mouse_down("left", (e, cx) => {
        if (takes(e, cx)) return;
        this.press(e, cx);
        press(e, cx);
      })
      .on_window_mouse_move((e, cx) => {
        this.drag(e, cx);
        moved(e, cx);
      })
      .on_window_mouse_up("left", (_e, cx) => {
        const { drags, caret, anchor } = this;
        this.drop(cx);
        if (drags?.click && caret.line === anchor.line && caret.at === anchor.at) clicked(caret.line, cx);
      })
      .on_scroll_wheel((e, cx) => {
        this.sideways(e.delta.x / zoom(), cx);
        if (e.delta.y) scrolled(cx);
      })
      .child(this.ruler(font, size))
      .child(
        v_virtual_list(
          "code-lines",
          sizes.length,
          sizes,
          (i) => `${i}`,
          ({ start, end }) => {
            const out = [];
            for (let i = start; i < end; i++) out.push(this.piece(look, starts[i], sizes[i]));
            return out;
          },
        )
          .size_full()
          .track_scroll(this.scroll)
          .overflow_y_scroll(),
      )
      .children(scrollBar(t, "code-lines", this.scroll))
      .children(this.sideBar(t))
      .children(over(this));
  }

  // How wide a letter is and how tall a row, which only drawing some says. It's out of sight.
  ruler(font, size) {
    return div()
      .absolute()
      .top(0)
      .left(0)
      .size(1)
      .overflow_hidden()
      .opacity(0)
      .child(
        div()
          .absolute()
          .top(0)
          .left(0)
          .whitespace_nowrap()
          .map(font)
          .text_size(size)
          .line_height(`${rowAsked()}px`)
          .on_size_change((now, cx) => {
            const letter = now.width / zoom() / RULER.length,
              had = codePitch();
            measured = { font: fontNow(), letter, row: rowOf(), pitch: now.height / zoom() / ROWS };
            if (Math.abs(letter - this.letter) < 0.001 && Math.abs(codePitch() - had) < 0.001) return;
            this.letter = letter;
            cx.notify();
          })
          .child(RULED),
      );
  }

  // Everything from `y` on, `tall` px of it.
  piece(look, y, tall) {
    const { layout, code } = this,
      { pitch, t } = look,
      box = div().relative().w_full().h(tall).overflow_hidden(),
      behind = [],
      words = [],
      numbers = [];
    let row = layout.at(y).row;
    for (const last = layout.at(y + tall - 1).row; row <= last;) {
      // The rows up to the next thing that stands between two of them.
      const under = layout.under.find((one) => one.row >= row),
        to = Math.min(last, under?.row ?? last) + 1,
        top = layout.topOf(row) - y;
      const { texts, odd, numbers: said } = code.texts(row, to);
      const put = (el, text) => el.absolute().top(top).left(0).whitespace_nowrap().child(text);
      behind.push(...this.litUp(look, row, to, top));
      numbers.push(put(div(), said).left(LEFT).text_color(t.muted));
      words.push(...this.picked(look, row, to, top), ...this.guides(look, row, to, top));
      words.push(...this.linked(look, row, to, top), ...this.waved(look, row, to, top));
      for (const [kind, text] of texts) words.push(put(div(), text).text_color(look.colors[kind]));
      for (const one of odd)
        words.push(
          h_flex()
            .absolute()
            .top(top + one.row * pitch)
            .left(one.indent * this.letter)
            .h(pitch)
            .whitespace_nowrap()
            .children(one.pieces.map(({ text, kind }) => div().flex_none().text_color(look.colors[kind]).child(text))),
        );
      words.push(...this.foundNow(look, row, to, top));
      for (const one of code.squares(row, to))
        words.push(
          colorSquare(t, one.color)
            .absolute()
            .top(top + (one.row - row) * pitch + Math.round((pitch - SQUARE) / 2))
            .left(Math.round(one.across * this.letter) + SQUARE_IN),
        );
      if (under && under.row < to) {
        // The lines at each step in go on past it.
        for (let k = code.deepAt(under.line, this.indent) - 1; k > 0; k--)
          words.push(this.guide(t, k, under.at - y, under.height));
        box.child(
          div()
            .absolute()
            .top(under.at - y)
            .left(0)
            .right(0)
            .h(under.height)
            .child(under.draw(look, this)),
        );
      }
      row = to;
    }
    return box
      .map(look.font)
      .text_size(look.size)
      .line_height(`${pitch}px`)
      .children(behind)
      .children(numbers)
      .child(
        div()
          .absolute()
          .top(0)
          .bottom(0)
          .left(this.codeLeft)
          .right(0)
          .overflow_hidden()
          .child(div().absolute().top(0).bottom(0).left(-this.left).w(100_000).children(words)),
      );
  }
  // The line a card is about, or the one you were taken to: across the view, with round ends.
  litUp({ t, pitch }, from, to, top) {
    const whole = this.wholeLine();
    return [
      [this.lit, t.hover],
      [whole, t.selected],
    ].flatMap(([line, color]) => {
      if (line === null || line >= this.code.count || (line === this.lit && line === whole && color === t.hover))
        return [];
      const start = this.code.rowOf(line),
        past = this.code.rowOf(line + 1),
        first = Math.max(from, start),
        end = Math.min(to, past);
      if (end <= first) return [];
      return [
        lineShape(div(), { above: first > start, below: end < past })
          .absolute()
          .top(top + (first - from) * pitch)
          .left(CODE_LINE.side)
          .right(CODE_LINE.side)
          .h((end - first) * pitch)
          .bg(color),
      ];
    });
  }
  // The line you were taken to, which is picked from its first letter to its last, or null. One you swept over yourself hugs its words, or it
  // would jump to another shape at its last letter.
  wholeLine() {
    if (this.caret !== this.went) return null;
    const [a, b] = inOrder(this.anchor, this.caret);
    return a.line === b.line && a.at === 0 && b.at > 0 && b.at === this.code.raw(a.line).length ? a.line : null;
  }
  // A line under the name you'd go from, in the name's own color.
  linked({ pitch, colors }, from, to, top) {
    if (!this.link) return [];
    const { code } = this,
      { line, from: at, to: end } = this.link,
      drawn = code.drawnAt(line, at),
      { row, across } = code.placeOf(line, drawn);
    if (row < from || row >= to) return [];
    let left = drawn;
    const { kind } = code.tokensOf(line).find(({ text }) => (left -= text.length) < 0) ?? { kind: "plain" };
    return [
      div()
        .absolute()
        .top(top + (row - from) * pitch + pitch - 2)
        .left(across * this.letter)
        .w((end - at) * this.letter)
        .h(1)
        .bg(colors[kind]),
    ];
  }
  // A wavy one under what's wrong, as far as the end of the row it starts in. Herdr draws one only under text, so it's under spaces.
  waved({ t, pitch, size }, from, to, top) {
    const { code } = this;
    return this.waves.flatMap(({ line, at, to: end, isWarning }) => {
      if (line >= code.count) return [];
      const start = code.drawnAt(line, at),
        { row, across } = code.placeOf(line, start);
      if (row < from || row >= to) return [];
      const last = code.part(line, row - code.rowOf(line)).to,
        long = Math.max(1, Math.min(code.drawnAt(line, end), last, code.line(line).length) - start);
      return [
        div()
          .absolute()
          .top(top + (row - from) * pitch)
          .left(across * this.letter)
          .h(pitch)
          .whitespace_nowrap()
          .text_size(size)
          .text_color(isWarning ? t.changed : t.error)
          .underline()
          .text_decoration_wavy()
          .child("\u00a0".repeat(long)),
      ];
    });
  }
  // What's picked, behind the words.
  picked({ t, pitch }, from, to, top) {
    const [a, b] = inOrder(this.anchor, this.caret);
    if ((a.line === b.line && a.at === b.at) || this.wholeLine() !== null) return []; // A whole line has its own fill (litUp).
    const shape = (el, { row, at, over, under }) => freeCorners(el, at, over(row), under(row));
    return this.band(a, b, t.selection, { from, to, top, pitch }, shape);
  }
  // What was found, over the words, since a comment's gray doesn't read on it. The one a search is at has an edge, as in Changes and a doc.
  foundNow({ t, pitch }, from, to, top) {
    if (!this.marks) return [];
    const { code } = this,
      rows = { from, to, top, pitch },
      out = [],
      looks = lookOf(t).marks;
    const put = ({ line, from: start, to: end }, look) => {
      const [first, past] = [start, end].map((at) => code.drawnAt(line, at));
      out.push(
        ...this.band({ line, at: start }, { line, at: end }, null, rows, (el, { row }) => {
          const part = code.part(line, row - code.rowOf(line));
          return el
            .whitespace_nowrap()
            .text_color(t.foreground)
            .child(codeMark(look))
            .child(code.line(line).slice(Math.max(first, part.from), Math.min(past, part.to)));
        }),
      );
    };
    const { hits, at } = this.marks,
      first = this.startOf(from),
      last = this.startOf(to),
      // Where lines don't wrap, one can have far more of them past the sides.
      seen = this.wraps ? null : [this.left / this.letter - 1, (this.left + this.width) / this.letter + 1];
    for (let i = firstFrom(hits, first.line, first.at); i < hits.length; i++) {
      const { line, from: start, to: end } = hits[i];
      if (line > last.line || (line === last.line && start >= last.at)) break;
      if (seen) {
        const { across } = this.code.placeOf(line, this.code.drawnAt(line, start));
        if (across > seen[1] || across + 2 * (end - start) < seen[0]) continue;
      }
      put(hits[i], i === at ? looks.now : looks.found);
    }
    return out;
  }
  // The letter a row starts with, or the file's end.
  startOf(row) {
    const { code } = this;
    if (row >= code.rows) return { line: code.count, at: 0 };
    const line = code.lineAt(row),
      nth = row - code.rowOf(line);
    return { line, at: nth ? code.rawAt(line, code.part(line, nth).from) : 0 };
  }
  // From one letter to another, over the rows between `from` and `to`. `dress` finishes each row's, by the `row`, where it's `at`, and where the
  // ones `over` and `under` it are.
  band(a, b, color, { from, to, top, pitch }, dress) {
    const { code } = this,
      first = code.placeOf(a.line, code.drawnAt(a.line, a.at)),
      last = code.placeOf(b.line, code.drawnAt(b.line, b.at)),
      out = [];
    const placed = (row) => {
      if (row < first.row || row > last.row) return null;
      const line = code.lineAt(row),
        part = code.part(line, row - code.rowOf(line)),
        end = code.placeOf(
          line,
          Math.min(part.to === Infinity ? code.line(line).length : part.to - 1, code.line(line).length),
        ),
        left = row === first.row ? first.across : part.indent,
        // A line that goes on into the next is lit a little past its end, so an empty one shows too.
        right = row === last.row ? last.across : end.across + (part.to === Infinity ? 0.6 : 1);
      return right > left ? { left, right } : null;
    };
    const over = (row) => placed(row - 1),
      under = (row) => placed(row + 1);
    for (let row = Math.max(from, first.row); row < Math.min(to, last.row + 1); row++) {
      const at = placed(row);
      if (at)
        out.push(
          dress(
            div()
              .absolute()
              .top(top + (row - from) * pitch)
              .left(at.left * this.letter)
              .w((at.right - at.left) * this.letter)
              .h(pitch)
              .when(Boolean(color), (e) => e.bg(color)),
            { row, at, over, under },
          ),
        );
    }
    return out;
  }
  guide(t, nth, top, tall) {
    return div()
      .absolute()
      .top(top)
      .left(nth * this.indent * this.letter)
      .w(1)
      .h(tall)
      .opacity(0.7)
      .bg(t.border);
  }
  // The thin lines at each step in, as Herdr's box has them.
  guides({ t, pitch }, from, to, top) {
    const { code, indent } = this,
      out = [],
      open = [];
    const close = (depth, row) => {
      while (open.length > depth) {
        const began = open.pop();
        // The first would stand right beside the numbers.
        if (!open.length) continue;
        out.push(this.guide(t, open.length, top + (began - from) * pitch, (row - began) * pitch));
      }
    };
    let row = from;
    for (let line = code.lineAt(from); row < to; line++) {
      const deep = code.deepAt(line, indent);
      close(deep, row);
      while (open.length < deep) open.push(row);
      row = code.rowOf(line + 1);
    }
    close(0, to);
    return out;
  }

  // ---- sideways, where lines don't wrap

  furthest() {
    if (this.wraps || !this.width) return 0;
    return Math.max(0, Math.ceil(this.code.most * this.letter + RIGHT - (this.width - this.codeLeft)));
  }
  sideways(by, cx) {
    const next = Math.max(0, Math.min(this.furthest(), Math.round(this.left - by)));
    if (!by || next === this.left) return;
    this.left = next;
    cx.notify();
  }
  sideBar(/** @type {Drawn} */ t) {
    const most = this.furthest();
    if (!most) return [];
    const run = this.width - this.codeLeft - 12,
      long = Math.max(48, (run * run) / (run + most));
    return [
      div()
        .id("code-sideways")
        .absolute()
        .bottom(1)
        .left(this.codeLeft + ((run - long) * Math.min(most, this.left)) / most)
        .w(long)
        .h(12)
        .cursor_pointer()
        .on_mouse_down("left", (e, cx) => {
          this.pulls = { x: e.position.x, from: this.left, by: most / Math.max(1, run - long) };
          cx.stop_propagation();
        })
        .child(div().absolute().bottom(1).left(0).right(0).h(4).rounded(2).bg(`${t.dim}99`)),
    ];
  }

  // ---- picking words

  // Where in the file the pointer is, as { line, at }, with `row` and `under` as the layout has them. `on` is whether it's on a letter.
  spot(e) {
    if (!e.local_position || !this.layout) return null;
    const { x, y } = e.local_position,
      found = this.layout.at(y / zoom() + this.y),
      across = (x / zoom() - this.codeLeft + this.left) / this.letter,
      { line, at, over } = this.code.letterAt(found.row, across);
    return { ...found, line, at: this.code.rawAt(line, at), over: over && !found.past, across };
  }
  press(e, cx) {
    const spot = this.spot(e);
    if (!spot || spot.under || e.local_position.x / zoom() > this.width - 14) return;
    const at = { line: spot.line, at: spot.at };
    if (e.click_count === 2) {
      const word = this.code.wordAt(at);
      this.anchor = word ? { line: word.line, at: word.from } : at;
      this.caret = word ? { line: word.line, at: word.to } : at;
      this.drags = null;
    } else {
      this.caret = at;
      if (!e.modifiers?.shift) this.anchor = at;
      this.drags = { click: !e.modifiers?.shift };
    }
    cx.notify();
  }
  drag(e, cx) {
    if (this.pulls) {
      const { x, from, by } = this.pulls;
      if (e.pressed_button !== "left") this.pulls = null;
      else this.sideways(this.left - from - ((e.position.x - x) / zoom()) * by, cx);
      return;
    }
    if (!this.drags) return;
    // Let go outside the window, Herdr says nothing until the pointer is back.
    if (e.pressed_button !== "left") {
      this.drop(cx);
      return;
    }
    this.drags.last = e;
    this.reach(e, cx);
    const past = this.pastEdge(e);
    if (past && !this.drags.pulling) this.pull(cx);
  }
  drop(cx) {
    this.pulls = null;
    if (!this.drags) return;
    this.drags = null;
    cx.notify();
  }
  reach(e, cx) {
    const spot = this.spot(e);
    if (!spot || (spot.line === this.caret.line && spot.at === this.caret.at)) return;
    this.caret = { line: spot.line, at: spot.at };
    cx.notify();
  }
  pastEdge(e) {
    const y = (e.local_position?.y ?? 0) / zoom();
    return y < 0 ? y : Math.max(0, y - this.height);
  }
  // The further past the edge, the faster it goes.
  pull(cx) {
    const { drags } = this;
    drags.pulling = true;
    cx.timer.after(PULL_MS, (cx) => {
      drags.pulling = false;
      if (this.drags !== drags || this.gone) return;
      const past = this.pastEdge(drags.last);
      if (!past) return;
      this.by(Math.sign(past) * this.layout.pitch * Math.min(6, 1 + Math.floor(Math.abs(past) / 24)), cx);
      this.reach(drags.last, cx);
      this.pull(cx);
    });
  }
  by(px, cx) {
    const most = Math.max(0, this.layout.total - this.height);
    this.goTo(Math.min(most, this.y + px));
    cx.notify();
  }

  // The keys a page has. Says whether it was one of them.
  key(e, cx) {
    if (!this.layout) return false;
    const mod = /^(?:ctrl|cmd)-(\w)$/.exec(e.keystroke)?.[1],
      page = Math.max(this.layout.pitch, this.height - 2 * this.layout.pitch);
    if (mod === "a") {
      this.anchor = { line: 0, at: 0 };
      this.caret = this.code.end();
    } else if (mod === "c") {
      const words = this.words();
      if (!words) return false;
      cx.write_to_clipboard(words);
    } else {
      const by = {
        down: 3 * this.layout.pitch,
        up: -3 * this.layout.pitch,
        pagedown: page,
        pageup: -page,
        home: -Infinity,
        end: Infinity,
      }[e.keystroke];
      if (!by) return false;
      this.by(by, cx);
    }
    cx.notify();
    return true;
  }
  words() {
    return this.code.words(this.anchor, this.caret);
  }
}
