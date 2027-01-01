// What resting the pointer on a row opens: a card, for what is worth more than a line. A few words that name an icon
// or give a cut name in full are a tooltip (tip.js).

import { div } from "gpui-kit";
import { v_flex, Popup, ScrollHandle } from "gpui-base";
import { settings } from "herdr";
import { Aim } from "./aim.js";
import { rested } from "./counted.js";
import { onCard } from "./card-press.js";
import { HandOver, LATE, dragsTab } from "./hand-over.js";
import { textPx } from "./lines.js";
import { FLOAT_PAD, LINE_TALL, TEXT, cardWidth, lookOf, raised } from "./look.js";
import { pop, GONE_MS, Motion, NEXT, drawRow } from "./motion.js";
import { Plays } from "./plays.js";
import { Placing, anchorOf, gapTo, overMiddle, slideFrom, unzoomed } from "./place.js";
import { copiesPlainly, forgetCards } from "./pretty.js";
import { moreAt, scrollBar } from "./scroll-bar.js";
import { Tips, tipRoom } from "./tip.js";

// What a card is unless it says, wide enough for a sentence to run about eight words a line, and what makes the five steps in an agent's card come out
// one width, to the pixel.
export const WIDTH = cardWidth.card;
// Past the 8px a sidebar keeps beside its rows, and 4 more, as the card above a row keeps. Then how far it slides in.
export const BESIDE = 12;
const OVER = 4,
  RISE = 6;
// As tall as one gets, about 22 lines, or half of a window that's taller than two of them, and the room it leaves above and below in a
// shorter one. What says more scrolls inside, since a card past the window's edge hides its end with no way to reach it.
// `MOST` is where that half stops, about 35 lines: half of a 4K window is over 1,000px, so a long card there never scrolled and stood as a
// column down the screen, too much to take in at a glance. A picture on top counts, down to the room its words keep.
export const CLEAR = 16;
const TALL = 480,
  MOST = 720,
  PAD_X = 14,
  PAD_Y = 10; // Less than at the sides, since a line of words has room of its own over and under it, so by eye they're the same.
export const CARD_ENDS = PAD_Y;
export const CARD_SIDE = PAD_X + 1; // What the padding and the edge take of its width on each side.
export const CARD_ROOM = WIDTH - 2 * CARD_SIDE; // And what that leaves for what it says.
// In a card with less room than this, like in a short window or under a picture, its top scrolls with the rest, or little is left to scroll.
const TOP_FROM = 280;
// Between any two parts of a card, the same on every one. Rows with room of their own around their words take that off with a
// margin, up to what's left of it past what stays beside the top (`APART`) or the foot (`FOOT_APART`), where a row is cut as it scrolls.
export const STEP = 8;
const APART = 2,
  FOOT_APART = 4;
export const ROWS_OVER = STEP - APART,
  ROWS_UNDER = STEP - FOOT_APART;

// What a card says, in three: `top`, the name or the question, and `foot`, what you press and the facts people look for, stay
// where they are, and `body`, a list of what's between them, scrolls once the card is as tall as one gets. `gap` is between
// any two, and only a list of rows with room of their own has another. One that fits looks as if it were one piece. Each can be missing. `long` is for a top of many lines, which scrolls too.
// `words` is how wide its longest line is, where that's known, for a card that's only as wide as that (`fits` in `card`).
export class CardParts {
  constructor({ top = null, body = [], foot = null, gap = STEP, long = false, words = null }) {
    this.top = top;
    this.body = body.filter(Boolean);
    this.foot = foot;
    this.gap = gap;
    this.long = long;
    this.words = words;
  }
  // All of it as one piece, for a place that isn't a hover card.
  whole() {
    return v_flex()
      .gap(this.gap)
      .children([this.top, ...this.body, this.foot].filter(Boolean));
  }
}
// Whether words take more lines at the top of a card than leave the rest room to scroll.
const TOP_LINES = 6;
export const tooLong = (words, px, room) => typeof words === "string" && textPx(words, px) > TOP_LINES * room;

// Under all of a card whose top or foot stays, and `over` px of picture above it, so the wheel scrolls it from there too: the
// pointer comes in over the top. It holds nothing, and shares the place of what scrolls, which is laid out after it and so keeps that place within its own ends.
const DEEP = 100_000;
const wheels = (id, scroll, over = 0) =>
  div()
    .id(`${id}-wheels`)
    .absolute()
    .inset_0()
    .top(-over)
    .overflow_y_scroll()
    .track_scroll(scroll)
    .child(div().h(DEEP));

// How tall the window is, or 0 when that can't be told.
const windowTall = () => Math.floor((globalThis.window?.viewport_size?.().height ?? 0) / (settings()?.zoom ?? 1));
// `over` is how tall what stands above the words is, and `tall` how tall this one gets: half a tall window up to `MOST`, unless it says.
const tallest = (over = 0, tall = null) => {
  const high = windowTall();
  return high
    ? Math.max(
        120,
        Math.min(
          tall ?? Math.min(Math.max(LEAST, MOST - over), Math.max(TALL, Math.floor(high / 2))),
          high - 2 * CLEAR - over,
        ),
      )
    : (tall ?? TALL);
};
// And no taller than the roomier side of `box`, or it would cover the row it's about. With hardly any room there for its words, under
// the `over` px of what stands above them, it does.
const LEAST = 240;
const beyond = (box, gap, over) => {
  const high = windowTall();
  return box && high ? Math.max(LEAST + over, box.y - gap - CLEAR, high - box.y - box.height - gap - CLEAR) : Infinity;
};

export const within = (at, box) =>
  at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height;

// How long a pointer rests on a row before its card opens, and how long the card outlasts it.
// `SOON` into the rest it's likely to open, which is when to fetch what it says, so it's there by then.
const OPEN = 600,
  SOON = 200,
  CLOSE = 300;
// How long it stays up over a button in the row that has words of its own, so a pointer that only crosses the button on
// its way to the card doesn't lose it.
const PASSING = 120;
// While the pointer is on its way to the card, how often the time the card outlasts it starts again.
const AGAIN = 50;
// With `still` on, a card also waits until the pointer has gone no further than DRIFT in the last SLOW: a slow hand can take longer to cross
// a wide row than a card waits.
const SLOW = 100,
  DRIFT = 5;

