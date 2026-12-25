// The newest that shipped, in words. Activity has all of it, with each one's story.

import { div } from "gpui-kit";
import { dayOf } from "./shared/activity.js";
import { entryMenu } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { clock, day, daysAgo, longDay } from "./shared/format.js";
import { drawnPx, textPx, wide } from "./shared/lines.js";
import { leftOut, projectIn, usualIn } from "./shared/projects.js";
import { TEXT } from "./shared/look.js";
import { shippedIn, shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { putOut } from "./shared/motion.js";
import { tookSays } from "./shared/ship-times.js";
import { LINE_PAD, heading, line, placeIn, placePx, rows, section } from "./home-parts.js";

// The newest that shipped, by day, as [{ at, rows }] with no more than `most` rows in all.
const byDay = (entries, most) =>
  [...Map.groupBy(shippedIn(entries, most), ({ entry }) => dayOf(entry.at)).values()].map((rows) => ({
    at: rows[0].entry.at,
    rows,
  }));
// "Yesterday", or a day by its name and date.
const dayName = (at, now) => (daysAgo(at, now) === 1 ? "Yesterday" : longDay(at));

const AREA_MOST = 92;
export function shipped(view) {
  const told = ({ repo }, area) => repo?.toLowerCase() === area.toLowerCase(); // Its first column can be the project already.
  const now = Date.now(),
    days = byDay(view.log.entries, view.at.rows.shipped),
    room = view.at.main;
  if (!days.length) return null;
  const today = daysAgo(days[0].at, now) <= 0,
    says = today ? `${shippedOn(view.log.entries, now).length} today` : dayName(days[0].at, now),
    usual = usualIn(
      view.rest,
      "shipped",
      days.flatMap(({ rows: some }) => some.map((row) => projectIn(row.entry))),
    );
  const area = Math.min(
      AREA_MOST,
      Math.max(...days.flatMap(({ rows: some }) => some.map((row) => textPx(row.area, TEXT) + 2))),
    ),
    left = room - area - 10;
  const row = (t, { entry, area: about, words }) => {
    const id = `shipped-${entry.id}`,
      at = clock(entry.at);
    // With the project where the row leaves it out.
    const under = [entry.took && tookSays(entry.took), leftOut(projectIn(entry), false, usual)]
      .filter(Boolean)
      .join(", ");
    return line(t, id, () => openActivity(`shipped/${entry.id}`))
      .map(entryMenu(entry, (cx) => putOut(t, cx)))
      .map(
        tipOn(
          t,
          id,
          wide(words, TEXT) > left - wide(at, TEXT) - 10 - (told(entry, about) ? 0 : placePx(entry, usual))
            ? { title: words, under }
            : under,
        ),
      )
      .child(div().w(area).flex_none().truncate().text_color(t.dim).child(about))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(words))
      .children(told(entry, about) ? [] : placeIn(t, entry, usual))
      .child(div().flex_none().text_color(t.dim).child(at));
  };
  view.lists?.("shipped", () =>
    days.flatMap(({ at, rows: some }, i) => [
      ...(i ? [{ lines: [drawnPx(dayName(at, now), TEXT)], up: 10, low: 4 }] : []),
      ...some.map(({ entry, area: about, words }) => ({
        tag: area,
        lines: [drawnPx(words, TEXT)],
        end: drawnPx(clock(entry.at), TEXT) + (told(entry, about) ? 0 : placePx(entry, usual)),
        up: LINE_PAD,
      })),
    ]),
  );
  // The same number as Today beside it, HQ's row and Activity's filter. On a day with nothing yet, that of the last one that had something.
  return (t) =>
    section(
      "shipped",
      heading(t, "shipped", "Shipped", says, {
        says: "See all",
        go: () => openActivity("shipped"),
      }),
      rows(
        LINE_PAD,
        ...days.flatMap(({ at, rows: some }, i) => [
          ...(i
            ? [
                div()
                  .id(`shipped-day-${dayOf(at)}`)
                  .pt(10)
                  .pb(4)
                  .text_color(t.dim)
                  .child(dayName(at, now)),
              ]
            : []),
          ...some.map((one) => row(t, one)),
        ]),
      ),
    );
}
