// The destination of a doc's arrow, from the same title, project and short line as the Docs list.
import { div, image } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { aboutOf } from "./about.js";
import { gist } from "./docs.js";
import { selectable } from "./shared/select.js";
import { EVERYDAY } from "./shared/lanes.js";
import { THUMB, THUMB_GAP } from "./shared/thumbs.js";
import { distance, lookOf, textStyle } from "./shared/look.js";
import { within } from "./shared/page.js";

export function turnCard(t, id, { doc, part }, project, picture) {
  const { stands, line, about } = aboutOf(doc),
    detail = stands || line || about || gist(doc);
  const words = v_flex()
    .flex_1()
    .min_w(0)
    .gap(distance.set)
    .child(
      h_flex()
        .items_center()
        .gap(distance.next)
        .text_color(t.muted)
        .child(
          div()
            .flex_none()
            .map(textStyle.label)
            .child(id === "turn-back" ? "Previous  ←" : "Next  →"),
        )
        .child(
          div()
            .min_w(0)
            .flex_1()
            .truncate()
            .child(part ?? ""),
        )
        .child(
          div()
            .min_w(0)
            .truncate()
            .child(project || EVERYDAY),
        ),
    )
    .child(
      div()
        .map(textStyle.title)
        .child(selectable(`${id}-title`, doc.title)),
    )
    .when(Boolean(detail), (el) => el.child(div().truncate().text_color(t.muted).child(detail)));
  const row = h_flex().items_center().gap(THUMB_GAP).child(words);
  if (!picture) return row;
  const { wide, high } = picture.size ? within(picture.size, THUMB.wide, THUMB.high) : THUMB;
  return row.child(image(picture.path).flex_none().w(wide).h(high).rounded(lookOf(t).corner));
}
