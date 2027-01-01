// The hours of a day, for the chart on Today: what went live when and in which part of your work, when you were around, what broke, and what has a set
// time ahead. `hoursTold` works it out from the log as bin/activity.mjs has it, which keeps it in the page, and `hoursIn` reads it back, also from a
// page kept before there was a chart. tc-docs/day-chart.js draws it. It reads nothing and calls nothing of Herdr's.
//
// Every time in it is in minutes from midnight of the page's own date, and a night that goes on past the next one just counts on.

import { clock, count } from "./format.js";
import { AWAY_LEAST, STARTS } from "./today-front.js";
import { isBroken, placesOf, shipSays } from "./day-told.js";
import { ELSE, stillStands } from "./stories.js";

const HOUR = 60,
  DAY = 24 * HOUR;
export const HALF = 30; // Minutes in one column.
const LANES = 6; // More rows than this and none is read, so the smallest share one.

// By the clock on the wall, so on the two days a year that lose or gain an hour it still says the time it was.
export function minutesFrom(midnight, at) {
  const then = new Date(at),
    clock = then.getHours() * HOUR + then.getMinutes();
  return Math.round((then.setHours(0, 0, 0, 0) - midnight) / 86_400_000) * DAY + clock;
}

// `stories` are the log's (stories.js) and `main` the repo most were in, `shipped` the entries Home counts (shipped.js), `acts` when you did something,
// and `began` midnight. It's { began, lanes, here, wrong }: a lane is { name, its: [[minute, title, id, story]] }, the title "" where nobody wrote words that make sense
// alone and `story` the one it's part of, which a card can be about, `here` is [[from, to]], and `wrong` is { at, says, id }, with `isOver` once it's fixed.
export function hoursTold({ stories, main, shipped, acts, began, now }) {
  const minute = (at) => minutesFrom(began, at),
    isIn = ({ at }) => at >= began && at <= now,
    placeOf = placesOf(stories, main),
    says = shipSays(stories),
    storyOf = new Map(stories.flatMap(({ id, entries }) => entries.map((entry) => [entry.id, id]))),
    lanes = Map.groupBy(
      shipped.filter(isIn).map((entry) => ({ entry, name: placeOf.get(entry.id) ?? ELSE })),
      ({ name }) => name,
    );
  const rows = [...lanes].map(([name, some]) => ({
    name,
    its: some
      .map(({ entry }) => {
        const its = says.get(entry.id) ?? { title: "", id: entry.id };
        return [minute(entry.at), its.title, its.id, ...(storyOf.has(entry.id) ? [storyOf.get(entry.id)] : [])];
      })
      .sort((a, b) => a[0] - b[0]),
  }));
  return {
    began,
    lanes: fewer(rows),
    here: aroundIn(
      acts.filter((at) => at >= began && at <= now),
      now,
    ).map((span) => span.map(minute)),
    wrong: stories
      .flatMap(({ entries }) => entries.map((one) => ({ one, isOver: !stillStands(one, entries) })))
      .filter(({ one }) => isIn(one) && isBroken(one))
      .sort((a, b) => a.one.at - b.one.at)
      .map(({ one: { at, title, id }, isOver }) => ({
        at: minute(at),
        says: title.replace(/\.$/, ""),
        id,
        ...(isOver && { isOver }),
      })),
  };
}
// The fullest first, and everything that fits no other lane last.
function fewer(rows) {
  const some = rows.filter(({ name }) => name !== ELSE).sort((a, b) => b.its.length - a.its.length),
    rest = rows.filter(({ name }) => name === ELSE),
    most = some.length + rest.length > LANES ? LANES - 1 : LANES,
    left = [...some.slice(most), ...rest].flatMap(({ its }) => its);
  return [
    ...some.slice(0, most),
    ...(left.length ? [{ name: some.length ? ELSE : "Went live", its: left.sort((a, b) => a[0] - b[0]) }] : []),
  ];
}
// From when to when you were around, by the times you did something: a quiet stretch as long as one you'd call away ends one.
export function aroundIn(acts, now) {
  const spans = [];
  for (const at of [...new Set(acts)].sort((a, b) => a - b)) {
    const last = spans.at(-1);
    if (last && at - last[1] < AWAY_LEAST) last[1] = at;
    else spans.push([at, at]);
  }
  const last = spans.at(-1);
  if (last && now - last[1] < AWAY_LEAST) last[1] = now;
  return spans;
}

