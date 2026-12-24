// The tooltip every mod draws: a few words that name an icon, say what a click does, or give a cut name in full, in
// our look. `.map(tipOn(t, id, words))` puts one on anything drawn with its id, where Herdr's `.tooltip(words)` would
// go. Herdr's own can't be given our look, so it's left for the rows of a virtual list, which take no handlers.

import { div } from "gpui-kit";
import { Popup, h_flex } from "gpui-base";
import { HandOver } from "./hand-over.js";
import { textEm, textPx, wordLines } from "./lines.js";
import { TEXT, ROW, UI_FONT, lookOf, raised } from "./look.js";
import { GONE_MS, Motion, NEXT, pop } from "./motion.js";
import { OPENS_AT } from "./sidebar.js";
import { EDGE, along, gapTo, placed, sideOf, slideFrom, unzoomed, windowRoom } from "./place.js";

// How long the pointer rests before the first one, and how long the last one outlasts it: past the time a pointer
// takes over the gap between two buttons, so a row of them reads as one.
const OPEN = 600,
  CLOSE = 160;
// About 55 letters a line, the room each side of the words, and the gap to what they name.
const WIDTH = 360,
  PAD = 9,
  GAP = 6;
// What a line has of that, less a little for a letter that draws wider than it's counted.
const LINE = WIDTH - 2 * PAD - 2 - 4;
// About seven lines, past which it would cover what it's about.
const MOST = 360;
const short = (words) => {
  const letters = typeof words === "string" ? [...words] : [];
  return letters.length > MOST ? `${letters.slice(0, MOST).join("").trimEnd()}…` : words;
};
// It's drawn inside what it names, and Herdr hands that one's text styles down: a name that doesn't wrap, or is cut with
// "…", would do the same to its tooltip, and nothing takes a "…" off again. So the lines are broken here, each short enough
// that neither shows.
const linesOf = (words, adds = 0) =>
  String(short(words))
    .split("\n")
    .flatMap((line) => wordLines(line, TEXT, LINE - adds, Infinity)); // `adds` is what else a line has to fit.
// It opens above, unless that would cover the tabs or the bar over a panel, which are this far down.
const HEAD = 66;
const LINE_TALL = 18,
  SLIDE = 4;
// Words measure a few percent over what they draw, so ones that fit exactly look a little too long for their control.
export const DRAWN = 0.93;
// Wider than the widest button, so it's a line of words, and its tooltip starts where they do, as one that gives cut words in full does.
const WORDS = 200;

// The tooltips of one view, kept on its Motion. The first waits for the pointer to rest and fades in; along a row of
// buttons the next ones are simply there, each in the draw that takes the last one away (hand-over.js). A press or a scroll
// takes it away until the pointer has left and come back,
// since what it names has just been used.
export class Tips {
  // `over` has the box of each control under the pointer, in window px, `want` the one it's resting on, and `on` the one that shows.
  // `cards` are the view's hover cards (hover-card.js), which give way to the words of a control in their row.
  // `rooms` are the boxes that hold controls (`tipRoom`), as the pointer last went over each, at `at`, and `spot` the ones around the one that shows.
  // `group` is shared by the rows of one list, each of which has tooltips of its own (row-views.js): the last of them to show one, in
  // `group.shows`. `own` is the row's view, and `stays` whether this one was about to go when another row's asked it to wait.
  constructor() {
    this.group = { shows: null };
    this.own = null;
    this.stays = false;
    this.hand = new HandOver();
    this.cards = new Set();
    this.rooms = new Map();
    this.at = this.spot = null;
    this.told = false;
    this.over = new Map();
    this.quiet = new Set();
    this.drawn = new Set();
    this.needs = new Map();
    this.want = null;
    this.on = null;
    this.warm = false;
    this.up = false;
    this.turn = 0;
  }

  // Before each draw. Herdr never says the pointer left something that went away under it, so what the last draw left out goes,
  // and with the pointer on anything, what this one leaves out goes right after it, since there may be no other. A draw that was
  // cut off drew only some of it, so that says nothing.
  next(cx, motion) {
    if (motion.finished) this.sweep();
    this.drawn.clear();
    if (this.told || this.over.size)
      cx?.timer?.after(0, (cx) => {
        if (motion.whole) {
          this.sweep();
          this.tell(cx);
        }
      });
  }
  sweep() {
    for (const id of this.over.keys()) if (!this.drawn.has(id)) this.gone(id);
    if ([this.on, this.want].some((id) => id !== null && !this.drawn.has(id))) this.reset();
  }
  // Whether a hover card is up whose row has the highlight with this name.
  shows(id) {
    return [...this.cards].some((cards) => cards.up && cards.rows.get(cards.on)?.lights === id);
  }
  reset() {
    this.want = this.on = this.spot = null;
    this.warm = this.up = this.stays = false;
    this.hand.clear();
    this.turn++;
  }

