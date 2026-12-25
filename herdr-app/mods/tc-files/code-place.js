// Your place in the open file, as the reading view (code-view.js) gives way to Herdr's code box to type in, and as it comes back. That box
// neither says how far it's scrolled nor can be told.
//
// It does bring its caret into view, by the least it has to: a line under its foot ends up right on it. So it's first drawn unseen, just so
// tall that the last whole line of your view, brought to its foot, puts all the others where you had them. Then it's given its full
// height, which moves nothing. From there on it's followed: what the wheel does, and where the caret goes.

import { div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { settings } from "herdr";
import { BAR } from "./shared/look.js";
import { TOP, codePitch } from "./code-view.js";

const zoom = () => settings().zoom ?? 1;
const UNSEEN = 0.001; // Herdr doesn't lay out what has no opacity at all.
// A box that Herdr never says it drew, as in a window that's hidden, is taken as drawn after this many looks.
const LOOKS = 40,
  LOOK_MS = 8;

// What's typed so far with one more key, or null for a key that types nothing.
export function keysWith(keys, e) {
  if (e.modifiers?.platform || (e.modifiers?.control && !e.modifiers.alt)) return null;
  if (e.key === "backspace") return keys.slice(0, -1);
  if (e.key === "enter") return `${keys}\n`;
  return e.key_char ? keys + e.key_char : null;
}

export class CodePlace {
  constructor(code, { height = 0 } = {}) {
    this.code = code;
    this.height = height;
    this.view = this.done = this.at = undefined; // Who asked for it, and where its caret goes, once it has (`arrive`).
    this.y = 0;
    this.fresh = true; // It starts at its top, and brings its caret into view by the least it has to.
    this.ops = [];
    this.keys = "";
    this.step = 0;
    this.drawn = -1;
  }

  // ---- in

  // Puts the box where `view` is, then gives it the caret: at `at`, as { start, end }, or where the view has it. `done` is called once it's there. Says
  // whether you had typed by then.
  async arrive(view, at, cx, done) {
    const { code } = this,
      pitch = codePitch();
    Object.assign(this, { view, done, at: at ?? caretIn(view) });
    await null; // Who asked for it is still at that.
    if (!this.view) return;
    // It has just opened, or Find's bar has gone from over it, and its place is known only once it's drawn.
    if ((!view.layout || view.goal) && !(await this.draws(cx))) return;
    Object.assign(this, { y: view.y, height: view.height, fresh: false });
    if (!at) this.at = caretIn(view);
    const lines = view.code.plain();
    // The line you're about to type in stays where it is.
    if (view.layout) this.y = view.boxY(heldLine(view, lines.placeIn(this.at.end).line));
    const last = view.layout ? Math.min(lines.rows, Math.floor((this.y + this.height - TOP) / pitch)) : 0;
    if (this.y >= 1 && last > 0) {
      this.small = last * pitch - this.y + TOP;
      if (!(await this.draws(cx))) return;
      const line = lines.lineAt(last - 1),
        { from } = lines.part(line, last - 1 - lines.rowOf(line)),
        at = lines.offsetOf({ line, at: lines.rawAt(line, from) });
      code.set_selected_range({ start: at, end: at });
      if (!(await this.draws(cx))) return;
      this.small = null;
    }
    this.hand(code);
    cx.notify();
    return this.keys !== "";
  }
  // `goes` is false for one that's about to go, which only has to have what you typed.
  hand(code, goes = true) {
    this.leave();
    code.set_selected_range(this.at);
    if (goes) this.done();
    if (this.keys) code.replace(this.keys);
  }
  get arriving() {
    return Boolean(this.view);
  }
  // Waits until what's to be drawn now has been. False once another file or box is there.
  async draws(cx) {
    const step = ++this.step;
    cx.notify();
    for (let i = 0; i < LOOKS && this.drawn < step; i++) {
      await cx.sleep(LOOK_MS);
      if (!this.view) return false;
    }
    return true;
  }
  leave() {
    this.view?.release();
    this.view = null;
  }
  // What you type before the box has the keyboard, which takes two frames. Says whether it took the key.
  key(e) {
    const keys = this.arriving ? keysWith(this.keys, e) : null;
    if (keys !== null) this.keys = keys;
    return keys !== null;
  }

  // `box` is Herdr's, and what's over it hears the wheel before it does, and lets everything through.
  draw(t, cx, box, drawView) {
    const { arriving, small, step } = this;
    return v_flex()
      .flex_1()
      .min_h(0)
      .relative()
      .on_size_change((now) => {
        this.height = now.height / zoom();
      })
      .child(
        (arriving ? v_flex().absolute().top(0).left(0).right(0).opacity(UNSEEN) : v_flex().flex_1().min_h(0))
          .when(arriving, (e) => (small ? e.h(small) : e.bottom(0)))
          .child(box),
      )
      .child(
        arriving
          ? v_flex().absolute().inset_0().child(drawView(this.view))
          : div()
              .absolute()
              .inset_0()
              .on_scroll_wheel((e) => this.wheel(e))
              .on_mouse_down("left", (e, cx) => this.press(e, cx)),
      )
      .children(
        arriving
          ? [
              div()
                .id(`code-place-${step}`)
                .absolute()
                .size(1)
                .on_size_change(() => {
                  this.drawn = step;
                }),
            ]
          : [],
      );
  }

  // ---- followed

  // For another box in this one's place.
  next(code) {
    if (this.arriving) this.hand(code);
    return new CodePlace(code, this);
  }
  wheel(e) {
    // A mouse counts in lines, which are the box's own. The pixels it comes with are the window's lines.
    const by = -(e.delta_lines ? e.delta_lines.y * codePitch() : e.delta.y / zoom()),
      at = this.code.selected_range().end,
      last = this.ops.at(-1);
    if (!by) return;
    if (last?.by && last.at === at && last.by > 0 === by > 0) last.by += by;
    else this.ops.push({ at, by });
  }
  press(e, cx) {
    if (!e.local_position) return;
    const y = e.local_position.y / zoom(),
      { code } = this;
    // The box hears it only after this, and puts its caret there.
    cx.timer.after(LOOK_MS * 2, () => {
      try {
        this.ops.push({ at: code.selected_range().end, y });
      } catch {
        // It was let go meanwhile.
      }
    });
  }
  // Puts `view`, which has its words as they are now, where it is.
  leaveTo(view) {
    const lines = view.code.plain(),
      { end } = this.code.selected_range(),
      y = follow(this, [...this.ops, { at: end }], lines, { height: this.height - TOP, pitch: codePitch() }),
      row = Math.ceil(y / codePitch());
    const { line } = lines.placeIn(end),
      own = lines.rowOf(line),
      isSeen = own >= row && (own + 1) * codePitch() <= y + this.height - TOP;
    view.goToBox(y, isSeen ? line : lines.lineAt(Math.min(row, lines.rows - 1)));
  }
}

const heldLine = (view, line) => (view.sees(line) ? line : view.firstSeen());

// Where the caret goes with the pencil: where you last pressed, or the first line in view. What was picked is let go, or the first key would
// take it. The bar that comes under the code covers the last lines.
function caretIn(view) {
  const { start } = view.selected_range(),
    { line } = view.code.placeIn(start),
    at =
      !view.layout || view.sees(line, BAR) || (!start && view.y < TOP)
        ? start
        : view.code.offsetOf({ line: view.firstSeen(), at: 0 });
  return { start: at, end: at };
}

// What the box did, step by step, as its own code does it (reveal_row_f64 in gpui-kit's element.rs, 0.1.21): `by` is a turn of the wheel,
// `y` is a press at that height, and `at` where the caret was then.
export function follow({ y: from, fresh = false }, ops, lines, { height, pitch }) {
  const most = Math.max(0, lines.rows * pitch - height + Math.max(height / 2, 3 * pitch)),
    within = (y) => Math.max(0, Math.min(most, y)),
    pad = Math.min(height / 2, (height / pitch < 24 ? 1 : 3) * pitch);
  let y = within(from),
    first = fresh;
  for (const { at, by = 0, y: pressed } of ops) {
    const place = lines.placeIn(at),
      { row } = lines.placeOf(place.line, lines.drawnAt(place.line, place.at)),
      top = row * pitch;
    if (pressed !== undefined) {
      const seen = Math.floor((pressed - TOP + y) / pitch),
        // The end of a row that goes on is the start of the next one too.
        isEdge = seen === row - 1 && lines.lineAt(seen) === place.line;
      if (seen < lines.rows && !isEdge) y = within(y + (row - seen) * pitch);
    } else if (top < y || top + pitch > y + height) {
      const room = first ? 0 : pad;
      y = within(top < y ? top - room : top + Math.max(pitch, room) - height);
    }
    first = false;
    y = within(y + by);
  }
  return y;
}
