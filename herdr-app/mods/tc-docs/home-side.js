// The page's right side: how today went, the last weeks' commits, and what's left of the plan's limits.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { KINDS, dayOf } from "./shared/activity.js";
import { clock, thousands } from "./shared/format.js";
import { kindColor, kindIcon } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { figures } from "./shared/figures.js";
import { shownTitle } from "./shared/decision.js";
import { CardParts } from "./shared/hover-card.js";
import { TEXT, lookOf, mix } from "./shared/look.js";
import { DRIFT, NO_FILL, isStill } from "./shared/motion.js";
import { only } from "./shared/projects.js";
import { down, stretched } from "./shared/shapes.js";
import { shippedOn } from "./shared/shipped.js";
import { tipOn } from "./shared/tip.js";
import { decidedOn, docsOn } from "./shared/today.js";
import { WEEKS, cardOf, countOf, strengths, weeksOf } from "./home-grid.js";
import { weekIn } from "./home-repos.js";
import { heading, rows, section } from "./home-parts.js";
import {
  DOT,
  LIMIT,
  MONTH,
  SMALL,
  STACK,
  STACKS,
  STACKS_MOST,
  ahead,
  dayFill,
  gridOf,
  limitFill,
  limitText,
} from "./home-style.js";
import {
  budgetLine,
  dayIndex,
  dollars,
  markTip,
  paceOf,
  shortDay,
  standing,
  timeOf,
  until,
  whenSoon,
  windowLine,
} from "./shared/usage.js";

// What went wrong and has all passed again since says so, or the count would worry you over nothing.
const WORDS = {
  shipped: () => "shipped",
  decided: () => "decided",
  wrong: (all) => (all.every((entry) => entry.fixed) ? "failed, fixed" : "went wrong"),
  read: (_all, n) => (n === 1 ? "doc" : "docs"),
};
// How many of a kind there were, where that isn't how many entries: a decision can be written down twice, and twenty at once.
const MANY = {
  shipped: ({ entries }, now) => shippedOn(entries, now).length,
  decided: ({ decisions }, now) => decidedOn(decisions, now).length,
  read: ({ entries }, now) => docsOn(entries, now).length,
};

// ---- today