const NONE = { lanes: [], here: [], wrong: [], ahead: [] };
// The same from a page. One from before the chart has when each thing went live by its lines, or only by the count of them, whose minutes are from the
// hour its day began.
export function hoursIn({ hours, day, went = [] }, midnight) {
  if (hours) return { ...NONE, ...hours };
  const lines = (day?.groups ?? [])
    .map(({ name, lines }) => ({
      name: name || "Went live",
      its: lines
        .filter(({ kind, at }) => kind === "live" && at >= midnight)
        .map(({ at, title, id }) => [minutesFrom(midnight, at), title, id])
        .sort((a, b) => a[0] - b[0]),
    }))
    .filter(({ its }) => its.length);
  if (lines.length) {
    // The lines had only what somebody wrote words for, and the count all of it.
    const left = lines.flatMap(({ its }) => its.map(([at]) => at)),
      rest = went.flatMap(([minute]) => {
        const at = minute + STARTS * HOUR,
          i = left.findIndex((one) => Math.abs(one - at) <= 1);
        if (i < 0) return [[at, "", null]];
        left.splice(i, 1);
        return [];
      }),
      missing = Math.max(0, went.length - lines.reduce((sum, { its }) => sum + its.length, 0));
    return {
      ...NONE,
      lanes: fewer(missing ? [...lines, { name: ELSE, its: rest.slice(0, missing) }] : lines),
    };
  }
  return went.length
    ? { ...NONE, lanes: [{ name: "Went live", its: went.map(([at, title]) => [at + STARTS * HOUR, title, null]) }] }
    : NONE;
}
export const liveIn = ({ lanes }) => lanes.reduce((sum, { its }) => sum + its.length, 0);

// How far the chart goes, in hours: to midnight, and on to where the page's day ends once it is past that, or something happened or has its time then. `now` is null for a day that's over.
export function lengthOf({ lanes, here, wrong, ahead = [] }, now) {
  const last = Math.max(
    now ?? 0,
    ...lanes.flatMap(({ its }) => its.map(([at]) => at)),
    ...here.flat(),
    ...[...wrong, ...ahead].map(({ at }) => at),
  );
  return last > DAY ? 24 + STARTS : 24;
}
// What went live in one column, from all the lanes or one of them.
export const columnOf = (at) => Math.floor(at / HALF);
export const inColumn = (lanes, column) =>
  lanes.flatMap(({ its }) => its.filter(([at]) => columnOf(at) === column)).sort((a, b) => a[0] - b[0]);

// Where each card is on the chart, as { ...card, number, lane, at }, in the order of the day. One that's on none, like work that waits to be merged, comes last and
// has no number, or it would point at nothing. `lines` are the day's as { id, of, at }: two requests can come out of one change, whose mark has the words of
// one of them, so a card with no mark of its own takes the nearest in time of the stories (`of`) its line is from, and one whose change the log has no
// push of stands at its own hour.
export function placed(cards, lanes, lines = []) {
  const all = lanes.flatMap(({ its }, lane) => its.map(([at, title, id, story]) => ({ at, title, id, story, lane }))),
    nearest = ({ id }) => {
      const line = id && lines.find((one) => one.id === id);
      return all
        .filter(({ story }) => story && line?.of?.includes(story))
        .sort((a, b) => Math.abs(a.at - line.at) - Math.abs(b.at - line.at))[0];
    },
    found = cards.map((card) => {
      const one =
        all.find(({ id, title }) => (card.id && id === card.id) || (card.title && title === card.title)) ??
        nearest(card) ??
        all.findLast(({ story }) => story && story === card.id) ??
        (card.id && lines.find(({ id }) => id === card.id));
      return one ? { ...card, lane: one.lane ?? null, at: one.at } : card;
    });
  let number = 0;
  return [
    ...found
      .filter(({ lane }) => lane !== undefined)
      .sort((a, b) => a.at - b.at)
      .map((card) => ({ ...card, number: ++number })),
    ...found.filter(({ lane }) => lane === undefined),
  ];
}

// ---- how it's said

const timeOf = (at) => clock(new Date(2026, 0, 1, 0, at).getTime());
// "1pm" on the hour, and "1:05pm" at any other time.
export const saysTime = (at) => timeOf(at).replace(":00", "");
// Home counts the same.
export const countSays = (live) => (live ? `${count(live, "thing")} went live.` : "Nothing went live.");
// What one column had: the words of those that have some, and how many more there were.
export function columnSays(some) {
  const first = some.find(([, title]) => title),
    rest = some.length - (first ? 1 : 0);
  return {
    time: saysTime((first ?? some[0])[0]),
    says: first ? `${first[1]}${rest ? `, and ${rest} more` : ""}` : count(rest, "small change"),
    id: (first ?? some[0])[2] ?? null,
  };
}

// The labels under the chart, each where its mark is: `marks` are { x, wide }, and it gives { left, row } for each, or null for one that no row has room for,
// whose mark is still there to point at. A label goes to the right of its mark, or to its left at the edge of the page.
export function labelled(marks, { room, rows = 2, gap = 16 }) {
  const taken = Array.from({ length: rows }, () => []);
  return marks.map(({ x, wide }) => {
    const left = x + 8 + wide <= room ? x + 8 : x - 8 - wide;
    if (left < 0) return null;
    const row = taken.findIndex((spans) => spans.every(([from, to]) => left > to + gap || left + wide + gap < from));
    if (row < 0) return null;
    taken[row].push([Math.min(left, x), Math.max(left + wide, x)]);
    return { left, row };
  });
}
