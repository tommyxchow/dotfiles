// Rows that are each a view of their own, for a long list whose rows light up and open cards (hover-card.js), so what the
// pointer does to one draws that row and not the whole list. Herdr cuts a draw off at about 50ms and lays a bar with an
// error over the view (motion.js), and on a busy computer the longer a draw is, the likelier that gets.

import { View, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, theme } from "herdr";
import { dress } from "./look.js";
import { Motion, NEXT } from "./motion.js";
import { Tips } from "./tip.js";

export class Row extends View {
  init({ own }) {
    this.own = own;
    this.motion = own.motion = new Motion();
    this.motion.own = own;
  } // Which is how a card knows its row's view.
  render(cx) {
    return this.motion.drawing(cx, () => this.draw(cx));
  }
  draw(cx) {
    const { draw, list } = this.own,
      { motion } = this;
    // Its tooltips are its own, but the cards that give way to them, the boxes around the row and which row shows one are the list's.
    const { cards, rooms, group } = (list.motion.tips ??= new Tips());
    motion.tips ??= Object.assign(new Tips(), { cards, rooms, group, own: this.own });
    motion.tipsWithin = list.motion.tipsWithin;
    motion.scrolling = list.motion.scrolling;
    motion.back = list.motion.back;
    return draw(dress(motion.on(theme(), cx)), cx);
  }
}

// Made in a view's `init`, it has what a press on one of its rows does run as if on the view itself, and draws it after: a row's
// own `cx` redraws that row alone, and Herdr has no way to name the view around it. A task the view started is still its own.
// A timer or a task started in that one isn't, so what a press puts off, like the end of a fold or a file it reads, comes
// back through here as well.
export function onView(cx) {
  const asked = [];
  let wake = null;
  const run = (press) => {
    asked.push(press);
    wake?.();
  };
  cx.spawn(async (cx) => {
    const as = (cx, drawn) => ({
      notify: (view) => (view ? cx.notify(view) : drawn()),
      sleep: (ms) => cx.sleep(ms),
      open_url: (url) => cx.open_url(url),
      write_to_clipboard: (text) => cx.write_to_clipboard(text),
      read_from_clipboard: () => cx.read_from_clipboard(),
      timer: { after: (ms, then) => cx.timer.after(ms, () => run(then)) },
      spawn: (task) => cx.spawn((cx) => task(as(cx, () => run(() => {})))),
    });
    const own = as(cx, () => {}); // It's drawn after each press anyway.
    for (;;) {
      if (!asked.length)
        await new Promise((resolve) => {
          wake = resolve;
        });
      for (const press of asked.splice(0)) {
        try {
          press(own);
        } catch (e) {
          console.log(`a press on a row failed: ${e?.message ?? e}`);
        }
      }
      cx.notify();
    }
  });
  return run;
}

// One view's rows. It draws itself in `drawing`, and each row through `row`.
export class RowViews {
  // `keeps` are ids whose views stay while the view shows something else, so coming back isn't drawn twice to make them again.
  // Herdr never says the pointer left one that went, so what was lit in it is put out, and it's drawn again as it comes back.
  constructor(keeps = []) {
    this.views = new Map();
    this.draws = new Map();
    this.keeps = new Set(keeps);
  } // By a row's id: { entity, draw, list }, and what the last whole draw drew.

  // `most` is how many rows with no view yet are drawn here, about as many as are in sight. A row past those that says how `tall` it
  // is leaves only its room until its view is there, a moment later, or a long list would draw each row twice as it first shows.
  // So does every such row from when `full()` says that this draw has taken long enough.
  drawing(cx, draw, { most = Infinity, full = () => false } = {}) {
    this.now = new Map();
    this.left = most;
    this.full = full;
    this.colors = JSON.stringify(theme()); // Part of every row's look.
    const el = draw();
    this.draws = this.now;
    // A view can't be made or told of a change in a draw. A cut-off one never gets here, and the rows stay as the last whole one had them.
    if (this.draws.size || this.views.size) cx.timer.after(0, (cx) => this.settle(cx));
    return el;
  }

  // The row `draw(t)` draws, where `t` is the row's own, for its highlights and tooltips. Until its view is made, a moment
  // after it first shows, it's drawn in the list. A check draws once and is gone before that.
  // `over` is what the list draws over the row, on its box, one thing or a list of them, for a mark that turns (docs/mods.md, "What a drawing costs").
  // `look` is everything the row's looks come from, as one string. While it's the same the row isn't drawn again with the list,
  // so a page that adds rows as it's scrolled draws only those. Without one, it's drawn each time the list is.
  row(t, id, draw, { look = null, over = null, tall = null } = {}) {
    if (checking()) return draw(t);
    if (this.now.has(id)) return draw(t); // A second one called the same: a view is one row's.
    this.now.set(id, { draw, list: t, look: look === null ? null : `${this.colors}\n${look}` });
    const own = this.views.get(id);
    if (!own && (--this.left < 0 || this.full()) && tall !== null) return div().h(tall).flex_none();
    return own
      ? v_flex().id(`view-${id}`).relative().flex_none().child(own.entity).children([over].flat().filter(Boolean))
      : draw(t);
  }

  // Any other part of the view as one of its own, in `box`, which says where it is: a scroll bar or a menu's button, beside a
  // mark that turns (docs/mods.md, "What a drawing costs"), or what follows the pointer. `look` is as a row's. In its own view
  // `draw(t, cx)` has the view's `cx` too.
  part(t, id, draw, box, { look = null } = {}) {
    if (checking()) return box.child(draw(t));
    this.now.set(id, { draw, list: t, look: look === null ? null : `${this.colors}\n${look}` });
    return box.child(this.views.get(id)?.entity ?? draw(t));
  }

  // For when the view shows something else in the rows' place. They're made again after it, since Herdr never says the pointer
  // left one, and it would come back lit.
  leave(cx) {
    this.draws = new Map();
    cx.timer.after(NEXT, (cx) => this.settle(cx));
  }

  // Puts out the kept ones, or `all`. For when another page shows, which draws none of these.
  putOut(all = false) {
    for (const id of all ? this.views.keys() : this.keeps) this.out(this.views.get(id));
  }
  // Puts out what's lit in one and takes down its tooltip. It's drawn again as it comes back.
  out(own) {
    if (!own?.motion) return;
    const { over, tips } = own.motion;
    if (!over.size && !tips?.over.size && !tips?.warm) return;
    own.motion.away();
    tips?.away();
    own.look = null;
  }

  settle(cx) {
    let made = false;
    for (const [id, now] of this.draws) {
      const own = this.views.get(id);
      if (own) {
        const same = now.look !== null && now.look === own.look;
        Object.assign(own, now);
        if (!same) cx.notify(own.entity);
        continue;
      }
      const next = { ...now };
      next.entity = cx.new(Row, { own: next });
      this.views.set(id, next);
      made = true;
    }
    for (const [id, own] of this.views) {
      if (this.draws.has(id)) continue;
      // Herdr never says the pointer left a row that went.
      if (this.keeps.has(id)) {
        this.out(own);
        continue;
      }
      own.gone = true;
      for (const cards of own.list.motion.tips?.cards ?? []) {
        const left = cards.dropped(own);
        if (left === null) made = true;
        else if (left && !left.gone) cx.notify(left.entity);
      }
      own.motion?.letGo();
      own.entity.release();
      this.views.delete(id);
    }
    if (made) cx.notify();
  }
}
