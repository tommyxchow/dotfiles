// Tests for slow-steps, each in a throwaway home folder. Run: node --test bin/slow-steps.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runsFirst } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { linesOf, runsOf, sayOf, slowOn, stillTold, unheard, waitsOf, week } from "./slow-steps.mjs";

const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const runs = (step, day, minutes, count = 10, hour = 9) =>
  Array.from({ length: count }, (_, i) => ({ step, at: at(day, hour, i * 5), minutes }));
const slow = (now, ...times) => slowOn(now, times.flat()).map(({ step }) => step);

test("a step is slow once it takes clearly longer than its best day and that costs enough", () => {
  const usual = runs("CI check on me/app", 18, 3);
  assert.deepEqual(
    slow(at(19, 12), usual, runs("CI check on me/app", 19, 3.5, 40)),
    [],
    "a little slower, however often",
  );
  assert.deepEqual(slow(at(19, 12), usual, runs("CI check on me/app", 19, 9, 4)), [], "a few slow runs");
  assert.deepEqual(slow(at(19, 12), usual, runs("CI check on me/app", 19, 9, 11)), ["CI check on me/app"]);
});

test("a step that gets slower bit by bit, or was always slow, is still slow", () => {
  const creeping = [3, 4, 5, 6, 7].flatMap((minutes, i) => runs("CI check on me/app", 15 + i, minutes, 20));
  assert.deepEqual(slow(at(19, 12), creeping), ["CI check on me/app"]);
  assert.deepEqual(slow(at(19, 12), runs("CI check on me/app", 18, 30), runs("CI check on me/app", 19, 30)), [
    "CI check on me/app",
  ]);
});

test("one fixed today goes quiet though the morning was slow, and work after midnight is still that day's", () => {
  const usual = runs("CI check on me/app", 18, 3),
    morning = runs("CI check on me/app", 19, 15, 12);
  assert.deepEqual(slow(at(19, 20), usual, morning, runs("CI check on me/app", 19, 3, 8, 15)), []);
  assert.deepEqual(slow(at(20, 1), usual, morning), ["CI check on me/app"]);
  assert.deepEqual(slow(at(20, 6), usual, morning), []);
});

test("a slow step is told once a day at most, and again when it got worse or nobody fixed it", () => {
  const one = [{ step: "install", took: 2 }],
    told = { install: { at: at(19, 12), took: 2 } };
  assert.equal(unheard(one, {}, at(19, 12)).length, 1);
  assert.equal(unheard([{ step: "install", took: 9 }], told, at(19, 22)).length, 0);
  assert.equal(unheard(one, told, at(20, 12)).length, 0);
  assert.equal(unheard([{ step: "install", took: 3 }], told, at(20, 12)).length, 1);
  assert.equal(unheard(one, told, at(22, 12)).length, 1);
});

test("one that was fixed and gets slow again is told the same day, and one still slow isn't taken for fixed", () => {
  const told = { install: { at: at(18, 12), took: 3 } },
    usual = runs("install", 17, 0.5);
  assert.deepEqual(stillTold(told, at(19, 12), [...usual, ...runs("install", 19, 0.5)]), {});
  assert.deepEqual(stillTold(told, at(19, 12), [...usual, ...runs("install", 19, 3, 5)]), told);
  assert.deepEqual(stillTold(told, at(18, 20), [...usual, ...runs("install", 18, 0.5)]), told);
});

test("a step that was always slow isn't called usually fast", () => {
  assert.match(
    sayOf(slowOn(at(19, 12), [...runs("CI check on me/app", 18, 30), ...runs("CI check on me/app", 19, 30)])[0]),
    /30 min now, and should be at most 10 min/,
  );
});

test("the tests are held to their limit only, since how long they take goes by what changed", () => {
  assert.deepEqual(slow(at(19, 12), runs("tests", 18, 0.3), runs("tests", 19, 3.5, 40)), []);
  assert.deepEqual(slow(at(19, 12), runs("tests", 18, 0.3), runs("tests", 19, 7)), ["tests"]);
});

test("landing is slow by its own limit, and what was held for a go isn't in it", () => {
  const took = (reviewed, ready, go, live) => ({
    ...Object.fromEntries(
      Object.entries({ reviewed, ready, go, live }).flatMap(([name, minute]) =>
        minute === null ? [] : [[name, { at: at(19, 9, minute) }]],
      ),
    ),
    held: go ? (go - ready) * 60_000 : 0,
  });
  assert.deepEqual(
    waitsOf([
      { kind: "shipped", at: at(19, 12), took: took(0, 30, 100, 110) },
      { kind: "shipped", at: at(19, 12), took: took(null, 30, null, 50) },
      { kind: "read", at: at(19, 12) },
    ]).map(({ step, minutes }) => [step, minutes]),
    [
      ["waiting to go live", 10],
      ["landing", 40],
      ["waiting to go live", 20],
    ],
  );
  assert.deepEqual(slow(at(19, 12), runs("landing", 19, 20, 30)), []);
  assert.deepEqual(slow(at(19, 12), runs("landing", 19, 45)), ["landing"]);
});

