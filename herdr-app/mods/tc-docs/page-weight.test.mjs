// That no page of ours becomes too much for one draw, with as much in it as on a real computer. Herdr stops a draw at 50ms and
// lays an error over the panel, and on a full processor one gets there from a third of that. Its engine is many times slower
// than Node, so a time here would say little: what's counted is the pieces one draw makes, which is most of what it costs, and
// how much longer a draw takes with twice as much of everything, since work done for each doc on each draw is how it went
// wrong before. For real times: herdr-app/stress.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, text as words } from "../../test/fake-host.mjs";
import { RAW } from "../../test/fake-modules/gpui-kit.mjs";
import { dear, turning } from "../../test/turning.mjs";
import { REAL, askOf, said } from "../../stress.mjs";

const { NEEDS, WORK } = await loadMod("../shared/home-data.js");
const PROJECTS = ["shop", "billing"];
// Always the same time of an afternoon, since a page has more in it the later in the day it is. The page keeps the clock it's loaded with.
const AFTERNOON = new Date(2026, 11, 23, 16).getTime();
Date.now = () => AFTERNOON;
const { homePage } = await import("../../test/home-pages.mjs");

async function full(page, times, needs = {}) {
  const now = Date.now(),
    sessions = Array.from({ length: REAL.spaces * REAL.agents }, (_, i) => ({
      address: `t${i}`,
      name: `agent-${i}`,
      state: "live",
      report: { app: "claude-code" },
      created_ms: 1,
    })),
    items = Array.from({ length: REAL.questions }, (_, i) => ({
      id: `question ${i}`,
      kind: "question",
      title: `${said(22, i)}?`,
      number: String(i),
      pick: said(24, i),
      onBoard: true,
    })),
    agents = sessions.map(({ address, name }, i) => ({
      address,
      name,
      state: "working",
      since: now - 60_000 * i,
      task: said(8, i),
      says: said(30, i),
      holds: [],
      did: [],
      work: [],
    }));
  const it = await homePage({
    page: page ?? "",
    terminals: sessions,
    shared: {
      [NEEDS]: { at: now, open: items.length, older: 0, quiet: null, items, ...needs },
      [WORK]: { at: now, agents, loose: [], reviews: [], listed: [] },
      "tc.projects": {
        active: PROJECTS,
        of: Object.fromEntries(sessions.map(({ address }, i) => [address, PROJECTS[i % 2]])),
        names: {},
        spaces: {},
      },
    },
  });
  const { parseDoc } = await loadMod("tc-docs/docs.js");
  it.docs.docs = Array.from({ length: REAL.docs * times }, (_, i) => ({
    ...parseDoc("plan.md", `# Work ${i}: ${said(5, i)}\n\nVerdict: done.\n\n${said(60, i)}.\n`, 2026),
    key: `~/docs/work-${i}/plan.md`,
    path: `/fake/home/docs/work-${i}/plan.md`,
    task: `work-${i}`,
    at: now - 3_600_000 * i,
    size: null,
  }));
  const { log } = it.docs.activity;
  log.wanted = null; // What it read the asks from, or each draw would put those back.
  log.asks = Array.from({ length: REAL.asks * times }, (_, i) => ({
    id: `ask-${i}`,
    number: i,
    ...askOf(i),
    links: [],
    at: now - 600_000 * i,
    asked: now - 600_000 * i,
  }));
  log.entries = Array.from({ length: Math.ceil((REAL.asks * times) / 8) }, (_, i) => ({
    id: `push-${i}`,
    kind: "shipped",
    title: said(6, i),
    more: said(40, i),
    by: `agent-${i % 40}`,
    repo: PROJECTS[i % 2],
    links: [`~/docs/work-${i}/plan.md`],
    at: now - 4_800_000 * i,
  }));
  log.made = await log.makes(log, it.cx); // As the log does once it has read them.
  // Its sections are views of their own once a moment has passed.
  const due = [];
  it.cx.timer.after = (ms, then) => {
    if (!ms) due.push(then);
  };
  for (let i = 0; i < 2; i++) {
    it.draw();
    for (const then of due.splice(0)) then(it.cx);
  }
  return it;
}

