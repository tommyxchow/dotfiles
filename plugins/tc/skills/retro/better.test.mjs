// Tests for better.mjs. Run: node --test plugins/tc/skills/retro/better.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { linesIn } from "../../../../herdr-app/shared/activity.js";
import {
  cameBack,
  costs,
  kindOf,
  landingTimes,
  learnedIn,
  lessonsIn,
  mayBeBack,
  measure,
  picks,
  report,
  rules,
  seenFirst,
  toLive,
  verdict,
  worst,
} from "./better.mjs";
import { add, countRules, foundBy, readKept } from "./kept.mjs";

const DAY = 86400_000,
  window = { since: 10 * DAY, until: 11 * DAY },
  at = 10.5 * DAY;

test("a question counts once, by its first answer, and a note that only names a choice is that pick", () => {
  const said = (id, title, more) => ({ id, title, doc: "", pick: "", note: "", at, ...more });
  const got = picks(
    [
      said("101", "Push the fix?", { pick: "a" }), // From before the log said what was recommended.
      said("102", "Which card?", { pick: "a", rec: "b" }),
      said("103", "Which font?", { note: "a fan of b, but smaller" }),
      said("103", "Which font?", { pick: "a", at: at + 1 }),
      said("104", "Delete the old one?", { note: "104a, yeah" }),
      said("105", "Delete the other?", { note: "Picked b and asked why", rec: "b" }),
      said("106", "Which light?", { note: "105a" }), // Another question's number.
      said("1", "Which card?", { pick: "a", doc: "one.md" }),
      said("1", "Which card?", { pick: "a", doc: "two.md" }),
      said("R1", "A small fix", { note: "do it" }),
      said("107", "Which way?", { pick: "a", at: 9 * DAY }),
      said("107", "Which way?", { pick: "b" }),
      said("108", "Which card?", { pick: "a", live: true }), // It was live, so nothing waited.
    ],
    window,
  );
  assert.deepEqual([got.of, got.value, got.other, got.back], [8, 63, 1, 2]);
  assert.deepEqual(got.kinds["taking away"], { of: 2, took: 2, other: 0, back: 0 });
  assert.deepEqual(got.kinds["going live"], { of: 1, took: 1, other: 0, back: 0 });
});

test("what the global ask list names is never told apart as a look", () => {
  assert.equal(kindOf("Remove the old card from Home?"), "taking away");
  assert.equal(kindOf("Merge the new look into the app?"), "outside");
  assert.equal(kindOf("How does a card look?"), "a look");
  for (const title of [
    "Which database migration runs first?",
    "Install the new font package?",
    "Upgrade to Zod 5?",
    "Pay for the bigger plan?",
  ])
    assert.equal(kindOf(title), "outside", title);
  assert.equal(kindOf("Install the new sidebar?"), "going live");
});

const ask = (number, asked, more) => ({
  number,
  title: `Ask ${number}`,
  asked: asked * DAY,
  went: asked * DAY,
  stands: "live",
  ...more,
});

test("a request came back when it names one from the two weeks before, counted on the day it came back", () => {
  const asks = [
    ask(1, 1),
    ask(2, 9),
    ask(3, 10, { again: 2 }),
    ask(4, 10.2),
    ask(5, 10.3, { again: 99 }),
    ask(6, 30, { again: 2 }),
    ask(7, 40, { again: 8 }),
    ask(8, 15, { went: 39 * DAY }),
  ];
  assert.deepEqual(cameBack(asks, window), { of: 3, value: 33, which: [3] });
  assert.deepEqual(cameBack(asks, { since: 30 * DAY, until: 31 * DAY }).which, [], "three weeks later it's a new one");
  assert.deepEqual(
    cameBack(asks, { since: 40 * DAY, until: 41 * DAY }).which,
    [7],
    "two weeks count from when it was finished, not asked",
  );
});

test("what may be back is a finished one before it that shares its rare words, and none that's marked already", () => {
  const asks = [
    ask(1, 5, { title: "Hex cuts out while I dictate" }),
    ask(2, 6, { title: "Hex cuts out on the Mac", stands: "working" }),
    ask(3, 7, { title: "The clock on Home" }),
    ask(4, 10.1, { title: "Hex still cuts out when I dictate" }),
    ask(5, 10.2, { title: "Hex cuts out again as I dictate", again: 1 }),
  ];
  assert.deepEqual(
    mayBeBack(asks, window).map(({ ask, old }) => [ask.number, old.number]),
    [[4, 1]],
  );
});

test("only the ten closest of what may be back are listed, the closest first", () => {
  const asks = Array.from({ length: 15 }, (_, i) => [
    ask(i + 1, 5, { title: `Topic${i} breaks` }),
    ask(i + 101, 10.1, { title: `Topic${i} breaks differently${i}` }),
  ]).flat();
  asks.push(ask(50, 6, { title: "Hex cuts out" }), ask(150, 10.2, { title: "Hex cuts out" }));
  const pairs = mayBeBack(asks, window);
  assert.equal(pairs.length, 10);
  assert.deepEqual([pairs[0].ask.number, pairs[0].old.number], [150, 50]);
});

