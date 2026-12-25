// What the line under "Nothing needs you" (cheer.js) can be about, out of what Home has read already: the commits of the last
// weeks, the activity log, what you asked for, the agents, and the plan's limits. What the page counts too is counted by the same code. Nothing here is read for it. A fact that isn't known, or is too
// old to be true now, isn't there. No Herdr imports, so Node can test it.

import { dayOf } from "./activity.js";
import { clock, longDay } from "./format.js";
import { lengthOf } from "./ship-times.js";
import { changeOf, shippedIn } from "./shipped.js";
import { bare } from "./titles.js";
import { askGroup, decidedOn, docsOn } from "./today.js";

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

// This time of the day before.
const sameTimeBefore = (now) => {
  const d = new Date(now);
  return new Date(midnight(now, 1)).setHours(d.getHours(), d.getMinutes(), d.getSeconds());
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
// "10am", for the start of an hour.
const hourName = (at) => clock(at).replace(":00", "");
// What shipped today, each once, for the lines about its hours and its parts.
function shipFacts(ships, shipped, now) {
  // Of all of them: a change closed on twice has the later time above.
  const all = shipped.map(({ at }) => at),
    times = ships.map(({ entry }) => entry.at),
    hourOf = (at) => new Date(at).getHours(),
    most = (list, of) =>
      [...Map.groupBy(list, of)].map(([it, some]) => ({ it, n: some.length })).sort((a, b) => b.n - a.n)[0] ?? null;
  const first = Math.min(...all),
    // The hour that's still going can have more to come.
    busy = most(
      times.filter((at) => hourOf(at) < hourOf(now)),
      hourOf,
    ),
    // Of an entry that names no part of its repo, the part is the repo.
    area = most(
      ships.filter(({ entry, area }) => area && area.toLowerCase() !== entry.repo?.toLowerCase()),
      ({ area }) => area,
    ),
    from = busy && new Date(now).setHours(busy.it, 0, 0, 0);
  return {
    firstShip: times.length ? { minutes: Math.floor((first - midnight(now)) / 60_000), clock: clock(first) } : null,
    sinceShip: times.length ? Math.floor((now - Math.max(...times)) / HOUR) : 0,
    busyHour: busy && { n: busy.n, from: hourName(from), to: hourName(from + HOUR) },
    area: area && { name: area.it, n: area.n },
    fixes: ships.filter(({ entry }) => SUBJECT.exec(entry.change ?? "")?.[1] === "fix").length,
  };
}
function logFacts(log, every, now) {
  // Nothing but a push that's still red is about an older day.
  const since = midnight(now, 1),
    entries = log.filter(({ at }) => at >= since),
    decisions = every.filter(({ at }) => at >= since);
  const on = (n, until = Infinity) =>
    entries.filter(({ at }) => at >= midnight(now, n) && at < midnight(now, n - 1) && at <= until);
  const kind = (list, id) => list.filter((entry) => entry.kind === id);
  const today = on(0),
    dayBefore = sameTimeBefore(now),
    byNow = on(1, dayBefore),
    shipped = kind(today, "shipped"),
    ships = shippedIn(today),
    failed = kind(today, "wrong"),
    decided = decidedOn(decisions, now);
  // One that's talked of again today can have gone live before. And a job of several commits is titled by more than the last of
  // them, whose type then says nothing of the whole.
  const timed = shipped
    .filter(({ took }) => took?.live.at >= midnight(now))
    .map(({ took, change = "", title }) => ({
      ms: lengthOf(took),
      words: changeOf({ change, title }).words,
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
  const whole = log.some(({ at }) => at < midnight(now, 1));
  return {
    ...shipFacts(ships, shipped, now),
    shipped: ships.length,
    docs: docsOn(entries, now).length,
    decided: decided.length,
    pickedA: decided.filter(({ pick }) => pick?.toLowerCase() === "a").length,
    decidedEarly: decided.filter(({ at }) => new Date(at).getHours() < 5).length,
    sentBack: decisions.filter((one) => one.back && one.at >= midnight(now)).length,
    ...(whole && {
      shippedByNow: shippedIn(byNow).length,
      decidedByNow: decidedOn(decisions, dayBefore).filter(({ at }) => at <= dayBefore).length,
    }),
    // Only what CI failed, since nothing says the end of anything else that went wrong.
    broke: failed.length,
    fixed: failed.filter((one) => isPush(one) && one.fixed).length,
    red: log.some((one) => isPush(one) && !one.fixed),
    jobHours: Math.floor(sum(timed.map(({ ms }) => ms)) / HOUR),
    longJob: timed.length
      ? { hours: Math.floor(timed[0].ms / HOUR), type: timed[0].type, words: timed[0].words }
      : null,
    quickest: timed.length > 2 ? Math.round(timed.at(-1).ms / 60_000) : null,
    styled: styled?.[2],
    learned: Number(retro?.[2] ?? 0),
  };
}

function askFacts(asks, now) {
  const from = midnight(now),
    groups = asks.map((ask) => askGroup(ask, now, from)),
    some = (group) => groups.filter((one) => one === group).length;
  return {
    notStarted: some("next"),
    finished: some("today"),
    asked: asks.filter(({ asked, stands }) => asked >= from && stands !== "answered").length,
  };
}

const JUST = 10 * 60_000;
function agentFacts(agents, now) {
  const working = agents.filter(({ state }) => state === "working"),
    [longest] = working.filter(({ since }) => since).sort((a, b) => a.since - b.since);
  const [newest] = working.filter(({ born }) => now - born < JUST).sort((a, b) => b.born - a.born);
  return {
    agents: agents.length,
    justCame: newest?.name,
    working: working.length,
    blocked: agents.filter(({ state }) => state === "blocked").length,
    longest: longest ? { name: longest.name, hours: Math.floor((now - longest.since) / HOUR) } : null,
  };
}

// Each of these is null while it isn't known: `commits` as { days, since }, the log's `entries`, `decisions` and `asks`, the `agents` as Home has
// them, where others can be running `elsewhere`, and `windows`, the plan's limits. Asked for at every draw, so what the log and the requests come to is kept until either is another or the
// minute is over: the sidebar tells of the agents far more often than that.
export function dayFacts() {
  const kept = new Map();
  const once = (id, from, make) => {
    const was = kept.get(id);
    if (was?.from.every((it, i) => it === from[i])) return was.facts;
    const facts = make();
    kept.set(id, { from, facts });
    return facts;
  };
  return (sources, now) => factsOf(sources, now, once);
}
export function factsOf(
  { commits, entries, decisions, asks, agents, elsewhere = false, windows },
  now = Date.now(),
  once = (_id, _from, make) => make(),
) {
  const minute = Math.floor(now / 60_000);
  const d = new Date(now),
    [newYear, nextYear] = [0, 1].map((n) => new Date(d.getFullYear() + n, 0, 1).getTime()),
    used = (windows ?? []).map((one) => one.used);
  return {
    now,
    weekday: WEEKDAYS[d.getDay()],
    weekend: [0, 6].includes(d.getDay()),
    date: `${d.getMonth() + 1}-${d.getDate()}`,
    minutes: Math.floor((now - midnight(now)) / 60_000),
    ...(commits && once("commits", [commits.days, commits.since, midnight(now)], () => commitFacts(commits, now))),
    yearGone: Math.floor((100 * (now - newYear)) / (nextYear - newYear)),
    ...(entries && once("log", [entries, decisions, minute], () => logFacts(entries, decisions ?? [], now))),
    ...(asks && once("asks", [asks, minute], () => askFacts(asks, now))),
    ...(agents && agentFacts(agents, now)),
    ...(elsewhere && !agents?.length && { agents: undefined }),
    ...(used.length && {
      leastUsed: Math.min(...used),
      mostUsed: Math.max(...used),
      weekUsed: windows.find(({ id }) => id === "7d")?.used,
    }),
  };
}
