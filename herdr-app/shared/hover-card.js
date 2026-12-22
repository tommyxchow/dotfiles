// What resting the pointer on a row opens: a card, for what is worth more than a line. A few words that name an icon
// or give a cut name in full are a tooltip (tip.js).

import { div } from "gpui-kit";
import { v_flex, HoverCard, Popup, ScrollHandle } from "gpui-base";
import { settings } from "herdr";
import { Aim } from "./aim.js";
import { FLOAT_PAD, TEXT, lookOf } from "./look.js";
import { pop, GONE_MS, Motion, NEXT } from "./motion.js";
import { scrollBar } from "./scroll-bar.js";
import { Tips } from "./tip.js";

// Wide enough for a sentence to run about eight words a line, narrower than a half-window pane, and what makes the six
// steps in an agent's card come out one width, to the pixel.
const WIDTH = 339;
// Past the 8px a sidebar keeps beside its rows, and 4 more, as the card above a row keeps.
const BESIDE = 12;
// As tall as one gets, about 22 lines, and the room it leaves above and below in a window shorter than that. What says
// more scrolls inside, since a card past the window's edge hides its end with no way to reach it.
const TALL = 480, CLEAR = 16, PAD_X = 14, PAD_Y = 12;
export const CARD_SIDE = PAD_X + 1; // What the padding and the edge take of its width on each side.
export const CARD_ROOM = WIDTH - 2 * CARD_SIDE; // And what that leaves for what it says.
// `over` is how tall what stands above the words is.
const tallest = (over = 0) => { const high = globalThis.window?.viewport_size?.().height; return high ? Math.max(120, Math.min(TALL, Math.floor(high / (settings()?.zoom ?? 1)) - 2 * CLEAR - over)) : TALL; };

// How long a pointer rests on a row before its card opens, and how long the card outlasts it.
// `SOON` into the rest it's likely to open, which is when to fetch what it says, so it's there by then.
const OPEN = 600, SOON = 200, CLOSE = 300;
// How long it stays up over a button in the row that has words of its own, so a pointer that only crosses the button on
// its way to the card doesn't lose it.
const PASSING = 120;
// While the pointer is on its way to the card, how often the time the card outlasts it starts again.
const AGAIN = 50;

// The cards of one view's rows. The first waits for the pointer to rest. From then on moving to
// another row swaps the card at once, and once the pointer has left the rows the next one waits again.
// A pointer on its way to the card keeps it over any row it crosses, until it turns, or stops for as long as a card
// outlasts it (aim.js), and then the row it's on takes over.
// The kit owns when a card opens and closes, never says that it did, and reads its delays from the
// last draw, so this follows the pointer on its own and draws the rows again when they change.
// The first card fades in and rises out of its row, and the last one fades as it goes. One that takes
// another's place is simply there, since a card that moved on every row would tire the eye.
export class HoverCards {
  // `close` is how long a card outlasts the pointer, and `open` how long it rests first.
  constructor(close = CLOSE, open = OPEN) { this.close = close; this.open = open; this.on = null; this.over = new Set(); this.warm = false; this.turn = 0; this.closed = new Map(); this.up = false; this.empty = false; this.tips = null; this.aim = new Aim(); this.box = null; this.next = null; this.held = 0; this.scroll = ScrollHandle.new(); this.opening = { id: null, count: 0 }; }

  // Which opening of `id`'s card this is, for what is worth fetching again each time, or null until it's about to open.
  openingOf(id) { return this.opening.id === id ? this.opening.count : null; }
  opens(id) { this.opening = { id, count: this.opening.count + 1 }; }

