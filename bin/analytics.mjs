// token-spend analytics [ms]: works out what the Analytics page shows (herdr-app/mods/tc-docs/analytics-page.js), and prints { left, all }, how
// many bytes of Claude Code's files are still to be read and of how many. The page runs it again until none are.
//
// It leaves two files in ~/.local/state/analytics, week.json and month.json, so the page only ever opens one that's done, and the second time
// it's there at once. They're out of what's on this computer already, with no model and nothing asked of the network:
//
//   usage       Claude Code's files, a piece of `ms` at a time, and local OpenCode counts (usage-days.mjs)
//   --page      also prints model and HQ job aggregates for those same dates, without changing the saved spans
//   reviews     what reviewers used of it, which is read apart (agent-work.mjs)
//   the log     what shipped, went wrong and was asked of you (~/.local/state/activity), read again only once it has more
//   the notes   how full the computer was, the plan's limits, and when sessions stood waiting (herdr-app/shared/day-notes.js)
//
// A computer that has none of one of them has null in its place, and the page leaves that out. One that only just began to be kept says since when.
// A week is the last seven days, today with it, and what's usual is the weeks before it, each up to the same time of its last day, since half a
// Friday held against whole ones would always look quiet. A month is the last 30, and its numbers are
// what a week of them had: all of it by 7 / 30.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDirsIn, workersWithCloses } from "../plugins/tc/skills/retro/day.mjs";
import {
  ACTIVITY_DIR,
  KEEP_DAYS,
  answersOf,
  askNumber,
  asksOf,
  dayIn,
  dayOf,
  entriesOf,
  heardIn,
  isAbout,
  linesIn,
} from "../herdr-app/shared/activity.js";
import { standsTo, weeksUsual } from "../herdr-app/shared/chart-math.js";
import { FULL, KINDS, NOTES, notesIn } from "../herdr-app/shared/day-notes.js";
import { PERIODS, WEEK } from "../herdr-app/shared/periods.js";
import { lengthOf, middle } from "../herdr-app/shared/ship-times.js";
import { shippedIn } from "../herdr-app/shared/shipped.js";
import { NEARLY, SAME_MS, isModelName } from "../herdr-app/shared/usage.js";
import { needingDocs } from "./activity.mjs";
import { isReviewSession, planOf, readReviews, workOf } from "./agent-work.mjs";
import { jobRows } from "./model-jobs.mjs";
import { locked } from "./live-spend.mjs";
import { UNITS_PER_DOLLAR, sessionLabel } from "./token-spend.mjs";
import { readUsage, saveWhole } from "./usage-days.mjs";

const VERSION = 1,
  MINUTE = 60_000,
  HOUR = 60 * MINUTE,
  DAY = 24 * HOUR,
  // How many weeks before say what's usual.
  BEFORE = 8,
  // What usually comes in between two looks. With more than that still to read, the days since the last one aren't whole.
  LAG = 64 << 20,
  TITLE = 110,
  // How many projects have a name. The rest are one.
  PROJECTS = 4,
  LISTED = 5,
  // How many there have to be in each of two stretches to say that one was faster.
  COMPARED = 5;

const sum = (list) => list.reduce((all, n) => all + n, 0),
  median = (list) => (list.length ? middle([...list].sort((a, b) => a - b)) : null);
// The start of the day that's `days` after the one `at` is in, by the calendar, since a day can have 23 or 25 hours.
function dayStart(at, days = 0) {
  const d = new Date(at);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}
// The same time of day, `days` before.
function daysBefore(at, days) {
  const d = new Date(at);
  d.setDate(d.getDate() - days);
  return d.getTime();
}

// ---- the log

