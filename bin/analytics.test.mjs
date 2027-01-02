// Tests for analytics.mjs, which works out what the Analytics page shows. Run: node --test bin/analytics.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dayOf } from "../herdr-app/shared/activity.js";
import { noteFile } from "../herdr-app/shared/day-notes.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { HOURS, analyze, partsOfThing, spanOf, stepsOf, thingsOf, waitedIn } from "./analytics.mjs";
import { PRICED, UNITS_PER_DOLLAR } from "./token-spend.mjs";

// A Friday, at 3pm.
const NOW = new Date(2026, 11, 25, 15, 0).getTime(),
  MINUTE = 60_000,
  HOUR = 60 * MINUTE;
const on = (daysAgo, hour = 12, minute = 0) => new Date(2026, 11, 25 - daysAgo, hour, minute).getTime();
const rowOf = (it, id) => it.normal.find((row) => row.id === id);
const shipped = (title, at, minutes, parts = [["build", minutes]]) => ({
  title,
  at,
  ...(minutes && { from: at - minutes * MINUTE, minutes, parts, whole: true }),
});
const log = (more = {}) => ({ things: [], wrong: [], waited: [], first: on(80), ...more });
// What a reading of the files gives, with `byDay` as { "days ago": { session: [own, helpers] } } in dollars, all of it at `hour`.
function usageOf(byDay, { hour = 10, left = 0, unread = [], whole = on(89, 0), sessions = {}, workers = [] } = {}) {
  const days = Object.fromEntries(
    Object.entries(byDay).map(([ago, by]) => {
      const hours = Array(24).fill(0);
      hours[hour] =
        Object.values(by)
          .flat()
          .reduce((all, n) => all + n, 0) * UNITS_PER_DOLLAR;
      return [
        dayOf(on(Number(ago))),
        {
          hours,
          by: Object.fromEntries(Object.entries(by).map(([id, two]) => [id, two.map((n) => n * UNITS_PER_DOLLAR)])),
        },
      ];
    }),
  );
  return { state: { days, sessions, whole }, left, unread, all: 100, any: true, workers: new Set(workers) };
}

function runAnalytics(home, ...args) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL("./token-spend.mjs", import.meta.url)), "analytics", "4000", ...args],
      {
        env: {
          ...process.env,
          HOME: home,
          USERPROFILE: home,
          XDG_DATA_HOME: join(home, ".local/share"),
          HERDR_APP_HOME: join(home, "app"),
        },
        encoding: "utf8",
      },
    ),
  );
}

test("only the page response carries the model totals, with the same timestamp as its saved spans", () => {
  const home = tempFolder("analytics-models-"),
    dir = join(home, ".local/state/analytics"),
    session = "private-example",
    file = join(home, ".claude/projects/shop", `${session}.jsonl`),
    now = Date.now(),
    date = dayOf(now),
    { state } = usageOf({ 0: { [session]: [1, 0] } });
  const data = {
    ...state,
    v: 1,
    closed: "",
    priced: PRICED,
    files: {},
    whole: now - 60 * 86400000,
    days: { [date]: state.days[dayOf(NOW)] },
  };
  mkdirSync(dir, { recursive: true });
  mkdirSync(dirname(file), { recursive: true });
  const answer =
    JSON.stringify({
      type: "assistant",
      timestamp: new Date(now),
      message: { id: "fresh", model: "claude-opus-5-6", usage: { output_tokens: 50000 } },
    }) + "\n";
  writeFileSync(file, answer);
  writeFileSync(join(dir, "usage.json"), JSON.stringify(data));
  assert.deepEqual(runAnalytics(home), { left: 0, all: answer.length });
  const before = readFileSync(join(dir, "usage.json"), "utf8"),
    legacy = JSON.parse(before);
  assert.equal(legacy.v, 1);
  assert.deepEqual(legacy.days[date].by[session], [2 * UNITS_PER_DOLLAR, 0]);
  assert.deepEqual(legacy.files[`${session}.jsonl`], [answer.length, answer.length]);
  const jobs = join(home, ".local/state/hq/model-jobs.jsonl");
  mkdirSync(dirname(jobs), { recursive: true });
  const job = { date, built: "astra", effort: "high", project: "shop", job: "private-example" };
  writeFileSync(
    jobs,
    [
      JSON.stringify(job),
      JSON.stringify({ ...job, built: "provider/example-1" }),
      "{bad",
      ...[1, 0, null].map((sentBack) => JSON.stringify({ ...job, sentBack })),
      JSON.stringify({ ...job, date: dayOf(now - 10 * 86400000) }),
    ].join("\n"),
  );
  const response = runAnalytics(home, "--page");
  assert.equal(readFileSync(join(dir, "usage.json"), "utf8"), before);
  assert.doesNotMatch(JSON.stringify(response), /private-example/);
  for (const name of ["week", "month"]) {
    const text = readFileSync(join(dir, `${name}.json`), "utf8");
    assert.doesNotMatch(text, /claude-opus|models/);
    assert.equal(response.at, JSON.parse(text).at);
    assert.deepEqual(response.models[name], [
      {
        project: "",
        model: "claude-opus-5-6",
        effort: null,
        units: UNITS_PER_DOLLAR,
        tokens: 50000,
        calls: 1,
        unpriced: false,
      },
      { project: "", model: null, effort: null, units: UNITS_PER_DOLLAR, tokens: null, calls: null, unpriced: false },
    ]);
    assert.deepEqual(response.jobs[name], [
      { project: "shop", model: "gpt-6.3-astra", effort: "high", jobs: name === "week" ? 4 : 5, known: 2, sentBack: 1 },
      { project: "shop", model: "provider/example-1", effort: "high", jobs: 1, known: 0, sentBack: 0 },
    ]);
  }
});

