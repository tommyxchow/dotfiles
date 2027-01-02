// What the Analytics page says of its numbers: the line under each question, what one day had, and each value in words. All of it is worked out
// from what bin/analytics.mjs left (its `spanOf`), so none is ever untrue of a quiet week, an empty one, or one that went worse than most. No
// Herdr imports, so Node can test it.

import { capital } from "./shared/decision.js";
import { clock, count, daysAgo, duration, longDay, thousands } from "./shared/format.js";
import { WEEK, daysSay } from "./shared/periods.js";

const MIN = 60_000;
const sum = (list) => list.reduce((all, n) => all + n, 0);
export const mins = (n) => (n > 0 && n < 1 ? "1m" : duration(Math.round(n) * MIN));
export const usd = (n) => (n > 0 && n < 0.5 ? "under $1" : "$" + thousands(Math.round(n)));
export const percent = (n) => (n > 0 && n < 0.005 ? "under 1%" : `${Math.round(n * 100)}%`);
const listed = (all) => (all.length < 2 ? all.join("") : `${all.slice(0, -1).join(", ")} and ${all.at(-1)}`);

// "last 30 days" and "30 days before", as the page's switch has them: a month by the calendar would be one day long on the first.
export const lastDays = ({ days }) => `last ${daysSay(days.length)}`;
export const daysBefore = ({ days }) => `${daysSay(days.length)} before`;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const date = (at) => longDay(at).split(", ")[1];
const shortDate = (at) => date(at).replace(/^(...)\S*/, "$1"); // "Dec 5"
// A day by its shortest name that's clear in the span: "Friday" in a week, "December 5" in a month.
const dayName = (at, { days, at: now }) =>
  daysAgo(at, now) === 0 ? "today" : days.length > WEEK ? date(at) : DAYS[new Date(at).getDay()];
const onDay = (at, span) => (daysAgo(at, span.at) === 0 ? "today" : `on ${dayName(at, span)}`);
// When something began, as its day and its time: "Friday" and "9:10am". One from before the last seven days has its date, or two Fridays would
// read as one, and so has every one in a month.
export const beganOn = (at, { days, at: now }) => {
  const ago = daysAgo(at, now);
  return {
    day: ago <= 0 ? "Today" : days.length > WEEK || ago >= WEEK ? date(at) : DAYS[new Date(at).getDay()],
    time: clock(at),
  };
};
// Under a chart, and in the line over it while the pointer is on that day.
export const namesUnder = ({ days, at }) =>
  days.map((day) => {
    if (daysAgo(day, at) === 0) return "Today";
    return days.length > WEEK ? shortDate(day) : DAYS[new Date(day).getDay()].slice(0, 3);
  });
export const fullName = (day, { at }) => (daysAgo(day, at) === 0 ? `Today, ${date(day)}` : longDay(day));

// ---- is it normal