// Each time something you asked for came to wait for you, as { title, by, from, to }, with no `to` while it still does. The log says each change
// of one, and one that's written again into a new day is no change. Your answer ends it too, as Home has it (heardIn), since nobody may write
// that down. `needing` is the docs that still ask something now, for one that only links to docs.
export function waitedIn(lines, needing) {
  const open = new Map(),
    settled = new Map(), // By you on Home, which can be taken back.
    all = [];
  const its = new Map(), // The lines of each.
    askOf = (id) => asksOf(its.get(id), true)[0],
    isHeard = (one, needing) => {
      const ask = askOf(one.id);
      return Boolean(ask) && heardIn([ask], one.heard, needing)[0].stands === "working";
    };
  for (const line of lines) {
    if (line.answers)
      for (const one of open.values()) {
        const ask = askOf(one.id),
          heard = ask ? answersOf([line]).filter((answer) => isAbout(ask, answer)) : [];
        if (!heard.length) continue;
        one.heard.push(...heard);
        if (!isHeard(one)) continue;
        one.to = line.at;
        open.delete(one.id);
      }
    if (!askNumber(line.id) || !line.asked) continue;
    const id = `${line.id} ${line.asked}`;
    if (!its.has(id)) its.set(id, []);
    its.get(id).push(line);
    const was = open.get(id);
    if (line.back) {
      const one = settled.get(id);
      if (one) {
        delete one.to;
        open.set(id, one);
      }
      continue;
    }
    if (was && ((line.ask && line.ask !== "needs-you") || line.did)) {
      was.to = line.at;
      open.delete(id);
      if (line.own) settled.set(id, was);
    } else if (!was && line.ask === "needs-you" && !line.did && !line.kept) {
      const one = { id, from: line.at, heard: [] };
      open.set(id, one);
      all.push(one);
    }
  }
  for (const one of open.values()) if (one.heard.length && isHeard(one, needing)) one.to = one.heard.at(-1).at;
  const last = (id, name) => its.get(id).findLast((line) => line[name])?.[name] ?? "";
  return all.map(({ id, heard, ...one }) => ({ ...one, title: last(id, "title"), by: last(id, "by") }));
}

// The times of one thing that shipped, in minutes since the first of them, and the parts between those that are known. Where one in the middle
// isn't, the two parts around it are one, named for both, since how it's divided would be a guess.
const POINTS = ["asked", "started", "reviewed", "ready", "go", "live"];
const PART_OF = {
  "asked started": "start",
  "started reviewed": "build",
  "started ready": "build-review",
  "reviewed ready": "review",
  "ready go": "held",
  "ready live": "land",
  "go live": "land",
  "asked reviewed": "start-build",
  "asked ready": "start-build",
  "started live": "build-land",
  "reviewed live": "review-land",
};
export function partsOfThing(took) {
  // A review that began after it was called ready is part of getting it live, and one from before it was started is of other work.
  const isIn =
      took.reviewed &&
      took.reviewed.at >= (took.started ?? took.asked).at &&
      (!took.ready || took.reviewed.at < took.ready.at),
    known = POINTS.filter((name) => took[name] && (name !== "reviewed" || isIn)),
    parts = [];
  for (let i = 1; i < known.length; i++) {
    const minutes = Math.round((took[known[i]].at - took[known[i - 1]].at) / MINUTE);
    if (minutes > 0) parts.push([PART_OF[`${known[i - 1]} ${known[i]}`] ?? "all", minutes]);
  }
  return parts;
}

export function reduceLog(texts, needing) {
  const lines = linesIn(texts),
    entries = entriesOf(lines),
    byDay = Map.groupBy(entries, ({ at }) => dayOf(at));
  return {
    // What shipped, each once a day, as Home and Activity count it. `took` is there where the log knows when it began.
    things: [...byDay.values()].flatMap((some) =>
      shippedIn(some).map(({ entry: { title, at, took, repo } }) => ({
        title: title.length > TITLE ? `${title.slice(0, TITLE - 1).trimEnd()}…` : title,
        at,
        ...(repo && { repo }),
        ...(took && {
          from: (took.asked ?? took.started).at,
          to: took.live.at, // `at` is when the entry last changed, which a later message does too.
          minutes: Math.max(1, Math.round(lengthOf(took) / MINUTE)),
          parts: partsOfThing(took),
          whole: Boolean(took.asked && took.started && took.ready),
        }),
      })),
    ),
    wrong: entries.filter(({ kind }) => kind === "wrong").map(({ at }) => at),
    waited: waitedIn(lines, needing),
    first: lines.length ? Math.min(...lines.map(({ at }) => at)) : null,
  };
}
// Three months of the log take about a second, so what came of it is kept until a file of it changes, or the docs that still ask something do.
function readLog(home, dir, needing) {
  const folder = path.join(home, ACTIVITY_DIR),
    names = (fs.existsSync(folder) ? fs.readdirSync(folder) : [])
      .filter((name) => name.endsWith(".jsonl") && dayIn(name))
      .sort()
      .slice(-KEEP_DAYS - 1);
  if (!names.length) return null;
  const file = path.join(dir, "log.json"),
    is = [
      ...names.map((name) => {
        const { size, mtimeMs } = fs.statSync(path.join(folder, name));
        return `${name} ${size} ${Math.round(mtimeMs)}`;
      }),
      ...(needing ?? []).map(({ path }) => path),
    ];
  try {
    const kept = JSON.parse(fs.readFileSync(file, "utf8"));
    if (kept.v === VERSION && kept.is.join() === is.join()) return kept.log;
  } catch {
    /* Not yet. */
  }
  const log = reduceLog(
    names.map((name) => fs.readFileSync(path.join(folder, name), "utf8")),
    needing,
  );
  saveWhole(file, JSON.stringify({ v: VERSION, is, log }));
  return log;
}
function readNotes(home) {
  return Object.fromEntries(
    KINDS.map((kind) => {
      const folder = path.join(home, NOTES, kind);
      return [
        kind,
        (fs.existsSync(folder) ? fs.readdirSync(folder) : [])
          .filter((name) => name.endsWith(".jsonl"))
          .sort()
          .flatMap((name) => notesIn(fs.readFileSync(path.join(folder, name), "utf8"))),
      ];
    }),
  );
}

