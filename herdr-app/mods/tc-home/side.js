// The page's right side: how today went, commits this week, and what's left of the plan's limits.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { KINDS, clock, dayOf } from "./shared/activity.js";
import { kindColor, kindIcon } from "./shared/activity-view.js";
import { openActivity } from "./shared/docs-open.js";
import { TEXT } from "./shared/look.js";
import { DRIFT, isStill } from "./shared/motion.js";
import { heading, section } from "./parts.js";
import { BARS, BAR_GAP, DOT, LIMIT, SMALL, STACK, STACKS, STACKS_MOST, ahead, limitFill, limitText, today as todayBar, track } from "./style.js";
import { daysOf, dollars, until } from "./usage.js";

const WORDS = { shipped: "shipped", decided: "decided", wrong: "went wrong", read: "to read" };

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
  const counts = KINDS.map(({ id }) => ({ id, n: entries.filter((entry) => entry.kind === id).length })).filter(({ n }) => n);
  const hours = hoursOf(entries, now), { dots, tallest } = dotsOf(entries, hours, room), tall = Math.min(STACKS_MOST, Math.max(STACKS, tallest * STACK)), step = tallest > 1 ? Math.min(STACK, (tall - DOT) / (tallest - 1)) : STACK;
  const span = (hours.to - hours.from) / HOUR, every = Math.max(1, Math.ceil(span / Math.floor(room / 76))), marks = Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => i * every).filter((h) => h * (room / span) <= room - 34);
  return section("today", heading(t, "today", "Today", null, { says: "See all", out: true, go: () => openActivity() }),
    h_flex().flex_wrap().gap(4).children(counts.map(({ id, n }) => h_flex().w(Math.floor((room - 4) / 2)).flex_none().h(22).gap(8).items_center().child(kindIcon(t, id)).child(h_flex().gap(4).child(div().font_semibold().text_color(t.foreground).child(String(n))).child(div().text_color(t.muted).child(WORDS[id]))))),
    div().relative().h(tall + 22).w(room)
      .children(dots.map(({ entry, left, up }) => div().id(`dot-${entry.id}`).absolute().left(left).top(tall - DOT - 1 - up * step).size(DOT).rounded_full().bg(kindColor(t, entry.kind)).cursor_pointer()
        .tooltip(`${clock(entry.at)} ${entry.title}`).on_click((_e, cx) => { openActivity(entry.id); cx.notify(); })))
      .child(div().absolute().left(0).right(0).top(tall).h(1).bg(t.border))
      .children(marks.map((h) => div().absolute().left(Math.round(h * (room / span))).top(tall + 4).text_size(SMALL).text_color(t.dim).whitespace_nowrap().child(hourOf(hours.from + h * HOUR)))));
}
const hourOf = (at) => clock(at).replace(":00", "");

// ---- commits this week

export function commits(t, view) {
  const { week } = view;
  if (!week?.repos) return null;
  const days = daysOf(week.times, Date.now()), most = Math.max(1, ...days.map((day) => day.count)), all = days.reduce((sum, day) => sum + day.count, 0);
  return section("commits", heading(t, "commits", "Commits this week", all),
    h_flex().gap(BAR_GAP).items_end().text_size(SMALL).children(days.map(({ name, count, is }) => {
      const tall = is === "ahead" || !count ? 2 : Math.max(3, Math.round((count / most) * BARS));
      return v_flex().id(`day-${name}`).flex_1().min_w(0).items_center().tooltip(is === "ahead" ? `${name}: still to come` : `${name}: ${count} ${count === 1 ? "commit" : "commits"}`)
        .child(v_flex().h(BARS + 18).w_full().justify_end().items_center().child(div().h(18).text_color(is === "today" ? t.muted : t.dim).child(count ? String(count) : "")).child(div().id(`bar-${name}`).w_full().h(tall).when(count > 0, (e) => e.rounded_t(3)).bg(is === "today" && count ? todayBar(t) : is === "ahead" ? ahead(t) : track(t)).when(!isStill(), (e) => e.transition("height", DRIFT))))
        .child(div().pt(5).text_color(is === "today" ? t.foreground : t.dim).child(name));
    })));
}

// ---- the limits

function limit(t, room, { id, name, used, says }) {
  return v_flex().id(`limit-${id}`).gap(6)
    .child(h_flex().gap(8).items_center().child(div().flex_none().text_color(t.muted).child(name)).child(div().flex_1())
      .child(div().flex_none().font_semibold().text_color(limitText(t, used)).child(`${used}%`)).when(Boolean(says), (e) => e.child(div().flex_none().text_color(t.dim).child(says))))
    .child(div().h(LIMIT).w(room).rounded(LIMIT / 2).bg(track(t)).child(div().id(`limit-${id}-bar`).h(LIMIT).rounded(LIMIT / 2).bg(limitFill(t, used)).w(used > 0 ? Math.max(LIMIT, Math.round((room * Math.min(used, 100)) / 100)) : 0).when(!isStill(), (e) => e.transition("width", DRIFT))));
}

export function usage(t, view) {
  const { windows, budget, spent } = view, { side: room } = view.at, now = Date.now();
  const rows = windows.length ? windows.map(({ id, name, used, resets }) => ({ id, name, used, says: resets ? `resets in ${until(resets, now)}` : "" }))
    : budget && spent !== null ? [{ id: "week", name: "This week", used: Math.round((spent / budget) * 100), says: `${dollars(spent)} of ${dollars(budget)}` }] : [];
  return rows.length ? section("usage", heading(t, "usage", "Usage"), v_flex().gap(12).text_size(TEXT).children(rows.map((row) => limit(t, room, row)))) : null;
}
