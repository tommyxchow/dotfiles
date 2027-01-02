// What an agent used and when, at the foot of its card (agent-card.js): a column for each stretch of its own life, from its first answer to
// its last, however long that was. Under it from when to when and what it came to, and then how much of today's use that was, as a bar like
// the one that says how full it is. The sidebar counts (tc-side/spent.js) and tells every panel.
//
// It's this computer's Claude Code alone. The plan's limits count claude.ai and other computers too, so nothing here is a share of those.

import { div } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { slotsIn } from "./chart-math.js";
import { figures, figuresPx } from "./figures.js";
import { clock, count, day, daysAgo, duration } from "./format.js";
import { fullBar } from "./full-bar.js";
import { textPx } from "./lines.js";
import { ICON, TEXT, lookOf } from "./look.js";
import { Motion, isStill } from "./motion.js";
import { programMark } from "./program-mark.js";
import { boxes } from "./shapes.js";
import { PULSE, bar } from "./skeleton.js";
import { told } from "./tell.js";
import { tipOn } from "./tip.js";
import { dollars } from "./usage.js";

// { total, by: { <address>: { name, all, today, helpers, worked, when } | null }, others: [today, …], due: [address, …] }, in dollars at list
// price and ms, or nothing while nobody has counted. `others` are the sessions no terminal here has, and `due` the ones being counted for the
// first time. `when` is the chart as bin/live-spend.mjs has it: { from, until, start, step, cost: [all, …], helpers: [part, …] }, or null with
// nothing used yet.
export const SPENT = "tc.side.spent";

const LINE = 19,
  GAP = 8,
  WORD = 4, // Between a number and its words, which are drawn apart.
  OVER = 4; // So it doesn't read as the end of the list over it. Under it is how full the agent is, one more row of the same.
// How tall the busiest column is, and between two of them.
const TALL = 36,
  APART = 2;
// One that has only just begun has a few columns of ten seconds, which at the whole width would be blocks. It fills this many first.
const FEWEST = 24;
// A last answer this long ago is still "now": one can take minutes, and it's counted once a minute.
const NOW_MS = 120_000,
  DAY = 86_400_000;
// How many the tooltip names, with the rest in one line under them.
const NAMED = 4;

// What each session used today, the most first: { address, name, today }. One no terminal has is without the first two.
export const ranked = ({ by, others }) =>
  [
    ...Object.entries(by).flatMap(([address, one]) =>
      one?.today > 0 ? [{ address, name: one.name, today: one.today }] : [],
    ),
    ...others.map((today) => ({ today })),
  ].sort((a, b) => b.today - a.today);

// Where the columns go in `room` px, each { x, w, h }. All are as wide, on whole pixels, and the last ends where the room does. One with
// nothing in it has no height, and the least there is still shows.
export function columnsIn(cost, room, top = Math.max(...cost)) {
  const slots = slotsIn(Math.max(FEWEST, cost.length), room, APART);
  return cost.map((one, i) => ({
    ...slots[i],
    h: one > 0 ? Math.max(1, Math.round((TALL * one) / top)) : 0,
  }));
}

// A used share rounds down, and one that's there never says none.
export function shareOf(part, total) {
  const percent = total ? (100 * part) / total : 0;
  return percent > 0 && percent < 1 ? "<1%" : `${Math.floor(percent)}%`;
}
const money = (n) => (n > 0 && n < 1 ? "<$1" : dollars(n));
// One column's is small enough for cents to matter.
const exact = (n) => (n > 0 && n < 0.01 ? "<$0.01" : n < 9.995 ? `$${n.toFixed(2)}` : dollars(n));

// "waits" while it's being counted for the first time, else what's known of the agent, or null for one with nothing to say: one on another
// computer, in the cloud or in another program than Claude Code.
export function spentOf(address, it = told(SPENT)) {
  if (!it) return null;
  const own = it.by[address];
  if (own === undefined) return it.due.includes(address) ? "waits" : null;
  return own && { ...own, address, total: it.total, sessions: ranked(it) };
}

// "Wed" up to six days back, and from then on "Dec 5".
const dayOf = (at, now) => {
  const days = daysAgo(at, now);
  return days <= 0 ? "today" : day(at, { now: days < 7 ? at + 3 * DAY : now });
};
// "3:40pm" today, "Wed 3:40pm" or "Dec 5 3:40pm" before that.
const short = (at, now) => (daysAgo(at, now) <= 0 ? clock(at) : `${dayOf(at, now)} ${clock(at)}`);
// The end of a stretch says its day only where that's another one than its start's, and midnight is still the day before's.
const until = (from, at, now) => (daysAgo(from, at - 1) ? `${dayOf(at, now)} ${clock(at)}` : clock(at));