  // `trigger` keeps its own clicks. What's in it can have tooltips, which the card gives way to, but it takes none itself,
  // since that would keep the card away. The card opens above it, with `beside` to its right, where a sidebar's card covers
  // none of the rows around it, or with `below` under it, for a row whose own picture is above it.
  // `content` can be a function, which only the card in use calls, since every draw builds what it's given.
  // `head` is what stands over the words from edge to edge, like a picture: { el, high }, or null.
  card(id, t, trigger, content, { width = WIDTH, beside = false, below = false, head = null } = {}) {
    if (t.motion instanceof Motion) { this.tips = t.motion.tips ??= new Tips(); this.tips.cards.add(this); }
    const mine = this.on === id, inside = mine && this.empty ? null : typeof content !== "function" ? content : mine ? content() : null;
    const draw = inside && ((over) => pop(v_flex(), this.up, beside ? { left: -6 } : { top: below ? -6 : 6 }).id(`${id}-inside`).on_hover(over).w(width)
      .when(beside, (el) => el.ml(BESIDE)).when(below, (el) => el.mt(4)).when(!beside && !below, (el) => el.mb(4)).rounded(lookOf(t).box).border_1().border_color(lookOf(t).line).bg(t.popover).shadow_lg()
      .text_size(TEXT).line_height(1.45).text_color(t.foreground).when(Boolean(head), (el) => el.child(head.el)).child(this.within(id, t, inside, head?.high)));
    return beside ? this.level(id, trigger, draw) : this.float(id, trigger, below ? "top_left" : "bottom_left", draw);
  }

  // What a card says, which scrolls once it's taller than a card gets.
  within(id, t, inside, over) {
    // Cut a menu's padding inside the edge, so words never run into the card's line.
    return div().relative().py(FLOAT_PAD).child(v_flex().id(`${id}-says`).max_h(tallest(over) - 2 - 2 * FLOAT_PAD).overflow_y_scroll().track_scroll(this.scroll)
      // Kept at its own height, or it's squeezed to the card's and there's nothing to scroll.
      // The rest of the padding is on what scrolls: on the list itself, in a card, some of it counts twice and the end is blank.
      .child(v_flex().flex_none().px(PAD_X).py(PAD_Y - FLOAT_PAD).child(inside)))
      .children(scrollBar(t, `${id}-says`, this.scroll, { top: FLOAT_PAD, bottom: FLOAT_PAD }));
  }

