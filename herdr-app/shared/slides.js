// Rows that go to another place in a list slide there, like an agent that went from working to idle, and what's between makes room in the
// same move. Herdr says how tall a row is and not where it stands, so its place is what the ones over it add up to. The draw that has
// them in a new order puts each back where it was, and the next lets them all go to where they belong (`GLIDE`).
// What goes to another group is over all the others, a little lit, as if picked up and set down. What goes into a folded one is under them,
// so nothing is printed over anything. Herdr draws later ones over earlier ones, so the first is drawn by the last of the list and the
// second by its first.
// What stands under the whole list goes along, by the list's own height (`under`), or the rows would pass over it.
// Nothing moves under the pointer or while the list scrolls: the list says so with `quiet`.

import { div } from "gpui-kit";
import { settings } from "herdr";
import { GLIDE, HELD, NEXT, isStill, sprung, windowTall } from "./motion.js";
import { asksFor } from "./stalls.js";

// How long the spring takes to settle, with room for a draw that comes late.
const SETTLES_MS = 400;
const FADES = { duration: 160, easing: "ease-out" },
  SETS_DOWN = { duration: 160, delay: 120, easing: "ease-out" };

const faded = (ms) => 1 - (1 - Math.min(1, ms / FADES.duration)) ** 3; // How much of a fade is done, about as `ease-out` has it.

// How far something still is from where it goes, `ms` after a spring let it go from 1.
export function glideAt(ms) {
  const w = (2 * Math.PI) / GLIDE.response;
  return Math.exp(-w * ms) * (1 + w * ms);
}

export class Slides {
  constructor() {
    this.tall = new Map(); // Each one's height, as Herdr last said it.
    this.order = null; // What was drawn last, from the top, and in which heading each one out of sight is.
    this.inside = new Map();
    this.group = new Map();
    this.at = new Map(); // Where each belongs in that order, how tall each was then, and how much one got taller since.
    this.high = new Map();
    this.grew = new Map();
    this.from = new Map(); // What's on its way: how far from its place it starts, how much of it is seen there, and whether it's over the others.
    this.goes = new Map(); // What went into a folded group: the same two, counted from the heading it goes to.
    this.over = []; // Those over the others, as this draw has them so far.
    this.left = null; // When they were let go, or null while they stand where they were.
    this.under = null; // While rows move, what stands under the list: how far from its new place it starts, how far it was from the last one, and whether it was let go.
    this.own = new Map(); // A row's own height, without what's open under it, and until when it grows or shrinks to that.
    this.grows = new Map();
    this.shown = new Map(); // How tall its whole box is right now, and the part of that `holds` eases.
    this.more = null; // How much what's beside that part changed in this frame.
    this.turn = 0;
    this.trips = new Map(); // On which turn each one last moved, for a new id: Herdr puts one it knows a frame late, and all would flash by in the new order.
  }

  tops(order, heights = this.tall) {
    const tops = new Map();
    let y = 0;
    for (const id of order) {
      tops.set(id, y);
      y += heights.get(id) ?? 0;
    }
    return tops;
  }

  // Which heading each one stands under.
  groups(order, heads) {
    let head = null;
    return new Map(order.map((id) => [id, heads.has(id) ? (head = id) : head]));
  }
  get moves() {
    return this.from.size + this.goes.size > 0;
  }