test("a second Analytics process cannot enter during the count", () => {
  const home = tempFolder("analytics-lock-");
  let other;
  analyze({
    home,
    now: NOW,
    clock: () => {
      other = runAnalytics(home, "--page");
      return NOW;
    },
  });
  assert.equal(other, null);
  assert.deepEqual(analyze({ home, now: NOW }), { left: 0, all: 0 });
});

test("thirty days of five models keep their daily totals and give the page seven and thirty", () => {
  const home = tempFolder("analytics-days-"),
    dbDir = join(home, ".local/share/opencode"),
    chats = join(home, ".claude/projects/shop");
  mkdirSync(dbDir, { recursive: true });
  mkdirSync(chats, { recursive: true });
  const db = new DatabaseSync(join(dbDir, "opencode.db"));
  db.exec(`CREATE TABLE session_v2(id TEXT, directory TEXT);
    CREATE TABLE session_message(session_id TEXT, seq INTEGER, type TEXT, time_created INTEGER, data TEXT);
    INSERT INTO session_v2 VALUES ('ses_example','/.herdr/worktrees/shop/menu')`);
  const insert = db.prepare("INSERT INTO session_message VALUES ('ses_example',?,'assistant',?,?)");
  const answers = [];
  for (let i = 0; i < 30; i++) {
    const at = on(29 - i);
    insert.run(
      i,
      at,
      JSON.stringify({ model: { id: "gpt-6.3-astra", variant: "high" }, tokens: { input: 100, output: 2 } }),
    );
    for (const model of ["claude-opus-5-6", "claude-sonnet-5-6", "claude-haiku-5-5", "claude-fable-5-2"])
      answers.push(
        JSON.stringify({
          type: "assistant",
          timestamp: new Date(at),
          message: { id: `${model}:${i}`, model, usage: { output_tokens: 50000 } },
        }),
      );
  }
  db.close();
  writeFileSync(join(chats, "one.jsonl"), answers.join("\n") + "\n");
  const result = analyze({ home, now: NOW, page: true });
  assert.deepEqual(result.jobs, { week: [], month: [] });
  for (const span of ["week", "month"])
    assert.equal(
      JSON.parse(readFileSync(join(home, `.local/state/analytics/${span}.json`), "utf8")).usage.unpriced,
      true,
      "GPT's answers have no price, so the dollars say some are missing",
    );
  for (const [span, days] of [
    ["week", 7],
    ["month", 30],
  ]) {
    assert.equal(result.models[span].length, 5);
    for (const row of result.models[span]) assert.equal(row.calls, days);
  }
  const { days } = JSON.parse(readFileSync(join(home, ".local/state/analytics/usage.json"), "utf8"));
  assert.equal(Object.keys(days).length, 30);
  for (const day of Object.values(days)) {
    assert.equal(Object.keys(day.models).length, 5);
    assert.equal(
      Object.values(day.models).reduce((sum, r) => sum + r.units, 0),
      day.hours.reduce((a, b) => a + b),
    );
  }
});

test("a week is held against the ones before it, each up to the same time of its last day", () => {
  // Three a day, and one more late on each Friday, which this one hasn't come to.
  const things = Array.from({ length: 63 }, (_, day) =>
    [1, 2, 3].map((n) => shipped(`${day} ${n}`, on(day, 9, n))),
  ).flat();
  for (let week = 1; week < 9; week++) things.push(shipped(`late ${week}`, on(7 * week, 22)));
  const row = rowOf(spanOf(7, { now: NOW, log: log({ things }) }), "shipped");
  assert.equal(row.value, 21);
  assert.deepEqual(
    row.usual,
    { low: 21, mid: 21, high: 21 },
    "without the late ones, which a Friday at 3pm can't have yet",
  );
  assert.equal(row.stands, "usual");
});