const some = (n) => (n < 100 ? String(Math.round(n * 10) / 10) : thousands(Math.round(n)));
// Each number by its id: its name, how it's written, and what to say of it over or under what most weeks have.
export const NORMAL = {
  usage: { name: "Usage", says: usd, more: "more usage", less: "less usage" },
  shipped: { name: "Shipped", says: (n) => thousands(Math.round(n)), more: "more shipped", less: "less shipped" },
  live: { name: "Asked to live", says: mins, more: "it took longer to go live", less: "it went live sooner" },
  answer: { name: "You answer in", says: mins, more: "your answers took longer", less: "your answers came sooner" },
  wrong: {
    name: "Went wrong",
    says: some,
    more: "more went wrong",
    less: "less went wrong",
    tip: "How many entries Activity has for what went wrong, like a failed check or work a limit stopped",
  },
  full: {
    name: "Computer full",
    says: mins,
    more: "the computer was full for longer",
    less: "the computer was full for less time",
    tip: "How long the CPU was over 80% or the memory over 85%, while Herdr was in sight",
  },
  limits: {
    name: "Near a limit",
    says: some,
    more: "a limit ran high more often",
    less: "a limit ran high less often",
    tip: "How many times one of the plan's limits went over 75%",
  },
};
// How far one is from the band of most weeks, by how many times.
const apart = ({ value, usual, stands }) => {
  const [over, under] = stands === "more" ? [value, usual.high] : [usual.low, value];
  return under > 0 ? over / under : Infinity;
};
export function normalSays(span) {
  const held = span.normal.filter(({ value, usual }) => value !== null && usual),
    off = held.filter(({ stands }) => stands !== "usual").sort((a, b) => apart(b) - apart(a));
  if (!held.length) {
    if (span.normal.some(({ waits }) => waits === "reading"))
      return "The weeks before are still being read, so there's nothing to hold it against yet.";
    const from = Math.min(...span.normal.map(({ waits }) => (typeof waits === "number" ? waits : Infinity)));
    return Number.isFinite(from)
      ? `That takes four weeks before these ${daysSay(span.days.length)} to hold them against. There will be on ${longDay(from)}.`
      : "Too little happened in the weeks before to say.";
  }
  // Last, since it's only how much the answer is of.
  const without = span.normal.length - held.length,
    partial = without ? ` Not enough history yet for ${without} of the ${span.normal.length}.` : "";
  if (!off.length) return `Yes, like most weeks.${partial}`;
  const rest = held.length > off.length ? " The rest is as usual." : "";
  return `${off.length * 2 > held.length ? "No" : "Not all of it"}: ${listed(off.map(({ id, stands }) => NORMAL[id][stands]))}.${rest}${partial}`;
}
// What stands at the end of a row: what most weeks had, or when there will be something to go by, `isShort` where there's little room.
export function mostWeeks({ id, usual, waits }, isShort = false) {
  const { says } = NORMAL[id];
  if (usual) {
    const [low, high] = [says(usual.low), says(usual.high)];
    return low === high ? low : `${low} to ${high}`;
  }
  if (waits === "reading") return "Still being read";
  if (typeof waits !== "number") return "Too few to say";
  return isShort ? `Ready ${shortDate(waits)}` : `Ready on ${date(waits)}`;
}

// ---- what your agents used

// Each kind of work (bin/agent-work.mjs), and what would make one smaller where it's beside the work itself. The helpers in the chart of the usage are
// reviews and the other helpers together.
export const WORK = {
  workers: { name: "Workers" },
  reviews: { name: "Reviews", next: "have small fixes reviewed together" },
  helpers: { name: "Other helpers", next: "have sessions look small things up themselves, with no helper" },
  // Each time it wakes it reads its whole chat again, and a long one is also saved anew each time it's shortened.
  hq: { name: "HQ", next: "have HQ wake up less often and start a fresh chat sooner" },
  own: { name: "Your chats" },
};
// `now` is when it's looked at, which can be days after an old count.
export function workSays(span, now) {
  const { rows, plan, waits } = span.work;
  if (waits) return "What each kind of work used is still being counted, the newest first.";
  const { name } = WORK[rows[0].id],
    most =
      rows.length < 2
        ? `Only ${name === "HQ" ? name : name.toLowerCase()} used any in the ${lastDays(span)}.`
        : `${name} used the most in the ${lastDays(span)}.`;
  if (!plan || now >= plan.from + WEEK * 24 * 60 * MIN) return most;
  // The plan's own week, as the ring at the sidebar's foot has it, which began on another day than these seven.
  const ago = daysAgo(plan.from, now),
    since = ago === 0 ? "Today" : `Since ${ago < WEEK ? "" : "last "}${DAYS[new Date(plan.from).getDay()]}`;
  return `${most} ${since} your agents used ${plan.used}% of the plan.`;
}
// What stands quietly after a kind's name, and in a narrow pane only the number, so the name stays whole. One that moved by a point at most has
// nothing, so the ones that changed stand out.
export function workNote({ share, was }, span, isShort = false) {
  if (was === null || Math.abs(Math.round(share * 100) - Math.round(was * 100)) <= 1) return null;
  if (isShort) return `was ${percent(was)}`;
  if (!was) return "none before";
  return `${share > was ? "up" : "down"} from ${percent(was)}`;
}
// From here on a kind grew by enough to say so, more than one moves from week to week by itself.
// Under so many days with any usage it's chance.
const GREW = 0.07,
  DAYS_LEAST = 3;