// ---- what a stretch of time had

// Some times as stretches that don't overlap, since two of one session's can.
function merged(stretches) {
  const all = [];
  for (const { from, to } of [...stretches].sort((a, b) => a.from - b.from)) {
    const last = all.at(-1);
    if (last && from <= last.to) last.to = Math.max(last.to, to);
    else all.push({ from, to });
  }
  return all;
}

// The part that made one slow, as [its id, its minutes], or null where none was as much as a third of it.
const slowIn = (minutes, parts) => {
  const [slow] = [...parts].sort((a, b) => b[1] - a[1]);
  return slow && slow[1] * 3 >= minutes ? slow : null;
};

// What shipped in the last so many days with its start known, by the day, each day's in the order they went live, so one more moves none of them. `spanOf` has only how long each
// took, since a month has thousands and the page asks for one at a time: this is the file it finds that one in.
const daysOf = (days, now, things) => {
  const starts = Array.from({ length: days }, (_, i) => dayStart(now, i - days + 1)),
    some = things.filter(({ at, minutes }) => minutes && at >= starts[0] && at <= now).sort((a, b) => a.at - b.at); // The log gives the newest first.
  return starts.map((start, i) => some.filter(({ at }) => at >= start && (i === days - 1 || at < starts[i + 1])));
};
export const thingsOf = (days, { now, log = null }) => ({
  v: VERSION,
  days: daysOf(days, now, log?.things ?? []).map((some) =>
    some.map(({ title, from, at, to, minutes, parts }) => ({ title, from, at, to, minutes, parts })),
  ),
});

// How long each part takes of the usual thing, in minutes that add up to it: the share it has of each thing's own time, on average, of how long
// the one in the middle took. So one that sat for two days counts as much as any other. Null under three that know all their times.
const STEPS_LEAST = 3;
// `isSplit` says whether building and review are two parts, which goes by these where it isn't given.
export function stepsOf(things, { isSplit } = {}) {
  const whole = things.filter((one) => one.whole),
    reviewed = whole.filter(({ parts }) => parts.some(([id]) => id === "review")),
    // Where most have no review, building and it are one part, or the same time would be under two names.
    areTwo = isSplit ?? (reviewed.length >= STEPS_LEAST && reviewed.length * 2 >= whole.length),
    some = areTwo
      ? reviewed
      : whole.map((one) => ({
          ...one,
          parts: one.parts.map(([id, minutes]) => [["build", "review"].includes(id) ? "build-review" : id, minutes]),
        }));
  if (some.length < STEPS_LEAST) return null;
  const all = median(some.map(({ minutes }) => minutes)),
    ids = [...new Set(some.flatMap(({ parts }) => parts.map(([id]) => id)))];
  const share = (id) =>
    sum(
      some.map(
        ({ parts }) =>
          sum(parts.filter((part) => part[0] === id).map((part) => part[1])) / (sum(parts.map((part) => part[1])) || 1),
      ),
    ) / some.length;
  return { all, isSplit: areTwo, parts: Object.fromEntries(ids.map((id) => [id, share(id) * all])) };
}