test("with under four weeks before it nothing is usual, and the day there will be is said", () => {
  const it = spanOf(7, { now: NOW, log: log({ first: on(20), things: [shipped("one", on(1))] }) }),
    row = rowOf(it, "shipped");
  assert.deepEqual([row.value, row.usual, row.stands], [1, null, null]);
  assert.equal(dayOf(row.waits), dayOf(on(20 - 34)));
  // On that day there is one.
  const then = on(20 - 34, 15);
  assert.ok(rowOf(spanOf(7, { now: then, log: log({ first: on(20) }) }), "shipped").usual);
  assert.equal(rowOf(spanOf(7, { now: then - 24 * HOUR, log: log({ first: on(20) }) }), "shipped").usual, null);
});

test("a month is thirty days, and says what a week of them had", () => {
  // Three a day, and thirty more on the two days that four weeks would leave out.
  const things = Array.from({ length: 95 }, (_, day) =>
    Array.from({ length: day === 28 || day === 29 ? 18 : 3 }, (_, n) => shipped(`${day} ${n}`, on(day, 9, n))),
  ).flat();
  const it = spanOf(30, { now: NOW, log: log({ things }) }),
    row = rowOf(it, "shipped");
  assert.equal(it.days.length, 30);
  assert.equal(row.value, (120 * 7) / 30);
  assert.deepEqual(row.usual, { low: 21, mid: 21, high: 21 }, "the weeks before those thirty days, and none of theirs");
  assert.equal(row.stands, "more");
});

test("a month that isn't all kept yet goes by the days that are", () => {
  const things = Array.from({ length: 80 }, (_, day) => shipped(`${day}`, on(day, 9))),
    valueWith = (first) =>
      rowOf(spanOf(30, { now: NOW, log: log({ first: on(first), things: things.slice(0, first + 1) }) }), "shipped")
        .value;
  assert.equal(valueWith(13), 7);
  assert.equal(valueWith(16), 7, "with two weeks and three days too");
  assert.equal(valueWith(4), 5, "and with not one whole week, by what there is of this one");
});

test("with under four weeks before a month nothing is usual, and the day there will be is said", () => {
  const first = on(40),
    at = (now) => rowOf(spanOf(30, { now, log: log({ first }) }), "shipped"),
    { usual, waits } = at(NOW);
  assert.equal(usual, null);
  const then = new Date(waits).setHours(15);
  assert.ok(at(then).usual);
  assert.equal(at(then - 24 * HOUR).usual, null);
});

test("a computer that has none of it has an empty page, and each source that's missing is left out", () => {
  const none = spanOf(7, { now: NOW });
  assert.deepEqual([none.normal, none.usage, none.ships, none.waits], [[], null, null, null]);
  const noUsage = spanOf(7, { now: NOW, log: log({ things: [shipped("one", on(1), 30)] }) });
  assert.equal(noUsage.usage, null);
  assert.deepEqual(
    noUsage.normal.map(({ id }) => id),
    ["shipped", "live", "wrong"],
  );
  const noLog = spanOf(7, { now: NOW, usage: usageOf({ 0: { a: [2, 1] } }) });
  assert.equal(noLog.ships, null);
  assert.deepEqual(
    noLog.normal.map(({ id }) => id),
    ["usage"],
  );
});

test("usage goes by who used it, and the sessions that used the most come first", () => {
  const usage = usageOf(
    { 0: { a: [2, 1], b: [4, 0], h: [1, 0] }, 1: { b: [3, 3], w: [1, 0] }, 9: { a: [50, 0] } },
    {
      sessions: { a: { name: "nav" }, b: { name: "worker-one" }, h: { name: "hq" }, w: { name: "w", worker: true } },
      workers: ["worker-one"],
    },
  );
  const { usage: it } = spanOf(7, { now: NOW, usage });
  assert.deepEqual(Object.fromEntries(it.parts.map(({ id, values }) => [id, values.slice(-2)])), {
    workers: [4, 4],
    helpers: [3, 1],
    hq: [0, 1],
    own: [0, 2],
  });
  assert.deepEqual(it.sessions.slice(0, 2), [
    { name: "worker-one", dollars: 10 },
    { name: "nav", dollars: 3 },
  ]);
  assert.deepEqual(it.others, { many: 0, dollars: 0 });
});