  // For controls that moved under the pointer and are still drawn, named by how their ids start.
  forget(start) {
    for (const id of [...this.over.keys()]) if (id.startsWith(start)) this.gone(id);
    if (this.on?.startsWith(start) || this.want?.startsWith(start)) this.reset();
  }

  hide(cx) {
    for (const id of this.over.keys()) this.quiet.add(id);
    const shown = this.on !== null;
    this.reset();
    if (shown) cx.notify();
  }

  // For a press that changes the words of its control: they're there at once, where a press hides the others. `box` is the press's
  // own, since one that comes right as the pointer does is the first that's heard of it.
  now(id, box, cx) {
    if (!box) return;
    if (!this.over.has(id)) this.over.set(id, box);
    this.reset();
    this.quiet.delete(id);
    this.want = this.on = id;
    this.warm = this.up = true;
    this.group.shows = this;
    cx.notify();
  }

  // Every move says where the control is, so one that moved or scrolled away is noticed too.
  move(id, { position, bounds }, cx) {
    this.at = position;
    // Words that are all there have nothing to add, so it's as if it had no tooltip.
    if (bounds && this.needs.has(id) && unzoomed(bounds).width >= this.needs.get(id)) {
      if (this.over.has(id)) this.leave(id, cx);
      return;
    }
    const known = this.over.get(id);
    if (known && bounds && known.x === bounds.x && known.y === bounds.y && known.width === bounds.width) return;
    for (const [other, box] of this.over)
      if (other !== id && box && position && !holds(box, position)) this.gone(other);
    this.over.set(id, bounds ?? { x: 0, y: 0, width: 0, height: 0 });
    this.tell(cx);
    this.settle(cx);
  }
  gone(id) {
    this.over.delete(id);
    this.quiet.delete(id);
  }
  leave(id, cx) {
    this.gone(id);
    this.tell(cx);
    this.settle(cx);
  }
  tell(cx) {
    const on = this.over.size > 0;
    if (on === this.told) return;
    this.told = on;
    for (const cards of this.cards) cards.turned(cx);
  }

  // A control inside another is the smaller one, and its words are the ones wanted.
  settle(cx) {
    let next = null,
      least = Infinity;
    for (const [id, box] of this.over)
      if (!this.quiet.has(id) && box.width * box.height < least) {
        next = id;
        least = box.width * box.height;
      }
    if (next === this.want) return;
    this.want = next;
    const turn = ++this.turn,
      later = (cx, ms, then) =>
        cx.timer.after(ms, (cx) => {
          if (turn === this.turn) {
            then(cx);
            cx.notify();
          }
        });
    const other = next !== null && !this.warm ? this.beside() : null,
      { shows } = this.group;
    // The pointer is back before another row's took over from this one's, so that one doesn't.
    if (next !== null && shows !== this && shows?.hand.last?.by === this) {
      shows.reset();
      this.group.shows = this;
      this.stays = false;
      if (!shows.own.gone) cx.notify(shows.own.entity);
    }
    if (other) {
      other.stays = true;
      this.hand.begin({ id: null, by: other }, cx, (_last, cx) => {
        other.hand.now(cx);
        other.reset();
        if (!other.own.gone) cx.notify(other.own.entity);
        cx.notify();
      });
      this.group.shows = this;
      this.on = next;
      this.warm = this.up = true;
      cx.notify();
    } else if (next !== null && this.warm) {
      const { last } = this.hand;
      if (last?.id === next) {
        this.hand.clear();
        this.spot = last.spot;
      } else if (this.on !== null && this.on !== next && this.spot?.id === this.on)
        this.hand.begin({ id: this.on, spot: this.spot, up: this.up }, cx, (_last, cx) => cx.notify());
      this.on = next;
      this.up = true;
      cx.notify();
    } else if (next !== null) {
      const show = (cx) => {
        if ([...this.cards].some((cards) => cards.going())) {
          later(cx, CLOSE, show);
          return;
        } // The pointer only crosses it, on its way to a card.
        this.on = next;
        this.warm = true;
        this.group.shows = this;
        cx.timer.after(NEXT, (cx) => {
          if (this.on !== null && this.want !== null) {
            this.up = true;
            cx.notify();
          }
        });
      };
      later(cx, [...this.cards].map((cards) => cards.clears()).find((ms) => ms !== null) ?? OPEN, show);
    } else if (this.warm) this.ends(cx, later);
  }

