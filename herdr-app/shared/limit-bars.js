// The bars for how much of the plan is used, on the card over the Claude ring (tc-side/usage-foot.js): how full each is, a mark at now, where an
// even pace would be, and a line with where it ends if it goes on like this. The week's is in seven, a day each.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { dayOf } from "./activity.js";
import { figures } from "./figures.js";
import { TEXT, lookOf, mix } from "./look.js";
import { DRIFT, isStill } from "./motion.js";
import { down, stretched } from "./shapes.js";
import { tipOn } from "./tip.js";
import {
  NEARLY,
  budgetLine,
  dollars,
  markTip,
  paceOf,
  shortDay,
  standing,
  timeOf,
  until,
  whenSoon,
  windowLine,
} from "./usage.js";
import { pretty } from "./pretty.js";

const LIMIT = 6, // How thick a bar is.
  SMALL = 12; // The line under one.
// Amber once it's nearly used up. Red is only for what needs you.
const limitFill = (t, used) => (used >= NEARLY ? t.nearly_full : t.dim);
const limitText = (t, used) => (used >= NEARLY ? t.nearly_full_words : t.foreground);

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
                .child(pretty(says))
                .map(tipOn(t, `limit-${id}-says`, from)),
            ),
          ),
      )
      // The mark has the card's color round it, so it's never lost beside a gap.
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
                    .bg(t.popover)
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
                .child(pretty(line)),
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
    bar = { id, name, used, says: resets ? `used, resets in ${until(resets, now)}` : "used" };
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

// Each of the plan's `windows` as its bar, `room` wide, or with none the `budget` with what was `spent` of it, { dollars, at }, null until it's counted.
export const limitBars = (t, room, { windows, budget = null, spent = null }, now) =>
  (windows.length ? windows.map((one) => windowBar(one, now)) : budget ? [budgetBar(budget, spent, now)] : []).map(
    (one) => limit(t, room, one),
  );
