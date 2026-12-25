import { test } from "node:test";
import assert from "node:assert/strict";
import {
  beside,
  clearedIn,
  counted,
  cutOff,
  doc,
  installsOf,
  neverShown,
  sweepOf,
  sweepsFor,
  tableOf,
  talkOf,
  talksIn,
  typedIn,
  waitsOf,
} from "./stress.mjs";

test("the made-up docs are the size of real ones, heavy ones too", () => {
  const kb = (parts, more) => doc("A doc", parts, more).length / 1024;
  assert.ok(kb(1, { lines: 8 }) < 5);
  assert.ok(kb(90) > 200 && kb(90) < 300, `${kb(90)} KB`);
  assert.match(doc("A doc", 1, { asks: true }), /Verdict: needs you/);
});

test("what a mod starts and draws is counted wherever it takes it from, and nothing else in the file changes", () => {
  const file = 'import { exec, home } from "herdr";\nimport { div } from "gpui-kit";\nconst says = "from herdr";\n';
  assert.equal(
    counted(file, ".."),
    file.replace('from "herdr"', 'from "../stress-herdr.js"').replace('from "gpui-kit"', 'from "../stress-kit.js"'),
  );
});

test("the table has a row for each step and a dash for one that never showed", () => {
  const took = { name: "Open it", shown: 12, still: 34, freeze: 5, drawing: 6 };
  const [head, , row, late] = tableOf([1, 5], [[took, { ...took, name: "Late", shown: null }], [took]]).split("\n");
  assert.match(head, /1x.*5x/);
  assert.match(row, /^Open it +\| +12 +34 +5 +6 +- +- +\| +12 +34 +5 +6/);
  assert.match(late, /^Late +\| +- +34/);
});

test("a step that never showed what it was for is named, at any size", () => {
  const step = (name, never) => ({ name, never });
  assert.equal(neverShown([[step("Open Home", false), { name: "Home at rest" }]]), null);
  assert.equal(
    neverShown([[step("Open Home", false)], [step("Open Home", true), step("Open a question", true)]]),
    "NEVER SHOWN: Open Home, Open a question",
  );
});

test("installs that leave too much fail, and so does an engine that filled up or was replaced meanwhile", () => {
  const at = (mb, engine = "a") => ({ mb, engine });
  assert.equal(installsOf([at(52), at(112)]).over, false);
  assert.equal(installsOf([at(52), at(140)]).over, true);
  assert.equal(installsOf([at(52), at(null)]).over, true);
  assert.equal(installsOf([at(52), at(60, "b")]).over, true);
});

