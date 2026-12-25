// The folded sidebar's strip under the Inbox: how many agents are in each state, and under them a cell for each section the open sidebar has
// under its agents, by the icon its heading has there. Pointing at one opens what it stands for beside it, as the open sidebar has it, and each
// row there opens its own card beside that. What needs you isn't counted among the agents, since the Inbox's red number over them is that
// count, but is for a session in the cloud, which the Inbox never has.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { besideCard, CardRows, CARD_PAD, cardAs } from "./parts.js";
import { SECTION_ICONS } from "./section-icons.js";
import { grownRoom } from "./sidebar.js";
import { HoverCards } from "./shared/hover-card.js";
import { figures, figuresPx } from "./shared/figures.js";
import { BETWEEN, CELL, GLYPH, GROUP, stacked } from "./shared/folded.js";
import { ICON, RAIL_W, TEXT, lookOf } from "./shared/look.js";
import { lights, pop } from "./shared/motion.js";
import { stateColor, stateMark } from "./shared/work-states.js";

// Worst first, as the list is, each with the mark it has there.
const COUNTED = ["wrong", "working", "waiting", "done", "shipped"];
// Sooner than a row's card: that one says more about what you can read already, and this is the only way to what's there.
export const PEEK_MS = 200;
// The least a row can be, its mark with a hair around it.
const LINE = ICON + 1;
// How close they stand to keep every space's letter in sight: still a row's worth to point at.
const CLOSE = 24;
export const AGENTS = "agents-counts";

export class Rail {
  constructor(split) {
    this.split = split;
    this.cards = new HoverCards(undefined, PEEK_MS);
    this.cards.nextTo(split.strip);
    // Each list stays where it was scrolled to. They're all made here, since Herdr makes nothing that scrolls in the middle of a draw.
    this.rows = Object.fromEntries([AGENTS, ...Object.keys(SECTION_ICONS)].map((name) => [name, new CardRows()]));
  }

  // `counts` are the agents by state, `face` is the first one's picture, and `holding` whether HQ starts nothing new. `cells` are the
  // sections, as { id, icon, tone, count } (sections.js). `list(id, width)` draws the rows of one's card, the agents' by `AGENTS`, and
  // `unfold(id)` opens the sidebar there. Null with nothing at all.
  // `roomFor` takes how tall they'd be together, as they are and standing closer, and says how tall they may be, or null where that isn't known.
  render(t, { counts, face = null, holding = false, cells = [], list, unfold, roomFor = (_tall, _close) => null }) {
    const idle = counts.idle ?? 0,
      rows = COUNTED.map((state) => [state, counts[state]]).filter(([, count]) => count);
    const agents = Boolean(rows.length || idle || face);
    const crew = Math.max(rows.length, agents ? 1 : 0) + (holding ? 1 : 0),
      many = crew + cells.length;
    // The agents' counts are one thing to the pointer, and each section one of its own, so they're two groups.
    const apart = crew && cells.length ? GROUP : 0;
    this.tall = many && stacked(many) + apart;
    const room = roomFor(this.tall, Math.min(this.tall, many * (CLOSE + BETWEEN) + apart));
    if (!many) return null;
    const cell =
        room === null ? CELL : Math.max(LINE, Math.min(CELL, Math.floor((room - apart + BETWEEN) / many) - BETWEEN)),
      tall = many * (cell + BETWEEN) - BETWEEN;
    // Every mark in one column and every number in the next, as wide as the widest.
    const wide = Math.ceil(
      Math.max(
        ...[...rows.map(([, count]) => count), ...cells.map(({ count }) => count)].map((count) =>
          count ? figuresPx(count, TEXT) : 0,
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
    // With no number it's in the middle, under the page icons and as big.
    const alone = (id, mark) => h_flex().id(`count-${id}`).h(cell).w_full().items_center().justify_center().child(mark);
    const number = (count, color) => div().font_medium().text_color(color).child(figures(count, TEXT));
    const crewCell =
      crew > 0 &&
      v_flex()
        .children(
          rows.map(([state, count]) =>
            row(state, stateMark(t, state), number(count, state === "wrong" ? stateColor(t, "wrong") : t.foreground)),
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
        );
    const tones = {
      wrong: [t.wrong, stateColor(t, "wrong")],
      needs: [t.needs, t.needs_words],
    };
    const hangs = (id, el, high, name) =>
      this.hangs(t, name, id, el.id(id).gap(BETWEEN), {
        high,
        draw: () => list(name, cardAs()),
        press: () => unfold(name),
      });
    return (
      v_flex()
        .id("rail-cells")
        .flex_none()
        .gap(BETWEEN)
        // In the shortest windows a day with every section can be too much even with no room between them.
        .when(room !== null && tall > room, (el) => el.max_h(room).overflow_y_scroll())
        .children([
          ...(crewCell ? [hangs(AGENTS, crewCell, crew * (cell + BETWEEN) - BETWEEN, AGENTS)] : []),
          // It's the first to go where there's no room for it.
          ...(apart && (room === null || tall + apart <= room)
            ? [
                div()
                  .h(apart - BETWEEN)
                  .flex_none(),
              ]
            : []),
          ...cells.map(({ id, name, icon, tone, count }) => {
            const [mark, words] = tones[tone] ?? [t.muted, t.foreground];
            return hangs(
              `rail-${id}`,
              v_flex()
                .accessibility_label(name)
                .child(
                  count
                    ? row(id, svg(icon).size(ICON).flex_none().text_color(mark), number(count, words))
                    : alone(id, svg(icon).size(Math.min(GLYPH, cell)).flex_none().text_color(mark)),
                ),
              cell,
              id,
            );
          }),
        ])
    );
  }

  // `name`'s cell, `high` px tall, with its card.
  hangs(t, name, id, el, { high, draw, press }) {
    const { cards, split } = this;
    // Lit by its card, which sees the pointer leave where Herdr doesn't say so (`offRow` in hover-card.js).
    const cell = el
      .w(RAIL_W)
      .flex_none()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id, { on: cards.live(id) }))
      .on_click(() => {
        cards.reset();
        press();
      });
    return cards.list(id, cell, "top_left", (over, up) =>
      besideCard(
        t,
        pop(v_flex(), up, { left: -6 })
          .id(`${id}-beside`)
          .on_mouse_move(() => split.still.moves("agents"))
          .on_hover((on, cx) => {
            over(on, cx);
            if (on) split.still.moves("agents");
            else split.still.leaves("agents", cx);
          }),
        high,
      )
        // In one block: Herdr leaves the room over a list's first row out of how far it scrolls, which cut its last row.
        .child(
          this.rows[name].draw(t, `${id}-list`, grownRoom() - 2 * CARD_PAD, [v_flex().flex_none().children(draw())]),
        ),
    );
  }
}
