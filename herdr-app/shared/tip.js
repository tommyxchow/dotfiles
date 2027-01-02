// The tooltip every mod draws: when it opens, where, and how one takes another's place. `.map(tipOn(t, id, words))` puts one on
// anything drawn with its id, where Herdr's `.tooltip(words)` would go. `words` is a short phrase, like an icon's name, or
// for anything longer an object with the parts tip-face.js lists, like { title: "Search or run", keys: ["Ctrl", "P"] }.
// What it teaches goes in its `lesson`, which stops once you know it (lessons.js).
// Herdr's own can't be given our look, so it's left for the rows of a virtual list, which take no handlers.

import { plainOf } from "./look.js";
import { div } from "gpui-kit";
import { Popup } from "gpui-base";
import { rested } from "./counted.js";
import { HandOver, dragsTab } from "./hand-over.js";
import { AGAIN, READ_MS, isLearned, taught, used } from "./lessons.js";
import { textEm } from "./lines.js";
import { GONE_MS, Motion, NEXT, drawRow, pop } from "./motion.js";
import { OPENS_AT } from "./sidebar.js";
import { EDGE, along, gapTo, placed, sideOf, slideFrom, unzoomed, windowRoom } from "./place.js";
import { asksFor } from "./stalls.js";
import { LINE, faceOf, rich, saysOf } from "./tip-face.js";
import { HoverCards } from "./hover-card.js";

// How long the pointer rests before the first one, and how long the last one outlasts it: past the time a pointer
// takes over the gap between two buttons, so a row of them reads as one.
const OPEN = 600,
  CLOSE = 160;
