// What the line under "Nothing needs you" (cheer.js) can be about, out of what Home has read already: the commits of the last
// weeks, the activity log, the agents, and the plan's limits. Nothing here is read for it. A fact that isn't known, or is too
// old to be true now, isn't there. No Herdr imports, so Node can test it.

import { dayOf } from "./activity.js";
import { longDay } from "./format.js";
import { lengthOf } from "./ship-times.js";
import { bare } from "./titles.js";

const HOUR = 3_600_000,
  WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const sum = (list) => list.reduce((all, n) => all + n, 0);
// Midnight `n` days before, by the calendar, since a day the clocks change on isn't 24 hours.
const midnight = (now, n = 0) => {
  const d = new Date(now);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - n).getTime();
};

// Home counts commits by the day, so today's can only be set against whole days. `since` is the first day counted.
function commitFacts({ days, since }, now) {
  const on = (at) => sum(Object.values(days[dayOf(at)] ?? {})),
    past = []; // Yesterday first.
  for (let n = 1; midnight(now, n) >= since; n++) past.push({ at: midnight(now, n), n: on(midnight(now, n)) });
  const commits = on(now),
    monday = (new Date(now).getDay() + 6) % 7,
    month = new Date(now).getMonth(),
    monthOf = (back) => new Date(new Date(now).getFullYear(), month - back, 1).getTime();
  const beaten = past.findIndex(({ n }) => n >= commits),
    between = (from, to) => sum(past.filter(({ at }) => at >= from && at < to).map(({ n }) => n));
  const week = WEEKDAYS.map((weekday, i) => {
    const some = past.filter(({ at }) => new Date(at).getDay() === i);
    return { weekday, average: Math.round(sum(some.map(({ n }) => n)) / some.length), of: some.length };
  }).sort((a, b) => b.average - a.average);
  return {
    commits,
    lastWeekday: past[6]?.n,
    mostSince: beaten >= 7 ? longDay(past[beaten].at).split(", ")[1] : null,
    week: commits + sum(past.slice(0, monday).map(({ n }) => n)),
    lastWeek: past.length >= monday + 7 ? sum(past.slice(monday, monday + 7).map(({ n }) => n)) : undefined,
    month: commits + between(monthOf(0), midnight(now)),
    monthsBefore: since <= monthOf(2) ? between(monthOf(2), monthOf(0)) : undefined,
    monthNames: [2, 1, 0].map((back) => MONTHS[(month - back + 12) % 12]),
    ...(week.every(({ of }) => of >= 4) && { busiest: week[0], calmest: week.at(-1) }),
  };
}

const SUBJECT = /^([a-z]+)(?:\(([^)]+)\))?!?: /;
// HQ's entry for a day's retro, as finishing.md has it write the title. It counts only what is live by then.
const LEARNED = /^Retro for (\d+\/\d+): agents learned (\d+) things?\b/;
const isPush = ({ id }) => id.startsWith("failed-");
function logFacts(entries, now) {
  const on = (n, until = Infinity) =>
    entries.filter(({ at }) => at >= midnight(now, n) && at < midnight(now, n - 1) && at <= until);
  const kind = (list, id) => list.filter((entry) => entry.kind === id),
    answersIn = (list) => list.flatMap(({ answers }) => answers ?? []).filter(({ pick }) => pick);
  const today = on(0),
    clock = new Date(now),
    byNow = on(1, new Date(midnight(now, 1)).setHours(clock.getHours(), clock.getMinutes(), clock.getSeconds())),
    shipped = kind(today, "shipped"),
    failed = kind(today, "wrong"),
    answers = answersIn(today);
  // One that's talked of again today can have gone live before. And a job of several commits is titled by more than the last of
  // them, whose type then says nothing of the whole.
  const timed = shipped
    .filter(({ took }) => took?.live.at >= midnight(now))
    .map(({ took, change = "", title }) => ({
      ms: lengthOf(took),
      type: bare(change) === title ? SUBJECT.exec(change)?.[1] : null,
    }))
    .sort((a, b) => b.ms - a.ms);
  const styled = shipped
    .map(({ change }) => SUBJECT.exec(change ?? ""))
    .find((said) => said?.[1] === "style" && said[2]);
  // Yesterday counts only when the log goes back to before it.
  const yesterday = new Date(midnight(now, 1)),
    retro = entries
      .map(({ title }) => LEARNED.exec(title))
      .find((said) => said?.[1] === `${yesterday.getMonth() + 1}/${yesterday.getDate()}`);
  const whole = entries.some(({ at }) => at < midnight(now, 1));
  return {
    shipped: shipped.length,
    docs: new Set(kind(today, "read").map(({ id, links }) => links?.find((link) => /\.md$/i.test(link)) ?? id)).size,
    answers: answers.length,
    pickedA: answers.filter(({ pick }) => pick.toLowerCase() === "a").length,
    ...(whole && { shippedByNow: kind(byNow, "shipped").length, answersByNow: answersIn(byNow).length }),
    // Only what CI failed, since nothing says the end of anything else that went wrong.
    broke: failed.length,
    fixed: failed.filter((one) => isPush(one) && one.fixed).length,
    red: entries.some((one) => isPush(one) && !one.fixed),
    jobHours: Math.floor(sum(timed.map(({ ms }) => ms)) / HOUR),
    longJob: timed.length ? { hours: Math.floor(timed[0].ms / HOUR), type: timed[0].type } : null,
    styled: styled?.[2],
    learned: Number(retro?.[2] ?? 0),
  };
}

function agentFacts(agents, now) {
  const working = agents.filter(({ state }) => state === "working"),
    [longest] = working.filter(({ since }) => since).sort((a, b) => a.since - b.since);
  return {
    working: working.length,
    blocked: agents.filter(({ state }) => state === "blocked").length,
    longest: longest ? { name: longest.name, hours: Math.floor((now - longest.since) / HOUR) } : null,
  };
}

// Each of these is null while it isn't known: `commits` as { days, since }, the log's `entries`, the `agents` as Home has
// them, and `windows`, the plan's limits.
export function factsOf({ commits, entries, agents, windows }, now = Date.now()) {
  const d = new Date(now),
    used = (windows ?? []).map((one) => one.used);
  return {
    now,
    weekday: WEEKDAYS[d.getDay()],
    weekend: [0, 6].includes(d.getDay()),
    date: `${d.getMonth() + 1}-${d.getDate()}`,
    minutes: Math.floor((now - midnight(now)) / 60_000),
    ...(commits && commitFacts(commits, now)),
    ...(entries && logFacts(entries, now)),
    ...(agents && agentFacts(agents, now)),
    ...(used.length && {
      leastUsed: Math.min(...used),
      mostUsed: Math.max(...used),
      weekUsed: windows.find(({ id }) => id === "7d")?.used,
    }),
  };
}