test("one that was closed and goes by ended- and its name still counts as what it was", () => {
  const usage = usageOf(
    { 0: { h: [1, 0], old: [2, 0], w: [4, 0] } },
    { sessions: { h: { name: "hq" }, old: { name: "ended-hq" }, w: { name: "ended-cart" } }, workers: ["cart"] },
  );
  const it = spanOf(7, { now: NOW, usage: { ...usage, reviews: { days: {}, left: 0, unread: [] } } });
  assert.deepEqual(
    it.work.rows.map(({ id }) => id),
    ["workers", "hq"],
  );
  assert.deepEqual(
    it.usage.sessions.map(({ name, dollars }) => [name, dollars]),
    [
      ["cart", 4],
      ["hq", 3],
    ],
  );
});

test("the sessions that used the most are listed by who did it, and all of it still adds up to the cent", () => {
  const shop = { project: "shop", cwd: "/code/shop" },
    hq = (ago) => ({ name: "hq", project: "notes", cwd: "/code/notes", start: on(ago, 9) }),
    worker = (hour) => ({ ...shop, name: "invoice-export", worker: true, start: on(1, hour) }),
    unnamed = (hour) => ({ ...shop, start: on(2, hour) }),
    nav = (project) => ({ name: "nav", project, cwd: `/code/${project}`, start: on(3, 8) }),
    sessions = {
      h1: hq(0),
      h2: hq(1),
      h3: hq(2),
      h4: { ...hq(3), project: "shop" }, // HQ is one job, wherever it was started.
      h5: hq(9), // It began before the week and went on into it.
      w1: worker(9),
      w2: worker(11),
      w3: worker(15),
      u1: unnamed(9),
      u2: unnamed(10),
      n1: nav("shop"),
      n2: nav("billing"),
    },
    byDay = {
      0: { h1: [10.004, 1.333] },
      1: { h1: [0.336, 0], h2: [20.005, 0.007], w1: [5.114, 2.223], w2: [4.446, 0], w3: [3.337, 0.002] },
      2: { h3: [7.777, 0], u1: [9.994, 0], u2: [8.886, 0] },
      3: { h4: [6.666, 0.001], n1: [12.345, 0], n2: [11.115, 0] },
      6: { h5: [1.111, 0] },
    },
    { usage: it } = spanOf(7, { now: NOW, usage: usageOf(byDay, { sessions, workers: ["invoice-export"] }) });
  assert.deepEqual(
    it.sessions.map(({ name, where, dollars, chats }) => [name, where, dollars, chats?.length]),
    [
      ["hq", undefined, 47.24, 5],
      ["invoice-export", undefined, 15.12, 3],
      ["nav", "shop", 12.35, undefined],
      ["nav", "billing", 11.12, undefined],
      ["shop 12-23 9:00am", undefined, 9.99, undefined],
    ],
  );
  // Each chat with when it began and what it used in the week, the newest first.
  assert.deepEqual(it.sessions[0].chats, [
    { at: on(0, 9), dollars: 11.67 },
    { at: on(1, 9), dollars: 20.01 },
    { at: on(2, 9), dollars: 7.78 },
    { at: on(3, 9), dollars: 6.67 },
    { at: on(9, 9), dollars: 1.11 },
  ]);
  assert.equal(it.others.many, 1, "rows, not chats");
  const cents = (list) => Math.round(list.reduce((all, n) => all + n, 0) * 100),
    all = cents(Object.values(byDay).flatMap((by) => Object.values(by).flat()));
  assert.equal(cents([...it.sessions.map(({ dollars }) => dollars), it.others.dollars]), all);
});

test("one name in two folders that are in no project is two, told apart by the folder", () => {
  const usage = usageOf(
      { 0: { a: [3, 0], b: [2, 0], c: [1, 0] } },
      {
        sessions: {
          a: { name: "nav", project: "", cwd: "C:\\tmp\\one", start: on(0) },
          b: { name: "nav", project: "", cwd: "/tmp/two", start: on(0) },
          c: { name: "nav", start: on(0) }, // Nobody knows where it was, so it's nobody else's.
        },
      },
    ),
    { sessions } = spanOf(7, { now: NOW, usage }).usage;
  assert.deepEqual(
    sessions.map(({ where, dollars }) => [where, dollars]),
    [
      ["one", 3],
      ["two", 2],
      [undefined, 1],
    ],
  );
});