test("CI counts only runs someone waited for that passed the first time", () => {
  const run = {
    databaseId: 1,
    workflowName: "check",
    event: "push",
    attempt: 1,
    conclusion: "success",
    createdAt: "2026-12-19T10:00:00Z",
    updatedAt: "2026-12-19T10:04:00Z",
  };
  assert.deepEqual(
    runsOf([
      run,
      { ...run, databaseId: 2, conclusion: "failure" },
      { ...run, databaseId: 3, event: "schedule" },
      { ...run, databaseId: 4, attempt: 2 },
    ]),
    { 1: ["check", Date.parse(run.createdAt), 4] },
  );
});

test("a line cut off by a full disk costs only itself, and the week stands beside the one before", () => {
  assert.deepEqual(
    linesOf("1766150000 90 install\n17661\n1766150000 9 two words\n").map(({ step, minutes }) => [step, minutes]),
    [
      ["install", 1.5],
      ["two words", 0.15],
    ],
  );
  assert.deepEqual(week([...runs("install", 10, 2), ...runs("install", 18, 1), ...runs("install", 1, 9)], at(19, 5)), [
    "The installer: 10 min in 10, usually 1 min, and 2 min the week before",
  ]);
  assert.equal(
    sayOf({ step: "install", took: 2, usual: 0.5, lost: 75, runs: 50, known: true }),
    "The installer: 2 min now, usually 30s, so 1h 15m lost over 50 times since 5am.",
  );
});

test("a tool that ran says what is slow once, stays quiet under HQ, and writes nothing in a private window", () => {
  const home = tempFolder("slow-steps-"),
    dir = path.join(home, ".local/state/slow-steps"),
    script = fileURLToPath(new URL("slow-steps.mjs", import.meta.url)),
    // It's always noon here, since a run over 5am would leave its first notes in the day before.
    noon = runsFirst(`data:text/javascript,const%20now=Date.now;Date.now=()=>now()+(${at(19, 12) - Date.now()})`);
  const cli = (args, env = {}) => {
    const r = spawnSync(process.execPath, [script, ...args], {
      encoding: "utf8",
      env: {
        ...process.env,
        HOME: home,
        USERPROFILE: home,
        HC_TERMINAL_ID: "",
        HC_SESSION: "",
        ...noon,
        ...env,
      },
    });
    return [r.status, r.stdout, r.stderr];
  };
  assert.deepEqual(cli(["note", "install", "600"], { HC_SESSION: "try-1" }), [0, "", ""]);
  assert.ok(!existsSync(dir));
  assert.equal(cli(["note", "install", "soon"])[0], 64);
  for (let i = 0; i < 4; i++) assert.deepEqual(cli(["note", "install", "600"]), [0, "", ""]);
  if (process.platform !== "win32") {
    // Node on Windows can't start a stub that is a shell script.
    mkdirSync(path.join(home, "bin"));
    writeFileSync(path.join(home, "bin/hc"), "#!/bin/sh\necho '{\"terminals\":[{}]}'\n");
    chmodSync(path.join(home, "bin/hc"), 0o755);
    assert.deepEqual(
      cli(["note", "install", "600"], { HC_TERMINAL_ID: "t1", PATH: `${path.join(home, "bin")}:${process.env.PATH}` }),
      [0, "", ""],
    );
  }
  assert.match(
    cli(["note", "install", "600"])[1],
    /^Slower than usual: The installer: 10 min now, and should be at most 1 min, so \d+ min lost over \d times since 5am[.] Tell the person, with a fix[.]\n$/,
  );
  assert.deepEqual(cli(["note", "install", "600"]), [0, "", ""], "told already");
  assert.match(cli([])[1], /^The installer: 10 min now/);
  assert.match(cli(["look", "all"])[1], /^The installer: 10 min now/);
  assert.equal(cli(["look"])[1], "");
  assert.match(cli(["week"])[1], /^The installer: /);
  assert.ok(JSON.parse(readFileSync(path.join(dir, "told.json"), "utf8")).install);
});

test("a day with a bigger share of waiting is told, and a busier day with the same share isn't", () => {
  const day = (n, hours, share) => [
      at(n, 5),
      { all: hours * 3600, waits: { "a private Herdr window": hours * 36 * share } },
    ],
    told = (...days) => slowOn(at(19, 20), [], Object.fromEntries(days));
  assert.deepEqual(told(day(18, 20, 3), day(19, 60, 3)), []);
  assert.deepEqual(told(day(18, 20, 3), day(19, 2, 40)), [], "too little of a day to say");
  const [rose] = told(day(18, 20, 3), day(19, 30, 9));
  assert.match(sayOf(rose), /private Herdr window: 9% of their time in commands today, usually 3%, so 1h 48m lost/);
  assert.match(sayOf(told(day(18, 20, 12), day(19, 30, 12))[0]), /should be at most 5%/, "one that was always slow");
  assert.deepEqual(
    told(day(16, 20, 4), day(17, 20, 0), day(18, 20, 4), day(19, 40, 4)),
    [],
    "one day without any isn't the usual",
  );
});