// The hours you're about, in twos from 8am, and the last one ends at 2am. What stood over a night says when you slept, not when to look.
export const HOURS = [8, 10, 12, 14, 16, 18, 20, 22, 24];
function standing(notes, days, now) {
  const bySession = [...Map.groupBy(notes, ({ address }) => address).values()].map(merged);
  return HOURS.map((hour) =>
    days.map((day) => {
      const at = (h) => new Date(day).setHours(h, 0, 0, 0),
        [from, to] = [at(hour), Math.min(now, at(hour + 2))];
      return Math.round(
        sum(bySession.flat().map((one) => Math.max(0, Math.min(to, one.to) - Math.max(from, one.from)))) / MINUTE,
      );
    }),
  );
}

// Its name as it was before it was closed, since quit.sh then calls it ended- and that.
const labelIn = (sessions, id) => sessionLabel(sessions[id] ?? {}, id).replace(/^ended-/, "");
// Who a session is one chat of, as a key. HQ is one job that goes on in a new chat every day or so, and a session started afresh in its project under
// its own name goes on with the same work. One with no name is only ever itself, and so is one nobody knows the place of.
function whoIs({ name, title, project, cwd } = {}, id) {
  const its = (name || title)?.replace(/^ended-/, ""),
    where = project || cwd;
  if (its?.toLowerCase() === "hq") return "hq";
  return its && where ? JSON.stringify([its, where]) : id;
}
// The most used, each one who did it: { name, dollars }, with its `chats` where it had more than one, and `where` it worked where two that are
// listed have one name. `used` is the dollars of each session by its id. What's listed and `others` add up to all of it, to the cent.
const cents = (n) => Math.round(n * 100) / 100;
function mostUsed(used, sessions) {
  const by = [...Map.groupBy(used, ([id]) => whoIs(sessions[id], id)).values()]
      .map((its) => ({ its, dollars: sum(its.map(([, n]) => n)) }))
      .sort((a, b) => b.dollars - a.dollars),
    all = cents(sum(by.map(({ dollars }) => dollars))),
    listed = by.slice(0, LISTED).map(({ its, dollars }) => {
      const [id] = its[0],
        { project, cwd } = sessions[id] ?? {},
        where = project || path.win32.basename(cwd ?? ""), // Which takes both kinds of slash.
        chats = its
          .map(([id, dollars]) => ({ at: sessions[id]?.start, dollars: cents(dollars) }))
          .sort((a, b) => b.at - a.at);
      return {
        name: labelIn(sessions, id),
        dollars: cents(dollars),
        ...(where && { where }),
        ...(chats.length > 1 && { chats }),
      };
    }),
    isTwice = ({ name }) => listed.filter((one) => one.name === name).length > 1;
  return {
    sessions: listed.map(({ where, ...one }) => ({ ...one, ...(where && isTwice(one) && { where }) })),
    others: {
      many: Math.max(0, by.length - LISTED),
      dollars: by.length > LISTED ? cents(all - sum(listed.map(({ dollars }) => dollars))) : 0,
    },
  };
}

