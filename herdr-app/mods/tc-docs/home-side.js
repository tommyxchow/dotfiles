// The page's right side: how today went and the last weeks' commits.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { KINDS } from "./shared/activity.js";
import { clock, thousands } from "./shared/format.js";
import { kindColor, kindIcon } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { figures, figuresPx } from "./shared/figures.js";
import { shownTitle } from "./shared/decision.js";
import { CardParts } from "./shared/hover-card.js";
import { textPx } from "./shared/lines.js";
import { ICON, TEXT, lookOf } from "./shared/look.js";
import { NO_FILL } from "./shared/motion.js";
import { pretty } from "./shared/pretty.js";
import { only } from "./shared/projects.js";
import { shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn, docsOn } from "./shared/today.js";
import { WEEKS, cardOf, countOf, strengths, weeksOf } from "./home-grid.js";
import { weekIn } from "./home-repos.js";
import { heading, section } from "./home-parts.js";
import { DOT, MONTH, SMALL, STACK, STACKS, STACKS_MOST, ahead, dayFill, gridOf } from "./home-style.js";
import { dayIndex } from "./shared/usage.js";

// What went wrong and has all passed again since says so, or the count would worry you over nothing.
const WORDS = {
  shipped: () => "Shipped",
  decided: () => "Decided",
  wrong: (all) => (all.every((entry) => entry.fixed) ? "Failed, fixed" : "Went wrong"),
  read: () => "Docs",
};
// How many of a kind there were, where that isn't how many entries: a decision can be written down twice, and twenty at once.
const MANY = {
  shipped: ({ entries }, now) => shippedOn(entries, now).length,
  decided: ({ decisions }, now) => decidedOn(decisions, now).length,
  read: ({ entries }, now) => docsOn(entries, now).length,
};

// ---- today

const HOUR = 3_600_000;
// How wide each count is: all in one line where they fit, or else two side by side, or one under another. Its number is at its own right edge,
// so a full line ends where the chart under it does. `COUNT_MOST` keeps a number near its word, so one alone, or two on a wide page, end before that.
const COUNT_GAP = 10,
  COUNT_MOST = 288,
  APART = 40, // Between two of them, or a number reads as the next one's. In little room it's `APART_LEAST`.
  APART_LEAST = 24;
export function countWidths(counts, width) {
  const room = Math.floor(width),
    many = counts.length,
    least = Math.max(...counts.map(({ says, n }) => ICON + 2 * COUNT_GAP + textPx(says, TEXT) + figuresPx(n, TEXT))),
    fits = (columns) => columns * least + (columns - 1) * APART_LEAST <= room,
    columns = many > 2 && fits(many) ? many : fits(2) ? 2 : 1,
    apart = columns > 1 ? Math.min(APART, Math.floor((room - columns * least) / (columns - 1))) : 0,
    free = room - (columns - 1) * apart,
    wide = Math.min(COUNT_MOST, Math.floor(free / columns));
  // The last in a line has the pixels that are left over.
  const widths = counts.map((_, i) =>
    i % columns === columns - 1 ? Math.min(COUNT_MOST, free - (columns - 1) * wide) : wide,
  );
  return { widths, columns, apart, least };
}
// The hours the strip runs over: from the day's first entry to now, and never fewer than four, so one entry isn't a whole axis.
export function hoursOf(entries, now) {
  const first = Math.min(...entries.map((entry) => entry.at)),
    from = new Date(Math.min(first, now)).setMinutes(0, 0, 0),
    to = new Date(now).setMinutes(60, 0, 0),
    hours = Math.round((to - from) / HOUR);
  return hours < 4 ? { from: Math.max(new Date(now).setHours(0, 0, 0, 0), to - 4 * HOUR), to } : { from, to };
}
// Where each entry's dot goes, one on another where they share a spot: { entry, left, up }.
export function dotsOf(entries, { from, to }, width) {
  const piles = new Map(),
    span = Math.max(to - from, HOUR);
  const dots = [...entries]
    .sort((a, b) => a.at - b.at)
    .map((entry) => {
      const spot = Math.min(
          Math.floor((width - DOT) / STACK),
          Math.max(0, Math.round((((entry.at - from) / span) * (width - DOT)) / STACK)),
        ),
        up = piles.get(spot) ?? 0;
      piles.set(spot, up + 1);
      return { entry, left: spot * STACK, up };
    });
  return { dots, tallest: Math.max(0, ...piles.values()) };
}

