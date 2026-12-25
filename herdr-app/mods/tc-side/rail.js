// The folded sidebar's agents: how many are in each state, and beside it, while the pointer is on them, the list the
// open sidebar has. Under them, how many sessions run in the cloud and how many pull requests wait for your review. What needs you
// isn't counted here, since the Inbox's red number over it is that count, but for a session in the cloud, which the Inbox never has.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { besideCard, CardRows, CARD_AS, CARD_PAD } from "./parts.js";
import { grownRoom } from "./sidebar.js";
import { HoverCards } from "./shared/hover-card.js";
import { figures, figuresPx } from "./shared/figures.js";
import { BETWEEN, CELL, stacked } from "./shared/folded.js";
import { ICON, RAIL_W, TEXT, lookOf } from "./shared/look.js";
import { lights, pop } from "./shared/motion.js";
import { REVIEW_ICON } from "./shared/review-card.js";
import { CLOUD_ICON } from "./cloud.js";
import { stateColor, stateMark } from "./shared/work-states.js";

// Worst first, as the list is, each with the mark it has there.
const COUNTED = ["wrong", "working", "waiting", "done", "shipped"];
// Sooner than a row's card: that one says more about what you can read already, and this is the only way to who's there.
const OPEN = 200;
// The least a row can be, its mark with a hair around it.
const LINE = ICON + 1;

export class Rail {
  constructor(split) {
    this.split = split;
    this.cards = new HoverCards(undefined, OPEN);
    this.rows = new CardRows();
  }

  // `counts` are the agents by state, `face` is the first one's picture, `holding` whether HQ starts nothing new, and
  // `list` draws the card's rows, and `reviews` is how many wait. Null with nothing at all.
  // `cloud` is how many sessions run in the cloud, and how many of them need you: while any does, it's red and counts only those.
  // `roomFor` takes how tall they'd be together and says how tall they may be, or null where that isn't known.
  render(t, counts, face, holding, reviews, list, unfold, roomFor = (_tall) => null, cloud = { all: 0, needs: 0 }) {
    const idle = counts.idle ?? 0,
      rows = COUNTED.map((state) => [state, counts[state]]).filter(([, count]) => count);
    const clouds = cloud.needs || cloud.all;
    const agents = Boolean(rows.length || idle || face);
    const many = Math.max(rows.length, agents ? 1 : 0) + (holding ? 1 : 0) + (clouds ? 1 : 0) + (reviews ? 1 : 0);
    this.tall = many && stacked(many);
    const room = roomFor(this.tall);
    if (!many) return null;
    const cell = room === null ? CELL : Math.max(LINE, Math.min(CELL, Math.floor((room + BETWEEN) / many) - BETWEEN));
    // Every mark in one column and every number in the next, as wide as the widest.
    const wide = Math.ceil(
      Math.max(
        ...[...rows.map(([, count]) => count), ...[clouds, reviews].filter(Boolean)].map((count) =>
          figuresPx(count, TEXT),
        ),
        8,
      ),
    );
    const row = (id, mark, count) =>
      h_flex()
        .id(`count-${id}`)
        .h(cell)
        .w_full()
        .gap(5)
        .items_center()
        .justify_center()
        .child(
          h_flex()
            .w(14)
            .flex_none()
            .justify_center()
            .children(mark ? [mark] : []),
        )
        .child(
          div()
            .w(wide)
            .flex_none()
            .children(count ? [count] : []),
        );
    // Lit by its card, which sees the pointer leave where Herdr doesn't say so (`offRow` in hover-card.js).
    const group = v_flex()
      .id("agents-counts")
      .w(RAIL_W)
      .flex_none()
      .gap(BETWEEN)
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, "agents-counts", { on: this.cards.live("agents-counts") }))
      .on_click(() => {
        this.cards.reset();
        unfold();
      })
      .children(
        rows.map(([state, count]) =>
          row(
            state,
            stateMark(t, state),
            div()
              .font_medium()
              .text_color(state === "wrong" ? stateColor(t, "wrong") : t.foreground)
              .child(figures(count, TEXT)),
          ),
        ),
      )
      // With nothing going on, how many rest, or the one there is, like HQ on its own, so there's still a way to it.
      .when(!rows.length && agents, (el) =>
        el.child(
          h_flex()
            .id(idle ? "count-idle" : "agents-face")
            .h(cell)
            .items_center()
            .justify_center()
            .text_color(t.dim)
            .child(idle ? figures(idle, TEXT) : face),
        ),
      )
      .when(holding, (el) =>
        el.child(row("holding", svg("mods/tc-side/circle-pause.svg").size(ICON).text_color(t.muted))),
      )
      .when(clouds > 0, (el) =>
        el.child(
          row(
            "cloud",
            svg(CLOUD_ICON)
              .size(ICON)
              .flex_none()
              .text_color(cloud.needs ? t.needs : t.muted),
            div()
              .font_medium()
              .text_color(cloud.needs ? t.needs_words : t.foreground)
              .child(figures(clouds, TEXT)),
          ),
        ),
      )
      .when(reviews > 0, (el) =>
        el.child(
          row(
            "reviews",
            svg(REVIEW_ICON).size(ICON).flex_none().text_color(t.muted),
            div().font_medium().text_color(t.foreground).child(figures(reviews, TEXT)),
          ),
        ),
      );
    const high = many * cell + (many - 1) * BETWEEN;
    return this.cards.float(
      "agents-counts",
      group,
      "top_left",
      this.cards.live("agents-counts") &&
        ((over) =>
          besideCard(
            t,
            pop(v_flex(), this.cards.up, { left: -6 })
              .id("agents-card")
              .on_mouse_move(() => this.split.still.moves("agents"))
              .on_hover((on, cx) => {
                over(on, cx);
                if (on) this.split.still.moves("agents");
                else this.split.still.leaves("agents", cx);
              }),
            high,
          )
            // In one block: Herdr leaves the room over a list's first row out of how far it scrolls, which cut its last row.
            .child(
              this.rows.draw(t, "agents-card-list", grownRoom() - 2 * CARD_PAD, [
                v_flex().flex_none().children(list(CARD_AS)),
              ]),
            )),
    );
  }
}