  // Before each draw: `order` is what it has from the top, `heads` which of those are headings, and `inside` the heading each one is
  // folded into. With `quiet` they're there at once, as when nobody saw them go or a fold is moving them already.
  // `missed` is while nobody saw the list, when a row has its new line at once too. `fixed` is how tall the ones are that no draw has to say, by
  // where they stand now: where they stood goes by what they were.
  look(order, inside, heads, cx, quiet = false, missed = false, fixed = new Map()) {
    const fix = () => {
      for (const [id, px] of fixed) this.tall.set(id, px);
    };
    for (const [id, px] of fixed) if (!this.tall.has(id)) this.tall.set(id, px);
    this.missed = missed;
    const was = this.order,
      group = this.groups(order, heads),
      wasUnder = this.group;
    this.over = [];
    this.group = group;
    if (was && was.length === order.length && was.every((id, i) => id === order[i]) && !quiet) {
      fix();
      this.inside = inside;
      for (const [id, { to }] of this.goes) if (inside.get(id) !== to) this.goes.delete(id); // Closed on the way.
      return;
    }
    const wasIn = this.inside;
    this.order = order;
    this.inside = inside;
    for (const id of this.own.keys())
      if (!order.includes(id) && !inside.has(id))
        for (const kept of [this.own, this.grows, this.shown]) kept.delete(id);
    // Headings are all as tall, so a new one is known before it's drawn. With a row that isn't, the rest would start at the wrong place.
    const tall = this.tall.get([...heads].find((id) => this.tall.has(id)));
    if (tall !== undefined) for (const id of heads) if (!this.tall.has(id)) this.tall.set(id, tall);
    if (!was || quiet || !cx || isStill() || [...was, ...order].some((id) => !this.tall.has(id))) {
      fix();
      return this.rest();
    }
    const whole = (order) => order.reduce((sum, id) => sum + (this.tall.get(id) ?? 0), 0),
      wasWhole = whole(was),
      old = this.tops(was);
    fix();
    const gone = this.left === null ? 0 : Date.now() - this.left,
      still = glideAt(gone),
      tops = this.tops(order);
    // Turned around on the way, each goes on from where it is and as much of it as is seen.
    const stood = (id) => {
      const going = this.goes.get(id);
      if (going) return old.get(going.to) + going.px * still;
      return old.has(id) ? old.get(id) + (this.from.get(id)?.px ?? 0) * still : undefined;
    };
    const seen = (id) => {
      const going = this.goes.get(id);
      if (going) return going.seen * (1 - faded(gone));
      const { seen = 1 } = this.from.get(id) ?? {};
      return old.has(id) ? seen + (1 - seen) * faded(gone) : 0;
    };
    const from = new Map(),
      goes = new Map(),
      far = windowTall();
    const near = (px) => Math.max(-far, Math.min(far, px));
    const stands = (this.under?.px ?? 0) * still;
    for (const id of order) {
      const at = stood(id) ?? stood(wasIn.get(id)),
        px = at === undefined ? 0 : near(at - tops.get(id));
      if (Math.abs(px) >= 1 || seen(id) < 1) {
        const over = old.has(id) && (wasUnder.get(id) !== group.get(id) || Boolean(this.from.get(id)?.over));
        from.set(id, { px, seen: seen(id), over });
      }
    }
    for (const id of new Set([...was, ...this.goes.keys()])) {
      const to = inside.get(id);
      if (tops.has(id) || !tops.has(to) || seen(id) < 0.05) continue;
      goes.set(id, { to, px: near(stood(id) - tops.get(to)), seen: seen(id) });
    }
    this.at = tops;
    this.high = new Map(this.tall);
    this.grew.clear();
    this.from = from;
    this.goes = goes;
    this.under = { px: near(wasWhole + stands - whole(order)), stood: stands, off: false };
    this.left = null;
    const turn = ++this.turn;
    for (const id of from.keys()) this.trips.set(id, turn);
    for (const id of this.trips.keys()) if (!tops.has(id)) this.trips.delete(id);
    if (!from.size && !goes.size && Math.abs(this.under.px) < 1) {
      this.under = null;
      return;
    }
    cx.timer.after(NEXT, (cx) => {
      if (this.turn !== turn) return;
      this.left = Date.now();
      this.under.off = true;
      asksFor("rows that slide", cx);
    });
    cx.timer.after(NEXT + SETTLES_MS, (cx) => {
      if (this.turn !== turn) return;
      this.rest();
      asksFor("rows that slide", cx);
    });
  }
  // The list was out of sight, so whatever changed meanwhile isn't news.
  forget() {
    this.order = null;
    for (const kept of [this.own, this.grows, this.shown]) kept.clear();
    this.rest();
  }
  rest() {
    this.turn++;
    this.from = new Map();
    this.goes = new Map();
    this.left = this.under = null;
  }

  // The row itself, which can get a line more or less than it had. What's under it makes room for that as it does for one that comes.
  holds(id, what) {
    const px = this.missed ? undefined : this.own.get(id);
    return sprung(div().id(`holds-${id}`), px === undefined ? null : GLIDE, "height")
      .w_full()
      .flex_none()
      .when(px !== undefined, (el) => el.h(px))
      .when(Date.now() < (this.grows.get(id) ?? 0), (el) => el.overflow_hidden())
      .on_size_change(({ height }, cx) => this.beside(id, { its: height }, cx))
      .child(
        div()
          .id(`own-${id}`)
          .w_full()
          .flex()
          .flex_col()
          .flex_none()
          .on_size_change(({ height }, cx) => {
            const was = this.own.get(id),
              now = height / (settings()?.zoom ?? 1);
            this.own.set(id, now);
            if (this.missed || was === undefined || Math.abs(now - was) < 1) return;
            this.grows.set(id, Date.now() + SETTLES_MS);
            this.grow(id, now - was);
            asksFor("a row that says a line more or less", cx);
          })
          .children(what),
      );
  }