// An update takes a card down with its panel. Where the pointer is still on its row in the next copy, it's back without the rest, which kept
// it away for most of a second (2026-12-25). The engine all panels share has the last one that came up, and which copy's it was.
const COPY = Symbol("copy"),
  STARTED = Date.now(),
  STARTS_MS = 1500;
const cameUp = (id) => {
  if (globalThis.TC_CARRIES_ON) globalThis.tcCardUp = { id, copy: COPY };
};
const wentDown = (id) => {
  const last = globalThis.tcCardUp;
  if (last?.id === id && last.copy === COPY) globalThis.tcCardUp = null;
};
const wasUp = (id) => {
  const last = globalThis.tcCardUp;
  return last?.id === id && last.copy !== COPY && Date.now() - STARTED < STARTS_MS;
};

// How many moves a row hears with none heard by the part of it the pointer was on, before that part is taken to be gone.
const QUIET = 2;

// The cards of one view's rows. The first waits for the pointer to rest. From then on moving to
// another row swaps the card at once, and once the pointer has left the rows the next one waits again.
// A pointer on its way to the card keeps it over any row it crosses, until it turns, or stops for as long as a card
// outlasts it (aim.js), and then the row it's on takes over.
// They're the kit's bare surface, up while this says so. Its own hover card closes by itself a fixed time after the pointer
// leaves the row, too soon for a slow hand, and never says that it did.
// The first card fades in and rises out of its row, and the last one fades as it goes. One that takes
// another's place is simply there, in the draw that takes the other away (hand-over.js), since a card that moved on every
// row would tire the eye.
const WAITS = "waits";
// The row and the card the pointer was last on, in any panel of the window.
const pointed = (globalThis.tcPointed ??= { row: null, card: null });

export class HoverCards {
  // `close` is how long a card outlasts the pointer, and `open` how long it rests first.
  constructor(close = CLOSE, open = OPEN, scroll = ScrollHandle.new()) {
    this.close = close;
    this.open = open;
    this.on = null;
    this.over = new Set();
    this.warm = false;
    this.turn = this.due = 0;
    this.up = false;
    this.coming = null;
    this.tips = null;
    this.part = null;
    this.aim = new Aim();
    this.box = null;
    this.next = null;
    this.held = 0;
    this.scroll = scroll;
    this.told = null;
    this.scrolled = new Map(); // By id, the opening in which it did.
    this.starts = null; // The part of the body this opening begins at, until the card is laid out: before that there's nothing to scroll.
    this.before = 0; // How many parts scroll before the body's: its top, when that doesn't stay.
    this.opening = { id: null, count: 0 };
    this.had = new Map();
    this.rows = new Map();
    /** @type {{ id: any, box: any, told?: boolean } | null} */
    this.near = null; // The row the pointer is on and where that is, or with `told` where one will be that isn't drawn yet.
    this.lost = new Set();
    this.unsure = false;
    this.swept = false; // Whether the list has just moved under a pointer that hasn't (`sweeps`).
    this.pressed = false;
    this.place = new Placing();
    this.hand = new HandOver();
    /** @type {() => boolean | "keys" | null} */
    this.keeps = () => false;
    this.covered = () => false; // A menu over the rows takes the pointer.
    this.still = false;
    this.anew = false; // Whether the pointer has to rest on each row for its card, also with another one up: for a list you go down to read its rows.
    this.quiet = false; // Whether a row the pointer only crosses isn't drawn for it: for a list whose rows don't show which one it's on.
    this.ending = false;
    this.litBy = new Set(); // The cells its card lights (`lit`).
    this.took = false; // Whether a press in the card has taken the keyboard, for a list it's beside to have it back once.
    this.blocked = false; // Whether one next to it was kept open as this one was due, so it waits for the pointer to move.
    this.deaf = false; // Whether the pointer is off the card though Herdr never said so (`moved`).
    this.holder = null; // The cards its rows are in one of (`standIn`), and the other way round.
    this.inner = new Set();
    this.beside = new Set(); // Those of other views next to it, and it (`nextTo`).
    this.heard = undefined; // On Home, how much news the open card had as it was drawn (home-opened.js).
    this.redraw = (cx) => cx.notify();
    this.plays = new Plays(); // The animals on its rows, each of which does its move once as its card comes up.
    this.played = null; // The row whose animal has, for as long as the pointer is there: a card that's back from giving way starts none.
  }

  // For rows that are in a card themselves, as the folded sidebar's lists are: `holder` has that card, or is null where they stand on
  // their own. The two are one thing to the pointer: on a row's card the list stays up, off both they go together, and a list that
  // goes takes its row's card with it. That one opens as soon as the list did, since the list was already asked for.
  standIn(holder) {
    if (this.holder === holder) return;
    if (this.on) this.reset();
    this.holder?.inner.delete(this);
    holder?.inner.add(this);
    this.holder = holder;
  }
  // For cells in one line that are in views of their own, as the folded sidebar's Inbox and what's under it are. `all` is one set for all of
  // them: along the line one takes another's place at once, as it does within a view.
  nextTo(all) {
    this.beside = all.add(this);
  }
  get others() {
    return [...this.beside].filter((cards) => cards !== this && cards.warm);
  }
  // Tells the card its rows are in whether this one has the pointer, or words in it being selected.
  staysOver(cx) {
    const { holder } = this;
    if (!holder?.on) return;
    if (this.over.has("card") || this.pressed) {
      if (!holder.over.has("inner")) holder.enter(holder.on, "inner", cx);
    } else holder.leave(holder.on, "inner", cx);
  }
  get onCard() {
    return this.over.has("card") || this.over.has("inner");
  }
  get holdsPointer() {
    return this.occupied || this.going();
  }
  get reading() {
    return this.warm || Boolean(this.tips?.activePreview);
  }
  get occupied() {
    return this.pressed || this.onCard || [...this.inner].some((card) => card.occupied);
  }
  takePress(preview) {
    if (!this.took && !preview?.took) return false;
    this.took = false;
    if (preview) preview.took = false;
    return true;
  }
  presses = 0;
  // The popover hears an outside press before the preview hears it. Escape
  // sends the same close request without a press in that event.
  closeRequested(cx, tips) {
    const before = this.presses,
      id = this.on;
    cx.timer.after(0, (cx) => {
      if (before === this.presses && this.on === id && tips.activePreview === this) tips.group.shows.hide(cx);
    });
  }