// The gap to what it names.
const GAP = 6;
// It opens above, unless that would cover the tabs or the bar over a panel, which are this far down.
const HEAD = 66;
const SLIDE = 4;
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
  // `looks` has what asks for the words a control doesn't have yet, and `steady` the ones drawn at full width since they
  // opened, so that nothing moves as those words come.
  // `lessons` pairs controls with what they teach. `again` keeps a learned lesson visible for the rest of this visit.
  // `group` is shared by the rows of one list, each of which has tooltips of its own (row-views.js): the last of them to show one, in
  // `group.shows`. `own` is the row's view, and `stays` whether this one was about to go when another row's asked it to wait.
  constructor() {
    this.open = OPEN; // Sooner where the view says so (`tipsAfter`), as on the folded sidebar.
    this.group = { shows: null };
    this.own = null;
    this.stays = false;
    this.hand = new HandOver();
    this.cards = new Set();
    this.rooms = new Map();
    this.at = this.spot = null;
    this.told = false;
    this.over = new Map();
    this.rich = new Set();
    this.preview = null;
    this.quiet = new Set();
    this.drawn = new Set();
    this.needs = new Map();
    this.looks = new Map();
    this.steady = new Set();
    this.lessons = new Map();
    this.again = null;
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
  // Whether a control's part that follows the pointer has to be drawn with the pointer off its row: its tooltip is up or fading, or its
  // row's card is up, where Herdr can say that the pointer left the row it's still on.
  lives(id, row) {
    return this.on === id || this.over.has(id) || this.hand.last?.id === id || this.shows(row);
  }
  // Whether a hover card is up whose row has the highlight with this name, or on its way up, or a pointer that leaves just then would
  // have the row dark for a moment.
  shows(id) {
    return [...this.cards].some(
      (cards) => (cards.up || (cards.warm && cards.coming === cards.on)) && cards.rows.get(cards.on)?.lights === id,
    );
  }
  // Whether a row with a card has the highlight with this name: it stays lit while its card is up, which only a draw can say.
  lights(id) {
    return [...this.cards].some((cards) => [...cards.rows.values()].some((row) => row.lights === id));
  }
  reset() {
    this.picturePress = null;
    this.preview?.reset();
    this.want = this.on = this.spot = null;
    this.warm = this.up = this.stays = false;
    this.hand.clear();
    this.turn++;
  }

  // For when another page shows, and Herdr never says that the pointer left.
  away() {
    this.over.clear();
    this.rich.clear();
    this.quiet.clear();
    this.reset();
  }

  // With its name in the minute's line.
  redraws(cx) {
    asksFor(this.own ? "a tooltip in a row" : "a tooltip", cx);
  }

  // For controls that moved under the pointer and are still drawn, named by how their ids start.
  forget(start) {
    for (const id of [...this.over.keys()]) if (id.startsWith(start)) this.gone(id);
    if (this.on?.startsWith(start) || this.want?.startsWith(start)) this.reset();
  }

  get activePreview() {
    const card = this.group.shows?.preview;
    return card?.warm ? card : null;
  }
  escape(e, cx) {
    const active = this.group.shows;
    if (e.key !== "escape" || !this.activePreview) return false;
    active.hide(cx);
    cx.stop_propagation();
    return true;
  }
  hide(cx) {
    for (const id of this.over.keys()) this.quiet.add(id);
    const shown = this.on !== null;
    this.reset();
    if (shown) this.redraws(cx);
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
    this.redraws(cx);
  }

  // A preview can grow from a short hint as its words arrive.
  prepare() {
    if (this.preview) return;
    const cards = (this.preview = HoverCards.forPreview());
    cards.redraw = (cx) => {
      if (this.on !== cards.on) return;
      this.up = cards.up;
      if (!cards.warm) {
        this.on = null;
        this.warm = false;
      }
      this.redraws(cx);
    };
  }

  // Every move says where the control is, so one that moved or scrolled away is noticed too.
  move(id, { position, bounds, pressed_button = undefined }, cx, words = null) {
    if (pressed_button) return;
    this.at = position;
    // Words that are all there have nothing to add, so it's as if it had no tooltip.
    if (bounds && this.needs.has(id) && unzoomed(bounds).width >= this.needs.get(id)) {
      if (this.over.has(id)) this.leave(id, cx);
      return;
    }
    const known = this.over.get(id);
    if (known && bounds && known.x === bounds.x && known.y === bounds.y && known.width === bounds.width) return;
    if (words && rich(words)) this.rich.add(id);
    for (const [other, box] of this.over)
      if (other !== id && box && position && !holds(box, position)) this.gone(other);
    this.over.set(id, bounds ?? { x: 0, y: 0, width: 0, height: 0 });
    this.tell(cx);
    this.settle(cx);
  }
  gone(id) {
    this.rich.delete(id);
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
      if (!dragsTab() && !this.quiet.has(id) && box.width * box.height < least) {
        next = id;
        least = box.width * box.height;
      }
    if (next === this.want) return;
    const preview = this.preview;
    if (preview?.warm) {
      if (next === preview.on) {
        preview.enter(next, "row", cx);
        this.want = next;
        this.turn++;
        return;
      }
      preview.leave(preview.on, "row", cx);
      if (next === null) {
        this.want = null;
        this.turn++;
        return;
      }
    }
    this.want = next;
    const turn = ++this.turn,
      after = (cx, ms, then) =>
        cx.timer.after(ms, (cx) => {
          if (turn === this.turn) then(cx);
        }),
      later = (cx, ms, then) =>
        after(cx, ms, (cx) => {
          then(cx);
          this.redraws(cx);
        });
    if (next !== this.on) this.steady.delete(next);
    const wait = this.rich.has(next) || preview?.warm || this.group.shows?.preview?.warm;
    const other = next !== null && !this.warm && !wait ? this.beside() : null,
      { shows } = this.group;
    // One that takes another's place is there at once, but the pointer may only be passing over it.
    if (!wait && (this.warm || other) && this.looks.has(next)) after(cx, OPEN, (cx) => this.asks(next, cx));
    // The pointer is back before another row's took over from this one's, so that one doesn't.
    if (next !== null && shows !== this && shows?.hand.last?.by === this) {
      shows.reset();
      this.group.shows = this;
      this.stays = false;
      drawRow(cx, shows.own);
    }
    if (other) {
      other.stays = true;
      this.hand.begin({ id: null, by: other }, cx, (_last, cx) => {
        other.hand.now(cx);
        other.reset();
        drawRow(cx, other.own);
        this.redraws(cx);
      });
      this.group.shows = this;
      this.on = next;
      this.warm = this.up = true;
      this.rests(cx, next, after);
      this.redraws(cx);
    } else if (next !== null && this.warm && !wait) {
      const { last } = this.hand;
      if (last?.id === next) {
        this.hand.clear();
        this.spot = last.spot;
      } else if (this.on !== null && this.on !== next && this.spot?.id === this.on)
        this.hand.begin({ id: this.on, spot: this.spot, up: this.up }, cx, (_last, cx) => this.redraws(cx));
      this.on = next;
      this.up = true;
      this.rests(cx, next, after);
      this.redraws(cx);
    } else if (next !== null) {
      const show = (cx) => {
        if (this.activePreview?.holdsPointer || [...this.cards].some((cards) => cards.going() && !cards.onCard)) {
          later(cx, CLOSE, show);
          return;
        } // The pointer only crosses it, on its way to a card.
        preview?.reset();
        this.on = next;
        this.warm = true;
        this.group.shows = this;
        rested(next);
        this.asks(next, cx);
        this.rests(cx, next, after);
        cx.timer.after(NEXT, (cx) => {
          if (this.on !== null && this.want !== null) {
            this.up = true;
            this.redraws(cx);
          }
        });
      };
      if (this.warm && !preview?.warm) {
        this.on = null;
        this.up = this.warm = false;
        this.redraws(cx);
      }
      later(
        cx,
        wait ? OPEN : ([...this.cards].map((cards) => cards.clears()).find((ms) => ms !== null) ?? this.open),
        show,
      );
    } else if (this.warm) this.ends(cx, later);
  }

  // Leaving cancels either timer. Counting a read mustn't shorten the lesson under the pointer.
  rests(cx, id, after) {
    if (this.again === id) this.again = null;
    const lesson = this.lessons.get(id);
    if (!lesson) return;
    const learned = isLearned(lesson);
    after(cx, learned ? AGAIN : READ_MS, (cx) => {
      if (this.lessons.get(id)?.name !== lesson.name) return;
      this.again = id;
      if (learned) this.redraws(cx);
      else used(lesson);
    });
  }

  asks(id, cx) {
    this.looks.get(id)?.(cx, () => this.on === id);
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
    this.open = t.motion?.tipsAfter ?? OPEN;
    if (side.cut) this.needs.set(id, side.px ?? textEm(words.title ?? words) * side.cut * DRAWN);
    else this.needs.delete(id);
    if (words.looks) this.looks.set(id, words.looks);
    else this.looks.delete(id);
    const { lesson } = words,
      learned = Boolean(lesson) && isLearned(lesson);
    if (lesson) this.lessons.set(id, lesson);
    else this.lessons.delete(id);
    const says = taught(words, !learned || this.again === id),
      on = Boolean(says) && (this.on === id || this.hand.last?.id === id),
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
      .when(!side.cut, (el) => el.accessibility_label(saysOf(words)))
      .on_hover((over, cx) => {
        if (!over) this.leave(id, cx);
      })
      .on_mouse_move((e, cx) => this.move(id, e, cx, says))
      .on_mouse_down("left", (e, cx) => {
        if (lesson && !(e?.click_count > 1)) used(lesson); // A double click is one use.
        hide(e, cx);
      })
      .on_mouse_down("right", hide)
      .on_scroll_wheel(hide)
      .when(this.over.has(id), (el) => el.on_window_mouse_move(follows))
      .when(on, (el) => el.child(this.shown(t, id, says, side)));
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
  shown(
    t,
    id,
    words,
    {
      below = false,
      cut = null,
      draws = null,
      adds = 0,
      aside = false,
      topRight = null,
      clear = 0,
      covers = false,
      press = null,
    },
  ) {
    if (words.looks) this.steady.add(id);
    const interactive = this.on === id && (rich(words) || this.preview?.shows(id));
    const view = windowRoom(),
      face = faceOf(t, words, {
        view,
        draws,
        adds,
        aside,
        preview: interactive && !words.onlyRead ? `${id}-tip` : null,
        least: this.steady.has(id) ? LINE : 0,
      }),
      { wide, tall } = face,
      last = this.on !== id ? this.hand.last : null,
      spot = last?.spot ?? this.spot,
      box = last ? spot.box : (this.over.get(id) ?? (spot?.id === id ? spot.box : undefined)),
      rooms = box && this.around(id, box),
      within = t.motion.tipsWithin,
      hit = box && unzoomed(box),
      // The whole picture hears the pointer, but only the sign in its corner is labelled.
      its =
        hit && topRight
          ? {
              x: hit.x + hit.width - topRight.inset - topRight.size,
              y: hit.y + topRight.inset,
              width: topRight.size,
              height: topRight.size,
            }
          : hit,
      // In a window with room on neither side of the list it's over it after all, or Herdr would push it onto what it's about.
      hasRoom = !its || Math.max(view.right - its.x - its.width, its.x - view.left) >= wide + GAP,
      beside =
        !topRight &&
        (((aside || (interactive && its?.width > WORDS)) && hasRoom) ||
          (within < OPENS_AT && !(its && its.x + its.width > within)));
    const want = beside ? "right" : below ? "below" : "above";
    // Beside one it's level with its middle.
    const side = !box
      ? want
      : beside
        ? placed(its, { width: wide, height: tall }, want, { gap: GAP, room: view }).side
        : sideOf(want, tall + GAP, { above: its.y - HEAD, below: view.bottom - its.y - its.height });
    /** @type {{ hold: "left" | "center" | "right", x: number }} */
    const { hold, x } =
      box && !beside
        ? along(
            its,
            wide,
            [
              ...(topRight ? [{ left: -Infinity, right: its.x + its.width }] : []),
              ...rooms,
              ...(within >= its.x + its.width ? [{ left: EDGE, right: within - EDGE }] : []),
              view,
            ],
            Boolean(cut) || its.width > WORDS,
          )
        : { hold: "center", x: 0 };
    // Held by its middle it hangs on the control itself, and by an edge on a line that stands where that edge goes.
    const up = covers && its ? -(its.height + GAP) : clear,
      held = Popup.new(`${id}-tip-at`, div().size_full()).absolute(),
      at =
        hold === "center"
          ? held.inset_0().top(-up)
          : held
              .map((el) => (topRight ? el.top(topRight.inset).h(topRight.size) : el.top(-up).bottom(0)))
              .left(Math.round(x - hit.x))
              .w(0);
    if (interactive) this.prepare();
    if (interactive && !this.preview.on) {
      const list = this.group.list;
      this.preview.standIn([...this.cards].find((cards) => cards.over.has("card")) ?? (list?.onCard ? list : null));
    }
    return (
      at
        .anchor(
          beside
            ? side === "right"
              ? "left_center"
              : "right_center"
            : `${side === "above" ? "bottom" : "top"}_${hold}`,
        )
        // A popup takes the clicks of what it covers, even when that's the picture itself.
        .content(
          div()
            .id(`${id}-tip-over`)
            .when(topRight && !last, (el) => {
              return el
                .cursor_pointer()
                .on_mouse_down("left", ({ position }) => {
                  this.picturePress = box && holds(box, position) ? id : null;
                })
                .on_click((e, cx) => {
                  if (this.picturePress !== id) return;
                  this.picturePress = null;
                  topRight.open(e, cx);
                });
            })
            .when(Boolean(press) && !last, (el) =>
              el.cursor_pointer().on_click((_e, cx) => {
                this.hide(cx);
                press(cx);
              }),
            )
            .map((el) =>
              interactive
                ? this.preview.preview(id, box, el, this)
                : el.on_mouse_move(({ position }, cx) => {
                    if (this.on === id && (!box || !position || !holds(box, position))) this.hide(cx);
                  }),
            )
            .map(gapTo(side, GAP))
            .when(!last, this.hand.laid(id))
            .child(
              pop(div(), last ? last.up : this.up, slideFrom(side, SLIDE))
                .id(`${id}-tip-words`)
                .map(face.boxed(last ? last.up : this.up)),
            ),
        )
    );
  }
}
const holds = (box, { x, y }) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

// With no `words` the control is drawn the same and nothing opens, so one that comes and goes never moves anything.
// `below` says which side it opens on where the usual one would cover something, and `aside` is for one of a list you read down, whose
// tooltip would cover the others over it or under it. `cut` is for words that are drawn in
// the control already, as large as it says: they open only where there's no room for all of them. `px` is how wide they draw, where that isn't in the app's font. `within` is the id of the row it's
// in, one drawn with `lit`: the part that follows the pointer is there only while the pointer is on that row. Herdr lays every one out
// on each frame, and three or four to a row were most of what a long list cost it. Every view makes a Motion; only a
// test's bare theme has none.
// `clear` is how far over the control something of it is drawn that isn't in its box, which one that opens above it goes over too.
// `covers` has one that opens above lie over the control itself, from its lower edge up, for a control that's only words the tooltip says more of. It
// takes the clicks there, so `press` is what one on it does.
/**
 * @typedef {object} TipHow
 * @property {number} [clear]
 * @property {boolean} [covers]
 * @property {(cx: any) => void} [press]
 * @property {boolean} [below]
 * @property {{inset: number, size: number, open: Function}} [topRight]
 * @property {boolean} [aside]
 * @property {string} [within]
 * @property {number} [cut]
 * @property {number} [px]
 * @property {(words: string) => unknown} [draws]
 * @property {number | ((words: string) => number)} [adds]
 */
export const tipOn =
  (t, id, words, /** @type {TipHow} */ { within, cut, ...side } = {}) =>
  (el) =>
    !words || (within && t.motion instanceof Motion && !t.motion.has(within) && !t.motion.tips?.lives(id, within))
      ? el
      : t.motion instanceof Motion
        ? el.child((t.motion.tips ??= new Tips()).layer(plainOf(t), id, words, { ...side, cut }))
        : cut
          ? el
          : el.tooltip(saysOf(words));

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