  // It fades once the pointer has been off it for a moment, and once more as long where the next row's isn't there yet. It ends by
  // itself all the same, since that row can go before it gets to say so.
  // A timer started in another's needs that one's own `cx`: Herdr refuses one from an earlier call, and it would never go.
  ends(cx, later) {
    later(cx, CLOSE - GONE_MS, (cx) => {
      if (this.stays) {
        this.stays = false;
        this.ends(cx, later);
        return;
      }
      this.up = false;
      later(cx, GONE_MS, () => {
        this.warm = false;
        this.on = null;
      });
    });
  }
  // The tooltips of another row of this list, while one of them shows and no card is in the way of this row's.
  beside() {
    const { shows } = this.group;
    return shows &&
      shows !== this &&
      shows.own &&
      !shows.own.gone &&
      this.own &&
      shows.warm &&
      ![...this.cards].some((cards) => cards.warm)
      ? shows
      : null;
  }

  // The part that follows the pointer, laid over what the control draws, taking no room and none of its clicks.
  layer(t, id, words, side) {
    this.drawn.add(id);
    if (side.cut) this.needs.set(id, side.px ?? textEm(words) * side.cut * DRAWN);
    else this.needs.delete(id);
    const on = this.on === id || this.hand.last?.id === id,
      hide = (_e, cx) => this.hide(cx);
    // A page left by a key and come back to says nothing of a pointer that left it meanwhile, nor does a row that moved away.
    const follows = ({ position }, cx) => {
      const box = this.over.get(id);
      if (box && !holds(box, position)) this.leave(id, cx);
    };
    return div()
      .id(`${id}-tip`)
      .absolute()
      .inset_0()
      .role("tooltip")
      .when(!side.cut, (el) => el.accessibility_label(words))
      .on_hover((over, cx) => {
        if (!over) this.leave(id, cx);
      })
      .on_mouse_move((e, cx) => this.move(id, e, cx))
      .on_mouse_down("left", hide)
      .on_mouse_down("right", hide)
      .on_scroll_wheel(hide)
      .when(this.over.has(id), (el) => el.on_window_mouse_move(follows))
      .when(on, (el) => el.child(this.shown(t, id, linesOf(words, side.adds), side)));
  }

  // The boxes around a control, smallest first. They're read once for each time it shows, while the pointer is on it: a box
  // that didn't hear of the pointer's last move has gone or moved away since.
  around(id, box) {
    const { last } = this.hand;
    if (last?.id === id && this.on !== id) return last.spot.rooms;
    if (this.spot?.id === id && this.spot.box === box) return this.spot.rooms;
    const { at } = this,
      rooms = [...this.rooms.values()]
        .filter((room) => at && room.at?.x === at.x && room.at?.y === at.y)
        .map(({ box, pad, end }) => ({ ...unzoomed(box), pad, end }));
    this.spot = {
      id,
      box,
      rooms: rooms
        .sort((a, b) => a.width - b.width)
        .map(({ x, width, pad, end }) => ({ left: x + pad, right: x + width - end })),
    };
    return this.spot.rooms;
  }
  room(id, pad, end, { position, bounds }) {
    if (bounds) this.rooms.set(id, { box: bounds, at: position, pad, end });
  }