// Everything the page shows of the last `days` days, one of PERIODS.
export function spanOf(days, { now, usage = null, log = null, notes = {} }) {
  const isMonth = days > WEEK,
    starts = Array.from({ length: days }, (_, i) => dayStart(now, i - days + 1)),
    from = starts[0],
    // What a number is counted from. A week ends partway through a day, as the ones it's held against do. In a month that's one day of 30 and in
    // a week one of seven, so a month's goes back from this time of day to the same time, and so do the weeks before it.
    counted = isMonth ? daysBefore(now, days) : from,
    // The weeks before, each as { from, to }.
    before = Array.from({ length: BEFORE }, (_, k) => {
      const to = daysBefore(now, days + k * WEEK);
      return { from: isMonth ? daysBefore(to, WEEK) : dayStart(to, 1 - WEEK), to };
    });
  const isIn = (from, to) => (at) => at >= from && at <= to,
    dayAt = (at) => starts.findLastIndex((start) => at >= start);
  const { machine = [], limits = [], stood = [] } = notes,
    things = log?.things ?? [],
    shippedIn = (from, to) => things.filter(({ at }) => at >= from && at <= to),
    timed = (from, to) => shippedIn(from, to).filter(({ minutes }) => minutes);

  const shippedOf = (name) => shippedIn(from, now).filter(({ repo }) => repo === name).length;

  // ---- the usage
  const hourOf = (at) => new Date(at).getHours() + new Date(at).getMinutes() / 60,
    units = (from, to) => {
      // This hour has only what was used so far, so it counts whole.
      let all = 0;
      for (let day = dayStart(from); day <= to; day = dayStart(day, 1)) {
        const hours = usage.state.days[dayOf(day)]?.hours;
        if (!hours) continue;
        const begin = day < from ? hourOf(from) : 0,
          end = dayStart(day, 1) <= to || to === now ? 24 : hourOf(to);
        for (let h = 0; h < 24; h++) all += hours[h] * Math.max(0, Math.min(h + 1, end) - Math.max(h, begin));
      }
      return all / UNITS_PER_DOLLAR;
    },
    // A file last written before `from` has nothing of the days since.
    isRead = (from) =>
      usage.state.whole !== null &&
      usage.state.whole <= from &&
      sum(usage.unread.filter(({ at }) => at >= from).map(({ left }) => left)) < LAG,
    usedDays = usage
      ? Object.keys(usage.state.days)
          .filter((date) => {
            const day = usage.state.days[date];
            return day.unpriced || Object.keys(day.by).length;
          })
          .sort()
      : [];
  // The day that's as far into the days before as `start` is into these, and how much of it counts: the last only up to this time of day.
  const dayBefore = (start) => {
      const day = dayStart(daysBefore(start, days)),
        to = daysBefore(now, days),
        whole = sum(usage.state.days[dayOf(day)]?.hours ?? []) / UNITS_PER_DOLLAR;
      return { date: dayOf(day), part: day === dayStart(to) && whole ? units(day, to) / whole : 1 };
    },
    // Whether those days are all read, or a first day by itself would pass for a week.
    isBack = () => {
      const since = dayStart(daysBefore(now, days), 1 - days);
      return usedDays[0] <= dayOf(since) && isRead(since);
    };
  // What each project used, all of them, with what it did in as many days before, up to the same time of the last of them: { projects: [{ name,
  // dollars, before, shipped }], hq: { dollars, before } }, for the page to sum by lane. HQ runs all of them from one folder, so what it used is no
  // project's. `before` is null while Claude Code's files aren't read back that far.
  function effort(isHq) {
    const { state } = usage,
      hasBefore = isBack(),
      all = new Map();
    const add = (day, key, part) => {
      for (const [id, [main, helpers]] of Object.entries(day?.by ?? {})) {
        const name = isHq(id) ? null : state.sessions[id]?.project || "";
        if (!all.has(name)) all.set(name, { dollars: 0, before: 0 });
        all.get(name)[key] += ((main + helpers) * part) / UNITS_PER_DOLLAR;
      }
    };
    for (const start of starts) {
      add(state.days[dayOf(start)], "dollars", 1);
      if (!hasBefore) continue;
      const { date, part } = dayBefore(start);
      add(state.days[date], "before", part);
    }
    const cents = (n) => Math.round(n * 100) / 100,
      said = ({ dollars, before }) => ({ dollars: cents(dollars), before: hasBefore ? cents(before) : null }),
      hq = all.get(null);
    return {
      projects: [...all]
        .filter(([name]) => name !== null)
        .sort((a, b) => b[1].dollars - a[1].dollars)
        .map(([name, one]) => ({ name, ...said(one), shipped: name ? shippedOf(name) : 0 })),
      hq: hq ? said(hq) : null,
    };
  }
  const labelOf = (id) => labelIn(usage.state.sessions, id),
    kindOf = (id) => {
      const label = labelOf(id);
      return label === "hq" ? "hq" : usage.state.sessions[id]?.worker || usage.workers.has(label) ? "workers" : "own";
    };
  // What kind of work used the most, and how much of the plan. The plan's own week is only ever this one.
  function work() {
    const { state, reviews } = usage,
      since = dayStart(daysBefore(now, days), 1 - days),
      // A few small files can be most of the reviews, so each has to be read once.
      isCounted = (from) => !reviews.unread.some(({ at, isNew }) => isNew && at >= from),
      on = (date, part) => ({ by: state.days[date]?.by, reviews: reviews.days[date], part });
    if (!isRead(from) || !isCounted(from)) return { waits: "reading" };
    const before = isBack() && isCounted(since) ? starts.map(dayBefore).map(({ date, part }) => on(date, part)) : null,
      its = workOf(
        starts.map((start) => on(dayOf(start))),
        before,
        (id) => (isReviewSession(labelOf(id)) ? "reviews" : kindOf(id)),
      );
    return its && { ...its, plan: days === WEEK ? planOf(limits, now) : null };
  }
  function used() {
    const { state } = usage;
    const parts = {
        workers: starts.map(() => 0),
        helpers: starts.map(() => 0),
        hq: starts.map(() => 0),
        own: starts.map(() => 0),
      },
      projects = new Map(),
      bySession = new Map();
    for (const [i, start] of starts.entries())
      for (const [id, [main, helpers]] of Object.entries(state.days[dayOf(start)]?.by ?? {})) {
        parts[kindOf(id)][i] += main / UNITS_PER_DOLLAR;
        parts.helpers[i] += helpers / UNITS_PER_DOLLAR;
        const project = state.sessions[id]?.project || "";
        if (!projects.has(project))
          projects.set(
            project,
            starts.map(() => 0),
          );
        projects.get(project)[i] += (main + helpers) / UNITS_PER_DOLLAR;
        bySession.set(id, (bySession.get(id) ?? 0) + (main + helpers) / UNITS_PER_DOLLAR);
      }
    // The most used first, and what's in none of those that have a name last.
    const ranked = [...projects].filter(([name]) => name).sort((a, b) => sum(b[1]) - sum(a[1])),
      rest = [...ranked.slice(PROJECTS).map(([, values]) => values), ...(projects.has("") ? [projects.get("")] : [])];
    return {
      parts: Object.entries(parts)
        .filter(([, values]) => values.some(Boolean))
        .map(([id, values]) => ({ id, values: values.map(cents) })),
      projects: [
        ...ranked
          .slice(0, PROJECTS)
          .map(([name, values]) => ({ name, values: values.map(cents), shipped: shippedOf(name) })),
        ...(rest.length
          ? [{ name: "", values: starts.map((_, i) => cents(sum(rest.map((values) => values[i])))) }]
          : []),
      ],
      effort: effort((id) => kindOf(id) === "hq"),
      ...mostUsed([...bySession], state.sessions),
      // OpenCode's answers, like GPT's, are only tokens here, so a day with any is missing some too.
      unpriced: starts.some((start) => {
        const day = state.days[dayOf(start)];
        return Boolean(day?.unpriced || Object.values(day?.models ?? {}).some(({ units }) => units === null));
      }),
    };
  }

  // ---- each number, and what most weeks had
  // `since` is when it began to be kept, and `isWhole` whether all of it is read back to then.
  const row = (id, since, measure, { perWeek = true, isWhole = () => true } = {}) => {
    if (since === null) return [];
    if (!isWhole(counted)) return [{ id, value: null, usual: null, waits: "reading" }];
    // The days it wasn't kept for would only make a week of it look like less.
    const keptDays = Math.round((dayStart(now) - dayStart(since)) / DAY) + 1,
      value = perWeek ? (measure(counted, now) * WEEK) / Math.max(WEEK, Math.min(days, keptDays)) : measure(from, now),
      kept = before.filter((week) => dayStart(week.from) >= dayStart(since) && isWhole(week.from)),
      usual = weeksUsual(kept.map((week) => measure(week.from, week.to)).filter((n) => n !== null)),
      isKeptLong = before.slice(0, 4).every((week) => dayStart(week.from) >= dayStart(since));
    return [
      {
        id,
        value,
        usual,
        stands: value === null ? null : standsTo(value, usual),
        since,
        // The day there will be four weeks before this one, or why there's nothing though that's past.
        ...(!usual && {
          waits: !isKeptLong
            ? dayStart(since, days + 4 * WEEK - (isMonth ? 0 : 1))
            : before.slice(0, 4).every((week) => isWhole(week.from))
              ? "few"
              : "reading",
        }),
      },
    ];
  };
  // How many windows came near their end. Two sessions can have read one's reset a moment apart.
  const near = (from, to) => {
      const some = limits.filter(({ at, used }) => used >= NEARLY && at >= from && at <= to);
      return sum(
        [...Map.groupBy(some, ({ window }) => window).values()].map((its) => {
          const resets = its.map((one) => one.resets).sort((a, b) => a - b);
          return resets.filter((at, i) => !i || at - resets[i - 1] > SAME_MS).length;
        }),
      );
    },
    full = (from, to) =>
      machine.filter(({ at, busy, memory }) => at >= from && at <= to && (busy >= FULL.cpu || memory >= FULL.memory))
        .length,
    firstOf = (list) => (list.length ? list[0].at : null),
    logSince = log?.first ?? null,
    settled = (from, to) => (log?.waited ?? []).filter((one) => one.to >= from && one.to <= to);
  const normal = [
    ...row("usage", usedDays.length ? new Date(`${usedDays[0]}T00:00`).getTime() : usage?.any ? now : null, units, {
      isWhole: usage ? isRead : undefined,
    }),
    ...row("shipped", logSince, (from, to) => shippedIn(from, to).length),
    ...(things.some(({ minutes }) => minutes)
      ? row("live", logSince, (from, to) => median(timed(from, to).map(({ minutes }) => minutes)), { perWeek: false })
      : []),
    ...(log?.waited.length
      ? row("answer", logSince, (from, to) => median(settled(from, to).map((one) => (one.to - one.from) / MINUTE)), {
          perWeek: false,
        })
      : []),
    ...row("wrong", logSince, (from, to) => log.wrong.filter(isIn(from, to)).length),
    ...row("full", firstOf(machine), full),
    ...row("limits", firstOf(limits), near),
  ];

  // ---- what shipped, by the day, and by its parts
  const byDay = daysOf(days, now, things),
    mine = byDay.flat(),
    last = timed(daysBefore(from, days), daysBefore(now, days)),
    steps = stepsOf(mine),
    stepsBefore = before
      .filter((week) => logSince !== null && dayStart(week.from) >= dayStart(logSince))
      .map((week) => stepsOf(timed(week.from, week.to), steps ?? undefined)) // With the same parts as this one.
      .filter(Boolean);
  const waiting = [
    ...(log?.waited ?? []).map((one) => ({
      name: one.title,
      by: one.by,
      from: one.from,
      to: one.to ?? now,
      isOpen: !one.to,
    })),
  ];
  const isTold = (one) =>
    waiting.some((ask) => ask.by && ask.by === one.name && one.from < ask.to && one.to > ask.from);
  for (const one of stood)
    if (!isTold(one)) waiting.push({ name: one.name, isSession: true, from: one.from, to: one.to });
  // The notes all began on one day, and the first wait can have come much later.
  const began = [firstOf(machine), ...stood.map((one) => one.from)].filter((at) => at !== null),
    stoodSince = began.length ? Math.min(...began) : null;
  return {
    v: VERSION,
    at: now,
    days: starts,
    reading:
      usage?.left > LAG || (usage && !isRead(from)) ? { left: usage.left, all: usage.all, isDue: !isRead(from) } : null,
    normal,
    usage: usage?.any ? (isRead(from) ? used() : { waits: "reading" }) : null,
    work: usage?.any && usage.reviews ? work() : null,
    ships: things.length
      ? {
          // Only how long each took, since a month has thousands of them.
          days: byDay.map((some) => some.map(({ minutes }) => minutes)),
          // When each went live, which says it's the same one.
          at: byDay.map((some) => some.map(({ at }) => at)),
          shipped: starts.map((_, i) => shippedIn(from, now).filter(({ at }) => dayAt(at) === i).length),
          mid: median(mine.map(({ minutes }) => minutes)),
          before:
            last.length >= COMPARED && dayStart(logSince) <= dayStart(now, 1 - 2 * days)
              ? median(last.map(({ minutes }) => minutes))
              : null,
          // `day` and `nth` say which it is of `days`, here and in the file of the things themselves.
          slowest: byDay
            .flatMap((some, day) => some.map((one, nth) => ({ ...one, day, nth })))
            .sort((a, b) => b.minutes - a.minutes)
            .slice(0, LISTED)
            .map(({ title, minutes, parts, day, nth }) => ({ title, minutes, slow: slowIn(minutes, parts), day, nth })),
        }
      : null,
    steps: things.length
      ? steps && {
          all: steps.all,
          parts: Object.entries(steps.parts).map(([id, value]) => ({
            id,
            value,
            usual: weeksUsual(stepsBefore.map(({ parts }) => parts[id] ?? 0))?.mid ?? null,
          })),
        }
      : undefined,
    waits:
      log?.waited.length || stoodSince !== null
        ? {
            since: stoodSince,
            rows: standing(stood, starts, now),
            longest: waiting
              .filter((one) => one.to >= from)
              .map(({ to, ...one }) => ({ ...one, minutes: Math.round((to - one.from) / MINUTE) }))
              .filter(({ minutes }) => minutes > 0)
              .sort((a, b) => b.minutes - a.minutes)
              .slice(0, LISTED),
          }
        : null,
  };
}

