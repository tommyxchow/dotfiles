// How a board goes sideways: which columns show and how wide they are, what a swipe, Shift with the wheel, a drag on the empty board and the two
// arrows do, and where it was left. A row of tabs moves the same way (shared/tab-strip.js), resting on whole ones, so only what a board does
// besides is here.
//
// To change it: LEAST and MOST are how wide a column gets, PAD is what it keeps around its cards, GAP is between two, and PEEK how much of the next one
// shows at the page's edge.

import { HELD } from "./shared/motion.js";
import { TabStrip } from "./shared/tab-strip.js";

// On a card under 228 a title takes a fourth line too often. A second list can fit four columns on half a 4K screen.
export const PAD = 8, // As much as every list has beside its rows, where the bar stands (shared/scroll-bar.js).
  LEAST = 228 + 2 * PAD,
  MOST = 330 + 2 * PAD,
  GAP = 8;
const PEEK = 36,
  FINISHED = 124, // Room for the heading and its count when the three before it fit.
  MOVES = 4, // How far a press goes before it's a drag.
  PLACE = "home.board.at",
  AT_ONCE = { ...HELD, easing: "ease-out" };

// How many whole columns of `many` stand in `room`, and how wide each is. `beyond` is the page past the room's right edge, where the next one
// shows a little, so columns are narrower where that's too little to see one by.
export function columnsIn(room, beyond, many, across = Infinity) {
  const share = (whole, less = 0) => Math.floor((room - less + GAP) / whole) - GAP;
  if (many <= 1 || (many <= across && share(many) >= LEAST)) {
    // Even one alone needs its share of a wide page: opening a card holds that width as the other columns arrive.
    const most = Math.max(MOST, share(across));
    return { fits: true, whole: many, each: Math.max(1, Math.min(most, share(Math.max(1, many)))) };
  }
  const peek = share(across, GAP + FINISHED - beyond) >= LEAST ? FINISHED : PEEK,
    less = Math.max(0, GAP + peek - beyond),
    whole = Math.min(across, Math.max(1, Math.floor((room - less + GAP) / (LEAST + GAP))));
  return { fits: false, whole, each: Math.max(1, share(whole, less)) };
}

const places = () => {
  try {
    return JSON.parse(localStorage.getItem(PLACE)) ?? {};
  } catch {
    return {}; // Not as this version keeps it.
  }
};

export class BoardStrip extends TabStrip {
  constructor() {
    super(null);
    this.of = null;
    this.pitch = 0; // From one column to the next.
    this.ids = [];
    this.first = null; // The id of the column at the left, by which its place is kept when others come and go.
    /** @type {{ x: number, at: number, moved: boolean } | null} */
    this.drag = null;
    this.onCard = false;
    this.ends = "";
    /** @type {((cx: any) => void) | null} */
    this.moves = null; // Told as they go sideways, for what's drawn over them.
    /** @type {Map<string, { entity: any }> | null} */
    this.views = null; // The board's own, by which only what moves is drawn again.
  }
  // Said in each draw of the board: the columns of the board called `of`, `whole` of them showing in `room`. At its end the last one stops at the
  // room's right edge, and what's over shows of the one left of them. When some come or go, the one with what you have open,
  // `anchor`, stays where it is. `shows` is one that has to be in sight now. Neither is kept as where you left the board.
  stands(
    of,
    ids,
    { whole, pitch, room = whole * pitch - GAP, widths = ids.map(() => pitch - GAP), anchor = null, shows = null },
  ) {
    const { ids: was } = this,
      index = was.indexOf(anchor),
      isIn =
        of === this.of &&
        index >= 0 &&
        this.positions[index] < this.px + this.seen &&
        this.positions[index + 1] > this.px,
      stood = isIn ? this.positions[index] - this.px : 0;
    if (of !== this.of) {
      this.cancelPull();
      this.of = of;
      this.at = 0;
      this.first = places()[of] ?? null;
    }
    if (pitch !== this.pitch) this.policy = AT_ONCE;
    this.ids = ids;
    this.pitch = pitch;
    const positions = [0];
    for (const width of widths) positions.push(positions.at(-1) + width + GAP);
    const changed = positions.some((x, i) => x !== this.positions?.[i]);
    this.positions = positions;
    // Snap the last stop to the right edge without changing where any column is drawn.
    const stops = [...positions],
      end = stops.at(-1) - room - GAP;
    if (end > 0) stops[stops.findIndex((x) => x >= end)] = end;
    if (anchor === null) this.stays = 0;
    this.lay(
      ids.map((_, i) => stops[i + 1] - stops[i]),
      room + GAP,
    );
    if (!this.isStill) return;
    const at = ids.indexOf(this.first),
      stays = (changed || was.length !== ids.length) && isIn && ids.includes(anchor),
      // It can stand between two stops then, and does till you shut the card.
      isHeld = anchor !== null && !stays && ids[Math.round(this.at)] === this.first;
    // Past the end too, where that's what keeps it still.
    if (stays) this.stays = this.placeAt(Math.max(0, positions[ids.indexOf(anchor)] - stood));
    let to = stays ? this.within(this.stays) : at < 0 || isHeld ? this.at : this.within(at);
    const i = ids.indexOf(shows);
    if (i >= 0) to = this.reveals(i, to);
    if (stays || i >= 0) this.first = ids[Math.round(to)] ?? null;
    if (to === this.at) return;
    this.policy = AT_ONCE; // One came or went left of it, so what's in sight stays where it is.
    this.at = to;
  }
  // As you come back it stands where you left it yourself, and not where it went for what needed you.
  leave() {
    this.cancelPull();
    this.of = null;
    this.drag = null;
    this.onCard = false;
  }
  get isStill() {
    return !this.moving && !this.drag;
  }
  get atStart() {
    return this.at <= 0;
  }
  get atEnd() {
    return this.at >= this.end;
  }

