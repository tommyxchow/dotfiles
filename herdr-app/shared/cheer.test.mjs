import test from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { BLANK, LINES, cheer, seeing } = await loadMod("../shared/cheer.js"), { factsOf } = await loadMod("../shared/day-facts.js"), { dayOf } = await loadMod("../shared/activity.js");
const MINUTE = 60_000, HOUR = 60 * MINUTE, at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const NOON = at(22, 12), DAY = () => 0.99, GAME = () => 0; // What picks a line about the day, and one from a game.
const commitsOf = (counts, since = at(1, 0)) => ({ since, days: Object.fromEntries(Object.entries(counts).map(([day, n]) => [`2026-12-${day.padStart(2, "0")}`, { app: n }])) });
const nothing = { commits: null, entries: null, agents: null, windows: null }, facts = (known, now = NOON) => factsOf({ ...nothing, ...known }, now);
const says = (id, f) => { const line = LINES.find((one) => one.id === id); return line.fits(f) ? line.says(f) : null; };
const entry = (kind, when, more = {}) => ({ id: `${kind}-${when}`, kind, at: when, title: "x", ...more });
const agent = (name, state, since = null) => ({ name, state, since });
const busy = facts({ commits: commitsOf({ 22: 41, 21: 5 }), agents: ["a", "b", "c", "d"].map((name) => agent(name, "working")), entries: [entry("shipped", at(22, 9)), ...[9, 10, 11].map((h) => entry("read", at(22, h)))] });

test("with nothing known, only a line that claims nothing is left, and that's from a game", () => {
  assert.deepEqual(LINES.filter((line) => line.fits(facts({}))).map(({ id }) => id), ["stalker"]);
  host.reset();
  assert.equal(cheer(() => facts({}), { now: NOON, random: DAY }), "");
});

test("a line stays while it's looked at, says today's number on coming back, and gives way after an hour away", () => {
  host.reset();
  let now = NOON, commits = 41; const only = () => ({ ...facts({}), commits }), say = (more = {}) => cheer(only, { now, random: DAY, ...more });
  assert.equal(say(), "41 commits today. You typed none of them.");
  for (let i = 0; i < 90; i++) { now += MINUTE / 2; commits++; assert.equal(seeing(now), false); assert.equal(say(), "41 commits today. You typed none of them."); }
  now += 5 * MINUTE;
  assert.equal(say({ looking: false }), "41 commits today. You typed none of them.", "nobody has come back yet");
  assert.equal(seeing(now), true);
  assert.equal(say(), "131 commits today. You typed none of them.");
  const other = () => cheer(() => ({ ...busy }), { now, random: DAY });
  now += 59 * MINUTE; assert.match(other(), /You typed none/);
  now += 61 * MINUTE; assert.doesNotMatch(other(), /You typed none/);
});

test("Docs keeps a line about commits it can't count again, and only for that day", () => {
  host.reset();
  cheer(() => ({ ...facts({}), commits: 41 }), { now: at(22, 23, 30), random: DAY });
  const unread = (now) => cheer(() => facts({ agents: [agent("a", "working"), agent("b", "working")] }, now), { now, random: DAY });
  assert.match(unread(at(22, 23, 50)), /^41 commits/);
  assert.match(unread(at(23, 0, 10)), /^2 agents are working/);
});

test("none comes back until the others that fit had a turn, and about one in eight is from a game", () => {
  host.reset();
  let now = NOON; const fit = LINES.filter((line) => line.about !== "game" && line.fits(busy)).length, said = Array.from({ length: fit * 3 }, () => cheer(() => busy, { now: now += 2 * HOUR, random: () => 0.5 }));
  assert.ok(fit > 3);
  for (const from of [0, fit, fit * 2]) assert.equal(new Set(said.slice(from, from + fit)).size, fit);
  assert.ok(said.every((line, i) => line !== said[i - 1]));
  const two = facts({ agents: [agent("a", "working"), agent("b", "working")] }); host.reset();
  const turns = [DAY, DAY, GAME, DAY].map((random) => cheer(() => ({ ...two, docs: 3 }), { now: now += 2 * HOUR, random }));
  assert.notEqual(turns[3], turns[1], "a game line between them doesn't bring the last one back");
  let seed = 7, games = 0; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, words = new Set(LINES.filter((line) => line.about === "game" && line.fits(busy)).map((line) => line.says(busy)));
  for (let i = 0; i < 4000; i++) if (words.has(cheer(() => busy, { now: now += 2 * HOUR, random }))) games++;
  assert.ok(games > 400 && games < 600, String(games));
});

