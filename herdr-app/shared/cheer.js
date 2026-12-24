// The line under "Nothing needs you", on Home and in Docs: something dry and true about the day, and now and then one from a
// game. LINES is all of them, so add, cut or reword one there and nowhere else.

import { dayOf } from "./activity.js";
import { read } from "./one-read.js";
import { called } from "./hq.js";
import { count, thousands } from "./format.js";
import { MARKS } from "./work-states.js";

const agents = (n) => count(n, "agent is", "agents are"),
  things = (n) => count(n, "thing");
// What a commit is filed as, by how its subject starts. A feature that took all day is no joke.
const FILED = { chore: "a chore", docs: "a docs change", style: "a style change", test: "a test" };

// Each has a name of its own, which must stay as it is or the line counts as new, then what it's about where that matters, the fact it needs, and its words. The
// facts are day-facts.js's, and one that isn't known is missing, which no `fits` here lets through. Every number has to be
// true, and "today" never sets a half day against a whole one unless today is already ahead.
export const LINES = [
  // Commits
  {
    id: "typed",
    about: "commits",
    fits: (f) => f.commits >= 10,
    says: (f) => `${thousands(f.commits)} commits today. You typed none of them.`,
  },
  {
    id: "last-weekday",
    about: "commits",
    fits: (f) => f.lastWeekday >= 2 && f.commits > f.lastWeekday * 1.5,
    says: (f) => `Last ${f.weekday} had ${f.lastWeekday} commits. Today has ${thousands(f.commits)}.`,
  },
  {
    id: "most-since",
    about: "commits",
    fits: (f) => f.commits >= 10 && f.mostSince,
    says: (f) => `${thousands(f.commits)} commits today, the most since ${f.mostSince}.`,
  },
  {
    id: "week",
    about: "commits",
    fits: (f) => f.lastWeek >= 5 && f.week > f.lastWeek && f.weekend === false,
    says: (f) => `This week has more commits than all of last week. It's ${f.weekday}.`,
  },
  {
    id: "month",
    about: "commits",
    fits: (f) => f.monthsBefore >= 10 && f.month > f.monthsBefore,
    says: (f) => `${f.monthNames[2]} has more commits than ${f.monthNames[0]} and ${f.monthNames[1]} combined.`,
  },
  {
    id: "weekdays",
    about: "commits",
    fits: (f) => f.busiest?.average >= 5 && f.busiest.average >= f.calmest.average * 2,
    says: (f) =>
      `${f.busiest.weekday}s average ${count(f.busiest.average, "commit")}. ${f.calmest.weekday}s average ${f.calmest.average}.`,
  },
  {
    id: "pace",
    about: "commits",
    fits: (f) => f.minutes >= 6 * 60 && f.minutes / f.commits <= 15,
    says: (f) => {
      const every = Math.max(1, Math.round(f.minutes / f.commits));
      return `One commit about every ${every === 1 ? "minute" : `${every} minutes`} since midnight.`;
    },
  },
  {
    id: "just-today",
    about: "commits",
    fits: (f) => f.commits === 0 && f.minutes >= 2 && f.minutes < 60,
    says: (f) => `No commits yet today. It has been today for ${f.minutes} minutes.`,
  },
  // What shipped
  {
    id: "by-now",
    fits: (f) => f.shippedByNow >= 2 && f.shipped > f.shippedByNow,
    says: (f) => `${things(f.shipped)} shipped. By this time yesterday, ${f.shippedByNow}.`,
  },
  {
    id: "end-to-end",
    fits: (f) => f.minutes >= 6 * 60 && f.jobHours * 60 >= f.minutes * 1.3,
    says: (f) =>
      `Laid end to end, today's jobs took over ${thousands(f.jobHours)} hours. The day is ${Math.floor(f.minutes / 60)} hours old.`,
  },
  {
    id: "filed",
    fits: (f) => f.longJob?.hours >= 3 && FILED[f.longJob.type],
    says: (f) => `One job took ${f.longJob.hours} hours to ship today. It was filed as ${FILED[f.longJob.type]}.`,
  },
  {
    id: "broke",
    fits: (f) => f.broke >= 2 && f.broke === f.fixed && !f.red,
    says: (f) => `The agents broke CI ${f.broke} times today. They also fixed it ${f.fixed} times.`,
  },
  { id: "docs", fits: (f) => f.docs >= 3, says: (f) => `The agents wrote you ${f.docs} docs today. Sorry.` },
  // What you answered
  {
    id: "picked-a",
    fits: (f) => f.answers >= 5 && f.pickedA >= f.answers * 0.6,
    says: (f) => `${f.answers} answers today, ${f.pickedA} of them A. The agents have learned to put it first.`,
  },
  {
    id: "fewer-asked",
    fits: (f) => f.answers >= 2 && f.answersByNow >= f.answers + 5,
    says: (f) => `You've answered ${f.answers} questions today. By now yesterday it was ${f.answersByNow}.`,
  },
  // The agents
  {
    id: "wrote-this",
    fits: (f) => f.working >= 2,
    says: (f) => `${agents(f.working)} working. An earlier one wrote this line.`,
  },
  {
    id: "looking-up",
    fits: (f) => f.longest?.hours >= 2 && f.longest.name.length <= 24,
    says: (f) => `${called(f.longest.name)} has been working for ${f.longest.hours} hours without looking up.`,
  },
  {
    id: "no-question",
    fits: (f) => f.working >= 3 && f.blocked === 0,
    says: (f) => `${agents(f.working)} working and none of them has a question. Give it a minute.`,
  },
  {
    id: "christmas",
    fits: (f) => f.date === "12-25" && f.working >= 1,
    says: (f) => `It's Christmas and ${agents(f.working)} working. Nobody told ${f.working === 1 ? "it" : "them"}.`,
  },
  {
    id: "limit",
    fits: (f) => f.weekUsed >= 60,
    says: (f) => `${f.weekUsed}% of the week's limit is gone. The agents say it was like that when they got here.`,
  },
  {
    id: "learned",
    fits: (f) => f.learned >= 1,
    says: (f) => `The agents learned ${things(f.learned)} from yesterday. You were there.`,
  },
  // From games
  { id: "max-ammo", about: "game", fits: (f) => f.leastUsed <= 5 && f.mostUsed <= 50, says: () => "Max ammo." },
  { id: "eco", about: "game", fits: (f) => f.mostUsed >= 80, says: () => "Eco round." },
  { id: "checkpoint", about: "game", fits: (f) => f.shipped >= 1, says: () => "Checkpoint reached." },
  { id: "round", about: "game", fits: (f) => f.shipped >= 10, says: (f) => `Round ${f.shipped}.` },
  {
    id: "side-quest",
    about: "game",
    fits: (f) => f.styled && f.styled.length <= 16,
    says: (f) => `Side quest complete: ${f.styled} polish.`,
  },
  {
    id: "defused",
    about: "game",
    fits: (f) => f.fixed >= 1 && f.broke === f.fixed && !f.red,
    says: () => "The bomb has been defused.",
  },
  { id: "souls", about: "game", fits: (f) => f.working >= 4, says: () => "Fetch me their souls." },
  { id: "stalker", about: "game", fits: () => true, says: () => "Get out of here, stalker." },
];