  // One got taller as the list slides: what's under it goes down by that much, and so does what's under them all.
  grow(id, px) {
    if (!this.under) return;
    this.under.px -= px;
    this.grew.set(id, (this.grew.get(id) ?? 0) + px);
  }
  stands(id) {
    let y = this.at.get(id);
    for (const over of this.order) {
      if (over === id) break;
      y += this.grew.get(over) ?? 0;
    }
    return y;
  }

  // What else is in a row's box, like its helpers, whose room nothing eases: `whole` is the box, and `its` the part `holds` is easing.
  beside(id, tall, cx) {
    const zoom = settings()?.zoom ?? 1,
      now = this.shown.get(id) ?? {},
      had = now.whole - now.its;
    for (const part in tall) now[part] = tall[part] / zoom;
    this.shown.set(id, now);
    const more = now.whole - now.its - had;
    if (!this.under || !(Math.abs(more) >= 1)) return;
    this.grow(id, more);
    // Herdr tells of the two one after the other, so as a line eases in they're apart until it has told of both.
    if (this.more === null)
      cx.timer.after(0, (cx) => {
        if (Math.abs(this.more) >= 1) asksFor("helpers that come or go as rows slide", cx);
        this.more = null;
      });
    this.more = (this.more ?? 0) + more;
  }

  // One of them, `what` it's made of, in a box that moves it. `page` is the page's own color, so words that pass each other can be read,
  // and `lit` what one over the others has besides. `drawn(id)` draws one that goes into a folded group.
  place(id, what, { page, lit, corner = 0 }, drawn) {
    const own = this.from.get(id),
      off = this.left !== null,
      { order } = this,
      trip = this.trips.get(id) ?? 0;
    const box = (name, px, seen, moves) =>
      sprung(div().id(name).top(px), moves ? GLIDE : null, "top")
        .w_full()
        .flex()
        .flex_col()
        .opacity(seen)
        .transition("opacity", moves ? FADES : HELD);
    const measured = (el, id) =>
        el.on_size_change(({ height }, cx) => {
          this.tall.set(id, height / (settings()?.zoom ?? 1));
          if (this.own.has(id)) this.beside(id, { whole: height }, cx);
        }),
      light = (id) =>
        div()
          .id(`lit-${id}-${this.turn}`)
          .absolute()
          .inset_0()
          .rounded(corner)
          .bg(lit)
          .opacity(off ? 0 : 1)
          .transition("opacity", off ? SETS_DOWN : HELD);
    // Drawn by `id`, whose own box may be on its way too.
    const carried = (one, to, { px, seen }, end, what) => {
      const rests = to - this.stands(id);
      return box(`goes-${this.turn}-${one}`, off ? rests : rests + px - (own?.px ?? 0), off ? end : seen, off)
        .absolute()
        .left(0)
        .bg(page)
        .children(what);
    };
    const last = order.at(-1);
    if (own?.over && id !== last) {
      this.over.push([id, what]);
      return sprung(div().id(`place-${id}-${trip}`), GLIDE, "height")
        .flex_none()
        .w_full()
        .h(this.high.get(id) + (this.grew.get(id) ?? 0));
    }
    const under = id === order[0] ? [...this.goes] : [],
      over = id === last ? this.over : [];
    return measured(
      box(`place-${id}-${trip}`, own && !off ? own.px : 0, own && !off ? own.seen : 1, Boolean(own) && off),
      id,
    )
      .relative()
      .flex_none()
      .when(this.moves, (el) => el.bg(page))
      .when(Boolean(own?.over), (el) => el.child(light(id)))
      .children(what)
      .children(under.map(([one, trip]) => carried(one, this.stands(trip.to), trip, 0, drawn(one))))
      .children(
        over.map(([one, what]) =>
          measured(carried(one, this.stands(one), this.from.get(one), 1, [light(one), ...what]), one),
        ),
      );
  }
}