test("the same usage goes by project too, with what shipped there, and past four the rest is one", () => {
  const by = Object.fromEntries(["a", "b", "c", "d", "e", "f"].map((id, i) => [id, [10 - i, 0]])),
    project = { a: "shop", b: "billing", c: "docs", d: "shop", e: "site", f: "" },
    usage = usageOf(
      { 0: { ...by, g: [1, 1] } },
      {
        sessions: {
          ...Object.fromEntries(Object.entries(project).map(([id, name]) => [id, { project: name }])),
          g: { project: "tools" },
        },
      },
    );
  const things = [
    { ...shipped("one", on(1)), repo: "shop" },
    { ...shipped("two", on(1)), repo: "shop" },
    { ...shipped("three", on(9)), repo: "shop" },
  ];
  const { projects } = spanOf(7, { now: NOW, usage, log: log({ things }) }).usage;
  assert.deepEqual(
    projects.map(({ name, values, shipped }) => [name, values.at(-1), shipped]),
    [
      ["shop", 17, 2],
      ["billing", 9, 0],
      ["docs", 8, 0],
      ["site", 6, 0],
      ["", 7, undefined],
    ],
  );
});

test("each project has what it used the week before, up to the same time, and HQ's is no project's", () => {
  const sessions = { a: { project: "shop" }, b: {}, h: { name: "hq", project: "dotfiles" } },
    of = (more = {}) =>
      spanOf(7, {
        now: NOW,
        log: log({ things: [{ ...shipped("one", on(1)), repo: "shop" }] }),
        usage: usageOf(
          {
            0: { a: [2, 1], h: [5, 0] },
            1: { b: [4, 0] },
            7: { a: [6, 0] },
            9: { a: [1, 1], h: [3, 0] },
            14: { a: [90, 0] },
          },
          { sessions, ...more },
        ),
      }).usage.effort;
  assert.deepEqual(of(), {
    projects: [
      { name: "", dollars: 4, before: 0, shipped: 0 },
      { name: "shop", dollars: 3, before: 8, shipped: 1 },
    ],
    hq: { dollars: 5, before: 3 },
  });
  assert.equal(of({ hour: 20 }).projects[1].before, 2, "what came later than this time of day isn't in it yet");
  assert.equal(of({ whole: on(8, 0) }).hq.before, null, "nor is a week that's half read held against this one");
  const late = usageOf({ 0: { a: [2, 1] }, 8: { b: [6, 0] } }, { sessions });
  assert.equal(
    spanOf(7, { now: NOW, usage: late }).usage.effort.projects[0].before,
    null,
    "or one that began partway through",
  );
});

test("days that aren't read yet never look like days with little usage", () => {
  const first = spanOf(7, { now: NOW, usage: usageOf({ 0: { a: [2, 0] } }, { whole: on(3, 0), left: 1e9 }) });
  assert.deepEqual(first.usage, { waits: "reading" });
  assert.equal(rowOf(first, "usage").value, null);
  assert.equal(first.reading.isDue, true);
  // This week is all there, and the ones before it aren't.
  const next = spanOf(7, {
    now: NOW,
    usage: usageOf({ 0: { a: [2, 0] }, 60: { a: [1, 0] } }, { whole: on(7, 0), left: 1000 }),
  });
  assert.equal(rowOf(next, "usage").value, 2);
  assert.equal(rowOf(next, "usage").waits, "reading");
});

test("the parts of a thing are those between the times that are known, and the two around one that isn't are one", () => {
  const at = (minute) => ({ at: NOW + minute * MINUTE });
  assert.deepEqual(
    partsOfThing({ asked: at(0), started: at(5), reviewed: at(45), ready: at(60), go: at(90), live: at(97) }),
    [
      ["start", 5],
      ["build", 40],
      ["review", 15],
      ["held", 30],
      ["land", 7],
    ],
  );
  assert.deepEqual(partsOfThing({ started: at(0), live: at(30) }), [["build-land", 30]]);
  assert.deepEqual(
    partsOfThing({ asked: at(0), started: at(0), ready: at(20), reviewed: at(25), live: at(30) }),
    [
      ["build-review", 20],
      ["land", 10],
    ],
    "a review after it was ready isn't one of what it waited for before",
  );
  assert.deepEqual(
    partsOfThing({ asked: at(0), started: at(60), reviewed: at(30), ready: at(90), live: at(120) }),
    [
      ["start", 60],
      ["build-review", 30],
      ["land", 30],
    ],
    "and one from before it was started is some other work's",
  );
});

test("the usual thing's parts add up to how long it took, and one that sat for days counts as one", () => {
  const it = stepsOf([
    shipped("a", NOW, 100, [
      ["build", 80],
      ["land", 20],
    ]),
    shipped("b", NOW, 50, [
      ["build", 40],
      ["land", 10],
    ]),
    shipped("c", NOW, 5000, [
      ["build", 500],
      ["held", 4500],
    ]),
  ]);
  assert.equal(it.all, 100);
  assert.equal(Math.round(Object.values(it.parts).reduce((all, n) => all + n)), 100);
  assert.ok(it.parts["build-review"] > it.parts.held);
  assert.equal(stepsOf([shipped("a", NOW, 100)]), null, "under three nothing is usual");
});

