import test from "node:test";
import assert from "node:assert/strict";
import { decidedLog } from "../test/decided-log.mjs";
import { host, loadMod } from "../test/fake-host.mjs";

const { BLANK, LINES, cheer, seeing } = await loadMod("../shared/cheer.js"),
  { dayFacts, factsOf } = await loadMod("../shared/day-facts.js"),
  { decisionsOf } = await loadMod("../shared/stories.js");
const MINUTE = 60_000,
  at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const NOON = at(22, 12),
  DAY = () => 0.99; // What picks a line about the day.
const commitsOf = (counts, since = at(1, 0)) => ({
  since,
  days: Object.fromEntries(Object.entries(counts).map(([day, n]) => [`2026-12-${day.padStart(2, "0")}`, { app: n }])),
});
const nothing = { commits: null, entries: null, decisions: null, asks: null, agents: null, windows: null },
  facts = (known, now = NOON) => factsOf({ ...nothing, ...known }, now);
const says = (id, f) => {
  const line = LINES.find((one) => one.id === id);
  return line.fits(f) ? line.says(f) : null;
};

test("with nothing known, only a line that claims nothing is left, and that's from a game", () => {
  assert.deepEqual(
    LINES.filter((line) => line.fits(facts({}))).map(({ id }) => id),
    ["stalker"],
  );
  host.reset();
  assert.equal(
    cheer(() => facts({}), { now: NOON, random: DAY }),
    "Get out of here, stalker.",
  );
});

test("today's commits are set against whole days only, and a record needs a week behind it", () => {
  const week = { 15: 12, 16: 24, 17: 13, 18: 25, 19: 30, 20: 16, 21: 20 };
  const f = facts({ commits: commitsOf({ ...week, 14: 41, 22: 40 }) });
  assert.equal(says("last-weekday", f), "Last Tuesday had 12 commits. Today has 40.");
  assert.equal(says("most-since", f), "40 commits today, the most since December 14.");
  assert.equal(
    says("most-since", facts({ commits: commitsOf({ ...week, 22: 40, 18: 40 }) })),
    null,
    "four days isn't one",
  );
  assert.equal(says("most-since", facts({ commits: commitsOf({ ...week, 22: 40 }) })), null, "nothing known beats it");
  assert.equal(says("week", f), null, "60 this week and 161 the last");
  assert.equal(
    says("week", facts({ commits: commitsOf({ ...week, 22: 150 }) })),
    "This week has more commits than all of last week. It's Tuesday.",
  );
  assert.equal(
    says("last-weekday", facts({ commits: commitsOf({ 22: 40 }, at(20, 0)) })),
    null,
    "last Tuesday wasn't counted",
  );
});

// ---- when one comes and goes

// A line on a page that's watched all along, from `from` to `to`: what it said, each as { id, says, at }. It's looked at twice a minute, as the page does each second. `f` gives the facts at a time.
function watched(f, from, to, random = Math.random) {
  const said = [];
  host.reset();
  for (let now = from; now < to; now += 30_000) {
    const says = cheer(() => f(now), { now, random });
    seeing(now);
    const { id } = JSON.parse(localStorage.getItem("cheer"));
    if (said.at(-1)?.id !== id) said.push({ id, says, at: now });
  }
  return said;
}
// A made-up day that goes on shipping, deciding and asking all through it.
const HOUR = 60 * MINUTE;
// Each moment of it is worked out once.
const moments = new Map();
const busy = (now) => {
  if (!moments.has(now)) moments.set(now, busyAt(now));
  return moments.get(now);
};
const busyAt = (now) => {
  const start = at(22, 0),
    many = Math.floor((now - start) / (12 * MINUTE));
  const each = (make) => Array.from({ length: many }, (_, i) => make(i, start + i * 12 * MINUTE)).reverse();
  return factsOf(
    {
      commits: commitsOf({ 21: 90, 22: many * 2 }),
      entries: each((i, at) => ({
        id: `s${i}`,
        at,
        kind: "shipped",
        title: `Change ${i}`,
        change: `fix(nav): change ${i}`,
        repo: "site",
      })),
      decisions: each((i, at) => ({ id: String(i), at, pick: "a", ...(i % 9 === 8 && { back: true }) })),
      asks: each((i, at) => ({ number: i, asked: at, went: at, stands: i % 3 ? "live" : "next", title: "One" })),
      agents: ["nav", "docs", "tests"].map((name) => ({ name, state: "working", since: now - 3 * HOUR, born: start })),
      windows: null,
    },
    now,
  );
};

test("a line has its hour at most though you never look away, and none comes back that day", () => {
  for (let run = 0; run < 20; run++) {
    const said = watched(busy, at(22, 8), at(22, 23, 59));
    assert.ok(said.length >= 16, `${said.length} lines in sixteen hours`);
    said.forEach(({ at: from }, i) => assert.ok((said[i + 1]?.at ?? at(23, 0)) - from <= HOUR + MINUTE));
    assert.equal(new Set(said.map(({ id }) => id)).size, said.length, said.map(({ id }) => id).join(" "));
  }
});

