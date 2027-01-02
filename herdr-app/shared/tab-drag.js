// Dragging a tab to another place in its row, for the window's tabs and the open docs alike: it lifts and follows the pointer, and the
// others step aside to show where it lands. Tabs that change places any other way slide there too. Each row draws its own tabs, and
// asks here where each one is.

import { div } from "gpui-kit";
import { settings } from "herdr";
import { NEXT, isStill, sprung } from "./motion.js";

// Where each tab is in the strip, and where one being dragged would land. All of it is counted in script px from the
// strip's start, scrolled or not, and `widths` is how wide each tab was last drawn, by its id.

const width = (widths, id) => widths.get(id) ?? 0;

// How far in each tab starts.
export function starts(ids, widths) {
  const at = new Map();
  let x = 0;
  for (const id of ids) {
    at.set(id, x);
    x += width(widths, id);
  }
  return at;
}
export const total = (ids, widths) => ids.reduce((sum, id) => sum + width(widths, id), 0);

// The place `id` takes, from 0, dragged so far that it starts at `left`. It takes another's place once it covers half
// of it, so a wide tab doesn't have to be pulled all the way past a narrow one, or back.
export function landing(ids, widths, id, left) {
  const others = ids.filter((other) => other !== id),
    at = starts(others, widths);
  return others.filter((other) => at.get(other) + width(widths, other) / 2 < left).length;
}

// The order with `id` at `place`.
export function reordered(ids, id, place) {
  const rest = ids.filter((other) => other !== id);
  return [...rest.slice(0, place), id, ...rest.slice(place)];
}

// How far each tab steps aside to show `id` at `place`, `id` itself included, whose own is to the gap it would fill.
export function aside(ids, widths, id, place) {
  const now = starts(ids, widths),
    then = starts(reordered(ids, id, place), widths);
  return new Map(ids.map((other) => [other, then.get(other) - now.get(other)]));
}

// How far a press moves before it's a drag, so a click with a shaky hand still opens the tab, and how far over or under the
// row the pointer has to be to call one off.
const DRAG_FROM = 4,
  CALL_OFF = 60;
// How far under the row a tab comes off it, for a row that hands it on, and how near it has to be again to go back in. The two differ, so a
// hand that wavers there doesn't have it flicker.
const COMES_OFF = 24,
  BACK_IN = 8;
// How long it's held at an end between one hidden tab and the next, so each can be seen as it comes.
const PULL_MS = 260;
// How long a drop is shown before whoever keeps the order has it, and then taken back.
const SENT_MS = 1500;
// Tabs making room and closing a gap, at the pace of everything else of ours. What was just drawn somewhere else is
// put there `AT_ONCE`, since Herdr moves only what had a policy before it changed.
/** @type {Transition} */
export const SLIDE = { duration: 160, easing: "ease-out" },
  AT_ONCE = { duration: 1 };
// A pinned tab that opens to its name or closes to its tile: a spring that goes nowhere past its end. It starts from standing still, where
// an ease-out over up to 370px was 100 of them on in its first picture, and turns around in the middle with the speed it had.
export const OPENS = { response: 220, damping: 1, epsilon: 0.1 };
// One that goes over to the pinned tabs or back shows up in its new place, since on its way there it would lie over the others' names.
/** @type {Transition} */
const SHOWS = { duration: 140, easing: "ease-out" },
  NEAR = 16; // One that goes no further than this passes none, and slides like the rest.
// How long the spring takes to be home, and how much of its way is left after `ms`, by which a move in the middle of another goes on from there.
export const OPEN_MS = 320;
const left = (ms, { response }) => {
  const way = (2 * Math.PI * ms) / response;
  return (1 + way) * Math.exp(-way);
};
// What closes goes quicker than what opens, and the × of the next is under the pointer before a second press can be.
const CLOSES = { ...OPENS, response: 150 };
// More tabs than this that come or go at once are another row, and all are at their place at once.
const FEW = 2;

