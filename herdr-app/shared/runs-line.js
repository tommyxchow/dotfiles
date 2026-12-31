// What an agent runs, on one line: the model in medium weight, its effort lighter, and the program that runs it lighter still, at the right end.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { FACT_GAP } from "./spaced.js";
import { textStyle } from "./look.js";

// `its` is what runsOn gives. A narrow one goes on to a second line, where `wraps` lets it, or else the program is what's cut.
export function runsLine(t, id, { model, effort, program }, wraps = false) {
  const named = [
    model && div().flex_none().map(textStyle.label).text_color(t.muted).child(model),
    effort && div().flex_none().text_color(t.dim).child(effort),
  ].filter(Boolean);
  return h_flex()
    .id(id)
    .flex_1()
    .min_w(0)
    .gap_x(FACT_GAP)
    .when(wraps, (el) => el.flex_wrap())
    .children(named.length ? [h_flex().flex_none().gap(5).children(named)] : [])
    .children(
      program
        ? [
            div()
              .min_w(0)
              .truncate()
              .when(named.length > 0, (el) => el.ml_auto())
              .text_color(t.dim)
              .child(program),
          ]
        : [],
    );
}
