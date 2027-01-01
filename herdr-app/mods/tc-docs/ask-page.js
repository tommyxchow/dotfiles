// A question that no doc asks, on a page of its own, for the walk through them all (shared/tour.js): its words and its choices, with the
// same bar under them as in a doc. What's pressed goes by the sidebar, which keeps and sends it, as from a card on Home.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { answerRows } from "./answer-rows.js";
import { SEND_ON, onwardArrow, sendOnPx } from "./answers.js";
import { BUSY, sendWords, solidButton, textButton } from "./shared/buttons.js";
import { harnessIcon } from "./shared/app-icon.js";
import { figures } from "./shared/figures.js";
import { FLOAT_WORDS, floatBar, floatRow } from "./shared/float-bar.js";
import { day } from "./shared/format.js";
import { distance, TEXT, typeSize, textStyle } from "./shared/look.js";
import { scrollBar } from "./shared/scroll-bar.js";
import { tipOn } from "./shared/tip.js";
import { ASIDE_TIP, SKIP_TIP, saysPlace } from "./shared/tour.js";
import { pretty } from "./shared/pretty.js";
import { factsLine } from "./shared/facts-line.js";
import { spaced } from "./shared/spaced.js";

const COLUMN = 620,
  ASK = typeSize.feature,
  ASK_LINE = 28,
  LINE = 20,
  BUTTON_PAD = 10; // What textButton has at each side.

// What the page scrolls to for its field, which is the last thing on it: the empty child after everything.
export const ASK_END = 1;
// `item` is the question as Home has it (NEEDS in shared/home-data.js), or null for the moment until it's told. `answer` is what's picked, of
// Pressed (answer-rows.js), with what's written, and `box` where that's typed (home-words.js). `on` has what a press does: { pick, send, missing, lacks, skip, aside, open }, where `missing` is
// what Send does with no answer yet and `lacks` is whether it did, and `open` leads to where one with no choices is
// answered, as { label, go }.
export function askPage(t, item, answer, place, { width, height, top, scroll, after, onSize, box }, on) {
  const pad = width < 700 ? 24 : 40,
    column = Math.min(COLUMN, width - 2 * pad),
    left = Math.round((width - column) / 2),
    going = Boolean(answer?.busy || answer?.sending),
    ready = Boolean(answer?.picked || answer?.note);
  const from = spaced(item?.from, item?.doc, item?.at && day(item.at));
  const says = place.last && answer ? sendWords(t, answer.to, true, answer.app) : SEND_ON;
  const bar = floatRow()
    .max_w_full()
    .flex_wrap()
    .justify_end()
    .child(
      div()
        .id("tour-place")
        .px(FLOAT_WORDS)
        .flex_none()
        .whitespace_nowrap()
        .map(textStyle.label)
        .text_color(t.foreground)
        .child(figures(saysPlace(place), TEXT)),
    )
    .child(textButton("skip-question", "Skip", t, on.skip).map(tipOn(t, "skip-question", SKIP_TIP)))
    .child(textButton("aside-question", "Set aside", t, on.aside).map(tipOn(t, "aside-question", ASIDE_TIP)))
    .when(Boolean(answer), (e) =>
      e.child(
        solidButton(
          "answers-send",
          place.last ? says : h_flex().gap(distance.icon).items_center().child(says).child(onwardArrow()),
          t,
          on.send,
          going ? BUSY : !ready && on.missing,
          false,
          undefined,
          false,
          JSON.stringify([item?.id, answer?.picked, answer?.note]),
        ).min_w(sendOnPx()),
      ),
    );
  return div()
    .relative()
    .size_full()
    .child(
      v_flex()
        .id(`ask-page-${item?.id ?? ""}`)
        .size_full()
        .overflow_y_scroll()
        .track_scroll(scroll)
        .child(
          v_flex()
            .flex_none()
            .w(column)
            .ml(left)
            // About a third down where there's room, since it's all there is on the page.
            .pt(Math.max(top, Math.round(height * 0.16)))
            .pb(after)
            .text_size(TEXT)
            .children(
              item
                ? [
                    h_flex()
                      .id("ask-from-row")
                      .h(LINE)
                      .flex_none()
                      .gap(distance.icon)
                      .items_center()
                      .line_height(`${LINE}px`)
                      .text_color(t.muted)
                      .children(harnessIcon(t, "ask-from", item.app, item.runs))
                      .child(factsLine(t, from, { rest: t.muted })),
                    div()
                      .id("ask-title")
                      .flex_none()
                      .mt(distance.ends)
                      .mb(distance.groups)
                      .text_size(ASK)
                      .line_height(`${ASK_LINE}px`)
                      .map(textStyle.title)
                      .text_color(t.foreground)
                      .child(pretty([item.number && `${item.number}.`, item.title].filter(Boolean).join(" "))),
                    ...(answer
                      ? [
                          answerRows(t, "ask", answer, column, on.pick, {
                            onward: { send: on.send, next: place.next, id: item.id, lacks: on.lacks },
                            box,
                          }),
                        ]
                      : []),
                    ...(on.open
                      ? [
                          h_flex()
                            .mt(answer ? 12 : 0)
                            .ml(answer ? -BUTTON_PAD : 0) // With no fill, its words start where the choices do.
                            .child(textButton("ask-open", on.open.label, t, on.open.go, null, Boolean(answer))),
                        ]
                      : []),
                  ]
                : [],
            ),
        )
        .child(div().flex_none()), // ASK_END
    )
    .children(scrollBar(t, "ask-page", scroll))
    .child(floatBar(t, "float-ask", [bar], { left, width: column, onSize }));
}