// From its first answer to its last, in the most words `room` px have: "12:08am to now, 10h 14m", "Wed to Thu, 1d 1h".
export function spanOf({ from, until: last }, room, now = Date.now()) {
  const long = last - from >= 60_000 ? duration(last - from) : "",
    isNow = now - last < NOW_MS,
    days = daysAgo(from, last) ? `${dayOf(from, now)} to ${isNow ? "now" : dayOf(last, now)}` : "",
    // A date is enough for one that long ago, unless it was all on that day.
    whole = days && daysAgo(from, now) >= 7 ? days : `${short(from, now)} to ${isNow ? "now" : until(from, last, now)}`;
  // How long it was says more than the hours do, once there's no room for both.
  return [
    long && `${whole}, ${long}`,
    days && long && `${days}, ${long}`,
    whole,
    days,
    long && `Over ${long}`,
    long,
  ].find((words) => words && textPx(words, TEXT) <= room);
}

// ":20", for between a clock's minutes and its am or pm.
const seconds = (at) => `:${String(new Date(at).getSeconds()).padStart(2, "0")}`;
// When one column was. One of whole days says the days: where the clocks changed since the session began it starts an hour off midnight, so
// they're taken from the middle of its first and its last.
function whenOf(from, step, now) {
  if (step < 60_000)
    return `${short(from, now)
      .replace(/[ap]m$/, "")
      .replace(/$/, seconds(from))} to ${clock(from + step).replace(/(?=[ap]m$)/, seconds(from + step))}`;
  if (step < DAY) return `${short(from, now)} to ${until(from, from + step, now)}`;
  const [first, last] = [from + DAY / 2, from + step - DAY / 2].map((at) => dayOf(at, now));
  return first === last ? first : `${first} to ${last}`;
}
// What one column says: when it was, what was used, and what the tallest came to, since each chart is as tall as its own.
export function columnTip({ start, step, cost, helpers }, i, now = Date.now()) {
  const when = whenOf(start + i * step, step, now),
    interval = step < 60_000 ? count(step / 1000, "second") : duration(step, { words: true });
  return {
    title: when[0].toUpperCase() + when.slice(1),
    rows: [
      { label: "Used", value: cost[i] ? exact(cost[i]) : "Nothing" },
      helpers[i] > 0 && { label: "Of that, by its helpers", value: exact(helpers[i]) },
      { label: `Most in ${interval}`, value: exact(Math.max(...cost)) },
    ].filter(Boolean),
  };
}

// The parts of a chart that follow the pointer, one for each column, and there only while the pointer is on the chart or a tooltip of theirs is
// up: at rest they'd be most of what the card takes to draw.
/** @param {Theme & { motion?: Motion }} t */
function columnTips(t, id, all, tipOf) {
  const { motion } = t,
    follows = motion instanceof Motion,
    near = follows && motion.has(id);
  return all.flatMap(({ x, w }, i) => {
    const its = `${id}-${i}`;
    if (follows && !near && !motion.tips?.lives(its, id)) return [];
    return [
      div()
        .id(its)
        .absolute()
        .top(0)
        .left(x - APART / 2)
        .w(w + APART + 1) // Some are a pixel further apart, and the pointer is always on one.
        .h(TALL)
        .rounded(2)
        .hover((s) => s.bg(`${t.foreground}14`))
        .map(tipOn(t, its, tipOf(i), { below: true })), // Over it would be what the agent asks.
    ];
  });
}
// `tipOf` says what's in a column, and `top` how much the tallest there could be stands for, where that isn't the most in any. The line under
// it ends where the time does, so one that has just begun doesn't look like one that stopped.
function chart(t, id, room, cost, color, { tipOf = null, top = undefined } = {}) {
  const all = columnsIn(cost, room, top),
    on = tipOf && t.motion instanceof Motion ? all.findIndex((_, i) => t.motion.tips?.on === `${id}-${i}`) : -1,
    drawn = (some, fill) =>
      boxes(
        some.filter(({ h }) => h).map(({ x, w, h }) => ({ x, y: TALL - h, w, h, r: Math.min(1.5, h / 2) })),
        fill,
      );
  return div()
    .id(id)
    .relative()
    .w(all.at(-1).x + all.at(-1).w)
    .h(TALL + 1)
    .border_b_1()
    .border_color(lookOf(t).rule)
    .when(Boolean(tipOf) && t.motion instanceof Motion, (el) => el.on_hover(t.motion.hovering(id)))
    .child(drawn(all, color))
    .when(on >= 0, (el) => el.child(drawn([all[on]], t.foreground)))
    .children(tipOf ? columnTips(t, id, all, tipOf) : []);
}

