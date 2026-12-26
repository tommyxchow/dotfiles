// The line under "Nothing needs you", on Home and in Docs: something dry and true about the day, and now and then one from a
// game. LINES is all of them, so add, cut or reword one there and nowhere else.

import { dayOf } from "./activity.js";
import { toldKept } from "./tell.js";
import { called } from "./hq.js";
import { count, thousands } from "./format.js";
import { MARKS } from "./work-states.js";

const agents = (n) => count(n, "agent is", "agents are"),
  things = (n) => count(n, "thing");
// Santa has a line of his own for how much you asked for.
const isAdvent = ({ date }) => /^12-(?:1\d|2[0-5]|\d)$/.test(date);
// What a commit is filed as, by how its subject starts. A feature that took all day is no joke.
const FILED = { chore: "a chore", docs: "a docs change", style: "a style change", test: "a test" };

// Each has a name of its own, which must stay as it is or the line counts as new, then what it's about where that matters ("now" for what's true only
// at this time or on this day), the fact it needs, and its words. The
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
  {
    id: "first-ship",
    fits: (f) => f.firstShip?.minutes < 6 * 60,
    says: (f) => `The first thing shipped at ${f.firstShip.clock}. Nobody asked it to hurry.`,
  },
  {
    id: "busy-hour",
    fits: (f) => f.busyHour?.n >= 6,
    says: (f) =>
      `${f.busyHour.n} things shipped between ${f.busyHour.from} and ${f.busyHour.to}. None of the agents had coffee.`,
  },
  {
    id: "area",
    fits: (f) => f.area?.n >= 6,
    says: (f) => `${f.area.n} changes to ${f.area.name} today. Nobody asked ${f.area.name} how it feels.`,
  },
  {
    id: "fixes",
    fits: (f) => f.fixes >= 5 && f.shipped >= f.fixes * 2,
    says: (f) =>
      `${f.fixes} of the ${f.shipped} things that shipped today were fixes. The agents would like to move on.`,
  },
  {
    id: "quickest",
    fits: (f) => f.quickest >= 2 && f.quickest <= 15,
    says: (f) => `The quickest job today took ${f.quickest} minutes. The others are still talking about it.`,
  },
  {
    id: "longest-job",
    fits: (f) => f.longJob?.hours >= 4 && f.longJob.words.length <= 60,
    says: (f) => `"${f.longJob.words}" took ${f.longJob.hours} hours to ship. It looks smaller from here.`,
  },
  {
    id: "quiet",
    about: "agents",
    fits: (f) => f.sinceShip >= 2 && f.working >= 1,
    says: (f) => `Nothing has shipped for ${f.sinceShip} hours and ${agents(f.working)} working. It's probably fine.`,
  },
  // What you decided
  {
    id: "picked-a",
    fits: (f) => f.decided >= 5 && f.pickedA >= f.decided * 0.6,
    says: (f) => `${f.decided} decisions today, ${f.pickedA} of them A. The agents have learned to put it first.`,
  },
  {
    id: "fewer-asked",
    fits: (f) => f.decided >= 2 && f.decidedByNow >= f.decided + 5,
    says: (f) => `You've decided ${f.decided} things today. By now yesterday it was ${f.decidedByNow}.`,
  },
  {
    id: "lunch",
    fits: (f) => f.decided >= 20 && f.minutes >= 13 * 60,
    says: (f) => `You decided ${f.decided} things today, not counting lunch.`,
  },
  {
    id: "before-5",
    fits: (f) => f.decidedEarly >= 3 && f.minutes >= 5 * 60,
    says: (f) => `You decided ${f.decidedEarly} things between midnight and 5am. The agents wrote them all down.`,
  },
  {
    id: "sent-back",
    fits: (f) => f.sentBack >= 2,
    says: (f) =>
      `${count(f.sentBack, "question")} you sent back today still ${f.sentBack === 1 ? "has" : "have"} no answer. They've been told.`,
  },
  {
    id: "ahead",
    fits: (f) => f.shipped >= 3 && f.decided > f.shipped,
    says: (f) => `${f.decided} decisions, ${f.shipped} things shipped. You're ahead.`,
  },
  // What you asked for
  {
    id: "not-started",
    fits: (f) => f.notStarted >= 10,
    says: (f) => `${f.notStarted} things you asked for haven't started. They know who they are.`,
  },
  {
    id: "asked",
    fits: (f) => f.asked >= 10 && !isAdvent(f),
    says: (f) => `You asked for ${f.asked} things today. The agents are taking turns.`,
  },
  {
    id: "asks-finished",
    fits: (f) => f.finished >= 10,
    says: (f) => `${things(f.finished)} came off your list today. You'll think of more.`,
  },
  // The agents
  {
    id: "wrote-this",
    about: "agents",
    fits: (f) => f.working >= 2,
    says: (f) => `${agents(f.working)} working. An earlier one wrote this line.`,
  },
  {
    id: "looking-up",
    about: "agents",
    fits: (f) => f.longest?.hours >= 2 && f.longest.name.length <= 24,
    says: (f) => `${called(f.longest.name)} has been working for ${f.longest.hours} hours without looking up.`,
  },
  {
    id: "no-question",
    about: "agents",
    fits: (f) => f.working >= 3 && f.blocked === 0,
    says: (f) => `${agents(f.working)} working and none of them has a question. Give it a minute.`,
  },
  {
    id: "christmas",
    about: "now",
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
  {
    id: "new-here",
    about: "agents",
    fits: (f) => f.justCame?.length <= 24,
    says: (f) => `${called(f.justCame)} just got here and is already working. Show-off.`,
  },
  {
    id: "none-working",
    about: "agents",
    fits: (f) => f.agents >= 2 && f.working === 0 && f.blocked === 0,
    says: (f) => `${f.agents} agents are open and none of them is working. Don't wake them.`,
  },
  {
    id: "nobody",
    about: "agents",
    fits: (f) => f.agents === 0,
    says: () => "No agents are running. So this is what it sounds like.",
  },
  // The time and the day
  {
    id: "late",
    about: "now",
    fits: (f) => f.minutes >= 60 && f.minutes < 5 * 60,
    says: (f) => `It's past ${Math.floor(f.minutes / 60)}am. The agents don't sleep, which is no reason to join them.`,
  },
  {
    id: "friday",
    about: "now",
    fits: (f) => f.weekday === "Friday" && f.minutes >= 15 * 60 && f.minutes < 17 * 60,
    says: () => "It's Friday afternoon. The agents have no idea what that means.",
  },
  {
    id: "monday",
    about: "now",
    fits: (f) => f.weekday === "Monday" && f.minutes >= 6 * 60 && f.minutes < 11 * 60,
    says: () => "It's Monday. The agents had all weekend to think of questions.",
  },
  {
    id: "tomorrow",
    about: "now",
    fits: (f) => f.minutes >= 23 * 60,
    says: () => "Tomorrow starts in less than an hour. None of today's numbers are invited.",
  },
  {
    id: "weekend",
    about: "agents",
    fits: (f) => f.weekend && f.working >= 1,
    says: (f) => `It's ${f.weekday}. The agents think that's a kind of Tuesday.`,
  },
  {
    id: "christmas-eve",
    about: "now",
    fits: (f) => f.date === "12-24" && f.working >= 1,
    says: (f) => `It's Christmas Eve and ${agents(f.working)} working. Nobody hung up a stocking.`,
  },
  {
    id: "santa",
    fits: (f) => f.asked >= 10 && isAdvent(f),
    says: (f) => `You asked for ${f.asked} things today. Santa gets a year's notice.`,
  },
  {
    id: "year",
    fits: (f) => f.yearGone >= 90 && f.notStarted >= 1,
    says: (f) => `The year is ${f.yearGone}% over. Your list isn't.`,
  },
  {
    id: "new-years-eve",
    about: "now",
    fits: (f) => f.date === "12-31",
    says: () => "Last day of the year. The counts start over tomorrow. The bugs don't.",
  },
  {
    id: "new-year",
    about: "now",
    fits: (f) => f.date === "1-1",
    says: () => "It's a new year. The bugs came along.",
  },
  {
    id: "april",
    about: "now",
    fits: (f) => f.date === "4-1",
    says: () => "It's April 1st. Every number on this page is still real.",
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

// How often one is from a game. A line has its hour at most, whether you look at it or not, and ends with its day, whose numbers it has. One
// out of sight for BACK_MS has the page draw again as you're back.
const GAMES = 1 / 8,
  STAYS_MS = 60 * 60_000,
  BACK_MS = 60_000,
  NOTED_MS = 15_000;
// A line isn't said twice in a day, and for as many days before that as leaves one to say.
const APART = [7, 3, 1],
  DAY_MS = 86_400_000;
// What fills the line's room while its facts are on their way.
export const BLANK = "\u00a0";
// { id, says, since, seen, said }: the line that's up, when it came, when it last was in sight, and when each had its turn. Every page of Docs shares it.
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
const isOver = ({ since }, now) => !(since <= now && now - since < STAYS_MS && dayOf(since) === dayOf(now));
const keep = (line) => {
  localStorage.setItem(KEY, JSON.stringify(line));
  return line.says;
};

// The next line, of those that fit. What's true only now comes first, or its hour would be over before its turn.
function next(f, { id: was, said = {} }, now, random) {
  const fit = LINES.filter((line) => line.fits(f)),
    ago = ({ id }, days) => !(dayOf(said[id] ?? 0) > dayOf(now - days * DAY_MS)),
    fresh = fit.filter((line) => ago(line, 1)),
    of = (about) =>
      fresh.filter((line) => (line.about === "game" || line.about === "now" ? line.about : "day") === about);
  const isGame = random() < GAMES,
    some = [of("now"), of(isGame ? "game" : "day"), of(isGame ? "day" : "game")].find((list) => list.length) ?? [];
  const rested = APART.map((days) => some.filter((line) => ago(line, days))).find((list) => list.length) ?? some,
    // With all of them said today, the one that was longest ago, and the last one again only where it's all there is.
    others = fit.filter(({ id }) => id !== was).sort((a, b) => said[a.id] - said[b.id]),
    again = others.find(({ about }) => about !== "game") ?? others[0] ?? fit[0],
    line = rested[Math.floor(random() * rested.length)] ?? again;
  const kept = Object.fromEntries(Object.entries(said).filter(([, at]) => now - at < (APART[0] + 1) * DAY_MS));
  return keep({
    id: line?.id ?? null,
    says: line?.says(f) ?? "",
    since: now,
    seen: now,
    said: line ? { ...kept, [line.id]: now } : kept,
  });
}

// While an agent's work has gone wrong nothing is said: that's no time to be cute. The sidebar keeps its marks whatever is on screen.
const isQuiet = () => Object.values(toldKept(MARKS) ?? {}).includes("wrong");
// Whether a line went behind another window, with its place empty until you're back.
let waits = false;
// What to say, or "" for nothing. `facts` gives the day's, or null while they're still being read, and is asked at every draw. `looking` is whether
// anyone can be, so a page behind another window doesn't use a line up.
export function cheer(facts, { looking = true, now = Date.now(), random = Math.random } = {}) {
  if (isQuiet()) return "";
  const line = last(),
    isBack = goneFor(line, now) >= BACK_MS,
    isToday = dayOf(line.since ?? 0) === dayOf(now),
    f = facts();
  if (!f) return isBack || !isToday ? BLANK : (line.says ?? "");
  // The page counts the same things right beside it, so the line that's up says today's number, and one that's no longer true makes way. So
  // does a joke whose number has moved on: counting up, it would never end.
  const same = isToday ? LINES.find(({ id }) => id === line.id) : null,
    // Docs doesn't count commits again, so there a line about them stands as Home said it. So does one about the agents while the sidebar is slow.
    known = !(
      (same?.about === "commits" && f.commits === undefined) ||
      (same?.about === "agents" && f.working === undefined)
    ),
    says = !same ? null : !known ? line.says : same.fits(f) ? same.says(f) : null,
    stands = says !== null && (same.about !== "game" || says === line.says);
  if (stands && !(looking && isOver(line, now)))
    return says === line.says && !(isBack && looking) ? says : keep({ ...line, says, seen: looking ? now : line.seen });
  waits = !looking;
  return looking ? next(f, line, now, random) : BLANK;
}
// Notes that the line is being looked at, and says whether it's one to draw again, since you just came back to it or its time is over.
export function seeing(now = Date.now()) {
  if (isQuiet()) return false;
  const line = last(),
    gone = goneFor(line, now);
  if (waits || gone >= BACK_MS || isOver(line, now)) return true;
  if (gone >= NOTED_MS) keep({ ...line, seen: now });
  return false;
}