  // Which opening of `id`'s card this is, for what is worth fetching again each time, or null until it's about to open.
  openingOf(id) {
    const { last } = this.hand;
    return this.opening.id === id ? this.opening.count : last?.id === id ? last.count : null;
  }
  opens(id) {
    this.opening = { id, count: this.opening.count + 1 };
    this.starts = null;
    this.had = new Map();
  }
  // For what a card shows that's fetched, so it can come late: `value` as it was when `id`'s card came up, for as long as
  // it's up. A card that grew under the pointer would move what you're reading, so what comes meanwhile is in the next one.
  asOpened(id, name, value) {
    const { last } = this.hand;
    if (last?.id === id && this.on !== id) return last.had.has(name) ? last.had.get(name) : value;
    if (this.on !== id || !this.warm) return value;
    if (!this.had.has(name)) this.had.set(name, value);
    return this.had.get(name);
  }

  // `trigger` keeps its own clicks. What's in it can have tooltips, which the card gives way to, but it takes none itself,
  // since that would keep the card away. The card opens above it, with `beside` to its right, where a sidebar's card covers
  // none of the rows around it, or with `below` under it, for a row whose own picture is above it. Where it doesn't fit there
  // it's on the other side (place.js).
  // `content` can be a function, which only the card in use calls, since every draw builds what it's given. It hears whether the
  // card has more than it shows at once, and is called again once that turns out otherwise. One with a heading or something to
  // press gives `CardParts`, so those stay while the rest scrolls.
  // `head` is what stands over the words from edge to edge, like a picture: { el, high }, or null. `hovers` hears the pointer come onto the card and leave it, and
  // `outside` a press anywhere else while the card is kept (`keeps`). `keys` puts what hears the keyboard on the card. Content that's
  // a list is one child of what scrolls for each part, so `scroll.scroll_to_item` finds one.
  // `tall` is for one that says more than a card should, and is asked for by a press.
  // `clear` is how far under the trigger what it's about reaches, like an area under its pin, so a card that has to go below starts after that.
  // `rise` is how far over it that reaches, for a card that goes above.
  // `end` lines its right edge up with the trigger's, for one at the right of a part it should stay over. `amid` is the box a small trigger is in, as
  // { left, right } in the window: the card stands over the middle of what it's for, slid in only as far as that box has it, as a tooltip does.
  // With `fits` it's as wide as its longest line, up to `width`, for one that opens by itself. Rows read down a list leave that out, so their cards
  // agree in width as one takes another's place (ask 1101).
  // `inside` is the id of the row this trigger is a part of, for one with a card of its own: over it, this one is up in place of
  // the row's, and back on the row it's the row's again. `past` is how much further that row reaches, so both cards stand as far off.
  card(
    id,
    t,
    trigger,
    content,
    {
      width: most = WIDTH,
      fits = false,
      tall = null,
      inside: outer = null,
      past = 0,
      beside = false,
      below = false,
      clear = 0,
      rise = 0,
      end = false,
      amid = null,
      head = null,
      hovers = null,
      outside = null,
      keys = null,
      lights = id,
    } = {},
  ) {
    // A row that went from a view of its own into the list, or back, is drawn anew, and Herdr never says the pointer left it.
    if (this.on === id && this.rows.has(id) && this.rows.get(id).own !== t.motion?.own) {
      this.plays.ends(id);
      this.reset();
    }
    const mine = this.on === id,
      last = !mine && this.hand.last?.id === id ? this.hand.last : null,
      up = last ? last.up : this.up;
    if (t.motion instanceof Motion) {
      const tips = (t.motion.tips ??= new Tips());
      tips.cards.add(this);
      this.rows.set(id, { tips, own: t.motion.own, lights, motion: t.motion });
      if (mine || !this.tips) this.tips = tips;
    }
    const inside =
      typeof content !== "function"
        ? content
        : mine || last
          ? content(this.hears(id, mine, last?.scroll ?? this.scroll))
          : null;
    // Kept while it's up, or a time that ticks in it would move its edge.
    const words = fits && inside instanceof CardParts ? inside.words : null,
      width = words === null ? most : this.asOpened(id, "width", Math.min(most, Math.ceil(words) + 2 * CARD_SIDE));
    const want = beside ? "right" : below ? "below" : "above",
      gap = (beside ? BESIDE : OVER) + past;
    const headed = head?.high ?? 0;
    const settle = (trigger) => {
      const over = beside ? 0 : rise,
        box =
          trigger && (clear || over)
            ? { ...trigger, y: trigger.y - over, height: trigger.height + over + clear }
            : trigger,
        isAmid = amid && Number.isFinite(box?.x) && box.width > 0,
        x = isAmid && overMiddle(box, width, amid),
        at = this.place.at(
          id,
          isAmid ? { ...box, x, width } : box,
          width,
          Math.min(tallest(headed, tall) + headed, beside ? Infinity : beyond(box, gap, headed)),
          want,
          {
            end,
            gap,
          },
        );
      if (isAmid) at.from ??= x - box.x; // Where its left edge is from the trigger's, for as long as it's up.
      return at;
    };
    const at = last ? last.at : inside && this.warm ? settle(this.rowBox(id)) : { side: want, end, sure: true };
    const drawn =
      inside &&
      ((over) =>
        pop(v_flex(), up, at.sure ? slideFrom(at.side, RISE) : {})
          .id(`${id}-inside`)
          .on_hover((on, cx) => {
            hovers?.(on, cx);
            over(on, cx);
          })
          .map(this.selects())
          .when(Boolean(keys), (el) => keys(el))
          .when(Boolean(outside), (el) =>
            el.on_mouse_down_out((_e, cx) => {
              if (this.on === id && this.keeps() && ![...this.inner].some((card) => card.occupied)) outside(cx);
            }),
          )
          .w(width)
          .when(at.side === "right", (el) => el.ml(gap))
          .when(at.side === "below", (el) => el.mt(gap))
          .rounded(lookOf(t).box)
          .border_1()
          .border_color(lookOf(t).rim)
          .bg(t.popover)
          .map(raised.menu)
          .text_size(TEXT)
          .line_height(LINE_TALL)
          .text_color(t.foreground)
          .on_scroll_wheel((_e, cx) => cx.stop_propagation()) // Or what's behind the card scrolls too.
          .map(
            this.place.measures(
              id,
              () => !this.up,
              (cx) => this.tell(cx, id),
            ),
          )
          .when(Boolean(head), (el) => el.child(head.el))
          .child(this.within(id, t, inside, headed, last?.scroll, at.most ? at.most - headed : tall)));
    // The gap over or left of a row is padding around it, since a margin there isn't counted in where it opens. One whose
    // height isn't known yet, or that another still stands in for, is out of sight.
    const around = at.side === "above" || at.side === "left",
      next = mine && this.hand.last !== null;
    const draw =
      drawn &&
      (!around && at.sure && !next
        ? drawn
        : (over) =>
            div()
              .when(around, gapTo(at.side, gap))
              .when(!at.sure, (el) => el.opacity(0))
              .when(next, this.hand.laid(id))
              .child(drawn(over)));
    // One beside its row starts level with the row's top, so the eye goes straight across to its title and it never reaches
    // up over the tabs. Near the window's bottom it ends level with the row's bottom and grows up from there.
    return beside
      ? this.row(
          id,
          (el) =>
            el
              .relative()
              .child(trigger)
              .children(
                this.surface(id, div().w(0).h(0), anchorOf(at), draw).map((one) =>
                  one.absolute()[at.end ? "bottom" : "top"](0)[at.side](0),
                ),
              ),
          outer,
        )
      : this.float(
          id,
          trigger,
          anchorOf(at.from === undefined ? at : { ...at, end: false }),
          draw,
          outer,
          // It hangs from what it's about, and not from the trigger with room in between: a popup takes the presses on its see-through parts.
          (el) =>
            el
              .top(at.side === "above" ? -rise : 0)
              .bottom(at.side === "below" ? -clear : 0)
              .map((el) => (at.from === undefined ? el.left(0).right(0) : el.left(at.from).w(0))),
        );
  }
  // Where the row is, from the pointer's last move over it. One that scrolled in under a pointer holding still hasn't said, so
  // it's taken to be about where the pointer is.
  rowBox(id) {
    const at = globalThis.window?.mouse_position?.(),
      box = this.near?.id === id ? this.near.box : null;
    if (box && (this.near.told || !at || within(at, box))) return unzoomed(box);
    return at ? { ...unzoomed({ x: 0, y: at.y, width: 0, height: 0 }), x: -Infinity } : null;
  }

