// Offers sit outside the requests, so neither counts nor empty lanes have to subtract them.
import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { isTwice, textButton } from "./shared/buttons.js";
import { freshIdea } from "./shared/ideas.js";
import { TEXT, textStyle } from "./shared/look.js";
import { tipOn } from "./shared/tip.js";
import { section } from "./home-parts.js";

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
        offer = [title, more, changed].filter(Boolean).join(" · "),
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
          ).px(6);
      return h_flex()
        .items_center()
        .gap(4)
        .text_size(TEXT)
        .text_color(t.muted)
        .child(
          div()
            .id(id)
            .min_w(0)
            .flex_1()
            .truncate()
            .map(tipOn(t, id, offer, { cut: TEXT }))
            .child(offer),
        )
        .children(
          pending
            ? [
                div()
                  .flex_none()
                  .child(pending.press.as === "start" ? "Starting" : "Skipping"),
                ...(pending.leaves
                  ? []
                  : [press("undo", "Undo").on_hover((over) => settled.rests(ask, over, view.undoOwner))]),
              ]
            : [press("start", "Start"), press("skip", "Skip")],
        );
    };
    return section(
      "ideas",
      div().text_size(TEXT).map(textStyle.group).text_color(t.muted).child("Ideas"),
      v_flex().children(rows.map(row)),
    );
  };
}