const line = (left, right) => h_flex().h(LINE).justify_between().items_center().children([left, right].filter(Boolean));
const said = (t, words) => div().flex_none().text_color(t.dim).child(words);

export function spentLine(t, address, room, own = spentOf(address), now = Date.now()) {
  if (!own) return null;
  const id = `card-spent-${address}`,
    whole = (...parts) => v_flex().id(id).w(room).pt(OVER).gap(4).children(parts);
  if (own === "waits")
    return whole(
      chart(t, `${id}-chart`, room, Array(FEWEST * 2).fill(1), t.selected, { top: 2 }),
      line(bar(t, 140, TEXT, LINE), bar(t, 117, TEXT, LINE)),
      line(bar(t, 160, TEXT, LINE), bar(t, 84, TEXT, LINE)),
    ).when(!isStill(), (el) => el.loop("opacity", PULSE));
  const { all, today, helpers, worked, when, total, sessions } = own;
  if (!when) return whole(line(said(t, "Nothing used yet")));
  const cost = money(all),
    prices = "at API prices",
    left = room - figuresPx(cost, TEXT) - WORD - textPx(prices, TEXT) - GAP;
  return whole(
    chart(t, `${id}-chart`, room, when.cost, t.dim, { tipOf: (i) => columnTip(when, i, now) }),
    line(
      said(t, spanOf(when, left, now) ?? ""),
      h_flex()
        .id(`${id}-all`)
        .flex_none()
        .gap(WORD)
        .child(figures(cost, TEXT).text_color(t.foreground))
        .child(said(t, prices))
        .map(
          tipOn(
            t,
            `${id}-all`,
            {
              title: "Not a bill",
              under: "What this session would cost at API prices, to compare it with others.",
              rows: [
                today < all && { label: "Today", value: `${money(today)} of ${cost}` },
                helpers > 0 && { label: "By its helpers", value: `${money(helpers)} of ${cost}` },
                worked >= 60_000 && { label: "Time at work", value: duration(worked) },
              ].filter(Boolean),
            },
            { below: true },
          ),
        ),
    ),
    line(
      h_flex()
        .flex_none()
        .items_center()
        .child(fullBar(t, { percent: total ? (100 * today) / total : 0 }))
        .child(div().w(GAP))
        .child(figures(shareOf(today, total), TEXT).text_color(t.foreground))
        .child(div().w(WORD))
        .child(said(t, "of today’s use")),
      said(t, placeOf(sessions, address)),
    )
      .id(`${id}-share`)
      .map(tipOn(t, `${id}-share`, rankTip(sessions, address, total), { below: true })),
  );
}

// "22nd of 32", or nothing for one that used none of today's.
export function placeOf(all, address, of = "") {
  const at = all.findIndex((one) => one.address === address);
  if (at < 0) return "";
  return all.length === 1 ? "The only one" : `${at ? nth(at + 1) : "The most"} of ${all.length}${of}`;
}

// Where it stands among today's: the ones that used the most, in that order, and always itself. A session no terminal has any more has no
// name here: it's closed, or runs outside Herdr.
export function rankTip(all, address, total) {
  const place = all.findIndex((one) => one.address === address),
    shown = all.filter((_, i) => i < (place < NAMED ? NAMED : NAMED - 1) || i === place),
    others = all.length - shown.length,
    left = total - shown.reduce((sum, { today }) => sum + today, 0),
    named = ({ address: its, name }) =>
      its === address
        ? place < NAMED
          ? "This one"
          : `This one, ${nth(place + 1)}`
        : its === undefined
          ? "One not open here"
          : name || "One with no name";
  return {
    title:
      place < 0
        ? "Nothing used today"
        : all.length === 1
          ? "The only session today"
          : placeOf(all, address, " sessions today"),
    under: "Counts Claude Code on this computer only.",
    rows: [
      ...shown.map((one) => ({
        label: named(one),
        mark: programMark({ icon: "icons/claude.svg" }, ICON),
        value: shareOf(one.today, total),
      })),
      ...(others
        ? [{ label: others === 1 ? "The other one" : `The other ${others}`, value: shareOf(left, total) }]
        : []),
    ],
  };
}
const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));
