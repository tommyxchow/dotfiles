// The folded sidebar's agents: how many are in each state, and beside it, while the pointer is on them, the list the
// open sidebar has. What needs you isn't counted here, since the Inbox's red number over it is that count.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { besideCard, CardRows, CARD_AS } from "./parts.js";
import { splitPx } from "./sidebar.js";
import { HoverCards } from "./shared/hover-card.js";
import { figures, figuresPx } from "./shared/figures.js";
import { RAIL_W, ROW, TEXT, lookOf } from "./shared/look.js";
import { lights, pop } from "./shared/motion.js";
import { stateColor, stateMark } from "./shared/work-states.js";

// Worst first, as the list is. A finished turn and work that's live share the check they have there.
const COUNTED = [["wrong", "wrong"], ["working", "working"], ["waiting", "waiting"], ["done", "shipped"]];
// Sooner than a row's card: that one says more about what you can read already, and this is the only way to who's there.
const OPEN = 200;
// The parts of the window over and under what Inbox and Agents share are never less than this, less a margin.
const AROUND = 140;
export const cardRoom = () => Math.max(240, (splitPx() ?? 400) + AROUND);

export class Rail {
  constructor() { this.cards = new HoverCards(undefined, OPEN); this.rows = new CardRows(); }

  // From the part's timer.
  moved(cx) { if (this.cards.live("agents-counts") && this.rows.stale()) cx.notify(); }

  // `counts` are the agents by state, `face` is the first one's picture, `holding` whether HQ starts nothing new, and
  // `list` draws the card's rows. Null with no agents at all.
  render(t, counts, face, holding, list, unfold) {
    const good = (counts.done ?? 0) + (counts.shipped ?? 0), idle = counts.idle ?? 0, rows = COUNTED.map(([state, mark]) => [state, mark, state === "done" ? good : counts[state]]).filter(([, , count]) => count);
    if (!rows.length && !idle && !face) return null;
    // Every mark in one column and every number in the next, as wide as the widest.
    const wide = Math.ceil(Math.max(...rows.map(([, , count]) => figuresPx(count, TEXT)), 8));
    const row = (id, mark, count) => h_flex().id(`count-${id}`).h(ROW).w_full().gap(5).items_center().justify_center().child(h_flex().w(14).flex_none().justify_center().children(mark ? [mark] : [])).child(div().w(wide).flex_none().children(count ? [count] : []));
    const group = v_flex().id("agents-counts").w(RAIL_W).flex_none().rounded(lookOf(t).corner).cursor_pointer().map(lights(t, "agents-counts")).on_click(() => { this.cards.reset(); unfold(); })
      .children(rows.map(([state, mark, count]) => row(state, stateMark(t, mark), div().font_medium().text_color(state === "wrong" ? stateColor(t, "wrong") : t.foreground).child(figures(count, TEXT)))))
      // With nothing going on, how many rest, or the one there is, like HQ on its own, so there's still a way to it.
      .when(!rows.length, (el) => el.child(h_flex().id(idle ? "count-idle" : "agents-face").h(ROW).items_center().justify_center().text_color(t.dim).child(idle ? figures(idle, TEXT) : face)))
      .when(holding, (el) => el.child(row("holding", svg("mods/tc-side/circle-pause.svg").size(15).text_color(t.muted))));
    const high = (Math.max(rows.length, 1) + (holding ? 1 : 0)) * ROW;
    return this.cards.float("agents-counts", group, "top_left", this.cards.live("agents-counts") && ((over) => besideCard(t, pop(v_flex(), this.cards.up, { left: -6 }).id("agents-card").on_hover(over), high)
      // In one block: Herdr leaves the room over a list's first row out of how far it scrolls, which cut its last row.
      .child(this.rows.draw(t, "agents-card-list", cardRoom(), [v_flex().flex_none().children(list(CARD_AS))]))));
  }
}
