// One piece of work in Activity, in the sidebar and on Home.
import { h_flex } from "gpui-base";
import { entryMenu, joint, kindIcon } from "./activity-view.js";
import { titleIn } from "./day-rows.js";
import { figures, figuresPx } from "./figures.js";
import { agoShort } from "./format.js";
import { shortTitleOf } from "./gist.js";
import { textPx } from "./lines.js";
import { ICON, ROW, TEXT, lookOf } from "./look.js";
import { lights, putOut } from "./motion.js";
import { GAP, iconFirst, line } from "./row.js";
import { shortDay } from "./usage.js";

const COUNT_GAP = 5; // About a space between the title and how many changes it covers.
export const NAME_LEAST = 90; // About a dozen letters.
export const activityTime = (at, now) => (now - at < 86_400_000 ? agoShort(at, now) : shortDay(at));

export function entrySays({ entry, title }, { room, place, count }, time) {
  // A project and a count are in the card too. Keep them here while there's enough title to tell the rows apart.
  let wide = room - GAP - Math.max(figuresPx("59m", TEXT), figuresPx("now", TEXT), figuresPx(time, TEXT));
  if (count) {
    const px = COUNT_GAP + figuresPx(count, TEXT) + GAP;
    if (wide - px >= NAME_LEAST) wide -= px;
    else count = "";
  }
  if (place) {
    const px = COUNT_GAP + textPx(place, TEXT);
    if (wide - px >= NAME_LEAST) wide -= px;
    else place = "";
  }
  return { place, count, title: title ? titleIn(entry, title, wide) : shortTitleOf(entry, wide) };
}

export function entryLine(
  t,
  id,
  { entry, kind },
  { says: { place, count, title: short }, time, last, open, leave = (_cx) => {} },
) {
  return (
    h_flex()
      .id(id)
      .h(ROW)
      .px(8)
      .gap(GAP)
      .items_center()
      .rounded(lookOf(t).corner)
      .cursor_pointer()
      .map(lights(t, id))
      .on_click((_e, cx) => {
        leave(cx);
        open(entry.id);
      })
      .map(
        entryMenu(entry, (cx) => {
          leave(cx);
          putOut(t, cx);
        }),
      )
      .child(
        iconFirst(
          h_flex()
            .relative()
            .h_full()
            .w(ICON)
            .items_center()
            .children(joint(t, { last, top: (ROW - ICON) / 2 }))
            .child(kindIcon(t, kind)),
        ).h_full(),
      )
      // A title that's cut fills its place, so the two gaps say which side the count belongs to.
      .child(
        h_flex()
          .flex_1()
          .min_w(0)
          .gap(COUNT_GAP)
          .items_center()
          .child(line(short).min_w(0))
          .when(Boolean(place), (el) => el.child(line(place).flex_none().text_color(lookOf(t).faint)))
          .when(Boolean(count), (el) =>
            el.child(line(figures(count, TEXT)).id(`${id}-more`).flex_none().text_color(lookOf(t).faint)),
          ),
      )
      .child(
        line(figures(time, TEXT))
          .when(Boolean(count), (one) => one.ml(GAP))
          .flex_none()
          .text_color(lookOf(t).faint),
      )
  );
}