  // One the pointer has left fades out where it was, by the box it had. A view says how wide its part of the window is in
  // `motion.tipsWithin`, which keeps its tooltips inside. One narrower than an open sidebar has them beside it, since its buttons
  // stand one under another and one over a button would cover the next. A card it opens over the page isn't in that strip.
  shown(t, id, lines, { below = false, cut = null, draws = null, adds = 0 }) {
    const { corner, line } = lookOf(t),
      last = this.on !== id ? this.hand.last : null,
      spot = last?.spot ?? this.spot,
      box = last ? spot.box : (this.over.get(id) ?? (spot?.id === id ? spot.box : undefined)),
      rooms = box && this.around(id, box),
      within = t.motion.tipsWithin,
      its = box && unzoomed(box),
      beside = within < OPENS_AT && !(its && its.x + its.width > within),
      view = windowRoom();
    const wide = Math.min(WIDTH, Math.max(0, ...lines.map((line) => textPx(line, TEXT))) + adds + 2 * PAD + 2),
      tall = Math.max(ROW, lines.length * LINE_TALL + 10);
    const want = beside ? "right" : below ? "below" : "above";
    // Beside one it's level with its middle, since both are about a row tall.
    const side = !box
      ? want
      : beside
        ? placed(its, { width: wide, height: tall }, want, { gap: GAP, room: view }).side
        : sideOf(want, tall + GAP, { above: its.y - HEAD, below: view.bottom - its.y - its.height });
    const { hold, x } =
      box && !beside
        ? along(
            its,
            wide,
            [...rooms, ...(within >= its.x + its.width ? [{ left: EDGE, right: within - EDGE }] : []), view],
            Boolean(cut) || its.width > WORDS,
          )
        : { hold: "center", x: 0 };
    // Held by its middle it hangs on the control itself, and by an edge on a line that stands where that edge goes.
    const held = Popup.new(`${id}-tip-at`, div().size_full()).absolute(),
      at =
        hold === "center"
          ? held.inset_0()
          : held
              .top(0)
              .bottom(0)
              .left(Math.round(x - its.x))
              .w(0);
    return (
      at
        .anchor(
          beside
            ? side === "right"
              ? "left_center"
              : "right_center"
            : `${side === "above" ? "bottom" : "top"}_${hold}`,
        )
        // It takes the clicks of what it covers, so it goes as soon as the pointer leaves for it.
        .content(
          div()
            .id(`${id}-tip-over`)
            .on_mouse_move(({ position }, cx) => {
              if (this.on === id && (!box || !position || !holds(box, position))) this.hide(cx);
            })
            .map(gapTo(side, GAP))
            .when(!last, this.hand.laid(id))
            .child(
              pop(div(), last ? last.up : this.up, slideFrom(side, SLIDE))
                .id(`${id}-tip-words`)
                .min_h(ROW)
                .max_w(WIDTH)
                .px(PAD)
                .py(4)
                .rounded(corner)
                .border_1()
                .border_color(line)
                .bg(t.popover)
                .map(raised.tip)
                .font_family(UI_FONT)
                .text_size(TEXT)
                .line_height(`${LINE_TALL}px`)
                .text_color(t.foreground)
                .font_normal()
                .whitespace_normal()
                .text_decoration_0()
                .children(lines.map((line) => (draws ? h_flex().children(draws(line)) : div().child(line)))),
            ),
        )
    );
  }
}
const holds = (box, { x, y }) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

// With no `words` the control is drawn the same and nothing opens, so one that comes and goes never moves anything.
// `below` says which side it opens on where the usual one would cover something. `cut` is for words that are drawn in
// the control already, as large as it says: they open only where there's no room for all of them. `px` is how wide they draw, where that isn't in the app's font. `within` is the id of the row it's
// in, one drawn with `lit`: the part that follows the pointer is there only while the pointer is on that row. Herdr lays every one out
// on each frame, and three or four to a row were most of what a long list cost it. Every view makes a Motion; only a
// test's bare theme has none.
export const tipOn =
  (t, id, words, { below, within, cut, px, draws, adds } = {}) =>
  (el) =>
    !words || (within && t.motion instanceof Motion && !t.motion.has(within))
      ? el
      : t.motion instanceof Motion
        ? el.child((t.motion.tips ??= new Tips()).layer(t, id, words, { below, cut, px, draws, adds }))
        : cut
          ? el
          : el.tooltip(words);

// `draws` gives what stands on each line in place of its words, and `adds` how much wider that is (session-line.js).

// Goes on a bar, a dialog or a panel: the tooltips of what's in it stay inside it, `pad` in from its own line, which is how far
// in its own first and last button stand, so one at an end lines up with those. `end` is for a bar whose last stands in by another amount.
export const tipRoom =
  (t, id, pad = 0, end = pad) =>
  (el) =>
    t.motion instanceof Motion
      ? el.child(
          div()
            .id(`${id}-tips`)
            .absolute()
            .inset_0()
            .on_mouse_move((e) => (t.motion.tips ??= new Tips()).room(id, pad, end, e)),
        )
      : el;
