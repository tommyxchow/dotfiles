// What the folded sidebar says of the work: one ring under the Inbox's number, with how many agents are at it inside. Pointing at it opens the
// list the open sidebar has beside it, the agents and then the sections under them, and each row there opens its own card beside that. Each
// section has a button at the list's top, with its count, which goes to it. Activity's list opens from its page's own button (strip-list.js).

import { div, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { besideCard, CardRows, CARD_PAD, HEADING_BOTTOM, cardAs, underRows } from "./parts.js";
import { listRoom, railWidth } from "./sidebar.js";
import { DIAL } from "./meters.js";
import { HoverCards } from "./shared/hover-card.js";
import { railChange } from "./shared/changed.js";
import { figures } from "./shared/figures.js";
import { CELL, PEEK_MS } from "./shared/folded.js";
import { ICON, RAIL_W, ROW, distance, lookOf, onRail, textStyle, typeSize } from "./shared/look.js";
import { NEXT, lights, pop } from "./shared/motion.js";
import { onFill } from "./shared/nav-button.js";
import { NEW, ringedMark, unreadDot } from "./shared/news-dot.js";
import { tipOn } from "./shared/tip.js";
import { stateColor, stateName } from "./shared/work-states.js";

// As wide as the usage dials at the strip's foot, so there is one size of ring.
const RING = DIAL,
  NOBODY = 6; // A dot where nobody is at work. An empty ring was the largest thing on a quiet strip, and looked like a box to tick.
// What the ring says, the first of these there is. With neither it is a small gray dot: nobody is at work.
const SAYS = [
  ["working", "mods/tc-side/ring-count.svg"],
  ["waiting", "mods/tc-side/ring-dots.svg"],
];
// How long a list waits for the pointer in the strip's empty middle: a slow hand's way across it in a tall window, and then it's in the way.
const CROSSES_MS = 800;
export const AGENTS = "agents-counts",
  ACTIVITY_LIST = "rail-activity";

export class Rail {
  constructor(split) {
    this.split = split;
    this.cards = new HoverCards(undefined, PEEK_MS);
    this.cards.nextTo(split.strip);
    this.went = null; // The section its button went to, lit while the list is up.
    // The rows it opens with after that, which start at their top: Herdr scrolled back to none of them when asked to as it closed or opened. Made on
    // the press, and the ones before are let go at the next.
    this.fresh = this.old = null;
    // Made here, since Herdr makes nothing that scrolls in the middle of a draw.
    this.rows = Object.fromEntries([AGENTS, ACTIVITY_LIST].map((id) => [id, new CardRows()]));
  }

  // `counts` are the agents by state, and `isThere` whether there's any, or something new about them. `cells` are the sections, as
  // { id, name, icon, isWrong, count } (sections.js). `list(id, width)` draws one's rows, the agents' by `AGENTS`, as its heading and
  // its rows ({ top, rows }), and `unfold(id)` opens the sidebar there. Null with nothing at all.
  render(theme, { counts, isThere = false, cells = [], list, unfold }) {
    // After one of its buttons it opens at the agents again. Else it stays where it was scrolled to.
    if (this.went && !this.cards.shows(AGENTS)) {
      this.went = null;
      [this.old, this.rows[AGENTS], this.fresh] = [this.rows[AGENTS], this.fresh, null];
    }
    const many = Object.values(counts).some(Boolean);
    if (!many && !cells.length && !isThere) return null;
    const t = onRail(theme),
      [state, mark] = SAYS.find(([id]) => counts[id]) ?? [],
      // Only what failed has a mark of its own. What needs you does so in the Inbox's red, so a glance has one place to go.
      hasFailed = Boolean(counts.wrong) || cells.some(({ isWrong }) => isWrong),
      says = ["wrong", "working", "waiting"]
        .filter((id) => counts[id])
        .map((id) => `${counts[id]} ${stateName(id).toLowerCase()}`);
    const cell = h_flex()
      .id(AGENTS)
      .relative()
      .h(CELL)
      .items_center()
      .justify_center()
      .role("button")
      .accessibility_label(`Agents${says.length ? `: ${says.join(", ")}` : ""}, expand sidebar`)
      .child(
        h_flex()
          .id("agents-ring")
          .relative()
          .size(RING)
          .flex_none()
          .items_center()
          .justify_center()
          .child(
            state
              ? svg(mark).absolute().inset_0().size(RING).text_color(stateColor(t, state))
              : div().size(NOBODY).rounded_full().bg(t.dim),
          )
          .children(
            state
              ? [
                  div()
                    .id(`count-${state}`)
                    .relative()
                    .map(textStyle.label)
                    .line_height(`${RING}px`)
                    .text_color(t.foreground)
                    .child(figures(counts[state], typeSize.small)),
                ]
              : [],
          )
          .children(
            hasFailed
              ? [
                  // Under the one for a change, at the ring's upper corner.
                  ringedMark(
                    RING - NEW / 2,
                    RING - NEW / 2,
                    NEW,
                    this.cards.lit(AGENTS) ? onFill(t) : t.chrome,
                    unreadDot(t, stateColor(t, "wrong")).id("agents-failed"),
                  ),
                ]
              : [],
          ),
      );
    return this.hangs(t, AGENTS, cell, {
      draw: () => {
        const { top, rows } = list(AGENTS, cardAs());
        return {
          top: this.heading(theme, top, cells),
          parts: [
            rows,
            ...cells.map(({ id }) => {
              const its = list(id, cardAs());
              return [
                div()
                  .mt(underRows("heading"))
                  .rounded(lookOf(t).corner)
                  .when(this.went === id, (el) => el.bg(t.hover))
                  .child(its.top),
                ...its.rows,
              ];
            }),
          ],
        };
      },
      press: () => unfold(this.went ?? AGENTS),
    }).map(railChange(t, "agents", this.cards));
  }

  // The agents' heading, which holds still over all of it, with a button for each section at its end.
  heading(t, top, cells) {
    if (!cells.length) return top;
    const button = ({ id, name, icon, isWrong, count }, i) => {
      const isOn = this.went === id,
        color = isWrong ? stateColor(t, "wrong") : isOn ? t.foreground : t.muted;
      return h_flex()
        .id(`rail-${id}`)
        .h(ROW)
        .min_w(ROW)
        .px(distance.near)
        .gap(distance.near)
        .flex_none()
        .items_center()
        .justify_center()
        .rounded(lookOf(t).corner)
        .cursor_pointer()
        .role("button")
        .accessibility_label(name)
        .when(isOn, (el) => el.bg(t.hover))
        .map(lights(t, `rail-${id}`))
        .map(tipOn(t, `rail-${id}`, name))
        .on_click((_e, cx) => {
          const { scroll } = this.rows[AGENTS];
          this.went = id;
          this.fresh ??= new CardRows();
          this.old?.scroll.release();
          this.old = null;
          // To the list's end and back up to it: Herdr scrolls as little as it can, so from above the section would stand at the list's foot, and
          // a long one with its heading out of sight. The agents are the first of its parts.
          scroll.scroll_to_item(cells.length);
          cx.timer.after(NEXT, () => this.went === id && scroll.scroll_to_item(i + 1));
          this.cards.redraw(cx);
        })
        .child(svg(icon).size(ICON).flex_none().text_color(color))
        .children(
          count > 0 ? [div().text_color(color).map(textStyle.label).child(figures(count, typeSize.small))] : [],
        );
    };
    return h_flex()
      .items_start()
      .child(div().flex_1().min_w(0).child(top))
      .child(h_flex().id("rail-lists").flex_none().children(cells.map(button)));
  }

  // The empty part under the ring. A list on either side of it stays while the pointer crosses.
  middle() {
    return div()
      .id("rail-middle")
      .w_full()
      .flex_1()
      .min_h(0)
      .on_hover((on, cx) => {
        for (const cards of this.split.strip) cards.crosses(on, cx, CROSSES_MS);
      });
  }

  // The cell of `id`, with its card.
  hangs(t, id, el, { draw, press }) {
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
    return cards.list(id, cell, "top_left", this.card(t, id, draw), { beside: RAIL_W, motion: t.motion });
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
        cards.list(id, div().w(RAIL_W).h(0), "top_left", this.card(t, id, draw), {
          beside: RAIL_W,
          motion: t.motion,
        }),
      );
  }
  // `draw` gives its heading and its rows, or those of each of its `parts`, which are what it can scroll to.
  card(t, id, draw) {
    const { split } = this;
    return (over, up) => {
      const { top, rows, parts = [rows] } = draw();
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
          // The heading holds still over the rows, which are one block for each part: Herdr leaves the room over a list's first row out of how far it
          // scrolls, which cut its last row.
          .child(top)
          .child(
            this.rows[id].draw(
              t,
              `${id}-list`,
              listRoom() - 2 * CARD_PAD - ROW - HEADING_BOTTOM,
              parts.map((rows) => v_flex().flex_none().children(rows)),
            ),
          )
      );
    };
  }
}
