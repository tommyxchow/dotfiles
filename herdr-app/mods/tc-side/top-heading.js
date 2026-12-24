// The strip over the Agents list, which holds the heading of the section whose rows are at the list's top edge, so a long
// list always says what it's in. But for the few px of space under it, it isn't laid over the rows: Herdr has no way to keep the pointer from what's under
// something, and a hidden row would open its card there. So the list starts under it, and what scrolls out of the list goes
// on through the strip: the next heading rises into it and pushes the last one out, as if both were one page.

import { View, div } from "gpui-kit";
import { v_virtual_list } from "gpui-base";
import { settings } from "herdr";
import { HEADING_BOTTOM, HEADING_TOP } from "./parts.js";
import { ROW } from "./shared/look.js";
import { afterScroll } from "./shared/motion.js";

// As tall as a heading with the space around it, which is what the Agents heading took while it scrolled with its rows.
export const TOP = HEADING_TOP + ROW + HEADING_BOTTOM;
// How much further down it reaches once rows have gone under it, over the top of the list, so a heading's highlight then
// has the same space on every side. With the list at its top the first row is right under the heading, as in every section.
export const UNDER = HEADING_TOP - HEADING_BOTTOM + 1; // The line is the 1.
// The line under it comes in over this much scrolling, so it's there once a row is cut and not before.
const LINE_IN = 8;
// How long the list has been still before what's pressed in the strip is drawn where it now shows.
const REST = 140;

// `spots` are the sections in order as { id, at }: how far down the list its rows start. Which one the top edge is in at
// `y`, how far `past` its start that is, and the `next` one once it's coming in, with how far its rows still have to go. `end` is where
// the strip ends: further down as rows go under it, and never past the next section's own line.
export function headingAt(spots, y) {
  const i = Math.max(
      0,
      spots.findLastIndex(({ at }) => at <= y + 0.5),
    ),
    next = spots[i + 1],
    to = next ? next.at - y : TOP;
  return {
    id: spots[i].id,
    past: Math.max(0, y - spots[i].at),
    next: to < TOP ? { id: next.id, to } : null,
    end: Math.min(TOP + Math.min(UNDER, Math.max(0, y - spots[i].at)), next ? to : Infinity),
  };
}
const shape = ({ id, next }) => (next ? `${id}|${next.id}|${Math.round(next.to)}` : id);

// Where the list is to scroll to. Herdr scrolls only to one of a list's children, so the list's first one, whose number
// never changes, is unseen and is put there as tall as the list. It's a view of its own, so moving it draws only it.
class Marker extends View {
  init({ of }) {
    this.of = of;
  }
  render() {
    const { goal, scroll } = this.of;
    return div()
      .absolute()
      .left(0)
      .w(1)
      .top(goal ?? 0)
      .h(goal === null ? 0 : scroll.viewport_size().height);
  }
}

export class TopHeading {
  // `sections` says where each one is now, and is told once the list has gone somewhere. `scroll` is the list's handle, and
  // `marker` the list's first child. The strip is a view of its own (docs/mods.md, "What a drawing costs"), so what a press on
  // it does to the list goes through `onList`, which runs it as if on the list's view (onView in shared/row-views.js).
  constructor(cx, scroll, sections, onList) {
    this.onList = onList;
    this.scroll = scroll;
    this.sections = sections;
    this.drawn = null;
    this.goal = null;
    this.aimed = { y: 0, at: 0 };
    this.turned = 0;
    this.asked = 0;
    this.marker = cx.new(Marker, { of: this });
  }

  now() {
    return headingAt(this.sections.spots(), this.scroll.offset().y);
  }

