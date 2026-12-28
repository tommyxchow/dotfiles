// What a request that needs you shows under its words, the same in the Inbox and on Home: what to paste, and the steps. `tall` is a line's height there.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { codeFont, codeWordsPx } from "./code-font.js";
import { textPx } from "./lines.js";
import { TEXT, lookOf, typeSize } from "./look.js";
import { pretty } from "./pretty.js";
import { tipOn } from "./tip.js";

// What Copy takes, as it is: its first lines, each cut where the row ends, with all of it on hover.
const PASTED_MOST = 4;
export function pasted(t, name, words, { tall }) {
  const lines = words.trim().split(/\r?\n/),
    more = lines.length - PASTED_MOST;
  return v_flex()
    .id(`${name}-pasted`)
    .mt(6)
    .px(8)
    .py(6)
    .rounded(lookOf(t).corner)
    .bg(t.selected)
    .map(codeFont())
    .text_size(typeSize.small)
    .children(
      lines.slice(0, more === 1 ? PASTED_MOST + 1 : PASTED_MOST).map((line, i) =>
        div()
          .id(`${name}-pasted-${i}`)
          .min_w(0)
          .truncate()
          .line_height(`${tall}px`)
          .child(line || "\u00a0")
          .map(
            tipOn(t, `${name}-pasted-${i}`, line && { title: line, whole: true }, { cut: TEXT, px: codeWordsPx(line) }),
          ),
      ),
    )
    .when(more > 1, (el) =>
      el.child(div().line_height(`${tall}px`).text_color(t.muted).child(`and ${more} more lines`)),
    );
}

// In the order you do them, each with its number in a column of its own.
export const stepList = (t, name, all, { tall, size = TEXT }) =>
  v_flex()
    .id(`${name}-steps`)
    .pt(6)
    .gap(4)
    .text_size(size)
    .children(
      all.map((one, i) =>
        h_flex()
          .items_start()
          .gap(6)
          .line_height(`${tall}px`)
          .child(
            div()
              .w(textPx(String(all.length), size) + 6)
              .flex_none()
              .text_color(t.muted)
              .child(`${i + 1}.`),
          )
          .child(div().flex_1().min_w(0).text_color(t.foreground).child(pretty(one))),
      ),
    );