test("a joke whose number has moved on makes way, where a line about today says the new one", () => {
  host.reset();
  const shipped = (n) => () => ({ ...facts({}), shipped: n, commits: 20 + n });
  const up = (id, says) =>
    localStorage.setItem("cheer", JSON.stringify({ id, says, since: NOON, seen: NOON, said: { [id]: NOON } }));
  const back = NOON + 5 * MINUTE,
    look = (n) => cheer(shipped(n), { now: back, random: DAY });
  up("round", "Round 94.");
  assert.equal(look(94), "Round 94.");
  up("round", "Round 94.");
  assert.doesNotMatch(look(95), /Round/);
  up("typed", "114 commits today. You typed none of them.");
  assert.equal(look(95), "115 commits today. You typed none of them.");
});

test("lines about the day come far more often than those from a game", () => {
  let games = 0,
    all = 0;
  for (let run = 0; run < 12; run++)
    for (const { id } of watched(busy, at(22, 8), at(22, 23, 59))) {
      all++;
      if (LINES.find((line) => line.id === id).about === "game") games++;
    }
  assert.ok(games / all < 0.2, `${games} of ${all}`);
  assert.ok(games > 0);
});

test("what's true only now goes first, and midnight ends a line, whose numbers were that day's", () => {
  const said = watched(busy, at(22, 22, 30), at(23, 0, 10));
  assert.ok(said.some(({ id }) => id === "tomorrow"));
  assert.notEqual(said.at(-1).id, "tomorrow");
  assert.equal(new Date(said.at(-1).at).getDate(), 23);
});

test("while its facts are read again the line that's up stays, and only one that comes back waits with its room", () => {
  const up = (seen) =>
    localStorage.setItem(
      "cheer",
      JSON.stringify({ id: "typed", says: "Said", since: NOON - 2 * HOUR, seen, said: {} }),
    );
  host.reset();
  up(NOON - 1000);
  assert.equal(
    cheer(() => null, { now: NOON }),
    "Said",
  );
  up(NOON - 5 * MINUTE);
  assert.equal(
    cheer(() => null, { now: NOON }),
    BLANK,
  );
});

test("what a line says of today is what the page counts", () => {
  const { entries, count } = decidedLog(NOON),
    ship = (id, change, minutes) => ({
      id,
      at: NOON - minutes * MINUTE,
      kind: "shipped",
      title: id,
      change,
      repo: "site",
    });
  const f = facts({
    entries: [ship("a", "feat(nav): add a menu", 5), ship("b", "feat(nav): add a menu", 9), ...entries],
    decisions: decisionsOf(entries),
    asks: [
      { asked: NOON, went: NOON, stands: "next" },
      { asked: at(20, 9), went: at(20, 9), stands: "next" },
      { asked: at(20, 9), went: NOON, stands: "live" },
      { asked: NOON, went: NOON, stands: "answered" },
    ],
  });
  assert.deepEqual([f.shipped, f.decided, f.sentBack], [1, count, 1]);
  assert.deepEqual([f.notStarted, f.finished, f.asked], [2, 1, 1]);
});

test("every line reads whole for some day, with nothing unknown in it", () => {
  const f = {
    ...busy(at(22, 23)),
    ...{ shipped: 60, decided: 70, sentBack: 11, agents: 3, justCame: "nav", yearGone: 98, sinceShip: 3, quickest: 4 },
    ...{
      longJob: { hours: 9, type: "docs", words: "One button goes through every question" },
      monthNames: ["October", "November", "December"],
    },
    ...{
      mostSince: "December 14",
      ...{
        lastWeekday: 12,
        lastWeek: 90,
        monthsBefore: 40,
        shippedByNow: 20,
        decidedByNow: 90,
        weekUsed: 89,
        styled: "Home",
      },
      longest: { name: "nav", hours: 3 },
      busiest: { weekday: "Sunday", average: 20 },
      calmest: { weekday: "Monday", average: 2 },
    },
  };
  for (const line of LINES) {
    const says = line.says(f);
    assert.doesNotMatch(says, /undefined|null|NaN/, line.id);
    assert.ok(says.length <= 125, `${line.id} is ${says.length} long`);
  }
  assert.equal(new Set(LINES.map(({ id }) => id)).size, LINES.length);
});