// `strip` is the row's TabStrip and `tall` how tall the row is. `moves(id, place, order)` keeps a drop, `shuffled(ids)` hears that tabs are
// about to be drawn in other places, `lifts(cx)` that one was picked up, and `span(id)` gives the first and the last place one may go.
// `apart` is the id of a space between two groups of them, which has its place among the ids and is no tab, and
// `all()` gives every tab's id where the row can draw fewer.
// Far under the row a drag is called off, and with `over` far over it too, which a row at the top of the window has no need of.
// `off` is for a row whose tabs can go somewhere else: `takes(press, e, cx)` is given one that's pulled down off it, or says no, with
// `press.far` once it's as far down as where a drag is called off, and it's told
// with `back()` or `drop(cx)` once that one is over the row again or let go.
export class TabDrag {
  constructor(
    strip,
    {
      tall,
      moves,
      shuffled = (_ids) => {},
      lifts = (_cx) => {},
      span = null,
      apart = null,
      all = null,
      over = false,
      off = null,
    },
  ) {
    this.strip = strip;
    this.tall = tall;
    this.moves = moves;
    this.shuffled = shuffled;
    this.lifts = lifts;
    this.span = span;
    this.apart = apart;
    this.all = all;
    this.over = over;
    this.off = off;
    strip.busy = () => Boolean(this.press);
    this.press = null; // The tab held down: { id, x, scroll }, and once it's dragged { by, left, place, off, pull } too.
    this.rest = null; // One just let go, on its way into its slot: { id, left }, and `home` once it's told to go there.
    this.sent = null; // The order a drop asked for, until it's kept.
    this.landed = null; // The tab just dropped, which isn't a click on it.
    this.pulling = null;
    // The tabs' ids as last drawn, where each one was, and how far each still has to come to its new place.
    this.ids = [];
    this.lead = 0; // How many of them stand still before the strip, like the pinned docs,
    this.fixed = 0; // and how much room those take,
    this.pinned = new Set(); // by their ids.
    this.widths = new Map();
    this.order = "";
    this.drawnAt = new Map();
    this.slides = null;
    this.ended = undefined; // How wide the row was drawn last where it goes sideways.
    this.fitted = false; // Whether all of them fit as last drawn.
    this.turn = 0;
    this.steps = null;
    this.up = null; // The one off the row: { id, left, policy }.
  }
  // Whether one is being dragged, and whether one is off the row, on its way back too.
  get isOn() {
    return this.press?.place !== undefined;
  }
  get isUp() {
    return this.isOn || Boolean(this.rest);
  }
  // Whether letting go of the tab `id` now is a click on it.
  isClick(id) {
    return this.press?.id === id && !this.isOn;
  }

  pressed(e, id) {
    const zoom = settings().zoom ?? 1,
      { x = 0, y = 0 } = e.bounds ?? {};
    this.press = {
      id,
      x: e.position.x / zoom,
      scroll: this.startOf(id),
      grab: { x: (e.position.x - x) / zoom, y: (e.position.y - y) / zoom },
    };
  }

  // Every move in the window, since a drag goes on past the row's edge.
  moved(e, cx) {
    this.strip.moved(cx);
    const press = this.press;
    if (!press) return;
    if (e.pressed_button !== "left") {
      this.press = null;
      if (press.gone) this.off.drop(cx);
      cx.notify();
      return;
    } // Let go where nothing said so.
    const zoom = settings().zoom ?? 1,
      by = e.position.x / zoom - press.x,
      y = e.local_position.y / zoom;
    if (this.ids.length < 2) return;
    if (press.gone) {
      if (y > this.tall + BACK_IN) return; // The row holds still meanwhile.
      press.gone = false;
      this.off.back();
    } else if (y > this.tall + COMES_OFF && this.off?.takes({ ...press, far: y > this.tall + CALL_OFF }, e, cx)) {
      press.gone = true;
      this.follow(by, false, cx); // It's still in the row until whoever has it now shows it (`emptied`).
      return;
    }
    if (!this.isOn && Math.abs(by) < DRAG_FROM) return;
    if (!this.isOn) {
      const [first, last] = this.span?.(press.id) ?? [];
      if (this.span && first === last) return; // The only one of its group stays put, since it would come off the row and go nowhere.
      this.lifts(cx);
    }
    this.follow(by, y > this.tall + CALL_OFF || (this.over && y < -CALL_OFF), cx);
  }

  // The one that came off the row shows somewhere else now, and its place here is where it was. With `over` it's been put back, and isn't
  // held any more.
  emptied(cx, over = false) {
    if (!this.press?.gone) return;
    if (over) this.press = null;
    else this.follow(this.press.by, true, cx);
    cx.notify();
  }