test("where most had no review, building and it are one part", () => {
  const reviewed = shipped("a", NOW, 60, [
      ["build", 40],
      ["review", 20],
    ]),
    not = shipped("b", NOW, 60, [["build-review", 60]]);
  assert.deepEqual(stepsOf([reviewed, not, not, not]).parts, { "build-review": 60 });
  assert.deepEqual(Object.keys(stepsOf([reviewed, reviewed, reviewed, not]).parts), ["build", "review"]);
});

test("the slowest say which part it was, and a week is faster than the one before only with enough in both", () => {
  const things = [
    shipped("one", on(1), 60, [
      ["build", 20],
      ["held", 40],
    ]),
    shipped("two", on(1), 600, [
      ["start", 150],
      ["build", 150],
      ["review", 150],
      ["land", 150],
    ]),
    ...[8, 9, 10, 11].map((ago) => shipped(`${ago}`, on(ago), 90)),
    { title: "no start known", at: on(1) },
  ];
  const { ships } = spanOf(7, { now: NOW, log: log({ things }) });
  assert.deepEqual(ships.slowest, [
    { title: "two", minutes: 600, slow: null, day: 5, nth: 1 },
    { title: "one", minutes: 60, slow: ["held", 40], day: 5, nth: 0 },
  ]);
  assert.deepEqual([ships.shipped.at(-2), ships.days.at(-2), ships.before], [3, [60, 600], null]);
  // The file of the things themselves has each at the same place, for the page to find one by.
  const { days } = thingsOf(7, { now: NOW, log: log({ things }) });
  for (const { title, day, nth } of ships.slowest) assert.equal(days[day][nth].title, title);
  assert.deepEqual(
    days.map((some) => some.map(({ minutes }) => minutes)),
    ships.days,
  );
  things.push(shipped("12", on(12), 90));
  assert.equal(spanOf(7, { now: NOW, log: log({ things }) }).ships.before, 90);
});

test("an ask waited from when it came to need you until it no longer did, also over a line written again and one taken back", () => {
  const ask = (at, more) => ({ id: "ask-4", asked: 1, at, ...more });
  assert.deepEqual(
    waitedIn([
      ask(10, { ask: "next", title: "Push it?" }),
      ask(20, { ask: "needs-you", by: "nav" }),
      ask(25, { ask: "needs-you" }),
      ask(30, { ask: "working" }),
      ask(40, { ask: "needs-you" }),
    ]),
    [
      { from: 20, to: 30, title: "Push it?", by: "nav" },
      { from: 40, title: "Push it?", by: "nav" },
    ],
  );
});

test("a session's wait falls in the hours it was in, and one that ran over another of its own counts once", () => {
  const stood = (address, from, to) => ({ address, name: address, from, to });
  const { waits } = spanOf(7, {
    now: NOW,
    log: log(),
    notes: {
      stood: [
        stood("t1", on(0, 9), on(0, 11)),
        stood("t1", on(0, 10), on(0, 10, 30)),
        stood("t2", on(1, 23), on(1, 27)),
      ],
    },
  });
  assert.deepEqual(
    waits.rows.map((row) => row.slice(-2)),
    [
      [0, 60],
      [0, 60],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
      [60, 0],
      [120, 0],
    ],
  );
  assert.equal(waits.rows.length, HOURS.length);
  assert.deepEqual(waits.longest[0], { name: "t2", isSession: true, from: on(1, 23), minutes: 240 });
});

test("the notes count from the day they began, and a limit near its end counts once for its window", () => {
  const notes = {
    machine: [
      { at: on(2), busy: 95, memory: 60 },
      { at: on(1), busy: 20, memory: 90 },
      { at: on(0), busy: 20, memory: 60 },
    ],
    limits: [
      { at: on(1), window: "5h", used: 80, resets: 5 },
      { at: on(1, 13), window: "5h", used: 90, resets: 5 },
      { at: on(1, 14), window: "7d", used: 40, resets: 9 },
    ],
  };
  const it = spanOf(7, { now: NOW, notes });
  assert.equal(rowOf(it, "full").value, 2);
  assert.equal(rowOf(it, "limits").value, 1);
  assert.equal(dayOf(rowOf(it, "full").waits), dayOf(on(2 - 34)));
});