  // Whether the pointer is on `id`'s row, by where it is: Herdr can say it left a row it's still on, once a card opens there.
  onRow(id) {
    const at = globalThis.window?.mouse_position?.();
    return this.over.has("row") || Boolean(at && this.near?.id === id && within(at, this.near.box));
  }

  // Whether the pointer is off the row it's said to be on. Then the row is `lost`: Herdr won't say when the pointer is back
  // either, so the row's own next move does.
  offRow(at = globalThis.window?.mouse_position?.()) {
    return Boolean(at && this.over.has("row") && this.near?.id === this.on && !within(at, this.near.box));
  }

  // What `content` hears. `told` is what it was last given, or null for a card that never asks. One that scrolled once does until
  // it's opened again: what it moves to its foot can make it fit, and it would go back and forth for as long as it's up.
  hears(id, mine, scroll) {
    if (mine) this.told = null;
    const nth = this.openingOf(id);
    const ask = () => {
      if (moreAt(scroll) !== null) this.scrolled.set(id, nth);
      const scrolls = this.scrolled.get(id) === nth;
      if (mine) this.told = scrolls;
      return scrolls;
    };
    return {
      get scrolls() {
        return ask();
      },
    };
  }
  // Herdr lays a card out some frames after it's drawn, more of them on a busy computer, so what it heard can be old by then.
  sized(id, cx) {
    if (this.on === id && this.starts !== null) {
      this.reveal(this.starts);
      this.starts = null;
      cx.notify();
    }
    if (this.on !== id || this.told !== false) return;
    cx.timer.after(NEXT, (cx) => {
      if (this.on === id && this.told === false && moreAt(this.scroll) !== null) this.tell(cx, id);
    });
  }
  // Brings part `i` of the body into view.
  reveal(i) {
    this.scroll.scroll_to_item(i + this.before);
  }

