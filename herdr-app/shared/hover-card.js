// What resting the pointer on a row opens: a card, for what is worth more than a line. A few words that name an icon
// or give a cut name in full are a tooltip (tip.js).

import { div } from "gpui-kit";
import { v_flex, HoverCard, Popup, ScrollHandle } from "gpui-base";
import { settings } from "herdr";
import { FADE_PX, afterScroll, fadeEdges, fades } from "./fade.js";
import { TEXT, lookOf } from "./look.js";
import { pop, GONE_MS, NEXT } from "./motion.js";

// Wide enough for a sentence to run about eight words a line, narrower than a half-window pane, and what makes the six
// steps in an agent's card come out one width, to the pixel.
const WIDTH = 339;
// Past the 8px a sidebar keeps beside its rows, and 4 more, as the card above a row keeps.
const BESIDE = 12;
// As tall as one gets, about 22 lines, and the room it leaves above and below in a window shorter than that. What says
// more scrolls inside, since a card past the window's edge hides its end with no way to reach it.
const TALL = 480, CLEAR = 16, PAD_X = 14, PAD_Y = 12;
export const CARD_SIDE = PAD_X + 1; // What the padding and the edge take of its width on each side.
const tallest = () => { const high = globalThis.window?.viewport_size?.().height; return high ? Math.min(TALL, Math.floor(high / (settings()?.zoom ?? 1)) - 2 * CLEAR) : TALL; };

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
  // `close` is how long a card outlasts the pointer, and `open` how long it rests first.
  constructor(close = CLOSE, open = OPEN) { this.close = close; this.open = open; this.on = null; this.over = new Set(); this.warm = false; this.turn = 0; this.closed = new Map(); this.up = false; this.scroll = ScrollHandle.new(); this.faded = ""; this.opening = { id: null, count: 0 }; }

  // Which opening of `id`'s card this is, for what is worth fetching again each time, or null until it's about to open.
  openingOf(id) { return this.opening.id === id ? this.opening.count : null; }
  opens(id) { this.opening = { id, count: this.opening.count + 1 }; }

  // `trigger` keeps its own clicks, and takes no tooltip, which would open as well. The card opens
  // above it, with `beside` to its right, where a sidebar's card covers none of the rows around it, or with `below` under it,
  // for a row whose own picture is above it.
  // `content` can be a function, which only the card in use calls, since every draw builds what it's given.
  card(id, t, trigger, content, { width = WIDTH, beside = false, below = false } = {}) {
    const inside = typeof content !== "function" ? content : this.on === id ? content() : null;
    const draw = inside && ((over) => pop(v_flex(), this.up, beside ? { left: -6 } : { top: below ? -6 : 6 }).id(`${id}-inside`).on_hover(over).w(width)
      .when(beside, (el) => el.ml(BESIDE)).when(below, (el) => el.mt(4)).when(!beside && !below, (el) => el.mb(4)).rounded(lookOf(t).box).border_1().border_color(lookOf(t).line).bg(t.popover).shadow_lg()
      .text_size(TEXT).line_height(1.45).text_color(t.foreground).child(this.within(id, t, inside)));
    return beside ? this.level(id, trigger, draw) : this.float(id, trigger, below ? "top_left" : "bottom_left", draw);
  }

  // Draws the fades again once the card's sizes or its place are known, when they changed.
  fadeSoon(cx) { afterScroll(cx, (cx) => { if (fadeEdges(this.scroll) !== this.faded) cx.notify(); }); }

  // What a card says, which scrolls once it's taller than a card gets, with a fade where it's cut.
  within(id, t, inside) {
    return div().relative().child(v_flex().id(`${id}-says`).max_h(tallest() - 2).overflow_y_scroll().track_scroll(this.scroll)
      .on_scroll_wheel((_e, cx) => this.fadeSoon(cx))
      // Kept at its own height, or it's squeezed to the card's and there's nothing to scroll.
      // The padding is on what scrolls: on the list itself, in a card, some of it counts twice and the end is blank.
      .child(v_flex().flex_none().px(PAD_X).py(PAD_Y).child(inside)))
      // In from the round corners, which a square fade would stick out of.
      .child(div().id(`${id}-fades`).absolute().top(0).bottom(0).left(PAD_X / 2).right(PAD_X / 2).children(fades(t.popover, this.faded = fadeEdges(this.scroll), FADE_PX, false)));
  }

  // One beside its row, starting level with the row's top, so the eye goes straight across to its title and it never
  // reaches up over the tabs. The kit's own hover card can only center there, and one on a row near the window's top was
  // pushed up over them. So this is the bare surface under it, held to the row's top right corner, and up while
  // the pointer says so. Near the window's bottom the kit moves it up, as far as it needs to be whole.
  level(id, trigger, draw) {
    const over = this.overs(id), up = Boolean(draw) && this.on === id && this.warm;
    return div().id(`row-${id}`).relative().flex_none().on_hover(over("row")).child(trigger)
      .child(Popup.new(`${id}-card`, div().w(0).h(0)).absolute().top(0).right(0).anchor("top_left").when(up, (el) => el.content(draw(over("card")))));
  }

  // `anchor` is the part of what opens that's held to the trigger, and `draw` makes it from its hover handler, or is
  // null with nothing to say yet: it has no edge or padding either then, so it can never show as an empty bar.
  float(id, trigger, anchor, draw) {
    // A card whose row the pointer left for another is drawn under a new name, which the kit takes for
    // one that never opened. Left to close by itself it would stay up over the next one.
    const turn = this.closed.get(id), name = turn ? `${id}-card-${turn}` : `${id}-card`, over = this.overs(id);
    return div().id(`row-${id}`).flex_none().on_hover(over("row"))
      .child(HoverCard.new(name).anchor(anchor).open_delay(this.warm ? 0 : this.open).close_delay(this.close).trigger(trigger).content(draw ? draw(over("card")) : div()));
  }
  // What follows the pointer on and off `id`'s row and its card.
  overs(id) { return (part) => (on, cx) => (on ? this.enter(id, part, cx) : this.leave(id, part, cx)); }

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
    // Each opens at its top, the one you just left included.
    if (this.on !== id || (!this.warm && !this.over.size)) this.scroll = ScrollHandle.new();
    if (this.on !== id) {
      if (this.on) this.closed.set(this.on, turn);
      this.on = id;
      this.over.clear();
      if (this.warm) this.opens(id);
      cx.notify();
      if (this.warm) this.fadeSoon(cx); // One that takes another's place is drawn once, before it knows how tall it is.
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