test("days stay days where the clocks change", () => {
  const was = process.env.TZ ?? Intl.DateTimeFormat().resolvedOptions().timeZone; // By name, since on Windows deleting it later leaves the last one set.
  process.env.TZ = "America/New_York"; // 1 November 2026 has 25 hours there.
  try {
    const now = new Date(2026, 10, 3, 15).getTime(),
      { days } = spanOf(7, { now });
    assert.deepEqual(
      days.map((at) => new Date(at).getHours()),
      Array(7).fill(0),
    );
    assert.deepEqual(
      days.map((at) => new Date(at).getDate()),
      [28, 29, 30, 31, 1, 2, 3],
    );
  } finally {
    process.env.TZ = was;
  }
});

test("it leaves its files done, reads the log again only once it has more, and no two do it at once", () => {
  const home = tempFolder("analytics-"),
    put = (path, text, at = NOW) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
      utimesSync(path, at / 1000, at / 1000);
    },
    dir = join(home, ".local/state/analytics"),
    week = () => JSON.parse(readFileSync(join(dir, "week.json"), "utf8")),
    day = join(home, ".local/state/activity", `${dayOf(NOW)}.jsonl`),
    line = (id, title) => `${JSON.stringify({ id, kind: "shipped", title, at: new Date(NOW - HOUR), repo: "shop" })}\n`;
  put(day, line("a", "The banner is live"));
  put(noteFile(home, "machine", NOW), `${JSON.stringify({ at: NOW - HOUR, busy: 90, memory: 10 })}\n{"at":`);
  assert.deepEqual(analyze({ home, now: NOW }), { left: 0, all: 0 });
  assert.equal(rowOf(week(), "shipped").value, 1);
  assert.equal(rowOf(week(), "full").value, 1, "with a line cut off at its end");
  for (const name of ["month", "week-things", "month-things"]) assert.ok(existsSync(join(dir, `${name}.json`)), name);
  put(day, line("a", "The banner is live") + line("b", "Invoices export"), NOW + 1000);
  analyze({ home, now: NOW });
  assert.equal(rowOf(week(), "shipped").value, 2);
  writeFileSync(join(dir, "page.lock"), "");
  utimesSync(join(dir, "page.lock"), NOW / 1000, NOW / 1000);
  assert.equal(analyze({ home, now: NOW }), null);
});

test("a thing that got a later message still ends when it went live", () => {
  const one = { ...shipped("a", on(1, 18), 120), from: on(1, 10), to: on(1, 12) },
    [it] = thingsOf(7, { now: NOW, log: log({ things: [one] }) }).days[5];
  assert.deepEqual([it.from, it.to], [on(1, 10), on(1, 12)]);
});

test("a day's things are in the order they went live, so one more that ships moves none of them", () => {
  const one = (id, at) => shipped(id, at, 30),
    // The log gives the newest first.
    old = [one("b", on(0, 10)), one("a", on(0, 9))],
    hours = (things) =>
      spanOf(7, { now: NOW, log: log({ things }) })
        .ships.at.at(-1)
        .map((at) => new Date(at).getHours());
  assert.deepEqual(hours(old), [9, 10]);
  assert.deepEqual(hours([one("c", on(0, 11)), ...old]), [9, 10, 11]);
  assert.deepEqual(
    thingsOf(7, { now: NOW, log: log({ things: old }) })
      .days.at(-1)
      .map(({ title }) => title),
    ["a", "b"],
  );
});

test("a week that's read shows while the older files still are", () => {
  const left = 900 << 20,
    usage = usageOf({ 0: { a: [2, 1] } }, { left, whole: on(20, 0), unread: [{ at: on(21), left }] }),
    it = spanOf(7, { now: NOW, usage });
  assert.ok(it.usage.parts.length);
  assert.equal(it.reading.isDue, false);
  assert.equal(spanOf(30, { now: NOW, usage }).usage.waits, "reading");
});

test("a month in the morning is held against mornings", () => {
  const morning = on(0, 9, 30),
    // Ten every day, one an hour from 8am.
    things = Array.from({ length: 80 }, (_, day) =>
      Array.from({ length: 10 }, (_, i) => shipped(`${day} ${i}`, on(day, 8 + i))),
    ).flat(),
    row = rowOf(spanOf(30, { now: morning, log: log({ things }) }), "shipped");
  assert.deepEqual([row.value, row.usual.mid, row.stands], [70, 70, "usual"]);
});

test("this hour's usage counts whole, since it's only what was used so far", () => {
  const usage = usageOf({ 0: { a: [100, 0] } }, { hour: 14 });
  assert.equal(rowOf(spanOf(7, { now: on(0, 14, 6), usage }), "usage").value, 100);
});

