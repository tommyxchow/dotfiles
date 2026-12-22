// Rows that are each a view of their own, for a long list whose rows light up and open cards (hover-card.js), so what the
// pointer does to one draws that row and not the whole list. Herdr cuts a draw off at about 50ms and lays a bar with an
// error over the view (motion.js), and on a busy computer the longer a draw is, the likelier that gets.

import { View } from "gpui-kit";
import { v_flex } from "gpui-base";
import { checking, theme } from "herdr";
import { dress } from "./look.js";
import { Motion } from "./motion.js";
import { Tips } from "./tip.js";

class Row extends View {
  init({ own }) { this.own = own; this.motion = new Motion(); this.motion.own = own; } // Which is how a card knows its row's view.
  render(cx) { return this.motion.drawing(cx, () => this.draw(cx)); }
  draw(cx) {
    const { draw, list } = this.own, { motion } = this;
    // Its tooltips are its own, but the cards that give way to them are the list's.
    motion.tips ??= Object.assign(new Tips(), { cards: (list.motion.tips ??= new Tips()).cards });
    motion.tipsWithin = list.motion.tipsWithin;
    return draw(dress(motion.on(theme(), cx)));
  }
}

// One view's rows. It draws itself in `drawing`, and each row through `row`.
export class RowViews {
  constructor() { this.views = new Map(); this.draws = new Map(); } // By a row's id: { entity, draw, list }, and what the last whole draw drew.

  drawing(cx, draw) {
    this.now = new Map();
    const el = draw();
    this.draws = this.now;
    // A view can't be made or told of a change in a draw. A cut-off one never gets here, and the rows stay as the last whole one had them.
    if (this.draws.size || this.views.size) cx.timer.after(0, (cx) => this.settle(cx));
    return el;
  }

  // The row `draw(t)` draws, where `t` is the row's own, for its highlights and tooltips. Until its view is made, a moment
  // after it first shows, it's drawn in the list. A check draws once and is gone before that.
  row(t, id, draw) {
    if (checking()) return draw(t);
    this.now.set(id, { draw, list: t });
    const own = this.views.get(id);
    return own ? v_flex().id(`view-${id}`).flex_none().child(own.entity) : draw(t);
  }

  settle(cx) {
    let made = false;
    for (const [id, now] of this.draws) {
      const own = this.views.get(id);
      if (own) { Object.assign(own, now); cx.notify(own.entity); continue; }
      const next = { ...now };
      next.entity = cx.new(Row, { own: next }); this.views.set(id, next); made = true;
    }
    for (const [id, own] of this.views) {
      if (this.draws.has(id)) continue;
      // Herdr never says the pointer left a row that went.
      for (const cards of own.list.motion.tips?.cards ?? []) cards.dropped(own);
      own.entity.release(); this.views.delete(id);
    }
    if (made) cx.notify();
  }
}