test("nothing cute is said while an agent's work has gone wrong, and the line's room is kept while its facts are read", () => {
  host.reset({ shared: { "tc.marks": { t1: "waiting" } } });
  assert.equal(cheer(() => null, { now: NOON }), BLANK);
  assert.ok(cheer(() => busy, { now: NOON, random: GAME }));
  host.reset({ shared: { "tc.marks": { t1: "waiting", t2: "wrong" } } });
  assert.equal(cheer(() => busy, { now: NOON, random: GAME }), "");
  assert.equal(seeing(NOON), false, "or the page would draw again each second");
});

test("today's commits are set against whole days only, and a record needs a week behind it", () => {
  const week = { 15: 12, 16: 24, 17: 13, 18: 25, 19: 30, 20: 16, 21: 20 };
  const f = facts({ commits: commitsOf({ ...week, 14: 41, 22: 40 }) });
  assert.equal(says("last-weekday", f), "Last Tuesday had 12 commits. Today has 40.");
  assert.equal(says("most-since", f), "40 commits today, the most since December 14.");
  assert.equal(says("most-since", facts({ commits: commitsOf({ ...week, 22: 40, 18: 40 }) })), null, "four days isn't one");
  assert.equal(says("most-since", facts({ commits: commitsOf({ ...week, 22: 40 }) })), null, "nothing known beats it");
  assert.equal(says("week", f), null, "60 this week and 161 the last");
  assert.equal(says("week", facts({ commits: commitsOf({ ...week, 22: 150 }) })), "This week has more commits than all of last week. It's Tuesday.");
  assert.equal(says("last-weekday", facts({ commits: commitsOf({ 22: 40 }, at(20, 0)) })), null, "last Tuesday wasn't counted");
});

test("months and weekdays are compared over the weeks that were counted", () => {
  const days = {}, since = new Date(2026, 8, 7).getTime();
  for (let d = new Date(since); d < NOON; d.setDate(d.getDate() + 1)) days[dayOf(d.getTime())] = { app: d.getMonth() === 11 ? 20 : d.getDay() === 6 ? 9 : 1 };
  const f = facts({ commits: { days, since } });
  assert.equal(says("month", f), "December has more commits than October and November combined.");
  assert.match(says("weekdays", f), /^Saturdays average \d+ commits\. \w+s average \d\.$/);
  assert.equal(says("month", facts({ commits: { days, since: new Date(2026, 9, 20).getTime() } })), null, "October wasn't counted whole");
});

test("shipped and answered are set against yesterday up to the same time, where the log goes back that far", () => {
  const older = entry("read", at(20, 9)), yes = (when, n) => entry("decided", when, { answers: Array.from({ length: n }, (_, i) => ({ id: String(i), pick: i ? "a" : "b" })) });
  const list = [...[8, 9, 10, 11].map((h) => entry("shipped", at(22, h))), ...[8, 9, 13, 14, 15].map((h) => entry("shipped", at(21, h))), yes(at(22, 9), 5), yes(at(21, 9), 11), yes(at(21, 20), 30)];
  const f = facts({ entries: [...list, older] });
  assert.equal(says("by-now", f), "4 things shipped. By this time yesterday, 2.");
  assert.equal(says("fewer-asked", f), "You've answered 5 questions today. By now yesterday it was 11.");
  assert.equal(says("picked-a", f), "5 answers today, 4 of them A. The agents have learned to put it first.");
  assert.equal(says("by-now", facts({ entries: list })), null);
});

test("a doc handed over three times is one doc, and by now is by the clock on a day it changes", () => {
  const read = (h, doc) => entry("read", at(22, h), { links: [`~/docs/${doc}.md`] });
  assert.equal(facts({ entries: [read(9, "plan"), read(10, "plan"), read(11, "plan")] }).docs, 1);
  assert.equal(says("docs", facts({ entries: [read(9, "a"), read(10, "b"), read(11, "c")] })), "The agents wrote you 3 docs today. Sorry.");
  const march = (day, h) => new Date(2026, 2, day, h).getTime();
  assert.equal(facts({ entries: [new Date(2026, 2, 7, 11, 30).getTime(), march(7, 9), march(6, 9)].map((when) => entry("shipped", when)) }, march(8, 12)).shippedByNow, 2);
});

