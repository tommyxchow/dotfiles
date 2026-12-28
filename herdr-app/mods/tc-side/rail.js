// The folded sidebar's strip under the Inbox: how many agents are in each state, and under them a cell for each section the open sidebar has
// under its agents, by the icon its heading has there. Pointing at one opens what it stands for beside it, as the open sidebar has it, and each
// row there opens its own card beside that. The Inbox counts what needs you here and in the cloud. The cloud's own cell still opens
// the whole section, with its number in red while any of those sessions needs you.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { besideCard, CardRows, CARD_PAD, HEADING_BOTTOM, cardAs } from "./parts.js";
import { SECTION_ICONS } from "./section-icons.js";
import { listRoom } from "./sidebar.js";
import { changedDot } from "./shared/changed.js";
import { HoverCards } from "./shared/hover-card.js";
import { figures, figuresPx } from "./shared/figures.js";
import { BETWEEN, CELL, GLYPH, GROUP, stacked } from "./shared/folded.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf, onRail, textStyle } from "./shared/look.js";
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
  // sections, as { id, icon, tone, count } (sections.js). `list(id, width)` draws one's card, the agents' by `AGENTS`, as its heading and its rows ({ top, rows }), and
  // `unfold(id)` opens the sidebar there. Null with nothing at all.
  // `roomFor` takes how tall they'd be together, as they are and standing closer, and says how tall they may be, or null where that isn't known.
  render(theme, { counts, face = null, holding = false, cells = [], list, unfold, roomFor = (_tall, _close) => null }) {
    const idle = counts.idle ?? 0,
      rows = COUNTED.map((state) => [state, counts[state]]).filter(([, count]) => count);
    const agents = Boolean(rows.length || idle || face);
    // A dot needs a target of its own: its heading might be only a number, or absent altogether.
    const changes = ["inbox", "spaces", "agents"].flatMap((part) => {
      const dot = changedDot(theme, part);
      return dot ? [{ part, dot }] : [];
    });
    const crew = Math.max(rows.length, agents ? 1 : 0) + (holding ? 1 : 0),
      many = crew + cells.length + changes.length;
    // The agents' counts are one thing to the pointer, and each section one of its own, so they're two groups.
    const apart = crew && (cells.length || changes.length) ? GROUP : 0;
    this.tall = many && stacked(many) + apart;
    const room = roomFor(this.tall, Math.min(this.tall, many * (CLOSE + BETWEEN) + apart));
    if (!many) return null;
    const t = onRail(theme);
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
    // With no number in its group it's in the middle, under the page icons and as big.
    const alone = (id, mark) => h_flex().id(`count-${id}`).h(cell).w_full().items_center().justify_center().child(mark);
    const number = (count, color) => div().map(textStyle.label).text_color(color).child(figures(count, TEXT));
    const crewCell =
      crew > 0 &&
      v_flex()
        .when(!rows.length && !idle, (el) => el.role("button").accessibility_label("Agents, expand sidebar"))
        .children(
          rows.map(([state, count]) =>
            row(state, stateMark(t, state), number(count, state === "wrong" ? stateColor(t, "wrong") : t.muted)),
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
    // One beside others that have one keeps to their column.
    const counted = cells.some(({ count }) => count > 0),
      mid = (id, icon, color) => alone(id, svg(icon).size(Math.min(GLYPH, cell)).flex_none().text_color(color));
    // What needs you or failed has a color, so what's only so many is quieter than that.
    const tones = {
      wrong: [t.wrong, stateColor(t, "wrong")],
      needs: [t.needs, t.needs_words],
    };
    const hangs = (id, el, name) =>
      this.hangs(t, name, id, el.id(id).gap(BETWEEN), {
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
          ...(crewCell ? [hangs(AGENTS, crewCell, AGENTS)] : []),
          // It's the first to go where there's no room for it.
          ...(apart && (room === null || tall + apart <= room)
            ? [
                div()
                  .h(apart - BETWEEN)
                  .flex_none(),
              ]
            : []),
          ...cells.map(({ id, name, icon, tone, count }) => {
            const [mark, words] = tones[tone] ?? [t.muted, t.muted];
            return hangs(
              `rail-${id}`,
              v_flex()
                .accessibility_label(name)
                .child(
                  counted
                    ? row(id, svg(icon).size(ICON).flex_none().text_color(mark), count > 0 && number(count, words))
                    : mid(id, icon, mark),
                ),
              id,
            );
          }),
          ...changes.map(({ part, dot }) =>
            dot
              .mx(0)
              .w(RAIL_W)
              .h(cell)
              .flex_row_reverse()
              .gap(5)
              .rounded(lookOf(t).corner)
              .map(lights(t, `changed-${part}`))
              .on_mouse_move((_e, cx) => {
                for (const list of this.split.strip) list.hide(cx);
              })
              .child(svg(SECTION_ICONS[part]).size(ICON).text_color(t.muted)),
          ),
        ])
    );
  }

  // `name`'s cell, with its card.
  hangs(t, name, id, el, { draw, press }) {
    const { cards, split } = this;
    // Lit by its card, which sees the pointer leave where Herdr doesn't say so (`offRow` in hover-card.js).
    const cell = el
      .w(RAIL_W)
      .flex_none()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id, { on: cards.lit(id) }))
      .on_click(() => {
        cards.reset();
        press();
      });
    const card = (over, up) => {
      const { top, rows } = draw();
      return (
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
        )
          // The heading holds still over the rows, which are one block: Herdr leaves the room over a list's first row out of how far it
          // scrolls, which cut its last row.
          .child(top)
          .child(
            this.rows[name].draw(t, `${id}-list`, listRoom() - 2 * CARD_PAD - ROW - HEADING_BOTTOM, [
              v_flex().flex_none().children(rows),
            ]),
          )
      );
    };
    return cards.list(id, cell, "top_left", card, { level: true });
  }
}