// The one thing to change next, or null where the numbers don't ask for any: one that's beside the work itself and used more than it, or grew a lot.
export function workNext({ work }) {
  const { rows, days, waits } = work;
  if (waits || days < DAYS_LEAST) return null;
  const itself = sum(rows.filter(({ id }) => !WORK[id].next).map(({ share }) => share)),
    it = rows.find(({ id, share, was }) => WORK[id].next && (share > itself || (was !== null && share - was >= GREW)));
  if (!it) return null;
  const { name, next } = WORK[it.id],
    who = it.id === "hq" ? "it" : name.toLowerCase(),
    why = it.share > itself ? "used more than the work itself" : `went from ${percent(it.was)} to ${percent(it.share)}`;
  return `To change next: ${next}, since ${who} ${why}.`;
}
// When a count is from, once it's too old to go without saying.
export const isOld = (at, now) => now - at > 10 * MIN;
export function workWhen(at, now) {
  if (!isOld(at, now)) return null;
  const ago = daysAgo(at, now),
    day = ago <= 0 ? "" : ago === 1 ? "yesterday " : `on ${date(at)} `;
  return `counted ${day}at ${clock(at)}`;
}

// ---- the usage

const WHO = {
  workers: { name: "Workers", within: "workers" },
  helpers: {
    name: "Helpers", // Reviews too, as the line over the chart says. Any longer is cut beside it.
    within: "helpers and reviews",
  },
  hq: { name: "HQ", within: "HQ" },
  own: { name: "Your chats", within: "your chats" },
};
// The parts of each day's column, the first at the bottom: by who used it, or by project.
export const usageParts = ({ parts, projects }, split) =>
  split === "project"
    ? projects.map(({ name, values }) => ({ name: name || "Other", within: name || "the rest", values }))
    : parts.map(({ id, values }) => ({ ...WHO[id], values }));
export const totalsOf = (parts, days) => days.map((_, i) => sum(parts.map(({ values }) => values[i])));

export function usageSays(span, split) {
  const { usage } = span;
  if (usage.waits) return "Claude Code's files are still being read, the newest first.";
  const parts = usageParts(usage, split),
    byDay = totalsOf(parts, span.days),
    all = sum(byDay),
    unknown = usage.unpriced ? " A model with no known price was used too, and isn't in here." : "";
  if (!all) return `Nothing was used in the ${lastDays(span)}.${unknown}`;
  const most = byDay.indexOf(Math.max(...byDay)),
    isOne = byDay.filter(Boolean).length < 2;
  // By the day it's asked which one, so that comes first, and then what they came to together. What it was for is the question over it.
  if (split !== "project") {
    const day = capital(dayName(span.days[most], span));
    return isOne
      ? `${day}, which had all of it: ${usd(all)} at API prices.${unknown}`
      : `${day}, with ${usd(byDay[most])}. All ${daysSay(span.days.length)} came to ${usd(all)} at API prices.${unknown}`;
  }
  // What's in no project, or in the small ones together, is no answer to which one.
  const [top] = usage.projects
    .filter(({ name }) => name)
    .map(({ name, values }) => ({ name, all: sum(values) }))
    .sort((a, b) => b.all - a.all);
  let then = isOne
    ? `All of it was ${onDay(span.days[most], span)}.`
    : `The biggest day was ${dayName(span.days[most], span)}.`;
  const [ships] = usage.projects.filter(({ shipped }) => shipped).sort((a, b) => b.shipped - a.shipped);
  if (ships) {
    const where = ships.name === top?.name ? "The most shipped there too" : `The most shipped in ${ships.name}`;
    then = `${where}, ${thousands(ships.shipped)} of ${thousands(sum(span.ships.shipped))}.`;
  }
  const which = top?.all
    ? `${top.name}, with ${usd(top.all)} of ${usd(all)}`
    : `None that's known. It came to ${usd(all)}`;
  return `${which} at API prices. ${then}${unknown}`;
}
export function usageOn(span, split, i) {
  const parts = usageParts(span.usage, split).filter(({ values }) => values[i] > 0),
    all = usd(sum(parts.map(({ values }) => values[i])));
  if (!parts.length) return "Nothing used.";
  return parts.length < 2
    ? `${capital(all)}.`
    : `${all}: ${parts.map(({ within, values }) => `${within} ${usd(values[i])}`).join(", ")}.`;
}

// ---- how fast

const middleOf = (list) => {
  const sorted = [...list].sort((a, b) => a - b),
    half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};
export const middles = ({ days }) => days.map((list) => (list.length ? middleOf(list) : null));
// Within this much of each other two stretches took as long, and under so many things it's chance.
const SAME = 0.1,
  LEAST = 5;
