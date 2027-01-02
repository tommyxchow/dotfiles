// Recent Activity and the last weeks' commits, in the page's side column.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { activityTime, entryLine, entrySays } from "./shared/day-line.js";
import { allSays, dayRows } from "./shared/day-rows.js";
import { openActivity } from "./shared/open-page.js";
import { drawnPx } from "./shared/lines.js";
import { here, inRepo, projectIn, usualIn } from "./shared/projects.js";
import { GAP, INDENT_PX } from "./shared/row.js";
import { tipOn } from "./shared/tip.js";
import { thousands } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { CardParts } from "./shared/hover-card.js";
import { TEXT, textStyle, distance } from "./shared/look.js";
import { NO_FILL } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { WEEKS, cardOf, countOf, shadesOf, weeksOf } from "./home-grid.js";
import { daysOf, weekIn } from "./home-repos.js";
import { LINE_PAD, heading, rows, section } from "./home-parts.js";
import { MONTH, SMALL, ahead, dayFill, gridOf } from "./home-style.js";
import { dayIndex } from "./shared/usage.js";

// As many as To review shows at first. Activity already grouped the log as it was read.
const RECENT = 5;
export function activity(view) {
  const now = Date.now(),
    stories = here(view.log.made?.stories ?? [], projectIn),
    latest = dayRows(stories, { now, fill: RECENT, most: RECENT }),
    shown = view.rest.keepAll(`activity ${view.scope}`, latest, (row) => row.key);
  if (!shown.length) return null;
  const usual = usualIn(
      view.rest,
      "activity",
      shown.map(({ entry }) => projectIn(entry)),
    ),
    lines = shown.map((row) => {
      const time = activityTime(row.at, now),
        place = inRepo(row.entry, true, usual),
        count = allSays([row.entry, ...row.more]),
        says = entrySays(row, { room: view.at.side - INDENT_PX, place, count }, time);
      return { row, time, says };
    });
  view.lists("activity", () =>
    lines.map(({ time, says }) => ({
      mark: true,
      gap: GAP,
      up: LINE_PAD,
      lines: [drawnPx(says.title, TEXT)],
      end: drawnPx(time, TEXT),
    })),
  );
  return (t, { show }) =>
    section(
      "activity",
      heading(t, "activity", "Activity", null, { says: "See all", go: (cx) => show("activity", cx) }),
      rows(
        LINE_PAD,
        ...lines.map(({ row, time, says }, i) => {
          const id = `activity-${row.key}`;
          return entryLine(t, id, row, { says, time, last: i === lines.length - 1, open: openActivity })
            .mx(-distance.side)
            .map(tipOn(t, id, row.title || row.entry.title, { cut: TEXT }));
        }),
      ),
    );
}

const CARD_GAP = 4,
  MONTH_ROW = 22;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A day's square. One still to come is only an edge.
function square(t, { day, is, count }, { size, round }, fill) {
  const el = div().id(`square-${day}`).size(size).flex_none().rounded(round).border_1();
  return (is === "ahead" ? el.border_color(ahead(t)) : el.bg(fill(count)).border_color(NO_FILL)).hover((s) =>
    s.border_color(t.foreground),
  );
}
// A week of them. Each day takes the gap after it too, and Monday the one above, so wherever the pointer is on the grid
// the card is about a day beside it, never the last one it was on.
const column = (t, view, days, at, wide, fill) =>
  v_flex()
    .w(wide)
    .children(
      days.map((one, i) =>
        div()
          .id(`day-${one.day}`)
          .flex_none()
          .h((i ? 0 : CARD_GAP) + (i < 6 ? at.pitch : at.size))
          .pt(i ? 0 : CARD_GAP)
          .on_hover((over, cx) => {
            if (over) view.point(one.day, cx);
          })
          .child(square(t, one, at, fill)),
      ),
    );
const dayCard = (t, { title, says, rows }) =>
  new CardParts({
    top: v_flex()
      .child(div().map(textStyle.section).child(title))
      .child(div().text_color(t.muted).child(pretty(says))),
    body: [
      rows.length > 0 &&
        v_flex()
          .gap(distance.set)
          .children(
            rows.map(([name, n]) =>
              h_flex()
                .items_start()
                .gap(distance.blocks)
                .child(div().flex_1().min_w(0).child(name))
                .child(div().flex_none().text_color(t.muted).child(figures(n, TEXT))),
            ),
          ),
    ],
  });

export const hasCommits = (view) => Boolean(view.commits) && weeksOf(daysOf(view), Date.now()).some(countOf);
export function commits(t, view) {
  const weeks = view.commits ? weeksOf(daysOf(view), Date.now()) : [],
    sum = view.commits ? [...weekIn(daysOf(view), Date.now()).values()].reduce((all, n) => all + n, 0) : 0; // The same seven days as Repos has.
  if (!weeks.some(countOf)) return null;
  const strength = shadesOf(weeks),
    at = gridOf(view.at.side, WEEKS),
    fill = (count) => dayFill(t, strength(count));
  // A month's name shows only where the next one, or "Now", leaves it room.
  const starts = weeks.flatMap(({ month }, week) => (month ? [{ month, left: at.left(week) }] : [])),
    months = starts.filter(({ left }, i) => left + MONTH <= Math.min(at.months, starts[i + 1]?.left ?? Infinity));
  // Every other day is named, always with today among them. Its name and "Now" are the bright ones, and cross at today.
  const weekday = dayIndex(Date.now());
  // Commits ends the column. Prefer the empty space below its months, leaving the project rows above it in sight.
  // One card stays put as the pointer moves. The small gap above the squares keeps it clear when it has to flip.
  const from = at.left(0),
    pointed = () => weeks.flatMap(({ days }) => days).find(({ day }) => day === view.day());
  const squares = div()
    .relative()
    .w(at.wide - from)
    .h(at.tall + CARD_GAP)
    .children(
      weeks.map(({ days }, week) =>
        column(t, view, days, at, week < WEEKS - 1 ? at.left(week + 1) - at.left(week) : at.size, fill)
          .absolute()
          .top(0)
          .left(at.left(week) - from),
      ),
    );
  const under = () => div().absolute().top(5).whitespace_nowrap();
  return section(
    "commits",
    heading(
      t,
      "commits",
      "Commits",
      !view.commits.current ? null : sum ? `${thousands(sum)} in 7 days` : "none in 7 days",
      { says: "Open Analytics", go: (cx) => view.show("analytics", cx) },
    ),
    div()
      .w(at.wide)
      .text_size(SMALL)
      .text_color(t.dim)
      .child(
        div()
          .relative()
          .h(at.tall)
          .children(
            DAYS.flatMap((name, i) =>
              i % 2 === weekday % 2
                ? [
                    h_flex()
                      .absolute()
                      .left(0)
                      .top(i * at.pitch)
                      .h(at.size)
                      .items_center()
                      .when(i === weekday, (e) => e.text_color(t.foreground))
                      .child(name),
                  ]
                : [],
            ),
          )
          .child(
            div()
              .absolute()
              .top(-CARD_GAP)
              .left(from)
              .child(
                view.cards.card(
                  "commits",
                  t,
                  squares,
                  () => {
                    const day = pointed();
                    return day ? dayCard(t, cardOf(day, Date.now())) : null;
                  },
                  { width: at.wide - from, below: true, clear: MONTH_ROW },
                ),
              ),
          ),
      )
      .child(
        div()
          .relative()
          .h(MONTH_ROW)
          .children(months.map(({ month, left }) => under().left(left).child(month)))
          .child(under().right(0).text_color(t.foreground).child("Now")),
      ),
  );
}