  // What a card says, which scrolls once it's taller than a card gets, all but its top and its foot.
  within(id, t, inside, over, scroll = this.scroll, tall = null) {
    const high = tallest(over, tall),
      parts = inside instanceof CardParts ? inside : new CardParts({ body: [inside].flat(), gap: 0 }),
      stays = parts.top && !parts.long && high >= TOP_FROM,
      top = stays ? parts.top : null,
      { foot, gap } = parts,
      says = stays || !parts.top ? parts.body : [parts.top, ...parts.body];
    if (scroll === this.scroll) this.before = says.length - parts.body.length;
    const apart = Math.min(APART, gap),
      under = Math.min(FOOT_APART, gap),
      held = (el) => v_flex().flex_none().px(PAD_X).child(el);
    // It runs to the card's own line, so a row that's cut is cut there and nothing blank is under it.
    return v_flex()
      .relative()
      .max_h(high - 2)
      .map(tipRoom(t, `${id}-says`, PAD_X))
      .children((top || foot || over) && says.length ? [wheels(id, scroll, over)] : [])
      .children(
        top
          ? [
              held(top)
                .pt(PAD_Y)
                .pb(says.length ? apart : foot ? gap : PAD_Y),
            ]
          : [],
      )
      .children(
        says.length
          ? [
              v_flex()
                .relative()
                .min_h(0)
                .on_scroll_wheel((_e, cx) => cx.stop_propagation()) // Or it counts twice, here and in `wheels`.
                // A new id each time it opens, since Herdr says a size only when it isn't what that id's last was.
                .child(
                  div()
                    .id(`sized-${this.opening.count}-${id}`)
                    .absolute()
                    .inset_0()
                    .on_size_change((_size, cx) => this.sized(id, cx)),
                )
                .child(
                  v_flex()
                    .id(`${id}-says`)
                    .min_h(0)
                    .overflow_y_scroll()
                    .track_scroll(scroll)
                    // Kept at its own height, or it's squeezed to the card's and there's nothing to scroll.
                    // The padding is on what scrolls: on the list itself, in a card, some of it counts twice and the end is blank.
                    .children(
                      says.map((part, i) =>
                        v_flex()
                          .flex_none()
                          .px(PAD_X)
                          .pt(i > 0 ? gap : top ? gap - apart : PAD_Y)
                          .when(i === says.length - 1, (el) => el.pb(foot ? gap - under : PAD_Y))
                          .child(part),
                      ),
                    ),
                )
                .children(
                  scrollBar(t, `${id}-says`, scroll, {
                    ends: top && foot ? 0 : FLOAT_PAD,
                    stays: true,
                    fades: t.popover,
                  }),
                ),
            ]
          : [],
      )
      .children(
        foot
          ? [
              held(foot)
                .pt(says.length ? under : top ? 0 : PAD_Y)
                .pb(PAD_Y),
            ]
          : [],
      );
  }
  // `anchor` is the part of what opens that's held to the trigger, and `draw` makes it from its hover handler, or is
  // null with nothing to say yet.
  // `spot` is where on the trigger that is: all of it, or its top for a list, so Herdr moves one up by just what it's past the window's end.
  float(id, trigger, anchor, draw, outer = null, spot = (el) => el.inset_0()) {
    return this.row(
      id,
      (el) =>
        el
          .relative()
          .child(trigger)
          .children(this.surface(id, div().size_full(), anchor, draw).map((one) => spot(one.absolute()))),
      outer,
    );
  }
  // Anchor beside the cell so the popup's transparent margin can't intercept presses on it.
  list(id, trigger, anchor, draw, { beside = 0, motion = null } = {}) {
    const mine = this.on === id && this.live(id),
      last = this.hand.last?.id === id && !mine ? this.hand.last : null;
    // A folded list owns previews inside it, but unlike a row card it
    // doesn't yield to the hints on its own controls.
    if (mine && motion instanceof Motion) (motion.tips ??= new Tips()).group.list = this;
    if (mine && this.warm) this.place.now ??= { id, sure: true };
    const next = mine && this.hand.last !== null;
    return this.float(
      id,
      trigger,
      anchor,
      (mine || last) &&
        ((over) => {
          const el = draw(over, last ? last.up : this.up);
          return next ? div().when(true, this.hand.laid(id)).child(el) : el;
        }),
      null,
      beside ? (el) => el.top(0).left(beside).w(0).h(0) : undefined,
    );
  }
  row(id, fill, outer = null) {
    const hover = (on, cx) => {
      if (on && outer) {
        this.ontoPart(id, outer, cx);
        return;
      }
      if (outer) this.offPart(id);
      else if (!on && this.part?.outer === id) this.losePart(cx); // Off the row is off its part too.
      this.overs(id)("row")(on, cx);
    };
    return fill(
      div()
        .id(`row-${id}`)
        .flex_none()
        .on_hover(hover)
        .on_mouse_move(({ position, bounds, pressed_button }, cx) => {
          this.swept = false;
          this.uncovers();
          if (this.part?.outer === id) {
            // The row hears each move over its part too. A part that went from under the pointer never said so, and hears none.
            const outside = position && this.near?.id === this.part.id && !within(position, this.near.box);
            if (!outside && ++this.part.quiet < QUIET) return;
            this.losePart(cx);
          }
          if (this.part?.id === id) this.part.quiet = 0;
          if (bounds) this.near = { id, box: bounds };
          if (this.lost.has(id) && pressed_button !== "left") {
            if (outer) this.ontoPart(id, outer, cx);
            else this.enter(id, "row", cx);
            this.unsure = true;
          }
          if (pressed_button !== "left") this.letGo(cx);
          if (this.blocked && this.on === id) this.rest(cx);
        }),
    );
  }
  // The pointer came onto a part of a row, and is off the rest of that row, or the row's card would keep its place while the
  // pointer rests here: both cards are to the right, so coming over looks like heading for the one that's up.
  ontoPart(id, outer, cx) {
    this.part = { id, outer, quiet: 0 };
    this.enter(id, "row", cx);
    this.leave(outer, "row", cx);
  }
  // It's off its part and Herdr hasn't said so, and may not say when it's back on it either.
  losePart(cx) {
    const { id } = this.part;
    this.offPart(id);
    this.leave(id, "row", cx);
    this.lost.add(id);
  }
  // The pointer is off a part of a row, and the row's own next move says whether it's still on that.
  offPart(id) {
    if (this.part?.id !== id) return;
    this.lost.add(this.part.outer);
    this.part = null;
  }
  // There only while the card is open: with even a closed one in a view, Herdr lays the whole view out again at each step of a
  // mark that turns. It's over what it's for and not around it, so that stays the same element as the card comes and goes.
  surface(id, held, anchor, draw) {
    return !draw || (this.on !== id && this.hand.last?.id !== id) || !this.warm
      ? []
      : [
          Popup.new(`${id}-card`, held)
            .anchor(anchor)
            .content(draw(this.overs(id)("card")).on_window_mouse_move((e, cx) => this.moved(id, e, cx))),
        ];
  }
  // Measured previews don't scroll. Herdr forbids creating a native handle during a draw.
  static forPreview() {
    return new HoverCards(CLOSE, OPEN, null);
  }

  selects() {
    return (el) =>
      el.map(copiesPlainly).on_mouse_down("left", (_e, cx) => {
        this.presses++;
        this.pressed = true;
        for (let card = this; card; card = card.holder) card.took = true;
        this.staysOver(cx);
        onCard();
      });
  }

  // A measured preview has already waited for its trigger and chosen its anchor.
  preview(id, box, el, tips) {
    if (this.on !== id) {
      this.reset();
      forgetCards();
      this.took = false;
      this.on = id;
      this.near = { id, box };
      this.warm = this.up = true;
      this.over.add("row");
      this.aim.clear();
      const at = globalThis.window?.mouse_position?.();
      if (at) this.aim.to(at, Date.now());
    }
    return el
      .on_hover(this.overs(id)("card"))
      .map(this.selects())
      .on_mouse_up("left", (_e, cx) => this.letGo(cx))
      .on_mouse_down_out((_e, cx) => tips.hide(cx))
      .on_key_down((e, cx) => tips.escape(e, cx))
      .on_scroll_wheel((_e, cx) => cx.stop_propagation())
      .on_window_mouse_move((e, cx) => this.moved(id, e, cx));
  }

  // What follows the pointer on and off `id`'s row and its card.
  overs(id) {
    return (part) => (on, cx) => (on ? this.enter(id, part, cx) : this.leave(id, part, cx));
  }