export function fasterSays(span) {
  const { shipped, days, mid, before } = span.ships,
    then = `the ${daysBefore(span)}`,
    many = sum(shipped),
    timed = sum(days.map((list) => list.length)),
    each = " Press a dot to see where its time went.";
  if (!many) return `Nothing shipped in the ${lastDays(span)}.`;
  if (!timed) return `${count(many, "thing")} shipped, and when ${many === 1 ? "it" : "each"} began isn't known.`;
  const took = timed === 1 ? `The one that shipped took ${mins(mid)}` : `Half was live within ${mins(mid)} of asking`;
  if (before === null) return `${took}. ${capital(then)} had too little to compare it with.${each}`;
  if (timed < LEAST) return `Too few to say. ${took}, and within ${mins(before)} in ${then}.${each}`;
  const how = mid / before - 1,
    than = mins(mid) === mins(before) ? `the same as in ${then}` : `and within ${mins(before)} in ${then}`;
  return `${how < -SAME ? "Yes" : how > SAME ? "No, slower" : "About the same"}. ${took}, ${than}.${each}`;
}
export function fasterOn({ ships }, i) {
  const many = ships.shipped[i],
    list = ships.days[i],
    has = `${thousands(many)} shipped`;
  if (!many) return "Nothing shipped.";
  if (!list.length) return `${has}, with no known start.`;
  if (many === 1) return `${has}, in ${mins(list[0])}.`;
  if (list.length === 1) return `${has}, one of them with a known start, in ${mins(list[0])}.`;
  const half = list.length < many ? `half of the ${thousands(list.length)} with a known start` : "half of them";
  return `${has}, ${half} within ${mins(middleOf(list))}, where the line is. The slowest took ${mins(Math.max(...list))}.`;
}

// ---- what takes the longest

// In the order a thing goes through them. `kind` is its color, and `slow` what a thing in the list of slow ones was kept by.
export const STEPS = {
  start: { name: "Waiting to start", kind: "wait", slow: "waiting to start" },
  build: { name: "Building", kind: "work", slow: "building" },
  "build-review": { name: "Building and review", kind: "work", slow: "building and in review" },
  review: { name: "Review and fixes", kind: "work", slow: "in review" },
  "start-build": { name: "Until it was ready", kind: "work", slow: "until it was ready" },
  held: { name: "Waiting for a go", kind: "you", slow: "waiting for a go" },
  land: { name: "Going live", kind: "wait", slow: "going live" },
};
// In the time line of one thing two of these can be one, where the moment between them isn't known (`PART_OF` in bin/analytics.mjs).
const JOINED = {
  "build-land": { name: "Building to live", kind: "work" },
  "review-land": { name: "Review to live", kind: "work" },
  all: { name: "Asked to live", kind: "work" },
};
// The parts of one thing, each from where the one before it ended, in minutes since it was asked for.
export function lineOf({ minutes, parts }) {
  let at = 0;
  return (parts.length ? parts : [["all", minutes]]).map(([id, value]) => {
    const { name, kind } = STEPS[id] ?? JOINED[id] ?? JOINED.all,
      from = at;
    at += value;
    return { name, kind, from, value };
  });
}
// "Monday 2:10pm to 9:12pm", with the second day too where it's another one.
export function whenSays({ from, to: at }) {
  const day = (at) => DAYS[new Date(at).getDay()].slice(0, 3),
    isFar = at - from > 6 * 86_400_000,
    says = (at) => `${isFar ? date(at) : day(at)} ${clock(at)}`;
  return `${says(from)} to ${daysAgo(from, at) === 0 ? clock(at) : says(at)}`;
}
export const slowSays = (slow) => (slow && STEPS[slow[0]] ? `${mins(slow[1])} ${STEPS[slow[0]].slow}` : "");
export const stepsIn = ({ steps }) =>
  Object.keys(STEPS).flatMap((id) => steps.parts.filter((part) => part.id === id && (part.value >= 0.5 || part.usual)));