  // Where what shows of the tabs around `id` starts, and the stretch of `all` px that does.
  isFixed(id) {
    return this.ids.slice(0, this.lead).includes(id);
  }
  startOf(id) {
    return this.isFixed(id) ? 0 : this.fixed + this.strip.px;
  }
  view(all, id = null) {
    const start = this.startOf(id);
    return { start, end: this.isFixed(id) ? this.fixed : Math.min(all, start + this.strip.shown) };
  }

  // Puts the dragged tab `by` from where it was pressed, inside what shows of the strip, and works out where it lands.
  follow(by, off, cx) {
    const { press, ids } = this,
      wide = this.widths.get(press.id) ?? 0,
      own = ids.indexOf(press.id);
    if (own < 0) return;
    const at = starts(ids, this.widths),
      from = at.get(press.id),
      all = total(ids, this.widths),
      { start, end } = this.view(all, press.id),
      [first, last] = this.span?.(press.id) ?? [0, ids.length - 1],
      floor = at.get(ids[first]),
      ceiling = at.get(ids[last]) + this.widths.get(ids[last]) - wide;
    const more = { left: start > floor + 1, right: end < ceiling + wide - 1 },
      want = from + by + start - press.scroll;
    // Never moved off where it was picked up.
    let least = Math.max(start, floor),
      most = Math.max(least, Math.min(end - wide, ceiling));
    if (start === press.scroll) {
      least = Math.min(least, from);
      most = Math.max(most, from);
    }
    // Called off, it goes back to its slot at once, which says that letting go there moves nothing.
    const left = off ? from : Math.max(least, Math.min(most, want)),
      place = off ? own : Math.max(first, Math.min(last, landing(ids, this.widths, press.id, left)));
    const pull = off ? 0 : want < least && more.left ? -1 : want > most && more.right ? 1 : 0,
      same = left === press.left && place === press.place && off === press.off;
    Object.assign(press, { by, left, place, off, pull });
    if (pull) this.pull(cx);
    if (!same) cx.notify();
  }

  // Held against an end of a strip that goes on there, it brings the next tab into view, and the one after, until it's
  // let go or drawn back.
  pull(cx) {
    if (this.pulling) return;
    this.pulling = cx.timer.after(PULL_MS, (cx) => {
      const pull = this.press?.pull,
        was = this.strip.at;
      if (pull) this.strip.go(was + pull, cx);
      if (this.strip.at === was) {
        this.pulling = null;
        return;
      }
      cx.notify();
      // The strip has moved under it by then.
      cx.timer.after(NEXT, (cx) => {
        this.pulling = null;
        if (this.isOn) this.follow(this.press.by, this.press.off, cx);
      });
    });
  }

  // Let go, wherever that is. It comes to rest from there, still lifted over the tabs it passes, which are already
  // where they'll be.
  dropped(cx) {
    if (this.isOn) this.follow(this.press.by, this.press.off, cx); // A tab can have opened or closed since it last moved.
    const press = this.press;
    // A click is the tab's to answer, and Herdr tells the row first.
    if (press && press.place === undefined) {
      cx.timer.after(1, () => {
        if (this.press === press) this.press = null;
      });
      return;
    }
    this.press = null;
    if (!press) return;
    if (press.gone) {
      this.off.drop(cx);
      cx.notify();
      return;
    }
    this.landed = press.id;
    cx.timer.after(1, () => {
      this.landed = null;
    });
    const still = isStill(),
      rest = (this.rest = { id: press.id, left: press.left, home: still });
    if (!still)
      cx.timer.after(NEXT, (cx) => {
        rest.home = true;
        cx.notify();
      });
    cx.timer.after(2 * NEXT + SLIDE.duration, (cx) => {
      if (this.rest !== rest) return;
      this.rest = null;
      // The one that moved stays in view, rather than the open one.
      this.strip.kept = false;
      if (!this.isOn && !this.isFixed(rest.id)) this.strip.show(this.ids.indexOf(rest.id) - this.lead, cx);
      cx.notify();
    });
    const { ids } = this;
    if (ids.indexOf(press.id) !== press.place) {
      const next = reordered(ids, press.id, press.place).filter((id) => id !== this.apart),
        inTurn = next.values(),
        sent = (this.sent = (this.all?.() ?? next).map((id) => (next.includes(id) ? inTurn.next().value : id)));
      this.moves(press.id, press.place, sent);
      // Drawn moved at once, since what keeps the order takes a moment to say so.
      cx.timer.after(SENT_MS, (cx) => {
        if (this.sent === sent) {
          this.sent = null;
          cx.notify();
        }
      });
    }
    cx.notify();
  }