// By when the day starts and ends, since writing out each entry's date took most of a draw with a long log.
const isToday = (now) => {
  const from = new Date(now).setHours(0, 0, 0, 0),
    to = new Date(now).setHours(24, 0, 0, 0);
  return ({ at }) => at >= from && at < to;
};
export const hasToday = (view) => view.log.entries.some(isToday(Date.now()));
export function today(t, view) {
  const now = Date.now(),
    entries = view.log.entries.filter(isToday(now)),
    { side: room } = view.at;
  if (!entries.length) return null;
  const counts = KINDS.map(({ id }) => {
    const said = entries.filter((entry) => entry.kind === id),
      open = said.filter((entry) => !entry.fixed),
      all = id === "wrong" && open.length ? open : said, // One that passed again isn't wrong any more.
      n = MANY[id]?.(view.log, now) ?? all.length;
    return { id, n, says: WORDS[id](all) };
  }).filter(({ n }) => n);
  const { widths, apart } = countWidths(counts, room),
    hours = hoursOf(entries, now),
    { dots, tallest } = dotsOf(entries, hours, room),
    tall = Math.min(STACKS_MOST, Math.max(STACKS, tallest * STACK)),
    step = tallest > 1 ? Math.min(STACK, (tall - DOT) / (tallest - 1)) : STACK;
  const span = (hours.to - hours.from) / HOUR,
    every = Math.max(1, Math.ceil(span / Math.floor(room / 76))),
    marks = Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => i * every).filter(
      (h) => h * (room / span) <= room - 34,
    );
  return section(
    "today",
    heading(t, "today", "Today", null, { says: "See all", go: () => openActivity("all") }),
    h_flex()
      .mt(3)
      .mb(6)
      .flex_wrap()
      .gap_x(apart)
      .gap_y(4)
      .children(
        counts.map(({ id, n, says }, i) =>
          h_flex()
            .w(widths[i])
            .flex_none()
            .h(22)
            .gap(COUNT_GAP)
            .items_center()
            .child(kindIcon(t, id))
            .child(div().flex_1().min_w(0).truncate().text_color(t.muted).child(says))
            .child(div().flex_none().font_semibold().text_color(t.foreground).child(figures(n, TEXT))),
        ),
      ),
    div()
      .relative()
      .h(tall + 24)
      .w(room)
      .children(
        dots.map(({ entry, left, up }) =>
          div()
            .id(`dot-${entry.id}`)
            .absolute()
            .left(left)
            .top(tall - DOT - 1 - up * step)
            .size(DOT)
            .rounded_full()
            .bg(kindColor(t, entry.kind))
            .cursor_pointer()
            .map(tipOn(t, `dot-${entry.id}`, { title: shownTitle(entry), under: clock(entry.at) }))
            .on_click((_e, cx) => {
              openActivity(entry.id);
              cx.notify();
            }),
        ),
      )
      .child(div().absolute().left(0).right(0).top(tall).h(1).bg(lookOf(t).rule))
      .children(
        marks.map((h) =>
          div()
            .absolute()
            .left(Math.round(h * (room / span)))
            .top(tall + 4)
            .text_size(SMALL)
            .text_color(t.dim)
            .whitespace_nowrap()
            .child(hourOf(hours.from + h * HOUR)),
        ),
      ),
  );
}
const hourOf = (at) => clock(at).replace(":00", "");

// ---- the last weeks' commits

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

// Of the project that's shown, or of all.
export const daysOf = ({ commits: { days } }) => {
  const name = only();
  return name
    ? Object.fromEntries(Object.entries(days).map(([day, repos]) => [day, repos[name] ? { [name]: repos[name] } : {}]))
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