test("what sessions say fails when each change has the panels draw for too long, or when none was made", () => {
  const over = (drawing, times) => talkOf({ name: "it", drawing, times }).over;
  assert.equal(over(100, 20), false);
  assert.equal(over(1160, 20), true);
  for (const times of [0, 20]) assert.equal(over(0, times), true, "nothing drew, so nothing was measured");
  const beside = (mine, main) => talkOf({ name: "it", drawing: mine, times: 20 }, { drawing: main, times: 20 });
  assert.match(beside(760, 700).says, /^main .*38.0ms.*main's: 35.0ms/, "a full PC, not the change");
  assert.equal(beside(760, 700).over, false);
  assert.equal(beside(760, 500).over, true);
  assert.equal(beside(0, 700).over, true);
});

test("installs fail when the panels wait for too much as they start, or for more after each one", () => {
  const at = (now, most) => ({ waits: { now, most } }),
    over = (...them) => waitsOf(them).over;
  assert.equal(over(at(150), at(155, 290)), false);
  assert.equal(over(at(150), at(155, 520)), true);
  assert.equal(over(at(150), at(230, 290)), true);
});

// What a try says of a panel whose draws took this long.
const took = (all, more) => ({ draws: all.length, ms: 40, longest: Math.max(...all), cut: 0, all, ...more });
const aTry = (panels, moved = 90) => ({ moved, panels });

test("a sweep fails when draws are slow in every try, on one cut off, a panel drawn whole too often, and when the pointer never got there", () => {
  const of = ["tc-side inbox", "tc-side rows"],
    sweep = (...tries) =>
      sweepOf(
        { name: "Over it", of },
        tries.map((panels) => aTry(panels)),
      ),
    fine = { "tc-side inbox": took([7, 8, 9, 9]) },
    slow = { "tc-side inbox": took([7, 20, 24, 30]) };
  assert.equal(sweep(fine).over, false);
  const most = Array(9).fill(8);
  assert.equal(
    sweep({ "tc-side inbox": took([...most, 40], { draws: 6 }) }).over,
    false,
    "a full PC makes one draw long",
  );
  assert.equal(sweep({ "tc-side inbox": took([...most, 40, 40], { draws: 6 }) }).over, true, "but not several");
  assert.match(
    sweep({ "tc-side inbox": took([...most, 60], { draws: 6 }) }).says,
    /^OVER .*the longest 60ms/,
    "but not that long",
  );
  assert.equal(sweep({ ...fine, "tc-side spaces": took([30, 30]) }).over, false, "another's is not its doing");
  assert.equal(sweep(slow, fine).over, false, "the computer was at something else");
  assert.match(sweep({ "tc-side rows": took([2, 3]), ...slow }, slow).says, /^OVER .*within 24ms \(tc-side inbox/);
  assert.match(sweep({ "tc-side inbox": took([9], { cut: 1 }) }).says, /^OVER .*one cut off/);
  assert.match(sweep(fine, { "tc-side inbox": took(Array(24).fill(9)) }).says, /^OVER .*whole 8.0 times/);
  assert.equal(sweep({ "tc-side rows": took(Array(90).fill(9)) }).over, false, "only its small views are");
  assert.match(sweepOf({ name: "Over it", of }, [aTry(fine, 0)]).says, /^MISS/);
});

test("typing is one try of every letter's draws, and one that never showed a letter says nothing", () => {
  const step = (ms, more) => ({ panels: { "tc-docs": took([ms]) }, ...more }),
    word = (...steps) => sweepOf({ name: "Typing", of: ["tc-docs"], types: "type" }, [typedIn(steps)]);
  assert.equal(word(...Array(9).fill(step(9)), step(30)).over, false);
  assert.match(word(step(9), step(22), step(22), step(30)).says, /^OVER .*within 22ms/);
  assert.match(word(step(9), step(9, { never: true })).says, /^MISS/);
});

test("beside main, a sweep fails only for what's worse there, and one no longer over is fine", () => {
  const of = ["tc-docs"],
    // Each is how long every draw took, how many there were, and how many were cut off.
    tries = (...all) =>
      all.map(([ms, draws = 6, cut = 0]) => aTry({ "tc-docs": took(Array(draws).fill(ms), { cut }) })),
    over = (mine, main, more) => beside({ name: "Over it", of, ...more }, tries(...mine), tries(...main));
  assert.match(over([[30], [28]], [[12]]).says, /^OVER .*28ms.*main's: 12ms/);
  assert.equal(over([[30], [28]], [[12]]).over, true);
  assert.match(over([[30], [28]], [[26]]).says, /^main .*28ms.*main's: 26ms/);
  assert.equal(over([[30], [28]], [[26]]).over, false);
  assert.equal(over([[30], [28]], [[18]]).over, true, "both over, and the change made it a lot worse");
  assert.equal(over([[30], [9]], [[30]]).over, false);
  assert.equal(over([[9, 15]], [[9, 15]]).over, false, "as often drawn whole");
  assert.equal(over([[9, 15]], [[9, 6]]).over, true);
  assert.equal(over([[9, 15]], [[30, 6]]).over, true, "main being over for something else is no excuse");
  assert.equal(over([[9, 6, 1]], [[9]]).over, true, "a draw cut off");
  const late = (many) => [aTry({ "tc-docs": took([...Array(20 - many).fill(9), ...Array(many).fill(45)]) })],
    lateThan = (mine, main) => beside({ name: "Over it", of }, late(mine), late(main));
  assert.equal(lateThan(5, 0).over, true, "one draw in four is late, and none of main's");
  assert.equal(lateThan(4, 3).over, false, "that's the computer");
  const two = (page, rows, cut = 0) => [aTry({ "tc-docs": took([page]), "tc-docs rows": took([rows], { cut }) })],
    both = { name: "Over it", of: ["tc-docs", "tc-docs rows"] };
  const slower = beside(both, two(20, 24), two(20, 3));
  assert.equal(slower.over, true, "one panel being slow on main doesn't hide another");
  assert.match(slower.says, /24ms \(tc-docs rows.*main's: 3ms/);
  assert.equal(beside(both, two(20, 9, 1), two(20, 9)).over, true, "nor one that's cut off");
  const turns = [...two(40, 9), ...two(9, 40)];
  assert.equal(beside(both, turns, two(9, 9)).over, true, "taking turns at it is no good try");
  assert.equal(beside(both, turns, turns).asMain, true);
  assert.equal(
    beside({ name: "Over it", of }, tries([30]), [aTry({}, 0)]).over,
    true,
    "with no time of main's it stands",
  );
});

test("only the screens a change draws are timed, and none for a test or a script", () => {
  const names = (...files) => sweepsFor(files).map(({ name }) => name);
  assert.deepEqual(names("stress.mjs", "mods/tc-docs/panel.test.mjs", "mods/tc-side/badge.mjs"), []);
  assert.deepEqual(names("mods/tc-files/main.js"), ["Over Files"]);
  assert.deepEqual(names("mods/tc-docs/home-hq.js"), ["Over Home", "Over the Agents page", "Over the agents' table"]);
  assert.deepEqual(names("mods/tc-docs/activity-month.js"), ["Over a week", "Over a month"]);
  assert.ok(names("mods/tc-docs/main.js").includes("Typing in the list of docs"));
  assert.ok(talksIn(["shared/one-read.js"]) && talksIn(["mods/tc-side/agents.js"]));
  assert.ok(!talksIn(["shared/look.js", "mods/tc-side/badge.mjs", "mods/tc-docs/main.js"]));
});

test("a panel with a draw cut off is named with the steps it was at, whatever page the step was about", () => {
  const step = (name, cut) => ({ name, cut: 0, panels: { "tc-docs": { cut: 0 }, "tc-side inbox": { cut } } });
  assert.equal(cutOff([[step("Open Home", 0)]]), "No panel had a draw cut off.");
  assert.equal(
    cutOff([[step("Open Home", 2), step("Open Docs", 0)], [step("Open Home", 1)]]),
    "CUT OFF: tc-side inbox, at Open Home (2), Open Home (1)",
  );
  assert.equal(
    cutOff([[{ ...step("Open Home", 0), before: { "tc-side spaces": 1 } }]]),
    "CUT OFF: tc-side spaces, at before Open Home (1)",
    "one that was cut off between two steps counts too",
  );
});

test("a clearing of the engine's memory in the middle of a draw is told with the panel it was in", () => {
  const step = (...clears) => ({ name: "Open Home", clears });
  assert.equal(
    clearedIn([[step({ ms: 30, inside: null }), step({ ms: 91, inside: "tc-docs" })], [step()]]),
    "The engine cleared its memory 2 times, 1 in the middle of a draw (tc-docs, 91ms).",
  );
});