  // The tabs as a drop just left them, until they're kept so, or there are others.
  inOrder(tabs, idOf = (tab) => tab.id) {
    const { sent } = this;
    if (!sent) return tabs;
    if (
      tabs.length !== sent.length ||
      !tabs.every((tab) => sent.includes(idOf(tab))) ||
      tabs.every((tab, i) => idOf(tab) === sent[i])
    ) {
      this.sent = null;
      return tabs;
    }
    return sent.map((id) => tabs.find((tab) => idOf(tab) === id));
  }

  // The row as it's about to be drawn: its tabs in order, and how far each is from the next, by its id. The first `lead` of them aren't in the
  // strip, and stand still as it goes sideways.
  lay(ids, takes, cx, lead = 0) {
    // It closed, or another row came up, mid-drag.
    if (this.press && !ids.includes(this.press.id)) this.press = null;
    if (this.rest && !ids.includes(this.rest.id)) this.rest = null;
    // As one comes or goes the others take its room, or give it some, in one move: places and widths go by one spring, so at every moment they lie
    // side by side. In a row that begins or ends to go sideways they're at their new place at once, as in another row.
    const isMove = ids.length === this.ids.length && ids.every((id) => this.widths.has(id)),
      came = ids.filter((id) => !this.widths.has(id)).length,
      went = this.ids.length + came - ids.length,
      { fits } = this.strip;
    if (this.order !== ids.join("|")) this.now();
    if (
      came + went > FEW ||
      came === ids.length ||
      (!isMove &&
        fits !== this.fitted &&
        ids.some((id) => this.widths.has(id) && this.widths.get(id) !== takes.get(id)))
    )
      this.drawnAt.clear();
    this.fitted = fits;
    // One that was pinned or let go of. Where the row goes sideways its start would cut off the others on a slide, so there they're home at once.
    const pinned = new Set(ids.slice(0, lead)),
      crossed = ids.filter((id) => id !== this.apart && this.widths.has(id) && pinned.has(id) !== this.pinned.has(id));
    this.pinned = pinned;
    if (crossed.length && (crossed.length > 1 || !this.strip.fits)) this.drawnAt.clear();
    const had = this.was ?? this.widths;
    this.was = null;
    this.ids = ids;
    this.widths = takes;
    this.lead = lead;
    this.fixed = total(ids.slice(0, lead), takes);
    this.settle(ids, cx, had, crossed.length === 1 ? crossed[0] : null);
    const drag = this.isOn ? this.press : null,
      { rest } = this,
      at = starts(ids, this.widths);
    this.steps = drag && aside(ids, this.widths, drag.id, drag.place);
    this.drawnAt = new Map(ids.map((id) => [id, at.get(id) + (this.steps?.get(id) ?? 0)]));
    this.up = drag
      ? { id: drag.id, left: drag.left, policy: drag.off ? SLIDE : AT_ONCE }
      : rest
        ? { id: rest.id, left: rest.home ? at.get(rest.id) : rest.left, policy: SLIDE }
        : null;
  }
  // Finds the tabs that were drawn somewhere else a moment ago, which start from there and slide to their place. None
  // does on a first draw, in another row, or where the computer asks for less motion.
  settle(ids, cx, had = new Map(), crossed = null) {
    const order = ids.join("|");
    if (order === this.order) return;
    this.order = order;
    // Each is named anew, or Herdr would take the step from the old place to the new one for a move of its own.
    this.turn++;
    this.shuffled(ids);
    const at = starts(ids, this.widths),
      isHome = !this.drawnAt.size;
    if (crossed && Math.abs((this.drawnAt.get(crossed) ?? Infinity) - at.get(crossed)) <= NEAR) crossed = null;
    // How wide each is at first: as it was, and one that comes opens out of nothing, unseen until the others make room.
    const from = new Map(
        ids.map((id) => {
          const px = this.widths.get(id);
          return [
            id,
            isHome || id === crossed || id === this.apart ? px : (had.get(id) ?? Math.min(px, this.strip.gap)),
          ];
        }),
      ),
      first = starts(ids, from);
    const by = new Map(
        ids
          .map((id) => [id, (this.drawnAt.get(id) ?? first.get(id)) - first.get(id)])
          .filter(([id, px]) => id !== crossed && Math.abs(px) > 1),
      ),
      resized = ids.some((id) => Math.abs(from.get(id) - this.widths.get(id)) > 1),
      after = isHome || !this.strip.fits ? 0 : total(had.size ? [...had.keys()] : ids, had) - total(ids, from);
    const spring = ids.length < had.size ? CLOSES : OPENS;
    const slides = (this.slides =
      (by.size || crossed || resized || after > 1) && !isStill() // `after` alone as the last one closes.
        ? {
            by,
            from,
            after,
            crossed,
            came: new Set(isHome ? [] : ids.filter((id) => !had.has(id))),
            spring,
            home: false,
            at: Date.now(),
          }
        : null);
    if (slides) cx.timer.after(NEXT, (cx) => this.goHome(slides, cx));
  }
  goHome(slides, cx) {
    if (!slides || slides.home) return;
    slides.home = true;
    slides.at = Date.now();
    cx.notify();
    cx.timer.after(OPEN_MS, (cx) => cx.notify()); // What's out of sight by then goes.
  }
  // Where each is at this moment, for a move that begins in the middle of another.
  now() {
    if (!this.isMoving || this.isOn) return;
    const { by, from, home, at, spring } = this.slides,
      some = home ? left(Date.now() - at, spring) : 1,
      widths = new Map([...this.widths].map(([id, px]) => [id, px + ((from.get(id) ?? px) - px) * some])),
      places = starts(this.ids, widths);
    this.drawnAt = new Map(this.ids.map((id) => [id, places.get(id) + (by.get(id) ?? 0) * some]));
    this.was = widths;
  }
  // Said now and then: a timer begun as another panel wakes this one ends with that one, and the tabs would stay where they start from.
  look(late, cx) {
    if (this.slides && Date.now() - this.slides.at > late) this.goHome(this.slides, cx);
  }

