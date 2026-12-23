// The page's right side: how today went, the last weeks' commits, and what's left of the plan's limits.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { KINDS, dayOf } from "./shared/activity.js";
import { clock, daysAgo, longDay, thousands } from "./shared/format.js";
import { kindColor, kindIcon } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { figures } from "./shared/figures.js";
import { shownTitle } from "./shared/decision.js";
import { TEXT, lookOf } from "./shared/look.js";
import { DRIFT, NO_FILL, isStill } from "./shared/motion.js";
import { tipOn } from "./shared/tip.js";
import { WEEKS, cardOf, countOf, strengths, weeksOf } from "./home-grid.js";
import { weekIn } from "./home-repos.js";
import { heading, rows, section } from "./home-parts.js";
import { DOT, LIMIT, MONTH, SMALL, STACK, STACKS, STACKS_MOST, ahead, dayFill, gridOf, limitFill, limitText } from "./home-style.js";
import { dayIndex, dollars, markWords, paceOf, timeOf, until, windowLine } from "./home-usage.js";

// What went wrong and has all passed again since says so, or the count would worry you over nothing.
const WORDS = { shipped: () => "shipped", decided: () => "decided", wrong: (all) => (all.every((entry) => entry.fixed) ? "failed, fixed" : "went wrong"), read: (all) => (all.length === 1 ? "doc" : "docs") };

// ---- today

const HOUR = 3_600_000;
// The hours the strip runs over: from the day's first entry to now, and never fewer than four, so one entry isn't a whole axis.
export function hoursOf(entries, now) {
  const first = Math.min(...entries.map((entry) => entry.at)), from = new Date(Math.min(first, now)).setMinutes(0, 0, 0), to = new Date(now).setMinutes(60, 0, 0), hours = Math.round((to - from) / HOUR);
  return hours < 4 ? { from: Math.max(new Date(now).setHours(0, 0, 0, 0), to - 4 * HOUR), to } : { from, to };
}
// Where each entry's dot goes, one on another where they share a spot: { entry, left, up }.
export function dotsOf(entries, { from, to }, width) {
  const piles = new Map(), span = Math.max(to - from, HOUR);
  const dots = [...entries].sort((a, b) => a.at - b.at).map((entry) => {
    const spot = Math.min(Math.floor((width - DOT) / STACK), Math.max(0, Math.round((((entry.at - from) / span) * (width - DOT)) / STACK))), up = piles.get(spot) ?? 0;
    piles.set(spot, up + 1);
    return { entry, left: spot * STACK, up };
  });
  return { dots, tallest: Math.max(0, ...piles.values()) };
}

export function today(t, view) {
  const now = Date.now(), entries = view.log.entries.filter((entry) => dayOf(entry.at) === dayOf(now)), { side: room } = view.at;
  if (!entries.length) return null;
  const counts = KINDS.map(({ id }) => { const all = entries.filter((entry) => entry.kind === id); return { id, n: all.length, says: WORDS[id](all) }; }).filter(({ n }) => n);
  const hours = hoursOf(entries, now), { dots, tallest } = dotsOf(entries, hours, room), tall = Math.min(STACKS_MOST, Math.max(STACKS, tallest * STACK)), step = tallest > 1 ? Math.min(STACK, (tall - DOT) / (tallest - 1)) : STACK;
  const span = (hours.to - hours.from) / HOUR, every = Math.max(1, Math.ceil(span / Math.floor(room / 76))), marks = Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => i * every).filter((h) => h * (room / span) <= room - 34);
  return section("today", heading(t, "today", "Today", null, { says: "See all", go: () => openActivity() }),
    h_flex().mt(3).mb(6).flex_wrap().gap(4).children(counts.map(({ id, n, says }) => h_flex().w(Math.floor((room - 4) / 2)).flex_none().h(22).gap(10).items_center().child(kindIcon(t, id)).child(h_flex().gap(4).child(div().font_semibold().text_color(t.foreground).child(figures(n, TEXT))).child(div().text_color(t.muted).child(says))))),
    div().relative().h(tall + 24).w(room)
      .children(dots.map(({ entry, left, up }) => div().id(`dot-${entry.id}`).absolute().left(left).top(tall - DOT - 1 - up * step).size(DOT).rounded_full().bg(kindColor(t, entry.kind)).cursor_pointer()
        .map(tipOn(t, `dot-${entry.id}`, `${clock(entry.at)} ${shownTitle(entry)}`)).on_click((_e, cx) => { openActivity(entry.id); cx.notify(); })))
      .child(div().absolute().left(0).right(0).top(tall).h(1).bg(lookOf(t).rule))
      .children(marks.map((h) => div().absolute().left(Math.round(h * (room / span))).top(tall + 4).text_size(SMALL).text_color(t.dim).whitespace_nowrap().child(hourOf(hours.from + h * HOUR)))));
}
const hourOf = (at) => clock(at).replace(":00", "");