test("a line that's up says what the page says: a new number at once, and it goes once it's no longer true", () => {
  const up = (id, says) =>
    localStorage.setItem("cheer", JSON.stringify({ id, says, since: NOON, seen: NOON, said: { [id]: NOON } }));
  const f = (more) => () => ({ ...facts({}), minutes: 14 * 60, ...more }),
    look = (more, options) => cheer(f(more), { now: NOON + 5000, random: DAY, ...options });
  host.reset();
  up("lunch", "You decided 20 things today, not counting lunch.");
  assert.equal(look({ decided: 31 }), "You decided 31 things today, not counting lunch.");
  assert.equal(JSON.parse(localStorage.getItem("cheer")).since, NOON);
  // Another project is picked, and it has nothing like that.
  assert.doesNotMatch(look({ decided: 0 }), /decided/);
  up("nobody", "No agents are running. So this is what it sounds like.");
  assert.doesNotMatch(look({ agents: 3, working: 3 }), /No agents/);
  up("nobody", "No agents are running. So this is what it sounds like.");
  // Behind another window it takes no new one.
  assert.equal(look({ agents: 3, working: 3 }, { looking: false }), BLANK);
  assert.equal(JSON.parse(localStorage.getItem("cheer")).id, "nobody");
});

test("yesterday's line isn't there past midnight, behind another window too", () => {
  host.reset();
  const says = "You decided 20 things today, not counting lunch.";
  localStorage.setItem(
    "cheer",
    JSON.stringify({ id: "lunch", says, since: at(21, 23, 50), seen: at(21, 23, 59), said: {} }),
  );
  const f = () => ({ ...facts({}), decided: 20 });
  assert.equal(cheer(f, { now: at(22, 0, 1), looking: false }), BLANK);
});

test("a day's first is the first, though the same change was closed on again since", () => {
  const ship = (id, when) => ({
    id,
    at: when,
    kind: "shipped",
    title: id,
    change: "feat(nav): add a menu",
    repo: "site",
  });
  const f = facts({ entries: [ship("b", at(22, 9)), ship("a", at(22, 1, 10))] });
  assert.equal(f.firstShip.clock, "1:10am");
  assert.equal(f.shipped, 1);
});

test("asked for at every draw, the log is gone through again only when it's another, or a minute later", () => {
  let reads = 0;
  const entries = [
    {
      id: "a",
      at: NOON,
      title: "a",
      get kind() {
        reads++;
        return "shipped";
      },
    },
  ];
  const decisions = [],
    from = dayFacts(),
    ask = (now, agents) => from({ ...nothing, entries, decisions, agents }, now);
  ask(NOON, []);
  const once = reads;
  assert.ok(once > 0);
  assert.equal(ask(NOON + 1000, [{ name: "nav", state: "working" }]).working, 1);
  assert.equal(reads, once);
  ask(NOON + MINUTE, []);
  assert.ok(reads > once);
});

test("a line that went behind another window has the next one there as soon as you're back", () => {
  host.reset();
  localStorage.setItem("cheer", JSON.stringify({ id: "nobody", says: "Said", since: NOON, seen: NOON, said: {} }));
  const f = () => ({ ...facts({}), agents: 3, working: 3 });
  assert.equal(cheer(f, { now: NOON + 5000, looking: false }), BLANK);
  assert.equal(seeing(NOON + 6000), true);
  assert.notEqual(cheer(f, { now: NOON + 6000, random: DAY }), BLANK);
  assert.equal(seeing(NOON + 7000), false, "and it asks only once");
});

test("a quiet day has two lines in turn, or one, and never none", () => {
  for (const known of [{}, { agents: 0, working: 0 }]) {
    const said = watched((now) => ({ ...factsOf(nothing, now), ...known }), at(22, 12), at(22, 20));
    assert.ok(
      said.every(({ says }) => says),
      said.map(({ says }) => says).join("|"),
    );
  }
});

test("behind another window nothing is written while the line says the same", () => {
  host.reset();
  const says = "3 agents are working. An earlier one wrote this line.",
    f = () => ({ ...facts({}), agents: 3, working: 3 });
  localStorage.setItem("cheer", JSON.stringify({ id: "wrote-this", says, since: NOON, seen: NOON, said: {} }));
  const { setItem } = localStorage;
  let writes = 0;
  localStorage.setItem = (...it) => (writes++, setItem.apply(localStorage, it));
  try {
    for (let i = 0; i < 5; i++) assert.equal(cheer(f, { now: NOON + (5 + i) * MINUTE, looking: false }), says);
    assert.equal(writes, 0);
    // The sidebar is slow to say who's working: the line isn't used up by that.
    assert.equal(
      cheer(() => facts({}), { now: NOON + 5000, random: DAY }),
      says,
    );
  } finally {
    localStorage.setItem = setItem;
  }
});

test("a project with none of its agents running doesn't say that none are", () => {
  const f = facts({ agents: [], elsewhere: true });
  assert.equal(f.working, 0);
  assert.equal(LINES.find(({ id }) => id === "nobody").fits(f), false);
  assert.equal(LINES.find(({ id }) => id === "nobody").fits(facts({ agents: [] })), true);
});