// The one that changed the most is said when it's by half and by some minutes, since from 1m to 2m is no news.
const NEWS = { times: 1.5, minutes: 5 };
export function longestSays(span) {
  if (!span.steps) return `Too few things shipped in the ${lastDays(span)} with all their times known.`;
  const parts = stepsIn(span);
  if (!parts.length) return "No step took as much as a minute.";
  const [top] = [...parts].sort((a, b) => b.value - a.value),
    by = ({ value, usual }) => Math.abs(value - usual),
    [moved] = parts
      .filter(
        ({ value, usual }) =>
          usual !== null &&
          Math.abs(value - usual) >= NEWS.minutes &&
          Math.max(value, usual) >= NEWS.times * Math.min(value, usual),
      )
      .sort((a, b) => by(b) - by(a));
  const news = moved
    ? ` ${STEPS[moved.id].name} went ${moved.value > moved.usual ? "up" : "down"} from ${mins(moved.usual)} to ${mins(moved.value)}.`
    : "";
  const line = parts.some(({ usual }) => usual !== null) ? " The thin line is the usual time." : "";
  return `${STEPS[top.id].name}, mostly ${mins(top.value)}.${news}${line}`;
}

// ---- when agents wait

// From 8am in twos, as `HOURS` in bin/analytics.mjs.
const FROM = 8;
const hourName = (h) => `${h % 12 || 12}${h % 24 < 12 ? "am" : "pm"}`;
const stretch = (k, long = 1) => `from ${hourName(FROM + 2 * k)} to ${hourName(FROM + 2 * (k + long))}`;
export const hourNames = (n) => Array.from({ length: n }, (_, k) => hourName(FROM + 2 * k));
// The shortest stretch of up to six hours that had half of it, or the six hours that had clearly more than their share.
const CLEARLY = 1.25;
function mostly(by) {
  const all = sum(by);
  for (let long = 1; long <= 3; long++) {
    const parts = by.slice(0, by.length - long + 1).map((_, k) => sum(by.slice(k, k + long))),
      most = Math.max(...parts),
      when = stretch(parts.indexOf(most), long);
    if (most * 2 >= all) return `Mostly ${when}`;
    if (long === 3 && most / all >= (CLEARLY * long) / by.length) return `The most ${when}`;
  }
  return "All through the day";
}
export function waitsSay(span) {
  const { rows, since, longest = [] } = span.waits,
    all = sum(rows.map(sum)),
    // The list beside it has requests too, and what waited at night.
    top = longest.length ? `The longest wait was ${mins(longest[0].minutes)}.` : "";
  if (since === null) return `${top} How long sessions stand waiting for you is counted from now on.`.trim();
  // The first day it's counted from can be one of these.
  const isNew = daysAgo(span.days[0], since) > 0,
    first = daysAgo(since, span.at) === 0 ? "today" : dayName(since, span),
    counted = isNew ? ` It's counted since ${first}.` : "";
  if (!all && top) return `No session stood waiting in these hours${isNew ? `, counted since ${first}` : ""}. ${top}`;
  if (!all)
    return `They didn't: no session stood waiting for you${isNew ? "" : ` in the ${lastDays(span)}`}.${counted}`;
  const when = mostly(rows.map(sum)),
    answer = span.normal.find(({ id }) => id === "answer")?.value;
  return `${when}. Sessions stood ${mins(all)} in all${answer ? `, and half of your answers came within ${mins(answer)}` : ""}.${counted}`;
}
export function waitsOn({ waits }, i) {
  const all = waits.rows.map((row) => row[i]),
    most = Math.max(...all),
    when = stretch(all.indexOf(most));
  if (!sum(all)) return "No session stood waiting.";
  return most === sum(all)
    ? `Sessions stood ${mins(most)}, all of it ${when}.`
    : `Sessions stood ${mins(sum(all))} in all, the most ${when}: ${mins(most)}.`;
}

// Completed waits say when they began. An open one says "Still waiting" and needs the time only to tell two of one name apart.
export function waitsIn(span, nameOf) {
  const all = span.waits.longest.map((one) => ({ ...one, name: nameOf(one) }));
  return all.map((one) => {
    if (!one.from || (one.isOpen && !all.some((other) => other !== one && other.name === one.name))) return one;
    const { day, time } = beganOn(one.from, span);
    return { ...one, began: `${day} at ${time}` };
  });
}

// How much of Claude Code's files was read, while there's more.
export const readSays = ({ left, all }) =>
  `Reading what was used, ${Math.min(99, Math.floor((100 * (all - left)) / (all || 1)))}% so far`;