test("a job that took all day is told by what its commit was filed as, and all of them together by their hours", () => {
  const job = (hours, change, title = change.replace(/^.*?: (.)/, (_all, first) => first.toUpperCase())) => entry("shipped", at(22, 11), { change, title, took: { started: { at: at(22, 11) - hours * HOUR, by: "typed" }, live: { at: at(22, 11), by: "push" } } });
  const f = facts({ entries: [job(8, "chore(docs): tidy up"), job(9.5, "style(inbox): less air"), job(1, "fix: it")] });
  assert.equal(says("filed", f), "One job took 9 hours to ship today. It was filed as a style change.");
  assert.equal(says("end-to-end", f), "Laid end to end, today's jobs took over 18 hours. The day is 12 hours old.");
  assert.equal(says("side-quest", f), "Side quest complete: inbox polish.");
  assert.equal(says("filed", facts({ entries: [job(8, "feat: a page")] })), null);
  assert.equal(says("filed", facts({ entries: [job(8, "docs: say how", "A new page, and 1 more change")] })), null, "the last commit isn't the job");
  const before = { ...job(8, "chore: tidy up"), at: at(23, 0, 5) };
  assert.equal(facts({ entries: [before] }, at(23, 1)).longJob, null, "live the day before, and only talked of since");
});

test("CI is only joked about once all of it is fixed", () => {
  const failed = (n, fixed) => entry("wrong", at(22, n), { id: `failed-${n}`, ...(fixed && { fixed }) });
  assert.equal(says("broke", facts({ entries: [failed(8, 1), failed(9, 1)] })), "The agents broke CI 2 times today. They also fixed it 2 times.");
  assert.equal(says("defused", facts({ entries: [failed(8, 1)] })), "The bomb has been defused.");
  assert.equal(says("defused", facts({ entries: [failed(8, 1), entry("wrong", at(21, 22), { id: "failed-old" })] })), null, "yesterday's is still red");
  for (const more of [failed(10), entry("wrong", at(22, 10), { id: "lost-work" })]) assert.deepEqual(["broke", "defused"].map((id) => says(id, facts({ entries: [failed(8, 1), failed(9, 1), more] }))), [null, null]);
});

test("just past midnight the day is a few minutes old", () => {
  assert.equal(says("just-today", facts({ commits: commitsOf({ 21: 60 }) }, at(22, 0, 14))), "No commits yet today. It has been today for 14 minutes.");
  assert.equal(says("pace", facts({ commits: commitsOf({ 22: 60 }) }, at(22, 1))), null);
});

test("agents are counted as one or many", () => {
  const f = (n, now) => facts({ agents: Array.from({ length: n }, (_, i) => agent(`nav-${i}`, "working", now - (3 - i) * HOUR)) }, now);
  assert.equal(says("christmas", f(1, at(25, 12))), "It's Christmas and 1 agent is working. Nobody told it.");
  assert.equal(says("christmas", f(2, at(25, 12))), "It's Christmas and 2 agents are working. Nobody told them.");
  assert.equal(says("christmas", f(2, NOON)), null);
  assert.equal(says("looking-up", f(2, NOON)), "nav-0 has been working for 3 hours without looking up.");
  assert.equal(says("no-question", facts({ agents: [...["a", "b", "c"].map((name) => agent(name, "working")), agent("d", "blocked")] })), null);
});

test("the plan's limits pick between a full start and saving up", () => {
  const f = (...used) => facts({ windows: used.map((n, i) => ({ id: ["5h", "7d"][i], used: n })) });
  assert.deepEqual([says("max-ammo", f(3, 40)), says("eco", f(3, 40)), says("limit", f(3, 40))], ["Max ammo.", null, null]);
  assert.equal(says("max-ammo", f(2, 97)), null, "the week is nearly gone");
  assert.deepEqual([says("max-ammo", f(30, 83)), says("eco", f(30, 83))], [null, "Eco round."]);
  assert.equal(says("limit", f(30, 83)), "83% of the week's limit is gone. The agents say it was like that when they got here.");
});

test("what the agents learned is said the day after, and only once some of it is live", () => {
  const retro = (title) => says("learned", facts({ entries: [entry("read", at(22, 9), { title })] }));
  assert.equal(retro("Retro for 12/21: agents learned 4 things"), "The agents learned 4 things from yesterday. You were there.");
  assert.equal(retro("Retro for 12/21: agents learned 1 thing, 3 waiting on you"), "The agents learned 1 thing from yesterday. You were there.");
  for (const other of ["Retro for 12/21: found 7 things, 5 waiting on you", "Retro for 12/20: agents learned 4 things", "Retro for 12/2: agents learned 4 things"]) assert.equal(retro(other), null, other);
});