  // One beside its row, starting level with the row's top, so the eye goes straight across to its title and it never
  // reaches up over the tabs. The kit's own hover card can only center there, and one on a row near the window's top was
  // pushed up over them. So this is the bare surface under it, held to the row's top right corner, and up while
  // the pointer says so. Near the window's bottom the kit moves it up, as far as it needs to be whole.
  level(id, trigger, draw) {
    const over = this.overs(id), up = Boolean(draw) && this.on === id && this.warm;
    return div().id(`row-${id}`).relative().flex_none().on_hover(over("row")).child(trigger)
      .child(Popup.new(`${id}-card`, div().w(0).h(0)).absolute().top(0).right(0).anchor("top_left").when(up, (el) => el.content(draw(over("card")).on_window_mouse_move((e, cx) => this.moved(id, e, cx)))));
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
  reset() { this.on = null; this.over.clear(); this.warm = false; this.up = false; this.empty = false; this.next = this.box = null; this.turn++; }

  // Takes down what's open, for a press on what opened it, or for a click in it that takes you away. It's emptied and never drawn under a new name, which would
  // rename the control inside it too, and Herdr would then have no click for the press.
  hide(cx) {
    if (!this.on) return;
    this.reset();
    cx.notify();
  }

  enter(id, part, cx) {
    // On its way to the card that's up, this row only waits: it's the next one if the pointer turns or stops here.
    if (this.on !== id && this.going()) { this.next = { id, part }; return; }
    this.next = null;
    const turn = ++this.turn;
    // Each opens at its top, the one you just left included.
    if (this.on !== id || (!this.warm && !this.over.size)) this.scroll = ScrollHandle.new();
    if (this.on !== id) {
      if (this.on) this.closed.set(this.on, turn);
      this.on = id;
      this.over.clear(); this.box = null;
      if (this.warm) this.opens(id);
      cx.notify();
    }
    this.over.add(part);
    this.rest(cx);
  }

  // Whether the pointer is on its way to the card that's up. Herdr tells the card of each move before it tells a row, so this
  // knows the move that brought it there.
  going() { return this.warm && this.box !== null && this.aim.heads(this.box, Date.now()); }
  // Each move while `id`'s card is up, wherever it is in the window, with the card's box. With no card there's nothing to hear it.
  moved(id, { position, bounds }, cx) {
    if (this.on !== id) return;
    this.box = bounds;
    if (!this.aim.to(position, Date.now()) || this.over.size) return;
    if (!this.going()) { if (this.next) this.enter(this.next.id, this.next.part, cx); return; }
    // The time it outlasts the pointer starts again, though not on every move, which would be a timer each.
    if (Date.now() - this.held < AGAIN) return;
    this.held = Date.now();
    this.closes(cx, this.close + GONE_MS);
  }

  // The pointer is on a control in the row that has its own few words (tip.js), and those are the ones wanted.
  yields() { return Boolean(this.tips?.over.size) && !this.over.has("card"); }
  // It came onto such a control, or off the last one.
  turned(cx) { if (this.on !== null && this.over.size) this.rest(cx); }
  // How soon the control's words can take the place of a card that's up, or null with none in their way.
  clears() { return this.warm && this.yields() && this.over.size ? PASSING + GONE_MS : null; }

  // Counts from here how long the pointer has rested: on the row, for its card to open, or on a control in it, for the card
  // to go. The kit still has the card open then, so it's emptied, as in `hide`, until the pointer has rested on the row again.
  rest(cx) {
    const id = this.on, turn = ++this.turn, later = (ms, then) => cx.timer.after(ms, (cx) => { if (turn === this.turn) { then(cx); cx.notify(); } });
    if (this.yields()) {
      if (this.warm) later(PASSING, (cx) => { if (this.going()) { this.rest(cx); return; } this.up = false; cx.timer.after(GONE_MS, (cx) => { if (turn === this.turn) { this.warm = false; this.empty = true; cx.notify(); } }); });
      else if (!this.empty) { this.empty = true; cx.notify(); }
      return;
    }
    if (this.warm) { if (!this.up) { this.up = true; cx.notify(); } return; } // Caught on its way out.
    later(SOON, () => this.opens(id));
    // Once the kit has it up, since what it opens already in place has nothing to rise from.
    later(this.open, (cx) => {
      // One in another list of this view is up, and the pointer is only crossing this one on its way there.
      if ([...this.tips?.cards ?? []].some((cards) => cards !== this && cards.going())) { this.rest(cx); return; }
      this.warm = true; this.empty = false;
      const at = globalThis.window?.mouse_position?.();
      this.aim.clear(); if (at) this.aim.to(at, Date.now()); // Where its way to the card starts.
      cx.timer.after(NEXT, (cx) => { if (this.warm && this.on === id && !this.up) { this.up = true; cx.notify(); } });
    });
  }

  // The words stay, since the card is still up for a moment and the pointer may be on its way to it.
  // One quick move can reach the card before it's said to have left the row.
  leave(id, part, cx) {
    if (this.next?.id === id) this.next = null;
    if (this.on !== id || !this.over.delete(part) || this.over.size) return;
    this.held = 0;
    this.closes(cx, this.close);
  }

  // Takes the card down in `ms` unless the pointer comes back to it, or gives it to the row the pointer has stopped on.
  closes(cx, ms) {
    const turn = ++this.turn;
    cx.timer.after(ms - GONE_MS, (cx) => {
      if (turn !== this.turn) return;
      if (this.next) this.enter(this.next.id, this.next.part, cx);
      else if (this.up) { this.up = false; cx.notify(); }
    });
    cx.timer.after(ms, (cx) => { if (turn === this.turn && this.warm) { this.warm = false; cx.notify(); } });
  }
}