test("a week with no reviews isn't held against ones that had them as if building had begun", () => {
  const review = [
      ["build", 40],
      ["review", 20],
    ],
    week = (k, parts) => [1, 2, 3].map((n) => shipped(`${k} ${n}`, on(7 * k + n), 60, parts)),
    joined = [["build-review", 60]];
  const { steps } = spanOf(7, {
    now: NOW,
    log: log({ things: [week(0, review), ...[1, 2, 3, 4, 5].map((k) => week(k, joined))].flat() }),
  });
  assert.deepEqual(
    steps.parts.map(({ id, usual }) => [id, usual]),
    [
      ["build", null],
      ["review", null],
    ],
  );
  const other = spanOf(7, {
    now: NOW,
    log: log({ things: [week(0, joined), ...[1, 2, 3, 4, 5].map((k) => week(k, review))].flat() }),
  });
  assert.deepEqual(other.steps.parts, [{ id: "build-review", value: 60, usual: 60 }]);
});

test("one window's reset read a moment apart is one window", () => {
  const note = (at, resets, window = "5h") => ({ at, window, used: 80, resets }),
    limits = [
      note(on(1), 5_000_000),
      note(on(1) + 1, 5_001_000),
      note(on(1) + 2, 5_000_000, "7d"),
      note(on(0), 23_000_000),
    ];
  assert.equal(rowOf(spanOf(7, { now: NOW, notes: { limits } }), "limits").value, 3);
});

test("a question you answered waits no more, though nobody has written what came of it", () => {
  const ask = { id: "ask-4", asked: 1, ask: "needs-you", title: "Which date?", by: "nav", questions: ["41"] },
    said = { id: "41", doc: "/docs/nav/plan.md", answer: "A" };
  const lines = [
    { ...ask, at: on(0, 8) },
    { id: "d1", kind: "decided", title: "The first", by: "nav", at: on(0, 9), answers: [said] },
  ];
  assert.deepEqual(waitedIn(lines), [{ from: on(0, 8), to: on(0, 9), title: "Which date?", by: "nav" }]);
  // Its session says so later, and then it was still your answer that ended it.
  assert.equal(waitedIn([...lines, { id: "ask-4", asked: 1, ask: "working", at: on(0, 11) }])[0].to, on(0, 9));
  // One sent back is no answer.
  assert.equal(waitedIn([lines[0], { ...lines[1], answers: [{ ...said, back: true }] }])[0].to, undefined);
});

test("waits are counted from the day the notes began, also once there is one", () => {
  const machine = [{ at: on(40), busy: 1, memory: 1 }],
    one = { address: "t", name: "t", from: on(1, 9), to: on(1, 10) };
  assert.equal(spanOf(7, { now: NOW, notes: { machine, stood: [one] } }).waits.since, on(40));
});

test("the kinds of work are held against the week before, and wait while either usage or reviews are still being read", () => {
  const days = { 1: { w: [6, 4] }, 8: { w: [8, 2] }, 20: { w: [1, 0] } },
    sessions = { w: { name: "w", worker: true } },
    workWith = ({ unread = [], from = {}, notes = {}, many = 7 } = {}) =>
      spanOf(many, {
        now: NOW,
        usage: {
          ...usageOf(days, { sessions, ...from }),
          reviews: { days: { [dayOf(on(1))]: { w: 3 * UNITS_PER_DOLLAR } }, left: 0, unread },
        },
        notes,
      }).work;
  const limits = [{ id: "7d", window: "7d", used: 59, resets: on(-3), at: on(0, 14) }];
  assert.deepEqual(workWith({ notes: { limits } }), {
    rows: [
      { id: "workers", share: 0.6, was: 0.8 },
      { id: "reviews", share: 0.3, was: 0 },
      { id: "helpers", share: 0.1, was: 0.2 },
    ],
    days: 1,
    plan: { used: 59, from: on(4) },
  });
  assert.equal(workWith({ notes: { limits }, many: 30 }).plan, null, "the plan has a week and no month");
  const unread = [{ at: on(1), left: 10, isNew: true }];
  assert.deepEqual(workWith({ unread }), { waits: "reading" }, "one small file can be most of the reviews");
  assert.ok(workWith({ unread: [{ at: on(1), left: 10, isNew: false }] }).rows, "one that only grew is counted so far");
  assert.deepEqual(workWith({ from: { whole: on(2) } }), { waits: "reading" });
  const older = workWith({ unread: [{ at: on(9), left: 10, isNew: true }] });
  assert.deepEqual(
    older.rows.map(({ was }) => was),
    [null, null, null],
    "with the week before not read yet there's only this one",
  );
});