// How many pieces each draw makes: the page's own, and those of each view in it.
function weights(root) {
  const all = [],
    walk = (node, at) => {
      if (!node || typeof node !== "object") return;
      const view = node.kind === undefined && node[RAW] && "released" in node;
      if (view) all.push((at = { pieces: 0 }));
      else at.pieces++;
      for (const child of node[RAW]?.children ?? []) walk(child, at);
    };
  all.push({ pieces: 0 });
  walk(root, all[0]);
  return all.map(({ pieces }) => pieces);
}
// The quickest of 25 each. They take turns, so a busy moment on the computer slows them alike.
const quickest = (...works) => {
  const least = works.map(() => Infinity);
  for (let i = 0; i < 25; i++)
    works.forEach((work, at) => {
      const from = performance.now();
      work();
      least[at] = Math.min(least[at], performance.now() - from);
    });
  return least;
};

// The most pieces one draw may make, about 16ms of Herdr's time on a calm computer.
const MOST = 400;
for (const [name, page, most = MOST] of [
  ["Home", "home"],
  ["Agents", "agents"],
  ["Docs", null],
  ["Activity", "activity"],
])
  test(`${name} stays quick to draw with ${REAL.docs} docs, ${REAL.spaces * REAL.agents} sessions and ${REAL.asks} asks`, async () => {
    const it = await full(page, 1),
      heaviest = Math.max(...weights(it.draw()));
    assert.ok(heaviest > 50, "there's a page");
    assert.ok(
      heaviest <= most,
      `one draw makes ${heaviest} pieces, over ${most}: give a part of it a view of its own (shared/row-views.js)`,
    );
    // Now and then Node speeds up only the small page for good, so a pair that looks over is made afresh and timed again.
    // A page that goes through them all is nearly always over, and more tries than three let one by.
    let more = Infinity;
    for (let tries = 0; tries < 3 && more >= 3; tries++) {
      const [once, big] = quickest((await full(page, 1)).draw, (await full(page, 4)).draw);
      more = big / once;
      if (process.env.SAY) console.log(name, weights(it.draw()).join(), once.toFixed(2), more.toFixed(2));
    }
    assert.ok(
      more < 3,
      `four times the docs and asks take ${more.toFixed(1)} times as long: something goes through them all on each draw`,
    );
  });

for (const [name, page] of [
  ["Home", "home"],
  ["Agents", "agents"],
])
  test(`${name} isn't laid out again and again for as long as an agent works`, async () => {
    const { draw } = await full(page, 1);
    draw();
    assert.deepEqual(dear(draw()), []);
  });

test("three picks being worked on and seven settled start as two closed lines on Home", async () => {
  const picks = [..."dwddwdwddd"].map((one, i) => ({
      row: `p${i}`,
      title: `Question ${i}`,
      words: "Yes",
      state: one === "w" ? "working" : "done",
      turns: one === "w",
      says: "",
      change: "Change your pick",
      on: one === "w",
    })),
    { draw } = await full("home", 1, { picks });
  draw();
  const said = words(draw());
  assert.match(said, /3 picks being worked on\s*7 picks settled/);
  assert.doesNotMatch(said, /Question \d/);
});

// "the spinners on the homepage are frozen for some reason" (Tommy, 12/25). In a section's own view one that turns has Herdr lay out the whole page
// at each step, so the page draws them over the sections (home-rings.js), and a section leaves the place of its own empty.
test("the rings of what's worked on turn on Home, over the sections and never in one", async () => {
  const picks = ["p1", "p2"].map((row) => ({
      row,
      title: row,
      words: "Yes",
      state: "working",
      turns: true,
      says: "",
      on: true,
    })),
    it = await full("home", 1, { picks }),
    { rings } = it.docs.home;
  it.draw();
  assert.match(words(it.draw()), /2 picks being worked on/);
  assert.deepEqual(turning(it.draw()).turns, [], "until the page knows where they are");
  rings.on = [
    { part: "needs", key: "picks-on", up: 16, left: false },
    { part: "asked", key: "asked-group-working", up: 90, left: false },
  ];
  assert.deepEqual(
    turning(it.draw()).turns.map(({ within }) => within),
    [null, null],
  );
  assert.deepEqual(dear(it.draw()), []);
});