test("who saw a flaw first is the retro's own count for that day, or nothing", () => {
  const trend = "- 2026-12-24 (5am) · corrections 85 · look: we 9, user 3\n- 2026-12-25 · corrections 2\n";
  assert.deepEqual(seenFirst(trend, "2026-12-24"), { of: 12, value: 25 });
  assert.equal(seenFirst(trend, "2026-12-25"), null);
  assert.equal(seenFirst(trend, "2026-12-26"), null);
});

test("cost is the usual thing's, by kind, and says how many are only a share", () => {
  const thing = (type, dollars, parts = 1) => ({ type, dollars, parts });
  assert.deepEqual(costs([thing("fix", 2), thing("fix", 10.4, 3), thing("new", 90)]), {
    of: 3,
    value: 10,
    shared: 1,
    types: { fix: [2, 10], new: [1, 90] },
  });
  assert.equal(costs([]).of, 0);
});

const iso = (minute) => new Date(at + minute * 60_000).toISOString(),
  log = (rows) => rows.map((row) => JSON.stringify(row)).join("\n");

function reviewer(reports) {
  const projectsDir = tempFolder("better-reviews-"),
    folder = join(projectsDir, "app", "worker", "subagents");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(projectsDir, "app", "worker.jsonl"), "");
  writeFileSync(join(folder, "agent-x.meta.json"), JSON.stringify({ agentType: "reviewer-deep" }));
  writeFileSync(
    join(folder, "agent-x.jsonl"),
    log([
      { timestamp: iso(4), type: "attachment" },
      ...reports.flatMap((minute) => [
        { timestamp: iso(minute - 1), type: "user", message: { content: "Review" } },
        {
          timestamp: iso(minute),
          type: "assistant",
          message: { content: [{ type: "tool_use", name: "SubagentHandback" }] },
        },
      ]),
    ]),
  );
  return projectsDir;
}

test("a deep review counts only for the landing it read, even when the same reviewer returns", () => {
  const land = (sha, ask, live) => {
      const job = { session: "worker", repo: "app", by: "nav", sha, title: `Work ${sha}` };
      return [
        { ...job, id: sha, closed: true, ahead: 1, at: iso(live - 1) },
        { ...job, id: `push-${sha}`, branch: "main", push: "passed", since: iso(live), at: iso(live + 1) },
        { id: `ask-${live}`, title: job.title, by: job.by, ask: "live", asked: iso(ask), at: iso(live + 3) },
      ];
    },
    lines = linesIn([log([...land("a", 0, 10), ...land("b", 15, 45), ...land("c", 50, 70), ...land("d", 75, 115)])]),
    got = measure("1970-01-11", window, { lines, projectsDir: reviewer([25, 88]), kept: [], trend: "" });
  assert.deepEqual(got["to-live"], { of: 2, value: 20, careful: { of: 2, value: 40 }, omitted: 0 });
  assert.match(report("1970-01-11", got, []), /Left out 0 of 4 landings/);
});

const landing = (ask, live) => ({
  at: Date.parse(iso(live)),
  took: { asked: { at: Date.parse(iso(ask)) }, live: { at: Date.parse(iso(live)) } },
});

test("a deep report at minute 6 could belong to either overlapping job, so both leave the medians", () => {
  const shipped = [landing(0, 20), landing(2, 8)],
    got = landingTimes({ shipped, sessionOf: () => "worker" }, window, reviewer([6]));
  assert.deepEqual(got, { of: 0, value: 0, careful: { of: 0, value: 0 }, omitted: 2 });
  assert.match(report("1970-01-11", { "to-live": got }, []), /Left out 2 of 2 landings/);
});

test("two reports during the same overlap count each landing once, even across days", () => {
  const shipped = [landing(0, 730), landing(1, 9), landing(10, 15), landing(16, 22)],
    jobs = { shipped, sessionOf: (entry) => (entry === shipped[2] ? "other" : "worker") },
    projectsDir = reviewer([5, 7, 15, 22]);
  assert.deepEqual(landingTimes(jobs, window, projectsDir), {
    of: 2,
    value: 6,
    careful: { of: 0, value: 0 },
    omitted: 1,
  });
  assert.deepEqual(landingTimes(jobs, { since: window.until, until: window.until + DAY }, projectsDir), {
    of: 0,
    value: 0,
    careful: { of: 0, value: 0 },
    omitted: 1,
  });
});

