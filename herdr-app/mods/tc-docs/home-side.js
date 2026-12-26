// The last weeks' commits, in the page's side column.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { thousands } from "./shared/format.js";
import { figures } from "./shared/figures.js";
import { CardParts } from "./shared/hover-card.js";
import { TEXT } from "./shared/look.js";
import { NO_FILL } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { isHere, only } from "./shared/projects.js";
import { WEEKS, cardOf, countOf, strengths, weeksOf } from "./home-grid.js";
import { weekIn } from "./home-repos.js";
import { heading, section } from "./home-parts.js";
import { MONTH, SMALL, ahead, dayFill, gridOf } from "./home-style.js";
import { dayIndex } from "./shared/usage.js";

const CARD_GAP = 4;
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
      .child(div().font_semibold().child(title))
      .child(div().text_color(t.muted).child(pretty(says))),
    body: [
      rows.length > 0 &&
        v_flex()
          .gap(2)
          .children(
            rows.map(([name, n]) =>
              h_flex()
                .items_start()
                .gap(12)
                .child(div().flex_1().min_w(0).child(name))
                .child(div().flex_none().text_color(t.muted).child(figures(n, TEXT))),
            ),
          ),
    ],
  });

// Of the lane or project that's shown, or of all.
export const daysOf = ({ commits: { days } }) => {
  const name = only();
  return name
    ? Object.fromEntries(
        Object.entries(days).map(([day, repos]) => [
          day,
          Object.fromEntries(Object.entries(repos).filter(([repo]) => isHere(repo, name))),
        ]),
      )
    : days;
};
export const hasCommits = (view) => Boolean(view.commits) && weeksOf(daysOf(view), Date.now()).some(countOf);
export function commits(t, view) {
  const weeks = view.commits ? weeksOf(daysOf(view), Date.now()) : [],
    sum = view.commits ? [...weekIn(daysOf(view), Date.now()).values()].reduce((all, n) => all + n, 0) : 0; // The same seven days as Repos has.
  if (!weeks.some(countOf)) return null;
  const strength = strengths(weeks),
    at = gridOf(view.at.side, WEEKS),
    fill = (count) => dayFill(t, strength(count));
  // A month's name shows only where the next one, or "Now", leaves it room.
  const starts = weeks.flatMap(({ month }, week) => (month ? [{ month, left: at.left(week) }] : [])),
    months = starts.filter(({ left }, i) => left + MONTH <= Math.min(at.months, starts[i + 1]?.left ?? Infinity));
  // Every other day is named, always with today among them. Its name and "Now" are the bright ones, and cross at today.
  const weekday = dayIndex(Date.now());
  // One card for all of them, above the grid and as wide, so it never covers a day and stays put while the pointer moves.
  // What opens it starts a little above the squares, which keeps the card's edge off them.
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
                  { width: at.wide - from },
                ),
              ),
          ),
      )
      .child(
        div()
          .relative()
          .h(22)
          .children(months.map(({ month, left }) => under().left(left).child(month)))
          .child(under().right(0).text_color(t.foreground).child("Now")),
      ),
  );
}
