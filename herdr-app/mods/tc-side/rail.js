// The folded sidebar's strip under the Inbox: how many agents are in each state, and under them a cell for each section the open sidebar has
// under its agents, by the icon its heading has there. Activity's is the page's own button (strip-list.js). Pointing at one opens what it stands for beside it, as the open sidebar has it, and each
// row there opens its own card beside that. The Inbox counts what needs you here and in the cloud. The cloud's own cell still opens
// the whole section, with its number in red while any of those sessions needs you.

import { div, svg } from "gpui-kit";
import { h_flex, v_flex, ScrollHandle } from "gpui-base";
import { scrollBar } from "./shared/scroll-bar.js";
import { besideCard, CardRows, CARD_PAD, HEADING_BOTTOM, cardAs } from "./parts.js";
import { SECTION_ICONS } from "./section-icons.js";
import { listRoom, railWidth } from "./sidebar.js";
import { HoverCards } from "./shared/hover-card.js";
import { railChange } from "./shared/changed.js";
import { figures } from "./shared/figures.js";
import { BETWEEN, CELL, COUNT_CELL, GLYPH, GROUP, PEEK_MS, stacked } from "./shared/folded.js";
import { ICON, RAIL_W, ROW, TEXT, lookOf, onRail, textStyle, typeSize } from "./shared/look.js";
import { lights, pop } from "./shared/motion.js";
import { stateColor, stateMark } from "./shared/work-states.js";

// Worst first, as the list is, each with the mark it has there.
const COUNTED = ["wrong", "working", "waiting", "done", "shipped"];
// How tall the line with a number is, as small as it can be around its digits.
const NUMBER = 14;
// The least a row can be, its mark with a hair around it.
const LINE = ICON + 1;
// How close they stand to keep every space's letter in sight: still a row's worth to point at.
const CLOSE = 24;
export const AGENTS = "agents-counts",
  ACTIVITY_LIST = "rail-activity";

export class Rail {
  constructor(split) {
    this.split = split;
    this.scroll = ScrollHandle.new();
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
    const crew = Math.max(rows.length, agents ? 1 : 0) + (holding ? 1 : 0),
      many = crew + cells.length,
      numbers = rows.length + cells.filter(({ count }) => count > 0).length;
    // The agents' counts are one thing to the pointer, and each section one of its own, so they're two groups.
    const apart = crew && cells.length ? GROUP : 0;
    this.tall = many && stacked(many) + numbers * (COUNT_CELL - CELL) + apart;
    const room = roomFor(this.tall, Math.min(this.tall, many * (CLOSE + BETWEEN) + apart));
    if (!many) return null;
    const t = onRail(theme);
    // Every icon is on the strip's middle line, at one size, and its number is under it, as the rings at the foot have theirs, so nothing moves
    // sideways as a count comes, goes or gets a digit. In a window with no room for that the number is at the icon's corner.
    const under = room === null || room >= this.tall,
      cell = under ? CELL : Math.max(LINE, Math.min(CELL, Math.floor((room - apart + BETWEEN) / many) - BETWEEN)),
      tall = under ? this.tall : many * (cell + BETWEEN) - BETWEEN,
      glyph = Math.min(GLYPH, cell);
    const number = (count, color) =>
      div()
        .h(NUMBER)
        .line_height(`${NUMBER}px`)
        .text_size(typeSize.small)
        .map(textStyle.label)
        .text_color(color)
        .child(figures(count, typeSize.small));
    const row = (id, mark, count = null) =>
      v_flex()
        .id(`count-${id}`)
        .relative()
        .h(under && count ? COUNT_CELL : cell)
        .w_full()
        .items_center()
        .justify_center()
        .child(mark)
        .children(
          count
            ? [
                under
                  ? count
                  : count
                      .absolute()
                      .left((RAIL_W + glyph) / 2)
                      .bottom(Math.max(0, (cell - NUMBER) / 2 - 4)),
              ]
            : [],
        );
    const crewCell =
      crew > 0 &&
      v_flex()
        .when(!rows.length && !idle, (el) => el.role("button").accessibility_label("Agents, expand sidebar"))
        .children(
          rows.map(([state, count]) =>
            row(
              state,
              stateMark(t, state, false, glyph),
              number(count, state === "wrong" ? stateColor(t, "wrong") : t.muted),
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
          el.child(row("holding", svg("mods/tc-side/circle-pause.svg").size(glyph).text_color(t.muted))),
        );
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
        .when(room !== null && tall > room, (el) => el.max_h(room).overflow_y_scroll().track_scroll(this.scroll))
        .children([
          ...(crewCell ? [hangs(AGENTS, crewCell, AGENTS).map(railChange(t, "agents", this.cards))] : []),
          // It's the first to go where there's no room for it.
          ...(apart && (room === null || tall + apart <= room)
            ? [
                div()
                  .h(apart - BETWEEN)
                  .flex_none(),
              ]
            : []),
          ...cells.map(({ id, name, icon, tone, count }) => {
            const [mark, words] = tones[tone] ?? [null, t.muted];
            return hangs(
              `rail-${id}`,
              v_flex()
                .accessibility_label(name)
                // One with no news of its own brightens under the pointer, as the pages' do.
                .when(!mark, (el) => el.text_color(t.muted).hover((s) => s.text_color(t.foreground)))
                .child(
                  row(
                    id,
                    svg(icon)
                      .size(glyph)
                      .flex_none()
                      .when(Boolean(mark), (el) => el.text_color(mark)),
                    count > 0 ? number(count, words) : null,
                  ),
                ),
              id,
            );
          }),
        ])
        .when(room !== null && tall > room, (el) =>
          div()
            .relative()
            .flex_none()
            .child(el)
            .children(scrollBar(t, "rail-cells", this.scroll)),
        )
    );
  }

  // `name`'s cell, with its card.
  hangs(t, name, id, el, { draw, press }) {
    const { cards } = this;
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
    return cards.list(id, cell, "top_left", this.card(t, name, id, draw), { beside: RAIL_W, motion: t.motion });
  }
  // The list a page's button in the strip opens, `down` from the top of this part, which is under them (strip-list.js). The button is another
  // panel's and follows the pointer with these cards. Null while it isn't up.
  hung(theme, page, down, draw) {
    const id = `rail-${page}`,
      { cards } = this;
    if (!cards.holds(id)) return null;
    const t = onRail(theme);
    return div()
      .absolute()
      .top(down)
      .left((railWidth() - RAIL_W) / 2)
      .child(
        cards.list(id, div().w(RAIL_W).h(0), "top_left", this.card(t, page, id, draw), {
          beside: RAIL_W,
          motion: t.motion,
        }),
      );
  }
  card(t, name, id, draw) {
    const { split } = this;
    return (over, up) => {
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
  }
}