  // Whether `id`'s card is up or about to be, for one that's a lot to draw while nobody sees it.
  live(id) {
    return this.on === id && (this.warm || this.over.size > 0);
  }
  // The same for a cell that's lit by it, which then has to be drawn again as the pointer leaves it before its card is up.
  lit(id) {
    this.litBy.add(id);
    return this.live(id);
  }
  // Whether `id`'s row is drawn with a card: its own, or one that shows until the next row's is there. For a row whose look is null then
  // (row-views.js). `on` alone won't do, since it stays on the last row the pointer was on, which then drew with every draw of its list.
  holds(id) {
    return this.live(id) || this.hand.last?.id === id;
  }

  // For a row that goes away or loses its card under the pointer, which Herdr then never says has left it.
  reset() {
    if (this.offRow()) this.lost.add(this.on);
    const row = this.homeOf(this.on);
    if (row) row.look = null; // Its row has the card, which the list that's drawn next doesn't know (row-views.js).
    wentDown(this.on);
    this.on = null;
    this.over.clear();
    this.warm = false;
    this.up = false;
    this.coming = null; // The row whose card is on its way up.
    this.next = this.box = this.played = this.crossing = null;
    this.pressed = this.ending = this.deaf = false;
    this.place.clear();
    this.turn++;
    this.empties();
  }
  // For a reset where the row can also stay as it is: then its next move says the pointer is on it.
  startsOver() {
    const { on } = this;
    this.reset();
    if (on !== null) this.lost.add(on);
  }
  // With the list goes what its row had open.
  empties() {
    for (const cards of this.inner) if (cards.on) cards.reset();
  }

  // The view a row is on its own, where it is one (row-views.js), or null. `tell` draws the row again: that view, or the list
  // it's in, which `redraw` draws from anywhere, since a `cx.notify()` in one row's handler draws that row alone.
  homeOf(id) {
    return this.rows.get(id)?.own ?? null;
  }
  tell(cx, id = this.on) {
    const own = this.homeOf(id);
    if (!own || !drawRow(cx, own)) this.redraw(cx); // A row in a row goes with it, and all of them with their page.
  }
  // For a row's own view that's going, whose id can come back. Where a card still shows that waited for
  // this one's, it says which view that's in, or null for the list, which has to draw it again.
  dropped(own) {
    const left = this.homeOf(this.on) === own && this.hand.last ? this.homeOf(this.hand.last.id) : undefined;
    if (this.homeOf(this.on) === own) {
      this.reset();
      this.hand.clear();
    }
    for (const [id, row] of this.rows)
      if (row.own === own) {
        this.plays.ends(id);
        this.rows.delete(id);
      }
    return left;
  }

  // Takes down what's open, for a press on what opened it, or for a click in it that takes you away.
  hide(cx) {
    const { on } = this;
    if (!on) return;
    this.reset();
    this.hand.now(cx);
    this.tell(cx, on);
  }

  // The same for one in a list that's a card itself: a menu that opens there or the page you go to would be under that list, since Herdr
  // draws every card over its menus.
  goes(cx) {
    this.hide(cx);
    this.holder?.hide(cx);
  }

  // For a list that's about to move under the pointer, as when the sidebar unfolds. Herdr says the pointer is on each row that passes, and never
  // that it left, so one's card came up and stayed for good (2026-12-28). Until the pointer moves over a row, none is pointed at.
  sweeps() {
    this.reset();
    this.swept = true;
  }

  enter(id, part, cx, takes = false) {
    if (part === "row" && this.covered()) return;
    if (part === "row" && this.isUnder(pointed.card)) {
      this.lost.add(id); // Its next move once that card is off it says it's there.
      return;
    }
    if (this.swept && part === "row") {
      this.lost.add(id); // If the pointer is on it after all, its next move says so.
      return;
    }
    if (dragsTab()) {
      if (part === "row") this.lost.add(id); // Its next move says it's there, once the tab is let go.
      return;
    }
    // Over a part of a row that has a card of its own, the row waits. Any other row means it left that part.
    if (part === "row" && this.part && this.part.id !== id) {
      if (this.part.outer === id) return;
      this.part = null;
    }
    if (part === "row") this.lost.delete(id);
    this.unsure = false;
    // On its way to the card that's up, this row only waits: it's the next one if the pointer turns or stops here.
    if (this.on !== id && (this.pressed || this.going() || (this.warm && this.previewHeld(id)))) {
      this.next = { id, part };
      return;
    }
    if (this.on !== id && !takes && this.warm && this.keeps()) {
      this.waits(id, part, cx);
      return;
    }
    if (this.anew && this.warm && part === "row" && this.on !== null && this.on !== id && !takes) this.hide(cx);
    this.next = null;
    this.ending = false;
    this.turn++;
    const { scroll } = this;
    // Each opens at its top, the one you just left included.
    if (this.on !== id || (!this.warm && !this.over.size)) this.scroll = ScrollHandle.new();
    if (this.on !== id) {
      const { on } = this,
        back = this.hand.last?.id === id ? this.hand.last : null;
      // What shows now, if anything does. One that's still waiting for its turn never did.
      const last =
        this.warm && on !== null && this.place.now
          ? { id: on, at: this.place.now, up: this.up, had: this.had, count: this.opening.count, scroll }
          : null;
      const draws = this.warm || !this.quiet; // With no card up nothing shows any different.
      this.on = id;
      this.empties();
      if (!this.previewHeld(id)) forgetCards();
      if (this.warm) cameUp(id);
      if (draws && on !== null && this.homeOf(on) !== this.homeOf(id)) this.tell(cx, on); // Its row isn't lit any more.
      this.tips = this.rows.get(id)?.tips ?? this.tips;
      this.over.clear();
      this.box = null;
      this.place.clear();
      if (back) {
        this.hand.clear();
        this.place.now = back.at;
        this.had = back.had;
        this.scroll = back.scroll;
        this.opening = { id, count: back.count };
      } else if (this.warm) {
        this.opens(id);
        if (last)
          this.hand.begin(last, cx, (last, cx) => {
            if (this.homeOf(last.id) !== this.homeOf(this.on)) this.tell(cx, last.id);
            this.tell(cx);
          });
        cx.timer.after(LATE, (cx) => {
          if (this.on === id && this.place.settle()) this.tell(cx, id);
        });
        // Its card is up at once, and its animal waits for the pointer to rest here, or each one passed on the way down would start.
        const { count } = this.opening;
        cx.timer.after(this.open, (cx) => {
          if (!this.shows(id) || !this.over.size || this.opening.count !== count) return;
          this.moves(id, cx);
          this.tell(cx, id);
        });
      }
      if (draws) this.tell(cx);
    }
    if (part === "card") this.deaf = false;
    this.over.add(part);
    if (part === "card") {
      pointed.card = this;
      if (pointed.row?.isUnder(this)) pointed.row.goesUnder(cx);
    } else if (part === "row") pointed.row = this;
    this.rest(cx);
    this.staysOver(cx);
  }