test("two closing messages on one push both leave the daily report when the review could be either one's", () => {
  const job = { session: "worker", repo: "app", sha: "b", closed: true, ahead: 1 },
    lines = linesIn([
      log([
        { ...job, id: "a", by: "nav", at: iso(19), title: "Work a" },
        { ...job, id: "b", by: "menu", at: iso(17), title: "Work b" },
        { repo: "app", sha: "b", id: "push-b", branch: "main", push: "passed", since: iso(20), at: iso(21) },
        { id: "ask-1", title: "Work a", by: "nav", ask: "live", asked: iso(0), at: iso(23) },
        { id: "ask-2", title: "Work b", by: "menu", ask: "live", asked: iso(2), at: iso(23) },
      ]),
    ]),
    got = measure("1970-01-11", window, { lines, projectsDir: reviewer([6]), kept: [], trend: "" });
  assert.deepEqual(got["to-live"], { of: 0, value: 0, careful: { of: 0, value: 0 }, omitted: 2 });
});

test("the time from an ask to live is the usual quick thing's, with careful work apart", () => {
  const thing = (minutes, careful = false) => ({ minutes, careful });
  const got = toLive([thing(20), thing(9.6), thing(300), thing(200, true), thing(90, true), thing(100, true)]);
  assert.deepEqual(got, { of: 3, value: 20, careful: { of: 3, value: 100 } });
  assert.deepEqual(toLive([thing(90, true)]), { of: 0, value: 0, careful: { of: 1, value: 90 } });
  const said = report("2026-12-08", { "to-live": { ...got, of: 5 } }, []);
  assert.match(said, /ok {4}to-live: 20 min .*past 60 min is bad/);
  assert.match(said, /Careful work: 100 min from the ask to live \(3\)/);
});

const rule = (id, day, times, pattern = "x") => ({ rule: id, day, times, pattern, says: "It stops x." });

test("a rule failed on a day its thing still happened at least half as often", () => {
  const kept = [
    rule("aaa", "2026-12-01", 4, "npm install"),
    rule("bbb", "2026-12-01", 4, "force"),
    rule("ccc", "2026-12-05", 1),
    rule("aaa", "2026-12-01", 4, "nothing"),
  ];
  const found = countRules(
    ["Denied · npm install a", "Denied · NPM install b", "Denied · push --force"],
    kept,
    "2026-12-04",
  );
  assert.deepEqual(found, { "aaa npm install": 2, "bbb force": 1, "aaa nothing": 0 });
  assert.deepEqual(rules([...kept, { day: "2026-12-04", found }], "2026-12-04"), { of: 3, value: 33 });
  assert.equal(rules(kept, "2026-12-04"), null, "a day nobody counted");
});

const numbers = (cost) => ({ cost: { of: 10, value: cost, types: {}, shared: 0 } }),
  days = (from, ...values) =>
    values.map((value, i) => ({ day: `2026-12-${String(from + i).padStart(2, "0")}`, numbers: numbers(value) }));

test("a change is judged after three days with enough, and one that didn't bring its number down is taken back", () => {
  const change = { day: "2026-12-04", change: "cost", was: 40, commit: "abc1234", says: "Smaller reviews." },
    after = (...values) => verdict(change, [...days(4, 40), ...days(5, ...values)], "2026-12-20").says;
  assert.match(after(10, 10), /too early/, "the day it was made is mostly from before it");
  assert.match(after(20, 90, 30), /^helped/);
  assert.match(after(38, 39, 50), /take it back/);
  assert.match(
    verdict(change, days(5, 10, 10, 10), "2026-12-06").says,
    /too early/,
    "a day after the one asked about isn't known yet",
  );
});

test("the number to work on is the worst with enough counted, and one with a new change is left to show itself", () => {
  const now = { ...numbers(30), "came-back": { of: 100, value: 20 }, picks: { of: 3, value: 100 } };
  assert.equal(worst("2026-12-08", now, []).id, "came-back");
  const change = { day: "2026-12-07", change: "came-back", was: 20, commit: "a", says: "b" };
  assert.equal(worst("2026-12-08", now, [change]).id, "cost");
  assert.equal(worst("2026-12-08", numbers(10), []), undefined, "all is well");
  assert.equal(worst("2026-12-08", numbers(15), days(5, 5, 5, 5)).id, "cost", "within its line, but it got much worse");
  const back = (value) => ({ "came-back": { of: 200, value } }),
    week = [5, 6, 7].map((day) => ({ day: `2026-12-0${day}`, numbers: back(2) }));
  assert.equal(worst("2026-12-08", back(3), week), undefined, "one more in a hundred is chance");
  assert.match(report("2026-12-08", back(3), week), /^.*About the same as the week before/);
  assert.match(report("2026-12-08", back(4), week), /^.*Worse than the week before on came-back/);
  assert.match(report("2026-12-08", back(4), week.slice(1)), /^.*Too few days before it/);
});