  // The box a tab is in, where it is for now.
  slot(id) {
    const coming = this.slides && !this.slides.home;
    return div()
      .id(`tab-slot-${this.turn}-${id}`)
      .relative()
      .flex_none()
      .left(this.steps?.get(id) ?? (coming ? this.slides.by.get(id) : null) ?? 0)
      .map((el) =>
        this.slides && !this.steps
          ? sprung(el, coming ? null : this.slides.spring, "left")
          : isStill()
            ? el
            : el.transition("left", SLIDE),
      )
      .when(Boolean(this.slides) && (this.slides.crossed === id || this.slides.came.has(id)), (el) =>
        el.opacity(coming ? 0 : 1).transition("opacity", coming ? AT_ONCE : SHOWS),
      );
  }
  // Whether some may still be on their way, for a row that cuts off what's past its ends.
  get isMoving() {
    return Boolean(this.slides) && Date.now() - this.slides.at < OPEN_MS;
  }
  // How wide what shows of a row that goes sideways is, `px` once the tabs are on their way, so its end goes with them.
  ends(px) {
    if (!this.slides || this.slides.home || this.ended === undefined) this.ended = px;
    return this.ended;
  }
  // What stands after the last tab goes along with it.
  follows(el) {
    const coming = this.slides && !this.slides.home;
    return sprung(
      el.relative().left(coming ? this.slides.after : 0),
      coming ? null : (this.slides?.spring ?? OPENS),
      "left",
    );
  }
  // Whether the tab `id` is on its way to another width as tabs come and go, and then its words are cut off at its edge.
  resizes(id) {
    return this.isMoving && Math.abs((this.slides.from.get(id) ?? 0) - (this.widths.get(id) ?? 0)) > 1;
  }
  // How wide the tab `id` is drawn in there, `px` once it's home: one that takes another width as it moves starts at the one it had.
  sized(el, id, px, gap = 0) {
    const coming = this.slides && !this.slides.home,
      from = coming ? this.slides.from.get(id) : undefined;
    return sprung(
      el.w(from ? Math.max(0, from - gap) : px),
      coming ? null : this.isMoving ? this.slides.spring : OPENS,
      "width",
    );
  }
  // The box of the one off the row (`up`). It goes last in the strip, so it's over the ones it passes.
  lifted() {
    return div()
      .id("tab-lifted")
      .absolute()
      .left(this.up.left - (this.isFixed(this.up.id) ? 0 : this.fixed))
      .when(!isStill(), (el) => el.transition("left", this.up.policy));
  }
}