  // The card that's up stays though the pointer has left it while `keeps` says so, which whoever has one to answer in sets, as
  // while what you picked in it hasn't gone yet. Another row gets its own once the pointer rests on it for as long as a first
  // card takes, unless `keeps` says "keys": the keyboard is in this one, so nothing takes it away.
  waits(id, part, cx) {
    if (this.next?.id === id && this.next.rests) return;
    const next = (this.next = { id, part, rests: true });
    cx.timer.after(this.open, (cx) => {
      if (this.next !== next) return;
      if (this.keeps() === "keys") next.rests = false;
      else this.enter(id, part, cx, true);
    });
  }
  // It's done with, wherever the pointer is: it fades in `ms`, and the row it's for has to be left before it opens again.
  finish(cx, ms = GONE_MS) {
    if (!this.warm) {
      this.reset();
      return;
    }
    if (this.offRow()) this.lost.add(this.on);
    this.over.clear();
    this.next = null;
    this.pressed = false;
    this.ending = true;
    this.hand.now(cx);
    this.closes(cx, ms);
  }
  // Whether `id`'s card is there to be seen.
  shows(id) {
    return this.on === id && this.warm;
  }

  // Whether the pointer is on its way to the card that's up. Herdr tells the card of each move before it tells a row, so this
  // knows the move that brought it there.
  going() {
    return this.warm && this.box !== null && this.aim.heads(this.box, Date.now());
  }
  // Each move while `id`'s card is up, wherever it is in the window, with the card's box. With no card there's nothing to hear it.
  moved(id, { position, bounds, pressed_button }, cx) {
    if (this.on !== id || this.ending) return;
    this.box = bounds;
    // A row's card can go from under the pointer, with nothing to say so.
    if (this.over.has("inner") && ![...this.inner].some((cards) => cards.over.has("card") || cards.pressed))
      this.leave(id, "inner", cx);
    // With a long list in the card, Herdr can fail to say that the pointer has left the row, and the card stayed up for good.
    if (bounds && !within(position, bounds) && this.offRow(position)) {
      this.leave(id, "row", cx);
      this.lost.add(id);
    }
    // Nor does it say that of the card itself after a right click in it, nor that the pointer came back then.
    const away = bounds && !within(position, bounds);
    if (away && !this.pressed && this.over.has("card")) {
      this.leave(id, "card", cx);
      this.deaf = true;
    } else if (!away && this.deaf) this.enter(id, "card", cx);
    if (!this.aim.to(position, Date.now()) || (this.over.size && !this.pressed)) return;
    // Selecting words in it, the pointer can run past its edge, and it stays until the button is let go.
    if (this.pressed && pressed_button === "left") {
      if (!this.over.has("card")) this.turn++;
      return;
    }
    this.letGo(cx);
    if (this.over.size) return;
    if (!this.going()) {
      if (this.next) this.enter(this.next.id, this.next.part, cx);
      return;
    }
    // The time it outlasts the pointer starts again, though not on every move, which would be a timer each.
    if (Date.now() - this.held < AGAIN) return;
    this.held = Date.now();
    this.closes(cx, this.close + GONE_MS);
    const { holder } = this;
    if (holder?.warm && !holder.over.size && !holder.pressed) holder.closes(cx, holder.close + GONE_MS);
  }

  // Whether it's only still up because it was kept when the pointer left, and nothing keeps it any more.
  get unused() {
    return this.up && !this.over.size && !this.due && !this.next && !this.pressed && !this.keeps();
  }
  // The pointer is on a control in the row that has its own few words (tip.js), and those are the ones wanted.
  yields() {
    return Boolean(this.tips?.over.size) && !this.onCard && !this.keeps();
  }
  previewHeld(id) {
    const preview = (this.rows.get(id)?.tips ?? this.tips)?.activePreview;
    return preview && preview !== this && preview !== this.holder && preview.holdsPointer;
  }
  // It came onto such a control, or off the last one.
  turned(cx) {
    if (this.on !== null && this.over.size) this.rest(cx);
  }
  // How soon the control's words can take the place of a card that's up, or null with none in their way.
  clears() {
    return this.warm && this.yields() && this.over.size ? PASSING + GONE_MS : null;
  }

  // The pointer came onto the empty part between the rows of one strip, or went off it. What's up stays for `ms` there, which is enough to
  // cross it, so the next row's takes its place and nothing closes only to open again. With nothing up it opens nothing.
  crosses(on, cx, ms) {
    const id = this.on;
    if (!on) {
      if (id !== null) this.leave(id, "between", cx);
      return;
    }
    if (!this.warm || id === null) return;
    this.enter(id, "between", cx);
    const crossing = (this.crossing = {});
    cx.timer.after(ms, (cx) => {
      if (this.crossing === crossing) this.leave(id, "between", cx);
    });
  }