// ---- the last weeks' commits

const CARD_GAP = 4;
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// A day's square. One still to come is only an edge.
function square(t, { day, is, count }, { size, round }, fill) {
  const el = div().id(`square-${day}`).size(size).flex_none().rounded(round).border_1();
  return (is === "ahead" ? el.border_color(ahead(t)) : el.bg(fill(count)).border_color(NO_FILL)).hover((s) => s.border_color(t.foreground));
}
// A week of them. Each day takes the gap after it too, and Monday the one above, so wherever the pointer is on the grid
// the card is about a day beside it, never the last one it was on.
const column = (t, view, days, at, wide, fill) => v_flex().w(wide).children(days.map((one, i) => div().id(`day-${one.day}`).flex_none().h((i ? 0 : CARD_GAP) + (i < 6 ? at.pitch : at.size)).pt(i ? 0 : CARD_GAP)
  .on_hover((over, cx) => { if (over) view.point(one.day, cx); }).child(square(t, one, at, fill))));
const dayCard = (t, { title, says, rows }) => v_flex().gap(8)
  .child(v_flex().child(div().font_semibold().child(title)).child(div().text_color(t.muted).child(says)))
  .when(rows.length > 0, (e) => e.child(v_flex().gap(2).children(rows.map(([name, n]) => h_flex().items_start().gap(12).child(div().flex_1().min_w(0).child(name)).child(div().flex_none().text_color(t.muted).child(figures(n, TEXT)))))));

export function commits(t, view) {
  const weeks = view.commits ? weeksOf(view.commits.days, Date.now()) : [], sum = view.commits ? [...weekIn(view.commits.days, Date.now()).values()].reduce((all, n) => all + n, 0) : 0; // The same seven days as Repos has.
  if (!weeks.some(countOf)) return null;
  const strength = strengths(weeks), at = gridOf(view.at.side, WEEKS), fill = (count) => dayFill(t, strength(count));
  // A month's name shows only where the next one, or "Now", leaves it room.
  const starts = weeks.flatMap(({ month }, week) => (month ? [{ month, left: at.left(week) }] : [])), months = starts.filter(({ left }, i) => left + MONTH <= Math.min(at.months, starts[i + 1]?.left ?? Infinity));
  // Every other day is named, always with today among them. Its name and "Now" are the bright ones, and cross at today.
  const weekday = dayIndex(Date.now());
  // One card for all of them, above the grid and as wide, so it never covers a day and stays put while the pointer moves.
  // What opens it starts a little above the squares, which keeps the card's edge off them.
  const from = at.left(0), pointed = () => weeks.flatMap(({ days }) => days).find(({ day }) => day === view.day);
  const squares = div().relative().w(at.wide - from).h(at.tall + CARD_GAP)
    .children(weeks.map(({ days }, week) => column(t, view, days, at, week < WEEKS - 1 ? at.left(week + 1) - at.left(week) : at.size, fill).absolute().top(0).left(at.left(week) - from)));
  const under = () => div().absolute().top(5).whitespace_nowrap();
  return section("commits", heading(t, "commits", "Commits", !view.commits.current ? null : sum ? `${thousands(sum)} in 7 days` : "none in 7 days"),
    div().w(at.wide).text_size(SMALL).text_color(t.dim)
      .child(div().relative().h(at.tall)
        .children(DAYS.flatMap((name, i) => (i % 2 === weekday % 2 ? [h_flex().absolute().left(0).top(i * at.pitch).h(at.size).items_center().when(i === weekday, (e) => e.text_color(t.foreground)).child(name)] : [])))
        .child(div().absolute().top(-CARD_GAP).left(from).child(view.cards.card("commits", t, squares, () => { const day = pointed(); return day ? dayCard(t, cardOf(day, Date.now())) : null; }, { width: at.wide - from }))))
      .child(div().relative().h(22).children(months.map(({ month, left }) => under().left(left).child(month))).child(under().right(0).text_color(t.foreground).child("Now"))));
}