  // `faces` has each section's heading, as { draw, press }: `draw(live, t)` is one that can be pressed, or only its look.
  // What's drawn here can be pressed, but it's as old as the last draw. So a list of one row lies over it, which Herdr asks
  // for on each frame (shared/scroll-bar.js), and that draws the headings where they are while the list moves. So the
  // whole sidebar isn't drawn again for each step, and nothing trails behind the rows.
  draw(t, faces) {
    const heading = (id, down, live) =>
      div()
        .id(`top-${id}`)
        .absolute()
        .left(0)
        .right(0)
        .px(8)
        .top(HEADING_TOP + down)
        .children([faces.get(id)?.draw(live, t)].filter(Boolean));
    const both = ({ id, next }, live) =>
      next ? [heading(id, next.to - TOP, live), heading(next.id, next.to, live)] : [heading(id, 0, live)];
    // The next section's own line, once it's here.
    const line = ({ past, next, end }) =>
      div()
        .absolute()
        .left(0)
        .right(0)
        .h(1)
        .top(end - 1)
        .bg(t.border)
        .opacity(next ? 1 : Math.min(1, past / LINE_IN));
    // What it covers of the list.
    const cover = ({ end }) =>
      div()
        .absolute()
        .left(0)
        .right(0)
        .top(TOP)
        .h(end - TOP)
        .bg(t.chrome);
    const stops = (e, cx) => {
      if (TOP + e.local_position.y / (settings().zoom ?? 1) < this.now().end) cx.stop_propagation();
    };
    const at = this.now();
    this.drawn = shape(at);
    return (
      div()
        .absolute()
        .inset_0()
        .child(
          div()
            .id("sheet-agents-top")
            .absolute()
            .top(0)
            .left(0)
            .right(0)
            .h(TOP)
            .overflow_hidden()
            .on_scroll_wheel((e, cx) => this.wheel(e, cx))
            .children(both(at, true)),
        )
        .child(
          div()
            .absolute()
            .inset_0()
            .child(
              v_virtual_list(
                "sheet-agents-top-now",
                1,
                TOP + UNDER,
                () => "now",
                () => {
                  const at = this.now();
                  return [
                    div()
                      .relative()
                      .w_full()
                      .h(TOP + UNDER)
                      .when(at.end > TOP, (el) => el.child(cover(at)))
                      .when(shape(at) !== this.drawn, (el) =>
                        el.child(
                          div()
                            .absolute()
                            .top(0)
                            .left(0)
                            .right(0)
                            .h(TOP)
                            .overflow_hidden()
                            .bg(t.chrome)
                            .children(both(at, false)),
                        ),
                      )
                      .child(line(at)),
                  ];
                },
              ).size_full(),
            ),
        )
        // A press on what's covered is on neither, or it would open a row nobody sees. It's out here since a list's row takes no presses.
        .child(
          div()
            .id("sheet-agents-top-cover")
            .absolute()
            .left(0)
            .right(0)
            .top(TOP)
            .h(UNDER)
            .on_mouse_down("left", stops)
            .on_mouse_down("right", stops),
        )
    );
  }

  // A press on the heading of `id`. Right after a scroll that can still be the one that was here before, so it counts for the
  // one that shows, and in a hand-over for the one with more of the strip.
  press(id) {
    const at = this.now(),
      on = shape(at) === this.drawn ? id : at.next?.to < TOP / 2 ? at.next.id : at.id;
    this.onList((cx) => this.sections.faces.get(on)?.press(cx));
  }

  // Whether what can be pressed isn't where it shows. Only once the list is still, since until then it would be again.
  stale() {
    return this.drawn !== null && Date.now() - this.turned >= REST && shape(this.now()) !== this.drawn;
  }
  turns(cx) {
    this.turned = Date.now();
    cx.timer.after(REST + 1, (cx) => {
      if (this.stale()) cx.notify();
    });
  }

  // The strip is outside the list, so a turn of the wheel over it is handed on.
  wheel(e, cx) {
    const now = Date.now(),
      from = now - this.aimed.at < REST ? this.aimed.y : this.scroll.offset().y,
      y = this.within(from - e.delta.y / (settings().zoom ?? 1));
    this.aimed = { y, at: now };
    if (y === from) return;
    this.turns(cx);
    this.goes(y, cx);
  }

  within(y) {
    return Math.max(0, Math.min(y, this.scroll.content_size().height - this.scroll.viewport_size().height));
  }
  // Scrolls the list so that `y` is at its top edge, or as near as it goes. The place is let go of a while after the last of these, or a list that
  // got shorter would keep the room for it. Any sooner, a scroll Herdr hasn't done yet would go to where it's put away.
  goes(y, cx) {
    const asked = ++this.asked;
    this.goal = this.within(y);
    cx.notify(this.marker);
    this.scroll.scroll_to_item(0);
    afterScroll(cx, () => this.sections.moved({ notify: () => this.onList(() => {}) })); // The list has the headings at its bottom.
    cx.timer.after(REST, (cx) => {
      if (this.asked === asked) {
        this.goal = null;
        cx.notify(this.marker);
      }
    });
  }
}