// Send only aggregates to the page. Older writers can still add dollars to
// `by` without a model, so only their difference is unattributed.
function modelTotals(state, dates) {
  const rows = new Map();
  function add({ id, model, effort, units, tokens, calls }) {
    const project = state.sessions[id]?.project || "",
      key = JSON.stringify([project, model, effort, units === null, calls === null]);
    if (!rows.has(key)) rows.set(key, { project, model, effort, units, tokens, calls, unpriced: units === null });
    else {
      const row = rows.get(key);
      if (units !== null) row.units += units;
      if (calls !== null) {
        row.tokens += tokens;
        row.calls += calls;
      }
    }
  }
  for (const date of dates) {
    const day = state.days[date];
    if (!day) continue;
    const left = new Map(Object.entries(day.by).map(([id, pair]) => [id, sum(pair)]));
    for (const row of Object.values(day.models ?? {})) {
      add(row);
      if (row.units !== null) left.set(row.id, left.get(row.id) - row.units);
    }
    for (const [id, units] of left)
      if (units > 0) add({ id, units, model: null, effort: null, calls: null, tokens: null });
  }
  return [...rows.values()];
}

function readJobs(home) {
  try {
    return jobRows(fs.readFileSync(path.join(home, ".local/state/hq/model-jobs.jsonl"), "utf8")).filter(({ built }) =>
      isModelName(built),
    );
  } catch {
    return [];
  }
}