const HOUR = 3_600_000;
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
    return { id, n, says: WORDS[id](all, n) };
  }).filter(({ n }) => n);
  const hours = hoursOf(entries, now),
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
      .gap(4)
      .children(
        counts.map(({ id, n, says }) =>
          h_flex()
            .w(Math.floor((room - 4) / 2))
            .flex_none()
            .h(22)
            .gap(10)
            .items_center()
            .child(kindIcon(t, id))
            .child(
              h_flex()
                .gap(4)
                .child(div().font_semibold().text_color(t.foreground).child(figures(n, TEXT)))
                .child(div().text_color(t.muted).child(says)),
            ),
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
    top: v_flex().child(div().font_semibold().child(title)).child(div().text_color(t.muted).child(says)),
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

// ---- the limits

// One bar: how much is used, with a mark at now, where an even pace would be. So a bar short of the mark has room to spare.
// `line` says both under it, in amber where it `warns`, and `why` is the mark's tooltip, as `from` is the one of what `says`.
// With a limit past what you aim for, the bar has a gap where the aim is: `aim` is its share, and `beyond` how full the rest is.
// `used` is null until it's known.
function limit(
  t,
  room,
  { id, name, used, says, pace = null, line = null, warns = false, why = null, from = null, aim = 1, beyond = 0 },
) {
  const first = aim < 1 ? Math.round((room - GAP) * aim) : room;
  return (
    v_flex()
      .id(`limit-${id}`)
      .gap(6)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .child(div().flex_none().text_color(t.muted).child(name))
          .child(div().flex_1())
          .when(used !== null, (e) =>
            e.child(
              div()
                .flex_none()
                .font_semibold()
                .text_color(limitText(t, used))
                .child(figures(`${used}%`, TEXT)),
            ),
          )
          .when(Boolean(says), (e) =>
            e.child(
              div()
                .id(`limit-${id}-says`)
                .flex_none()
                .text_color(t.dim)
                .child(says)
                .map(tipOn(t, `limit-${id}-says`, from)),
            ),
          ),
      )
      // The mark has the page's color round it, so it's never lost beside a gap.
      .child(
        v_flex()
          .id(`limit-${id}-pace`)
          .gap(6)
          .map(tipOn(t, `limit-${id}-pace`, why))
          .child(
            h_flex()
              .relative()
              .h(LIMIT)
              .w(room)
              .gap(GAP)
              .children(cells(t, `limit-${id}-bar`, first, used, id === WEEK ? 7 : 1))
              .when(aim < 1, (e) => e.child(track(t, `limit-${id}-beyond`, room - GAP - first, used, beyond)))
              .when(Boolean(pace), (e) =>
                e.child(
                  div()
                    .id(`limit-${id}-even`)
                    .absolute()
                    .top(-3)
                    .left(Math.min(first - 2, Math.round((first * pace.gone) / 100)) - 1)
                    .w(4)
                    .h(LIMIT + 6)
                    .px(1)
                    .bg(t.background)
                    .child(div().size_full().rounded(1).bg(t.muted)),
                ),
              ),
          )
          .when(Boolean(line), (e) =>
            e.child(
              div()
                .w(room)
                .text_size(SMALL)
                .text_color(warns ? limitText(t, 100) : t.dim)
                .child(line),
            ),
          ),
      )
  );
}

// The gap where the aim is, wide enough to show at any scale.
const GAP = 3;
// What's used is lit glass: its color a step lighter at the top, where the light falls on it, and darker where it ends.
const lit = (color) => stretched(LIMIT, LIMIT / 2, down(mix(color, "#ffffff", 0.24), mix(color, "#000000", 0.16)));
const track = (t, id, wide, used, share) =>
  div()
    .h(LIMIT)
    .w(wide)
    .flex_none()
    .rounded(LIMIT / 2)
    .bg(lookOf(t).rule)
    .child(
      div()
        .id(id)
        .relative()
        .h(LIMIT)
        .children(share > 0 ? lit(limitFill(t, used)) : [])
        .w(share > 0 ? Math.max(LIMIT, Math.round(wide * share)) : 0)
        .when(!isStill(), (e) => e.transition("width", DRIFT)),
    );
// The week's in seven, a seventh of the limit each, so a day's even share is something you can see: the mark for an even pace moves
// one along each day. Each starts on a whole pixel.
const WEEK = "7d";
function cells(t, id, room, used, many) {
  const starts = Array.from({ length: many + 1 }, (_, i) => Math.round(((room + GAP) * i) / many)),
    full = (Math.min(used, 100) * many) / 100;
  return starts
    .slice(1)
    .map((end, i) =>
      track(t, many > 1 ? `${id}-${i + 1}` : id, end - GAP - starts[i], used, Math.max(0, Math.min(1, full - i))),
    );
}

// A plan's window as its bar.
function windowBar({ id, name, used, resets }, now) {
  const time = timeOf({ id, resets }),
    pace = time && paceOf({ used, ...time }, now),
    bar = { id, name, used, says: resets ? `resets in ${until(resets, now)}` : "" };
  return pace
    ? {
        ...bar,
        pace,
        line: windowLine({ used }, pace, time, whenSoon),
        warns: pace.out !== null,
        why: markTip(pace, { passed: "Time gone", uses: { label: "Used", value: `${used}%` } }),
      }
    : bar;
}

// A budget as its bar, or with nothing counted yet, its name alone.
const FROM = { title: "Claude Code on this computer", under: "At list prices, so the bill can differ" };
function budgetBar(budget, counted, now) {
  const { aim, limit, every } = budget,
    bar = { id: every, name: `This ${every}`, aim: limit ? aim / limit : 1 };
  if (!counted) return { ...bar, used: null, says: "not counted yet", from: FROM };
  const { dollars: spent, at } = counted,
    it = standing(budget, spent, now),
    { pace } = it,
    used = Math.floor(it.used + 1e-9),
    sum = { ...bar, used, says: `about ${dollars(spent)} of ${dollars(aim)}`, from: FROM, beyond: it.beyond };
  // One from another day says so and gives no pace, which would set old dollars against today.
  if (dayOf(at) !== dayOf(now)) return { ...sum, line: `Last counted ${shortDay(at)}` };
  const why =
    pace &&
    markTip(pace, {
      passed: "Weekdays gone",
      uses: { label: "Spent", value: `about ${dollars(spent)} of ${dollars(aim)}` },
      over: it.over !== null,
    });
  const past = limit ? `Past the gap, the bar goes up to your ${dollars(limit)} limit` : null;
  return {
    ...sum,
    pace,
    line: budgetLine(budget, spent, it, now),
    warns: it.over !== null || Boolean(pace?.out),
    why: why && past ? { ...why, under: [...why.under, past] } : why || past,
  };
}

export function usage(view) {
  const { windows, budget, spent } = view,
    { side: room } = view.at,
    now = Date.now();
  const limits = windows.length
    ? windows.map((one) => windowBar(one, now))
    : budget
      ? [budgetBar(budget, spent, now)]
      : [];
  return limits.length
    ? (t) =>
        section(
          "usage",
          heading(t, "usage", "Usage"),
          rows(0)
            .gap(12)
            .text_size(TEXT)
            .children(limits.map((row) => limit(t, room, row))),
        )
    : null;
}