test("a settled trial leaves the score, and other changes to the same measure stay", () => {
  const change = { day: "2026-12-26", change: "cost", was: 20, says: "Try a different setting." };
  const ended = ["e3efaaf0f", "b6b20ee91", "2a9471306"].map((commit) => ({ ...change, commit }));
  const day = "2026-12-29";
  assert.equal(worst(day, numbers(30), ended)?.id, "cost");
  const score = report(day, {}, [...ended, { ...change, commit: "abc1234" }]);
  assert.match(score, /cost \(abc1234\)/);
  assert.doesNotMatch(score, /e3efaaf0f|b6b20ee91|2a9471306/);
});

test("the report says what never helped once its trial is over, and which kind needn't be asked", () => {
  const kinds = {
      "a look": { of: 20, took: 20, other: 0, back: 0 },
      "taking away": { of: 20, took: 20, other: 0, back: 0 },
      "the rest": { of: 20, took: 20, other: 0, back: 0 },
    },
    kept = [
      rule("aaa", "2026-12-01", 2),
      rule("bbb", "2026-12-01", 2),
      ...["2026-12-02", "2026-12-14", "2026-12-15"].map((day) => ({
        day,
        found: { [foundBy(rule("aaa"))]: 2, [foundBy(rule("bbb"))]: 0 },
      })),
    ],
    says = (day) => report(day, { picks: { of: 40, value: 100, kinds } }, kept);
  assert.match(says("2026-12-15"), /\(aaa\).*NEVER HELPED/);
  assert.match(says("2026-12-15"), /\(bbb\).*held/);
  assert.match(says("2026-12-14"), /\(aaa\).*HASN'T HELPED YET/);
  assert.match(says("2026-12-15"), /a look: .*WITHOUT ASKING/);
  assert.match(says("2026-12-15"), /taking away: .*still asked/);
  assert.doesNotMatch(says("2026-12-15"), /the rest: .*WITHOUT ASKING/, "nobody knows what those are");
});

test("lessons are the paragraphs that say so, and the learn log's of those days", () => {
  assert.deepEqual(lessonsIn("# A\n\n**Worth knowing:** Two\nlines.\n\nNot this.\r\n\r\n**Worth knowing:** Three."), [
    "Two lines.",
    "Three.",
  ]);
  assert.deepEqual(lessonsIn("**Worth knowing:** - **One.** It\n  goes on.\n- Two."), ["**One.** It goes on.", "Two."]);
  const days = { since: Date.parse("2026-12-20T05:00"), until: Date.parse("2026-12-27T05:00") };
  assert.deepEqual(
    learnedIn("# Log\n\n## 2026-12-10 · topic · A\n\n- Old\n\n## 2026-12-21 · topic · B\n\n- New\n- Newer\n", days),
    ["New", "Newer"],
  );
});

test("a line is only ever added, the newest of a day counts, and a broken one hides no other", () => {
  const file = join(tempFolder("better-"), "deep", "better.jsonl");
  add({ day: "2026-12-01", numbers: { a: 1 } }, file);
  add({ day: "2026-12-01", found: { b: 1 } }, file);
  add({ day: "2026-12-01", change: "cost" }, file);
  add({ day: "2026-12-01", numbers: { a: 2 } }, file);
  appendFileSync(file, '{"da');
  add({ day: "2026-12-01", change: "picks" }, file);
  assert.equal(readFileSync(file, "utf8").match(/^\{/gm).length, 6);
  assert.deepEqual(
    readKept(file).map(({ day, ...rest }) => rest),
    [{ found: { b: 1 } }, { change: "cost" }, { numbers: { a: 2 } }, { change: "picks" }],
  );
});

const SCRIPT = fileURLToPath(new URL("better.mjs", import.meta.url)),
  run = (home, ...args) =>
    new Promise((done) => {
      const child = spawn(process.execPath, [SCRIPT, ...args], {
        env: { ...process.env, HOME: home, USERPROFILE: home },
        stdio: ["ignore", "ignore", "pipe"],
      });
      let said = "";
      child.stderr.on("data", (part) => (said += part));
      child.on("close", (code) => done({ code, said }));
    });

test("changes noted at the same moment are all kept, and one with nothing to compare with is refused", async () => {
  const home = tempFolder("better-home-"),
    file = join(home, ".local", "state", "retro", "better.jsonl");
  const refused = await run(home, "change", "cost", "abc", "Smaller reviews.");
  assert.equal(refused.code, 1);
  assert.match(refused.said, /no day/);
  add({ day: "2026-12-01", numbers: numbers(30) }, file);
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => run(home, "change", "cost", `c${i}`, "Smaller.")));
  assert.deepEqual(
    all.map(({ code }) => code),
    Array(8).fill(0),
  );
  assert.equal(readKept(file).filter((one) => one.change && one.was === 30).length, 8);
});
