// Offers sit outside the requests, so neither counts nor empty lanes have to subtract them.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { isTwice, textButton } from "./shared/buttons.js";
import { freshIdea } from "./shared/ideas.js";
import { TEXT, distance } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { LINE, LINE_PAD, WORDS, heading, rows as listed, section } from "./home-parts.js";
import { LEAD } from "./home-style.js";
import { spaced } from "./shared/spaced.js";

const PAD = 6; // Around the words of a button in a row.
export function ideas(view) {
  const {
    log,
    list: { settled },
  } = view;
  if (!log.ideas?.length || view.scope) return null;
  settled.take();
  settled.look(view.cx, () => () => {});
  const now = Date.now(),
    rows = log.ideas
      .filter((idea) => {
        const one = settled.it.get(idea.id);
        return !one?.saved && (one || freshIdea(idea, now));
      })
      .slice(0, 3);
  if (!rows.length) return null;
  return (t, { onPage }) => {
    const row = (idea) => {
      const { id, title, more, changed } = idea,
        pending = settled.it.get(id),
        ask = { ...idea, number: id, pressId: pending?.press.id },
        why = spaced(more, changed),
        words = (part, says, color) =>
          div()
            .id(`${id}-${part}`)
            .flex_none()
            .max_w_full()
            .truncate()
            .text_color(color)
            .map(tipOn(t, `${id}-${part}`, says, { cut: LEAD }))
            .child(says),
        press = (as, label) =>
          textButton(
            `${id}-${as}`,
            label,
            t,
            (_cx, e) => {
              if (isTwice(e)) return;
              onPage((cx) => {
                if (as === "undo") settled.undo(ask, cx);
                else settled.settle(ask, as, view.cx, () => {});
                cx.notify();
              });
            },
            null,
            true,
          ).px(PAD);
      return (
        h_flex()
          .items_start()
          .gap(distance.near)
          .text_size(TEXT)
          .text_color(t.muted)
          // Its last word ends where the column does, and only its highlight reaches past that.
          .mr(-PAD)
          .child(
            h_flex()
              .id(id)
              .min_w(0)
              .flex_1()
              .flex_wrap()
              .gap_x(distance.next)
              .py((LINE - WORDS) / 2)
              .mr(distance.next)
              .text_size(LEAD)
              .line_height(`${WORDS}px`)
              // Why it's worth it goes under the idea where there's no room for all of it beside it, and only then is any of it cut.
              .child(words("title", title, t.foreground))
              .when(Boolean(why), (e) => e.child(words("why", why, t.dim))),
          )
          .children(
            pending
              ? [
                  h_flex()
                    .id(`${id}-pressed`)
                    .flex_none()
                    .h(LINE)
                    .items_center()
                    .child(pending.press.as === "start" ? "Starting" : "Skipping"),
                  ...(pending.leaves
                    ? []
                    : [press("undo", "Undo").on_hover((over) => settled.rests(ask, over, view.undoOwner))]),
                ]
              : [press("start", "Start"), press("skip", "Skip").text_color(t.dim)],
          )
      );
    };
    return section("ideas", heading(t, "ideas", "Ideas"), listed(LINE_PAD, ...rows.map(row)));
  };
}
