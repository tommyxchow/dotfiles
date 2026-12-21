// What resting the pointer on something opens: a card on a row, for what is worth more than a line, and a tooltip
// (`Tips`), a few words that name an icon button or give a cut name in full. Herdr's own `.tooltip()` is one plain
// string in a look we can't change, so it's left for the rows of a virtual list, which take no handlers.

import { div } from "gpui-kit";
import { v_flex, HoverCard } from "gpui-base";
import { TEXT, ROW, lookOf } from "./look.js";
import { pop, GONE_MS, NEXT } from "./motion.js";

// Wide enough for a sentence to run about eight words a line, and narrower than a half-window pane.
const WIDTH = 340;
// Past the 8px a sidebar keeps beside its rows, and 4 more, as the card above a row keeps.
const BESIDE = 12;

// How long a pointer rests on a row before its card opens, and how long the card outlasts it.
// `SOON` into the rest it's likely to open, which is when to fetch what it says, so it's there by then.
const OPEN = 600, SOON = 200, CLOSE = 300;

// The cards of one view's rows. The first waits for the pointer to rest. From then on moving to
// another row swaps the card at once, and once the pointer has left the rows the next one waits again.
// The kit owns when a card opens and closes, never says that it did, and reads its delays from the
// last draw, so this follows the pointer on its own and draws the rows again when they change.
// The first card fades in and rises out of its row, and the last one fades as it goes. One that takes
// another's place is simply there, since a card that moved on every row would tire the eye.
export class HoverCards {
  // `close` is how long what opens outlasts the pointer, and `open` how long it rests first.
  constructor(close = CLOSE, open = OPEN) { this.close = close; this.open = open; this.on = null; this.over = new Set(); this.warm = false; this.turn = 0; this.closed = new Map(); this.up = false; this.opening = { id: null, count: 0 }; }

  // Which opening of `id`'s card this is, for what is worth fetching again each time, or null until it's about to open.
  openingOf(id) { return this.opening.id === id ? this.opening.count : null; }
  opens(id) { this.opening = { id, count: this.opening.count + 1 }; }

  // `trigger` keeps its own clicks, and takes no tooltip, which would open as well. The card opens
  // above it, with `beside` to its right, where a sidebar's card covers none of the rows around it, or with `below` under it,
  // for a row whose own picture is above it.
  // `content` can be a function, which only the card in use calls, since every draw builds what it's given.
  card(id, t, trigger, content, { width = WIDTH, beside = false, below = false } = {}) {
    const inside = typeof content !== "function" ? content : this.on === id ? content() : null;
    return this.float(id, trigger, beside ? "left_center" : below ? "top_left" : "bottom_left", inside && ((over) => pop(v_flex(), this.up, beside ? { left: -6 } : { top: below ? -6 : 6 }).id(`${id}-inside`).on_hover(over).w(width)
      .when(beside, (el) => el.ml(BESIDE)).when(below, (el) => el.mt(4)).when(!beside && !below, (el) => el.mb(4)).px(14).py(12).gap(8).rounded(lookOf(t).box).border_1().border_color(lookOf(t).line).bg(t.popover).shadow_lg()
      .text_size(TEXT).line_height(1.45).text_color(t.foreground).child(inside)));
  }

  // `anchor` is the part of what opens that's held to the trigger, and `draw` makes it from its hover handler, or is
  // null with nothing to say yet: it has no edge or padding either then, so it can never show as an empty bar.
  float(id, trigger, anchor, draw) {
    // A card whose row the pointer left for another is drawn under a new name, which the kit takes for
    // one that never opened. Left to close by itself it would stay up over the next one.
    const turn = this.closed.get(id), name = turn ? `${id}-card-${turn}` : `${id}-card`, over = (part) => (on, cx) => (on ? this.enter(id, part, cx) : this.leave(id, part, cx));
    return div().id(`row-${id}`).flex_none().on_hover(over("row"))
      .child(HoverCard.new(name).anchor(anchor).open_delay(this.warm ? 0 : this.open).close_delay(this.close).trigger(trigger).content(draw ? draw(over("card")) : div()));
  }

  // Whether `id`'s card is up or about to be, for one that's a lot to draw while nobody sees it.
  live(id) { return this.on === id && (this.warm || this.over.size > 0); }

  // For a row that goes away or loses its card under the pointer, which Herdr then never says has left it.
  reset() { this.on = null; this.over.clear(); this.warm = false; this.up = false; this.turn++; }

  // Takes down what's open, for a press on what opened it, or for a click in it that takes you away. It's emptied and never drawn under a new name, which would
  // rename the control inside it too, and Herdr would then have no click for the press.
  hide(cx) {
    if (!this.on) return;
    this.reset();
    cx.notify();
  }

  enter(id, part, cx) {
    const turn = ++this.turn;
    if (this.on !== id) {
      if (this.on) this.closed.set(this.on, turn);
      this.on = id;
      this.over.clear();
      if (this.warm) this.opens(id);
      cx.notify();
    }
    this.over.add(part);
    if (this.warm && !this.up) { this.up = true; cx.notify(); } // Caught on its way out.
    // Once the kit has it up, since what it opens already in place has nothing to rise from.
    if (!this.warm) cx.timer.after(SOON, (cx) => { if (turn === this.turn) { this.opens(id); cx.notify(); } });
    if (!this.warm) cx.timer.after(this.open, (cx) => {
      if (turn !== this.turn) return;
      this.warm = true; cx.notify();
      cx.timer.after(NEXT, (cx) => { if (this.warm && this.on === id && !this.up) { this.up = true; cx.notify(); } });
    });
  }

  // The words stay, since the card is still up for a moment and the pointer may be on its way to it.
  // One quick move can reach the card before it's said to have left the row.
  leave(id, part, cx) {
    if (this.on !== id || !this.over.delete(part) || this.over.size) return;
    const turn = ++this.turn;
    cx.timer.after(this.close - GONE_MS, (cx) => { if (turn === this.turn && this.up) { this.up = false; cx.notify(); } });
    cx.timer.after(this.close, (cx) => { if (turn === this.turn && this.warm) { this.warm = false; cx.notify(); } });
  }
}

// The tooltips of one view's controls. The first waits for the pointer to rest and fades in; along a row of buttons
// the next ones are simply there. Make one in init(), and call `hide` when a control is pressed, since what it
// names has just been used and what it opens would come up under it.
const TIP_CLOSE = 160; // Past the time a pointer takes over the gap between two buttons.
const TIP_WIDTH = 320, TIP_GAP = 6;
export class Tips extends HoverCards {
  constructor() { super(TIP_CLOSE); }

  // `anchor` is the part of the tooltip held to the control: "top_left" hangs it below, starting where the control
  // does, "top_right" ends where it does, for one near the right edge, and "bottom_left" sets it above. With no
  // `label` the control is drawn the same and nothing opens, so one that comes and goes never moves anything.
  tip(id, t, trigger, label, anchor = "top_left") {
    const { corner, line } = lookOf(t), below = anchor.startsWith("top");
    return this.float(id, trigger, anchor, label && this.on === id && (() => pop(div(), this.up, { top: below ? -4 : 4 }).id(`${id}-tip`).when(below, (e) => e.mt(TIP_GAP)).when(!below, (e) => e.mb(TIP_GAP))
      .min_h(ROW).max_w(TIP_WIDTH).px(9).py(4).rounded(corner).border_1().border_color(line).bg(t.popover).shadow_md().text_size(TEXT).line_height("18px").text_color(t.foreground).child(label)));
  }
}