// ---- the limits

// "3:40pm" today and "Wed 9:00pm" on another day.
const whenSoon = (at) => { const now = Date.now(); return daysAgo(at, now) >= 0 ? clock(at) : `${longDay(at).slice(0, 3)} ${clock(at)}`; };

// One bar: how much is used, with a mark at now, where an even pace would be. So a bar short of the mark has room to spare.
// `line` says both under it, in amber where it `warns`, and `why` is the mark's tooltip.
function limit(t, room, { id, name, used, says, pace = null, line = null, warns = false, why = null }) {
  return v_flex().id(`limit-${id}`).gap(6)
    .child(h_flex().gap(8).items_center().child(div().flex_none().text_color(t.muted).child(name)).child(div().flex_1())
      .child(div().flex_none().font_semibold().text_color(limitText(t, used)).child(figures(`${used}%`, TEXT))).when(Boolean(says), (e) => e.child(div().flex_none().text_color(t.dim).child(says))))
    .child(v_flex().id(`limit-${id}-pace`).gap(6).map(tipOn(t, `limit-${id}-pace`, why))
      .child(div().relative().h(LIMIT).w(room).rounded(LIMIT / 2).bg(lookOf(t).rule).child(div().id(`limit-${id}-bar`).h(LIMIT).rounded(LIMIT / 2).bg(limitFill(t, used)).w(used > 0 ? Math.max(LIMIT, Math.round((room * Math.min(used, 100)) / 100)) : 0).when(!isStill(), (e) => e.transition("width", DRIFT)))
        .when(Boolean(pace), (e) => e.child(div().id(`limit-${id}-even`).absolute().top(-3).left(Math.min(room - 2, Math.round((room * pace.gone) / 100))).w(2).h(LIMIT + 6).rounded(1).bg(t.muted))))
      .when(Boolean(line), (e) => e.child(div().w(room).text_size(SMALL).text_color(warns ? limitText(t, 100) : t.dim).child(line))));
}

// A plan's window as its bar.
function windowBar({ id, name, used, resets }, now) {
  const time = timeOf({ id, resets }), pace = time && paceOf({ used, ...time }, now), bar = { id, name, used, says: resets ? `resets in ${until(resets, now)}` : "" };
  return pace ? { ...bar, pace, line: windowLine({ used }, pace, time, whenSoon), warns: pace.out !== null, why: markWords(`${Math.floor(pace.gone)}% of ${time.whole} ${time.whole.endsWith("s") ? "have" : "has"} gone`, `You've used ${used}%`, pace) } : bar;
}

export function usage(t, view) {
  const { windows, budget, spent } = view, { side: room } = view.at, now = Date.now();
  const limits = windows.length ? windows.map((one) => windowBar(one, now))
    : budget && spent !== null ? [{ id: "week", name: "This week", used: Math.round((spent / budget) * 100), says: `${dollars(spent)} of ${dollars(budget)}` }] : [];
  return limits.length ? section("usage", heading(t, "usage", "Usage"), rows(0).gap(12).text_size(TEXT).children(limits.map((row) => limit(t, room, row)))) : null;
}
