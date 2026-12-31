// Facts on one line, as spaced.js joins them, with the first in medium and the others lighter, for a line where the first is what counts.
import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { textStyle } from "./look.js";
import { FACT_GAP, FACT_SPACE } from "./spaced.js";

// It's the first that gives way.
export const factsLine = (t, says, { lead = t.foreground, rest = t.muted } = {}) => {
  const [first, ...others] = says.split(FACT_SPACE);
  return h_flex()
    .min_w(0)
    .gap(FACT_GAP)
    .child(div().min_w(0).truncate().map(textStyle.label).text_color(lead).child(first))
    .children(others.map((one) => div().flex_none().text_color(rest).child(one)));
};