  go(at, cx) {
    super.go(at, cx);
    this.first = this.ids[Math.round(this.at)] ?? null;
    localStorage.setItem(PLACE, JSON.stringify({ ...places(), [this.of]: this.first }));
  }
  // A press on an arrow goes on by all but one of the columns in sight, so one you know stays.
  step(way, cx) {
    this.go(this.at + way * Math.max(1, this.whole - 1), cx);
    this.said(cx);
  }
  // Goes as little as brings the column called `id` in sight.
  reveals(i, from) {
    const left = this.positions[i],
      right = this.positions[i + 1] - this.seen;
    if (this.pxAt(from) > left) return this.within(i);
    if (this.pxAt(from) < right) return this.within(this.starts.findIndex((x) => x >= right));
    return from;
  }
  bringsIn(id, cx) {
    const at = this.ids.indexOf(id);
    if (at < 0) return;
    const to = this.reveals(at, this.at);
    if (to === this.at) return;
    this.go(to, cx);
    this.said(cx);
  }
  // Draws only the columns' own view, and the arrows' as one of them starts or stops having somewhere to go.
  said(cx) {
    this.moves?.(cx);
    const ends = `${this.atStart} ${this.atEnd}`,
      draw = (id) => {
        const own = this.views?.get(id);
        if (own) cx.notify(own.entity);
        else cx.notify();
      };
    draw("board-strip");
    if (ends !== this.ends) draw("board-arrows");
    this.ends = ends;
  }
  // The page under it hears nothing of a sideways one, or Shift with the wheel would take that up and down as well.
  wheel(e, cx, zoom = 1) {
    if (this.fits || !super.wheel(e, cx, zoom)) return false;
    cx.stop_propagation();
    return true;
  }

  // The left button goes down on the board. A card says before this that it was on it, since cards are pressed and never dragged.
  down(e, cx) {
    const { onCard } = this;
    this.onCard = false;
    if (onCard || this.fits) return;
    this.moving?.cancel?.();
    this.moving = null;
    this.drag = { x: e.position.x, at: this.at, moved: false };
    cx.notify();
  }
  drags(e, cx, zoom = 1) {
    const { drag } = this;
    if (!drag) return;
    if (e.pressed_button !== "left") return this.up(cx); // It was let go outside the window.
    const by = (e.position.x - drag.x) / zoom;
    if (!drag.moved && Math.abs(by) < MOVES) return;
    drag.moved = true;
    const to = this.within(this.placeAt(this.pxAt(drag.at) - by));
    if (to === this.at) return;
    this.way = Math.sign(to - this.at);
    this.policy = AT_ONCE;
    this.at = to;
    this.said(cx);
  }
  up(cx) {
    const { drag } = this;
    if (!drag) return;
    this.drag = null;
    if (drag.moved) this.rest(cx);
    this.said(cx);
  }
}