function jobTotals(jobs, dates) {
  const rows = new Map();
  for (const job of jobs) {
    if (!dates.has(job.date)) continue;
    const model = job.built === "astra" ? "gpt-6.3-astra" : job.built,
      project = typeof job.project === "string" && !/[\x00-\x1f\\/]/.test(job.project) ? job.project : "",
      effort = typeof job.effort === "string" && /^[\w-]+$/.test(job.effort) ? job.effort : null,
      key = JSON.stringify([project, model, effort]);
    if (!rows.has(key)) rows.set(key, { model, project, effort, jobs: 0, known: 0, sentBack: 0 });
    const row = rows.get(key);
    row.jobs++;
    // Missing review results count as jobs, never as passes.
    if (Number.isSafeInteger(job.sentBack) && job.sentBack >= 0) {
      row.known++;
      if (job.sentBack) row.sentBack++;
    }
  }
  return [...rows.values()];
}

// Gives { left, all }, or null while another window has it at work.
export function analyze({ home = os.homedir(), now = Date.now(), ms = Infinity, clock, needing, page = false } = {}) {
  const dir = path.join(home, NOTES),
    time = clock ?? Date.now;
  let said = null;
  locked(path.join(dir, "page"), now, () => {
    const began = time(),
      data = (home === os.homedir() && process.env.XDG_DATA_HOME) || path.join(home, ".local/share"),
      read = readUsage(dir, {
        projectsDir: path.join(home, ".claude", "projects"),
        openCodeDb: path.join(data, "opencode/opencode.db"),
        now,
        ms,
        clock,
      });
    if (!read) return;
    const reviews = readReviews(dir, read.files, { now, ms: Math.max(0, ms - (time() - began)), clock: time });
    const log = readLog(home, dir, needing),
      notes = readNotes(home),
      jobs = page ? readJobs(home) : [],
      usage = { ...read, reviews, workers: workersWithCloses(closeDirsIn(home)) };
    said = { left: read.left + reviews.left, all: read.all };
    if (page) Object.assign(said, { at: now, models: {}, jobs: {} });
    for (const [name, days] of Object.entries(PERIODS)) {
      saveWhole(path.join(dir, `${name}-things.json`), JSON.stringify(thingsOf(days, { now, log })));
      const span = spanOf(days, { now, usage: read.any ? usage : null, log, notes });
      if (saveWhole(path.join(dir, `${name}.json`), JSON.stringify(span)) && page) {
        const dates = new Set(span.days.map(dayOf));
        if (!span.usage?.waits) said.models[name] = modelTotals(read.state, dates);
        said.jobs[name] = jobTotals(jobs, dates);
      }
    }
  });
  return said;
}
export function main([ms, mode]) {
  try {
    os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {
    /* It only takes longer to get out of the way. */
  }
  console.log(JSON.stringify(analyze({ ms: Number(ms) || Infinity, needing: needingDocs(), page: mode === "--page" })));
}