  // Counts from here how long the pointer has rested: on the row, for its card to open, or on a control in it, for the card
  // to go, until the pointer has rested on the row again.
  rest(cx) {
    const id = this.on,
      open = this.others.length ? NEXT : (this.holder ?? this).open,
      turn = ++this.turn,
      // By the `cx` of the call it's in: Herdr refuses a timer from an earlier one's.
      later = (cx, ms, then) =>
        cx.timer.after(ms, (cx) => {
          if (turn === this.turn && then(cx) !== WAITS) this.tell(cx); // Nothing looks different while it only waits longer.
        });
    this.blocked = false;
    if (this.pressed) return; // Words in the card are being selected.
    if (this.yields()) {
      if (this.warm)
        later(cx, PASSING, (cx) => {
          if (this.going()) {
            this.rest(cx);
            return;
          }
          this.up = false;
          cx.timer.after(GONE_MS, (cx) => {
            if (turn === this.turn) {
              this.warm = false;
              wentDown(this.on);
              this.empties();
              this.tell(cx);
            }
          });
        });
      return;
    }
    if (this.warm) {
      if (!this.up) {
        this.up = true;
        this.tell(cx);
      }
      return;
    } // Caught on its way out.
    if (wasUp(id) && !this.previewHeld(id)) {
      this.opens(id);
      this.comes(id, cx);
      return;
    }
    if (open < SOON) this.opens(id);
    else later(cx, SOON, () => this.opens(id));
    const place = () => globalThis.window?.mouse_position?.() ?? null;
    let was = null;
    if (this.still)
      later(cx, open - SLOW, () => {
        was = place();
      });
    const opens = (cx) => {
      if (this.previewHeld(id)) {
        later(cx, AGAIN, opens);
        return WAITS;
      }
      if (this.unsure && this.offRow()) {
        this.leave(id, "row", cx);
        this.lost.add(id);
        return;
      } // It only crossed a lost row.
      // One in another list of this view is up, and the pointer is only crossing this one on its way there.
      if ([...(this.tips?.cards ?? [])].some((cards) => cards !== this && cards !== this.holder && cards.going())) {
        this.rest(cx);
        return WAITS;
      }
      if (this.others.some((cards) => cards.keeps())) {
        this.blocked = true;
        return WAITS;
      }
      if (this.others.some((cards) => cards.going())) {
        later(cx, AGAIN, opens);
        return WAITS;
      }
      const now = this.still ? place() : null;
      if (was && now && Math.hypot(now.x - was.x, now.y - was.y) > DRIFT) {
        was = now;
        later(cx, SLOW, opens);
        return WAITS;
      }
      this.comes(id, cx);
    };
    later(cx, open, opens);
  }
  comes(id, cx) {
    for (const cards of this.others) cards.hide(cx);
    this.warm = true;
    this.coming = id;
    cameUp(id);
    rested(this.rows.get(id)?.lights ?? id);
    this.place.clear();
    const at = globalThis.window?.mouse_position?.();
    this.aim.clear();
    if (at) this.aim.to(at, Date.now()); // Where its way to the card starts.
    // Up a moment later, since what opens already in place has nothing to rise from, and once its height says where it goes.
    const rise = (cx, left) => {
      if (!this.warm || this.on !== id || this.up) {
        if (this.coming === id) this.coming = null;
        return;
      }
      if (left > 0 && this.place.now?.sure === false) {
        cx.timer.after(NEXT, (cx) => rise(cx, left - NEXT));
        return;
      }
      this.up = true;
      this.coming = null;
      this.place.settle();
      this.moves(id, cx);
      this.tell(cx);
    };
    cx.timer.after(NEXT, (cx) => rise(cx, LATE - NEXT));
  }
  // For what draws an animal on `id`'s row or in its card (plays.js): says which move it has, and hears where in it that is.
  moving(id) {
    return (move) => this.plays.frame(id, move);
  }
  moves(id, cx) {
    if (this.played === id) return;
    this.played = id;
    this.plays.begins(id, cx, (cx) => this.tell(cx, id));
  }
  // Opens `id`'s card without the wait, for a press on its row. What's up already stays as it is.
  now(id, cx) {
    this.uncovers();
    if (this.on !== id) {
      this.hand.now(cx);
      this.hide(cx);
    }
    this.enter(id, "row", cx);
    if (this.warm) return;
    this.turn++;
    this.opens(id);
    this.comes(id, cx);
    this.tell(cx);
  }

  // The button is up again, so the row the pointer is on gets its card, or this one goes as it would have. A row's own moves
  // say so too, since the card can have gone with its row.
  letGo(cx) {
    if (!this.pressed) return;
    this.pressed = false;
    if (this.next) this.enter(this.next.id, this.next.part, cx);
    else if (this.over.size) this.rest(cx);
    else this.closes(cx, this.close);
    this.staysOver(cx);
  }

  // Whether the pointer is on a card of `top` that only lies over these rows, and neither is in the other.
  isUnder(top) {
    if (!top || top === this || !top.warm || !top.over.has("card") || this.tips?.activePreview === top) return false;
    const isIn = (one, other) => one && (one === other || isIn(one.holder, other));
    return !isIn(top, this) && !isIn(this, top);
  }
  // A card over these rows would have had the move or press one of them just got, so its panel went away with it up.
  uncovers() {
    if (this.isUnder(pointed.card)) pointed.card = null;
  }
  // Herdr never says the pointer left a row for a card that lies over it, so the row stayed lit under the usage card and opened its own beside it.
  goesUnder(cx) {
    const { on } = this;
    if (on === null || !this.over.has("row")) return;
    const row = this.rows.get(on);
    row?.motion.over.delete(row.lights ?? on);
    this.leave(on, "row", cx);
    this.lost.add(on);
    this.tell(cx, on);
  }

  // The words stay, since the card is still up for a moment and the pointer may be on its way to it.
  // One quick move can reach the card before it's said to have left the row.
  leave(id, part, cx) {
    if (part === "row") this.lost.delete(id); // Said after all, so it will say when the pointer is back too.
    if (this.next?.id === id) this.next = null;
    if (this.played === id && ![...this.over].some((one) => one !== part)) this.played = null;
    if (this.on !== id || !this.over.delete(part)) return;
    if (part === "card") this.staysOver(cx);
    if (this.over.size || this.pressed) return;
    this.held = 0;
    this.closes(cx, this.close);
    if (!this.warm && this.litBy.has(id)) this.tell(cx);
  }

  // Takes the card down in `ms` unless the pointer comes back to it, or gives it to the row the pointer has stopped on.
  closes(cx, ms) {
    const turn = (this.due = ++this.turn);
    cx.timer.after(ms - GONE_MS, (cx) => {
      if (turn !== this.turn) return;
      if (this.next) this.enter(this.next.id, this.next.part, cx);
      else if (this.up && !this.keeps()) {
        this.up = false;
        this.tell(cx);
      }
    });
    cx.timer.after(ms, (cx) => {
      if (this.due === turn) this.due = 0;
      if (turn === this.turn && this.warm && !this.keeps()) {
        this.warm = this.up = false;
        wentDown(this.on);
        this.empties();
        this.tell(cx);
      }
    });
  }
}
