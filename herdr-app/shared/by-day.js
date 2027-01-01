// Works something out of the log's days so the next look has only little to do: each line an agent adds had all of a week gone through
// again, half a second of the engine our panels share (2026-12-26). Keep how things stood at the start of today and yesterday, since a
// push can make yesterday's work live. An earlier change starts over, instead of keeping another growing map for every day opened.
//
// It calls nothing of Herdr's, so Node tests it (worked-out.test.mjs).

export const same = (a, b) => a === b || (a?.length === b?.length && a?.every((one, i) => one === b[i])) || false;
const LINES_A_STEP = 100;

// `days` has what to go through of each day, the oldest first. `none` makes how it stands before any, `copy` one that can be changed without
// the other, and `step` puts one thing in it. `was` is what this gave last time, or null, and `isSame` whether two of the things are.
// Gives { days, began, now }, where `now` is the very same as last time when nothing changed. A `step` never changes what's in there, only
// what the copy holds, or an earlier day would change with it.
export function* byDay(days, was, { none, copy, step, isSame = (a, b) => a === b }) {
  // Whether a day begins with all it had. One that only grew goes on from how it ended, and it's most often the last one.
  const goesOn = (i) => {
    const then = was.days[i];
    return days[i] === then || (days[i].length >= then?.length && then.every((one, j) => isSame(one, days[i][j])));
  };
  let from = 0;
  while (was && from < days.length && goesOn(from) && days[from].length === was.days[from].length) from++;
  const keep = Math.max(0, days.length - 2);
  if (from < keep || was?.days.length !== days.length) from = 0;
  const began = from ? was.began.slice(0, from) : [];
  let now = from ? was.began[from] : none(),
    done = 0;
  for (const [i, day] of days.entries()) {
    if (i < from) continue;
    if (i >= keep) {
      began[i] = now;
      if (was?.days.length === days.length && i === from && goesOn(i)) {
        now = was.began[i + 1];
        done = was.days[i].length;
      } else done = 0;
      now = copy(now);
    }
    for (let at = done; at < day.length; at++) {
      if (at % LINES_A_STEP === 0) yield;
      step(now, day[at]);
    }
  }
  began.push(now);
  return { days, began, now };
}
