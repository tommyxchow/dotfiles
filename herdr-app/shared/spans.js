// When each session was at work, out of the activity log, for the week in Activity: a span from its start to its last word, with
// what happened in it, and where a day's spans go so that each has its name. Like activity.js, this calls nothing of Herdr's.

import { dayOf } from "./activity.js";

const HOUR = 3_600_000;
// A session that says nothing for this long and then goes on has a second span. Of the 396 pauses in the log on 12/24 one in fifty was longer.
export const PAUSE_MS = 3 * HOUR;
// What went live or was picked this soon after a session's last word is still of that work, like a push that waited for CI.
const AFTER_MS = HOUR;

const HQ = "hq",
  nameOf = ({ by }) => by?.toLowerCase() ?? "";

// The spans in the log, the oldest first, each { id, by, from, to, known, live, marks }. `closes` are the log's closing messages, `marks` what
// happened, as { at, kind, by }, and `running` the sessions at work now, as { by, born, since }: when it was opened, and when it went to work.
// `since` is from when the log was read. `known` is false where the log never says when it started, so `from` is only the first it said. HQ has
// none: it's there all day. A mark of no span comes back in `loose`.
export function spansOf({ closes, marks = [], running = [], since = 0, now }) {
  const sessions = Map.groupBy(
      closes.filter((line) => line.by && nameOf(line) !== HQ),
      (line) => line.session || line.by,
    ),
    spans = [];
  for (const [id, lines] of sessions) {
    let span = null;
    for (const line of lines.sort((a, b) => a.at - b.at)) {
      // A start from before what was read isn't believed: it said more in between, and nobody knows when.
      const end = span?.to ?? since - 1,
        started = [line.began, line.resumed].filter((at) => at > end && at <= line.at).sort((a, b) => a - b)[0],
        from = started ?? line.at;
      if (span && from - span.to <= PAUSE_MS) Object.assign(span, { to: line.at, by: line.by });
      else {
        span = { id: `${id}/${from}`, by: line.by, from, to: line.at, known: Boolean(started), live: false, marks: [] };
        spans.push(span);
      }
    }
  }
  const byName = Map.groupBy(spans, nameOf);
  for (const { by, born, since: went } of running) {
    const last = byName
      .get(nameOf({ by }))
      ?.toSorted((a, b) => a.to - b.to)
      .at(-1);
    // One that's still at it goes up to now. One that was opened after its last word is from then, and one that rested from when it went back to work.
    if (last && now - last.to <= PAUSE_MS) Object.assign(last, { to: now, live: true });
    else {
      const start = [born, went].find((at) => at > (last?.to ?? since - 1) && at <= now),
        from = start ?? now,
        span = { id: `${by}/${from}`, by, from, to: now, known: Boolean(start), live: true, marks: [] };
      spans.push(span);
      byName.set(nameOf({ by }), [...(byName.get(nameOf({ by })) ?? []), span]);
    }
  }
  const loose = [];
  for (const mark of marks) {
    const span = byName.get(nameOf(mark))?.find(({ from, to }) => mark.at >= from && mark.at <= to + AFTER_MS);
    if (!span) loose.push(mark);
    else {
      span.marks.push(mark);
      span.to = Math.max(span.to, mark.at);
    }
  }
  return { spans: spans.sort((a, b) => a.from - b.from), loose };
}

// The part of each span that's in one day, which starts at `start`. One that goes on past midnight is in both.
export function inDay(spans, start) {
  const end = new Date(start).setHours(24, 0, 0, 0);
  return spans
    .filter(({ from, to }) => from < end && to >= start)
    .map((span) => ({
      ...span,
      day: dayOf(start),
      since: Math.max(span.from, start),
      until: Math.min(span.to, end),
      cutLeft: span.from < start,
      cutRight: span.to > end,
      marks: span.marks.filter(({ at }) => at >= start && at < end),
    }));
}

// The hour a time is at on the day that starts at `start`, by the clock, so 9pm is under 9pm on a day the clocks change too.
export function hourOf(at, start) {
  if (at >= new Date(start).setHours(24, 0, 0, 0)) return 24;
  const d = new Date(at);
  return d.getHours() + d.getMinutes() / 60;
}
// The hours a week shows, as { first, last }: from the earliest anything happened to the latest, and to `now` where it's in one of its days, in
// steps of `STEP` so they're round, and at least `LEAST` of them, or one short morning would be drawn as wide as a day.
const STEP = 3,
  LEAST = 12;
export function hoursOf(days, now = 0) {
  let first = 24,
    last = 0;
  for (const { start, bars, loose = [] } of days) {
    const today = now >= start && now < new Date(start).setHours(24, 0, 0, 0) ? [now] : [];
    for (const [from, to] of [
      ...bars.map(({ since, until }) => [since, until]),
      ...[...loose.map(({ at }) => at), ...today].map((at) => [at, at]),
    ]) {
      first = Math.min(first, Math.floor(hourOf(from, start) / STEP) * STEP);
      last = Math.max(last, Math.ceil(hourOf(to, start) / STEP) * STEP);
    }
  }
  if (first >= last) [first, last] = [9, 21];
  last = Math.min(24, Math.max(last, first + LEAST));
  return { first: Math.min(first, last - LEAST), last };
}

// Which line of its day each bar is on, in as few lines as it takes, and where its name goes. `bars` are { left, right, name }, the first to start
// first, in px, where `name` is how wide its name is. Each comes back with `line`, `nameAt` and `room`, where its name starts and how much room it has there.
// A name longer than its bar goes on past the bar's end where the line is free, so a short session is named too, and at the page's `edge` it's in front of the
// bar instead, if there's room for it there. Once a day has `most` lines, a name is cut or left out before another line is made.
const GAP = 3;
export function linesOf(bars, { most = Infinity, edge = Infinity } = {}) {
  const lines = [];
  const placed = bars.map((bar) => {
    const past = bar.right - bar.left < bar.name && bar.left + bar.name > edge,
      over = past && bar.left >= bar.name,
      wants = over ? bar.left - bar.name : bar.left,
      clear = lines.findIndex(({ named }) => named + GAP <= wants),
      full = lines.length >= most,
      under = clear < 0 && full ? lines.findIndex(({ ended }) => ended + GAP <= bar.left) : clear,
      line = under < 0 ? lines.length : under,
      before = over && (clear >= 0 || under < 0),
      one = {
        ...bar,
        line,
        nameAt: before ? wants : bar.left,
        room: before ? bar.name : over ? bar.right - bar.left : past ? edge - bar.left : Infinity,
      },
      { last } = lines[line] ?? {};
    // The one before it on the line has as much room as is left.
    if (last) last.room = Math.min(last.room, one.nameAt - GAP - last.nameAt);
    lines[line] = { last: one, ended: bar.right, named: before ? bar.right : Math.max(bar.right, bar.left + bar.name) };
    return one;
  });
  return { placed, lines: lines.length };
}