// How often one is from a game. A new line comes once the last was out of sight for AWAY_MS, and one that was out of sight for
// BACK_MS says today's numbers as they are by then. While you look at it nothing changes.
const GAMES = 1 / 8,
  AWAY_MS = 60 * 60_000,
  BACK_MS = 60_000,
  NOTED_MS = 15_000;
// What fills the line's room while its facts are on their way.
export const BLANK = "\u00a0";
// { id, says, seen, had }: the line that's up, when it last was, and the ones that had their turn. Every page of Docs shares it.
const KEY = "cheer";
const last = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch {
    return {};
  }
};
// A time still to come is from a clock that was changed.
const goneFor = ({ seen }, now) => (seen <= now ? now - seen : Infinity);
const keep = (line) => {
  localStorage.setItem(KEY, JSON.stringify(line));
  return line.says;
};

// The next line, among those that fit and haven't had their turn since the others did.
function next(f, { had = [] }, now, random) {
  const game = random() < GAMES,
    fit = LINES.filter((line) => (line.about === "game") === game && line.fits(f)),
    kind = new Set(LINES.filter((line) => (line.about === "game") === game).map(({ id }) => id));
  let fresh = fit.filter(({ id }) => !had.includes(id)),
    kept = had;
  if (fit.length && !fresh.length) {
    kept = had.filter((id) => !kind.has(id));
    const was = had.findLast((id) => kind.has(id));
    fresh = fit.length > 1 ? fit.filter(({ id }) => id !== was) : fit;
  }
  const line = fresh[Math.floor(random() * fresh.length)];
  return keep({ id: line?.id ?? null, says: line?.says(f) ?? "", seen: now, had: line ? [...kept, line.id] : kept });
}

// While an agent's work has gone wrong nothing is said: that's no time to be cute. The sidebar keeps its marks whatever is on screen.
const isQuiet = () => Object.values(read(MARKS) ?? {}).includes("wrong");
// What to say, or "" for nothing. `facts` gives the day's, or null while they're still being read. `looking` is whether
// anyone can be, so a page behind another window doesn't use a line up.
export function cheer(facts, { looking = true, now = Date.now(), random = Math.random } = {}) {
  if (isQuiet()) return "";
  const line = last(),
    gone = goneFor(line, now);
  if (!looking || gone < BACK_MS) return line.says ?? "";
  const f = facts();
  if (!f) return BLANK;
  const same = gone < AWAY_MS ? LINES.find(({ id }) => id === line.id) : null;
  if (same?.fits(f)) return keep({ ...line, says: same.says(f), seen: now });
  // Docs doesn't count commits again, so there a line about them stands as Home said it, for as long as it's today. One about agents
  // doesn't, since they come and go.
  if (same?.about === "commits" && f.commits === undefined && dayOf(line.seen) === dayOf(now))
    return keep({ ...line, seen: now });
  return next(f, line, now, random);
}
// Notes that the line is being looked at, and says whether it's one to draw again, since you just came back to it.
export function seeing(now = Date.now()) {
  if (isQuiet()) return false;
  const line = last(),
    gone = goneFor(line, now);
  if (gone >= BACK_MS) return true;
  if (gone >= NOTED_MS) keep({ ...line, seen: now });
  return false;
}
