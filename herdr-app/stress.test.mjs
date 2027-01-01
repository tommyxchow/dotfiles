import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { begunIn } from "./shared/activity.js";
import {
  againOf,
  climbOf,
  askOf,
  NoAnswer,
  SWEEPS,
  askWindow,
  beside,
  clearedIn,
  clearOld,
  coldStart,
  counted,
  cutOff,
  changed,
  doc,
  endTree,
  heldFor,
  inTurns,
  lateIn,
  installsOf,
  neverShown,
  onlyThese,
  pressedIn,
  REAL,
  sweepOf,
  sweeper,
  sweepsFor,
  tableOf,
  leastOf,
  sayInStep,
  talkOf,
  talking,
  talksIn,
  treeOf,
  typedIn,
  waitsOf,
  filter,
} from "./stress.mjs";
import { tempFolder } from "./test/temp-folder.mjs";
import { patience } from "./test/patience.mjs";
import { lending } from "./windows.mjs";

test("a panel that failed to load still fails the startup check after Docs recovered", async () => {
  const dir = tempFolder("start-");
  const scene = { app: join(dir, "home"), command() {}, steps: async () => [{ never: false }] };
  writeFileSync(join(dir, "app.log"), "WARN mod tc-side failed to load: cannot resolve module\n");
  await assert.rejects(coldStart(scene), /mod tc-side failed to load/);
  const reason = "mod tc-docs failed to load: Error blocking on a promise resulted in a dead lock";
  writeFileSync(join(dir, "app.log"), `WARN ${reason}\nnext line\n`);
  await assert.rejects(coldStart(scene), { message: reason });
  writeFileSync(join(dir, "app.log"), "WARN mod another failed to load: missing file\n");
  await coldStart(scene);
});

test("a window's copy leaves out tests and Herdr's typings", () => {
  const files = ["a/main.js", "a/gpui-kit.d.ts", "herdr.d.ts", "a/x.test.mjs", "a/wait.mjs", "a"];
  assert.deepEqual(files.filter(filter), ["a/main.js", "a/wait.mjs", "a"]);
});

test("the made-up docs are the size of real ones, heavy ones too", () => {
  const kb = (parts, more) => doc("A doc", parts, more).length / 1024;
  assert.ok(kb(1, { lines: 8 }) < 5);
  assert.ok(kb(90) > 200 && kb(90) < 300, `${kb(90)} KB`);
  assert.match(doc("A doc", 1, { asks: true }), /Verdict: needs you/);
});

test("the made-up requests stand where real ones do once their sessions run, at each size", () => {
  const runs = new Map(Array.from({ length: REAL.spaces * REAL.agents }, (_, i) => [`agent-${i}`, 1])),
    many = (times) => {
      const at = Date.now(),
        asks = Array.from({ length: REAL.asks * times }, (_, i) => ({ ...askOf(i), at })),
        stands = begunIn(asks, runs).map((one) => one.stands);
      return ["working", "next", "answered", "live"].map((one) => stands.filter((other) => other === one).length);
    };
  assert.deepEqual(
    [many(1), many(5).slice(0, 2)],
    [
      [12, 45, 50, 453],
      [60, 225],
    ],
  );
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
  const at = (mb, engine = "a", updates = 2) => ({ mb, engine, updates });
  assert.equal(installsOf([at(52), at(82)]).over, false);
  assert.equal(installsOf([at(52), at(96)]).over, true);
  assert.equal(installsOf([at(52), at(null)]).over, true);
  assert.equal(installsOf([at(52), at(60, "b")]).over, true);
  assert.equal(installsOf([at(52), at(60, "a", 1)]).over, true, "one of the updates never loaded");
});

test("the same work again and again fails for whatever keeps growing, and not for what goes up and down", () => {
  const round = (i, more = {}) => ({
      engine: 118 + (i % 3) * 3,
      which: "a",
      waits: 172 + (i % 2),
      memory: 480 + (i % 4) * 8,
      handles: 3150 + (i % 5) * 7,
      programs: 43,
      ...more,
    }),
    rounds = (more = () => ({})) => Array.from({ length: 12 }, (_, i) => round(i, more(i))),
    over = (its) => againOf(its).flatMap(({ over, says }) => (over ? [says.replace(/^OVER +| *:.*$/g, "")] : []));
  assert.deepEqual(over(rounds()), []);
  // The first rounds fill what's kept on purpose.
  assert.deepEqual(over(rounds((i) => (i < 4 ? { memory: 200 + 60 * i } : {}))), []);
  assert.deepEqual(over(rounds((i) => ({ waits: 172 + 3 * i }))), ["things the panels wait for"]);
  assert.deepEqual(over(rounds((i) => ({ handles: 3150 + 20 * i, programs: 43 + i }))), [
    "handles they have open",
    "programs they run",
  ]);
  // The engine counts in steps of 4 MB, and a leak that takes two is one, also when the panels don't need a fresh engine yet.
  const steps = (by) => rounds((i) => ({ engine: 120 + (i < 8 ? 0 : by) }));
  assert.deepEqual([over(steps(4)), over(steps(8))], [[], ["MB the panels hold"]]);
  // One that's cut short says what the panels held, since the climb can be why.
  const held = (...all) => climbOf(all.map(([engine, which = "a"]) => ({ engine, which })));
  assert.equal(held([120], [128], [136]), ". The panels held 120 MB after the first round and at most 136 later");
  assert.match(held([128], [148], [64, "b"]), /at most 148 later, and they got a fresh engine$/);
  assert.deepEqual([held(), held([120])], ["", ""]);
  // One that filled the panels' engine had it replaced, and then it can't be told.
  const two = againOf(rounds((i) => ({ which: i < 7 ? "a" : "b" })));
  assert.deepEqual([two.filter(({ over }) => over).length, two[0].says.includes("run it again")], [2, true]);
  // A Mac doesn't say how many handles are open.
  assert.equal(againOf(rounds(() => ({ handles: null }))).length, 4);
});

test("what sessions say fails when each change has the panels draw for too long, or when none was made", () => {
  const over = (drawing, times) => talkOf({ name: "it", drawing, times }).over;
  assert.equal(over(100, 20), false);
  assert.equal(over(1160, 20), true);
  for (const times of [0, 20]) assert.equal(over(0, times), true, "nothing drew, so nothing was measured");
  const note = (each) => talkOf({ name: "a note that no panel shows", drawing: each * 20, times: 20 }).over;
  assert.deepEqual([note(30), note(55)], [false, true], "Herdr has every panel draw for that one");
  const line = (each) => talkOf({ name: "one line in the activity log", drawing: each * 4, times: 4 });
  assert.deepEqual([line(80).over, line(120).over], [false, true]);
  const rest = (each) => talkOf({ name: "a second with nothing new", drawing: each * 8, times: 8 });
  assert.deepEqual([rest(50).over, rest(70).over], [false, true]);
  assert.match(rest(50).says, /a second with nothing new has our panels at work for 50.0ms/);
  const beside = (mine, main) => talkOf({ name: "it", drawing: mine, times: 20 }, { drawing: main, times: 20 });
  assert.match(beside(760, 700).says, /^main .*38.0ms.*main's: 35.0ms/, "a full PC, not the change");
  assert.equal(beside(760, 700).over, false);
  assert.equal(beside(760, 500).over, true);
  assert.equal(beside(0, 700).over, true);
  const leaving = (kb) => talkOf({ name: "it", drawing: 100, times: 20, left: kb === null ? null : kb * 1024 * 20 });
  assert.deepEqual(
    [leaving(12), leaving(300), leaving(null)].map(({ over }) => over),
    [false, true, false],
  );
  assert.match(leaving(12).says, /and leaves 12 KB in memory until the engine clears/);
  const both = (kb, main) =>
    talkOf(...[kb, main].map((one) => ({ name: "it", drawing: 100, times: 20, left: one * 1024 * 20 })));
  assert.deepEqual(
    [both(300, 290), both(300, 20)].map(({ over, asMain }) => [over, asMain]),
    [
      [false, true],
      [true, false],
    ],
  );
  assert.match(both(300, 290).says, /^main .*main's: 5.0ms, 290 KB/);
  const [first, second] = [
    { name: "it", drawing: 100, times: 20, left: 9000 },
    { name: "it", drawing: 200, times: 20, left: 0 },
  ];
  assert.deepEqual(leastOf(first, second), { ...first, left: 0 }, "each by itself, over two runs");
  assert.deepEqual(leastOf(first, { ...second, left: null }), first);
  assert.equal(leastOf(first), first);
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

test("a press counts by how long the window stands still, each by its best try, and one that hits nothing in any try fails", () => {
  const of = ["tc-docs", "tc-docs rows"],
    press = (freeze, panels = { "tc-docs rows": took([9]) }) => ({ freeze, panels }),
    says = (...tries) =>
      sweepOf(
        { name: "Opening it", of, presses: [] },
        tries.map((steps) => pressedIn(steps, of)),
      ).says;
  const slow = [press(0), press(40), press(400), press(48)],
    fine = [press(0), press(40), press(45), press(48)],
    nothing = press(40, { "tc-side top": took([9]) });
  assert.match(
    says(slow, slow, slow),
    /^OVER .*still for 400ms.*each: <34, 40, 400, 48/,
    "one page that's always slow",
  );
  assert.match(says(slow, fine), /^ok .*still for 48ms/);
  assert.match(says([press(70), press(70)], [press(40), press(44)]), /^ok /, "the computer was at something else");
  assert.match(says([press(0), press(0)]), /still for under 34ms/);
  assert.match(says([press(40), nothing], [press(40), nothing]), /^MISS .*press 2 hit nothing/);
  assert.match(
    says([press(40), nothing], [press(44), press(41)]),
    /^ok .*each: 40, 41/,
    "a window that was busy just then",
  );
  assert.match(says([press(40, { "tc-docs": took([9], { cut: 1 }) })]), /^OVER .*cut off/);
});

test("the Home presses fold Working and unfold it twice, even when unrelated draws would hide a miss", async () => {
  const home = SWEEPS.find(({ name }) => name === "Opening a row on Home");
  const run = async (middle, zoom, blocked = false) => {
    let open = true;
    const changes = [];
    const sweep = sweeper({
      say: async () => {},
      rest: async () => {},
      to: async (x, y, how) => {
        if (how !== "up " || blocked || x < 530 || x > 1410 || Math.abs(y - middle) >= 14) return;
        open = !open;
        changes.push(open);
      },
      zoom,
      // A step starts before the press and reports what was open after it.
      steps: async () => [
        {
          freeze: 0,
          panels: { "tc-docs rows": took([5]) },
          box: middle && { x: 530 * zoom, width: 880 * zoom, y: (middle - 14) * zoom, height: 28 * zoom },
          get working() {
            return open;
          },
        },
      ],
    });
    const result = sweepOf(home, [await sweep.once(home)]);
    if (!blocked) assert.deepEqual(changes, [false, true, false, true]);
    return result;
  };
  assert.match((await run(682, 1)).says, /^ok /);
  assert.match((await run(500, 1.25)).says, /^ok /);
  assert.match((await run(682, 1, true)).says, /^MISS /);
  await assert.rejects(run(null, 1), /Working heading never showed/);
  const source = readFileSync(join(here, "mods/tc-docs/home-asked.js"), "utf8");
  assert.match(
    counted(source, "."),
    /globalThis\.stress\.working/,
    "the private window still measures the real heading",
  );
});

test("the sidebar timing hits both headings even when a row or a space has moved them", async () => {
  const side = SWEEPS.find(({ name }) => name === "Folding in the sidebar");
  const run = async (blocked) => {
    const changes = [],
      state = { spaces: true, agents: true },
      centers = { spaces: 137, agents: 395 };
    const sweep = sweeper({
      say: async () => {},
      rest: async () => {},
      zoom: 1.25,
      to: async (x, y, how) => {
        if (how !== "up " || blocked || x > 410) return;
        const id = Object.keys(centers).find((id) => Math.abs(centers[id] - y) < 14);
        if (id) changes.push([id, (state[id] = !state[id])]);
      },
      steps: async ([{ sidebar }]) => [
        {
          freeze: 0,
          panels: { "tc-side rows": took([6]) },
          box: sidebar && { x: 20, width: 500, y: (centers[sidebar] - 14) * 1.25, height: 35 },
          get opened() {
            return state[sidebar];
          },
        },
      ],
    });
    const result = sweepOf(side, [await sweep.once(side)]);
    if (!blocked)
      assert.deepEqual(changes, [
        ["spaces", false],
        ["spaces", true],
        ["agents", false],
        ["agents", true],
      ]);
    return result;
  };
  assert.match((await run(false)).says, /^ok /);
  assert.match((await run(true)).says, /^MISS /);
  for (const file of ["main", "agents"])
    assert.match(counted(readFileSync(join(here, `mods/tc-side/${file}.js`), "utf8"), "."), /globalThis\.stress\.side/);
});

test("Activity presses a visible row's heading four times, not its expanded details", async () => {
  const activity = SWEEPS.find(({ name }) => name === "Opening a row in Activity");
  const run = async (blocked) => {
    let open = false;
    const changes = [];
    const sweep = sweeper({
      say: async () => {},
      rest: async () => {},
      zoom: 1.25,
      to: async (x, y, how) => {
        if (how !== "up " || blocked || x < 600 || x > 1200 || Math.abs(y - 285) > 15) return;
        open = !open;
        changes.push(open);
      },
      steps: async () => [
        {
          freeze: 0,
          panels: { "tc-docs rows": took([5]) },
          box: { x: 750, y: 337.5, width: 750, height: 37.5 },
          get opened() {
            return open;
          },
        },
      ],
    });
    const result = sweepOf(activity, [await sweep.once(activity)]);
    if (!blocked) assert.deepEqual(changes, [true, false, true, false]);
    return result;
  };
  assert.match((await run(false)).says, /^ok /);
  assert.match((await run(true)).says, /^MISS /);
  const source = readFileSync(join(here, "mods/tc-docs/activity-page.js"), "utf8");
  assert.match(counted(source, "."), /globalThis\.stress\.activity/);
});

test("typing is one try of every letter's draws, and one that never showed a letter says nothing", () => {
  const step = (ms, more) => ({ panels: { "tc-docs": took([ms]) }, ...more }),
    word = (...steps) => sweepOf({ name: "Typing", of: ["tc-docs"], types: "type" }, [typedIn(steps)]);
  assert.equal(word(...Array(9).fill(step(9)), step(30)).over, false);
  assert.match(word(step(9), step(22), step(22), step(30)).says, /^OVER .*within 22ms/);
  assert.match(word(step(9), step(9, { never: true })).says, /^MISS/);
  const cut = { panels: { "tc-docs": took([9], { cut: 1 }) }, never: true, cut: 1 };
  assert.match(word(step(9), cut).says, /^OVER .*one cut off/, "a letter that was cut off is the panel's fault");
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
  assert.deepEqual(names("mods/tc-docs/home-agents.js"), [
    "Over Home",
    "Over many requests on Home",
    "Over your requests as a board",
    "Over the Agents page",
    "Opening a row on Home",
  ]);
  assert.deepEqual(names("mods/tc-docs/activity-month.js"), [
    "Over a week",
    "Over a month",
    "Opening a row in Activity",
  ]);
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

test("an engine that was replaced right after its memory was looked at fails too", () => {
  const { over, says } = waitsOf([{ waits: { now: 116, most: 230 } }, { waits: { now: 263 } }]);
  assert.deepEqual([over, /undefined/.test(says)], [true, false]);
});

test("a clearing of the engine's memory in the middle of a draw is told with the panel it was in", () => {
  const step = (...clears) => ({ name: "Open Home", clears });
  assert.equal(
    clearedIn([[step({ ms: 30, inside: null }), step({ ms: 91, inside: "tc-docs" })], [step()]]),
    "The engine cleared its memory 2 times, 1 in the middle of a draw (tc-docs, 91ms).",
  );
});

// A window as far as a run can tell: which space it's on, whether the panel at the side and the search are up, and whose code is in it.
// A step for a page that isn't on screen gets no answer, as in the real one, and every draw is slow, so each screen has its second round.
const here = dirname(fileURLToPath(import.meta.url));
function aWindow({ answers = () => true } = {}) {
  const its = { space: 0, panel: null, search: false, main: false, asked: [], swaps: 0 };
  const sees = (mod) =>
    mod === "tc-search"
      ? its.search
      : !its.search &&
        (mod === "tc-docs" ? !its.space && !its.panel : !["tc-changes", "tc-files"].includes(mod) || its.panel === mod);
  const does = ({ name, what, args = [], mod = "tc-docs", wait, whole }) => {
    its.asked.push({ name, what, args, main: its.main });
    if (what === "space") its.space = args[0];
    const [command, more] = args;
    if (command === "mod.open") its.search = !its.search;
    if (command === "layout.show") its.panel = "tc-changes";
    if (command === "layout.hide") its.panel = null;
    if (command === "layout.select") its.panel = `tc-${more.child}`;
    if ((!wait && !whole && !sees(mod)) || !answers(its)) throw new NoAnswer(`${name}: ${what} ${args[0]}`);
    // A sweep is over whatever is on screen, and what isn't there never draws.
    const slow = Array(6).fill(its.main ? 20 : 30);
    return {
      moved: 90,
      box: { x: 530, width: 880, y: 668, height: 28 },
      working: its.asked.length % 2 === 0,
      opened: its.asked.length % 2 === 0,
      freeze: its.main ? 60 : 90,
      panels: Object.fromEntries(
        SWEEPS.flatMap(({ of }) => of)
          .filter((panel) => sees(panel.split(" ")[0]))
          .map((panel) => [panel, took(slow)]),
      ),
    };
  };
  return {
    its,
    run: (sweeps) =>
      inTurns({
        sweeps,
        code: "mine",
        older: here,
        swap: async (from) => {
          its.main = from === here;
          its.swaps++;
        },
        sweep: sweeper({
          steps: async (list) => list.map(does),
          say: async () => {},
          to: async () => {},
          zoom: 1,
          rest: async () => {},
          save: () => {},
        }),
      }),
  };
}

test("a doc full of changes has new words in what was there, and new paragraphs", () => {
  const was = doc("A doc", 8),
    now = changed(was, 2),
    old = new Set(was.split("\n"));
  assert.ok(now.split("\n").filter((line) => !old.has(line)).length > 10);
  assert.ok(now.length < was.length * 1.2, "most of it is as it was");
});

test("every screen is on screen again when it's timed with main's code, whichever came before it", async (t) => {
  t.mock.method(console, "log", () => {});
  const { its, run } = aWindow(),
    { out, stopped } = await run(SWEEPS);
  assert.equal(stopped, undefined);
  assert.equal(its.swaps, 2, "main's, and this code's once more");
  assert.equal(out.length, SWEEPS.length);
  for (const { one, says } of out)
    assert.match(says, one.presses ? /still for 90ms.*main's: 60ms/ : /within 30ms.*main's: 20ms/);
  assert.equal(its.search, false, "the search is closed again");
  // A page that has more than one look keeps the last one, so each says which it's about.
  for (const { name, first } of SWEEPS.filter(({ first = [] }) =>
    first.some(({ args }) => args?.[0] === "tc-docs.page=activity"),
  ))
    assert.ok(
      first.some(({ args }) => args[0].startsWith("tc-docs.activity=")),
      name,
    );
});

test("a step that gets no answer ends the run there, and says which it was and with whose code", async (t) => {
  t.mock.method(console, "log", () => {});
  const typing = SWEEPS.find(({ name }) => name === "Typing in the list of docs"),
    list = SWEEPS.find(({ name }) => name === "Over the list of docs");
  const { its, run } = aWindow({ answers: ({ main, asked }) => !(main && asked.at(-1).args[0] === "in") }),
    { out, stopped } = await run([typing, list]);
  assert.equal(stopped, "Typing in the list of docs: type in, with main's code in the window");
  assert.equal(its.asked.at(-1).args[0], "in", "nothing is asked after it");
  assert.equal(out.length, 2, "what was timed before it is kept");
  t.mock.method(console, "error", () => {});
  const broken = inTurns({
    sweeps: [list, typing],
    tell: (says) => told.push(says),
    sweep: {
      first: async ({ name }) => {
        if (name === typing.name) throw new Error("spawn hc ETIMEDOUT\n  at once");
      },
      once: async () => ({ moved: 90, panels: { "tc-docs": took([5]) } }),
      last: async () => {},
    },
  });
  const told = [];
  assert.equal((await broken).stopped, "Typing in the list of docs: spawn hc ETIMEDOUT", "whatever it was that broke");
  assert.match(told.join(), /^ok .*Over the list of docs[^,]*,/, "each line is told when it's known");
  const first = await aWindow({ answers: () => false }).run([typing]);
  assert.deepEqual([first.out, /main/.test(first.stopped)], [[], false]);
});

test("a step the window says nothing came of, or says nothing of at all, throws with the step's name", async () => {
  const app = tempFolder("stress-test-"),
    says = (n, one) => writeFileSync(join(app, `stress-out-${n}.json`), JSON.stringify([one])),
    step = { name: "Typing in the list of docs", what: "type", args: ["inv"] };
  try {
    says(1, { name: step.name, never: false });
    assert.equal((await askWindow(app, 1, step))[0].name, step.name);
    says(2, { name: step.name, never: true, cut: 0 });
    await assert.rejects(
      askWindow(app, 2, step),
      (error) => error instanceof NoAnswer && /list of docs: typing "inv" never showed$/.test(error.message),
    );
    says(4, { name: step.name, never: true, cut: 1 });
    assert.equal((await askWindow(app, 4, step))[0].cut, 1, "one that was cut off did answer");
    const began = Date.now();
    await assert.rejects(askWindow(app, 3, { ...step, args: [""] }, 200), /clearing what was typed got no answer/);
    assert.ok(Date.now() - began < 10_000);
  } finally {
    rmSync(app, { recursive: true, force: true });
  }
});

test("a script that's stopped goes with what it started, and with nothing that only has a number of its", async () => {
  // As process-table.sh prints them: 0 for a parent that ended, also where a newer program has its number by now.
  const table = "10\t1\n11\t10\n12\t11\n13\t0\n14\t13\n15\t99\n"
    .split("\n")
    .map((row) => row && `${row}\t5\tnode\t/work\tnode x.js`)
    .join("\n");
  assert.deepEqual(treeOf(table, 10), [10, 11, 12]);
  assert.deepEqual(treeOf(table, 99), [], "nor one that's gone itself");

  const has = (pid) => {
      try {
        return process.kill(pid, 0);
      } catch {
        return false;
      }
    },
    inner = "console.log(process.pid); setInterval(() => {}, 1000)",
    outer = `require("child_process").spawn(process.execPath, ["-e", ${JSON.stringify(inner)}], { stdio: "inherit" }); setInterval(() => {}, 1000)`,
    child = spawn(process.execPath, ["-e", outer], { stdio: ["ignore", "pipe", "inherit"], windowsHide: true }),
    under = Number(await new Promise((said) => child.stdout.once("data", said)));
  assert.ok(under && has(under));
  const over = new Promise((done) => child.once("exit", done));
  await endTree(child);
  await over;
  for (const waits = patience(); has(under) && waits();) await new Promise((go) => setTimeout(go, 50));
  assert.equal(has(under), false);

  // One it starts while the others are being ended goes too, and what stood there before never does, whatever number its parent had.
  const looks = [
    "10 1 a\n11 10 b\n20 11 stranger",
    "20 11 stranger\n12 11 c\n30 7 other",
    "20 11 stranger\n13 12 d",
    "20 11 stranger",
  ];
  assert.deepEqual(
    looks.slice(1).map((look, i) => lateIn(look, new Set([10, 11, 12, 13].slice(0, 2 + i)), new Set([10, 11, 20]))),
    [[12], [13], []],
  );
});

test("--only keeps the screens it names, by panel or words, and refuses words that name none", () => {
  const names = (words) => onlyThese(SWEEPS, words)?.map(({ name }) => name) ?? null;
  assert.deepEqual(names("typing in the LIST, tc-changes"), ["Typing in the list of docs", "Over Changes"]);
  assert.equal(names("tc-changes, nothing"), null);
  assert.equal(names(" , "), null);
});

test("a run says how long it held the window and what for", () => {
  assert.equal(
    heldFor({ from: 0, ready: 40_000, over: 170_000, closed: 185_000 }),
    "This held the timing window for 3:05 minutes: 40 seconds to open it, 130 to time, 15 to close it.",
  );
});

test("only screens, with other options that don't go with them, are refused before anything is opened", () => {
  const says = (...args) =>
    spawnSync(process.execPath, [join(here, "stress.mjs"), ...args], { encoding: "utf8" }).status;
  assert.equal(says("--only"), 2);
  assert.equal(says("--only", "tc-changes", "5"), 2);
  assert.equal(says("--only", "tc-changes", "--json", "x.json"), 2);
  assert.equal(says("--only", "no such screen", "--code", here), 2, "and with --code it's the screens still");
});

test("sessions at work that can't be timed stop the run by that name, with main's code when it's in", async (t) => {
  t.mock.method(console, "error", () => {});
  const its = { app: join(tmpdir(), "no-window", "home"), steps: async () => [], swap: async () => {} };
  const { out, stopped } = await talking(its, "mine", here);
  assert.deepEqual(out, []);
  assert.match(stopped, /^Sessions at work: .*ENOENT/);
  const stuck = async () => {
    throw new NoAnswer("the swap");
  };
  assert.equal(
    (await talking({ ...its, swap: stuck }, "mine", here, ["tc-docs"])).stopped,
    "Sessions at work: the swap, with main's code in the window",
  );
});

test("a change is made only as often as fits in the step, since one made as it ends would count and draw too late", async () => {
  const said = [];
  let at = 0;
  const pause = async (ms) => void (at += ms + 10); // A timer is always a little late, and the step ends later still.
  const times = await sayInStep(
    (i) => said.push([i, at]),
    2000,
    () => at > 8100,
    { for: 8000, pause },
  );
  assert.equal(times, 4);
  assert.deepEqual(said, [
    [0, 0],
    [1, 2010],
    [2, 4020],
    [3, 6030],
  ]);
  assert.equal(at, 8040, "the last one has its time too, before the next step");
});

// Run the real cleanup in a private queue, stopping the build before it can open a window.
function timing(temp, { kill = false, keep = false } = {}) {
  return spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `
      import { measure } from ${JSON.stringify(new URL("./stress.mjs", import.meta.url).href)};
      import { writeFileSync, readdirSync, writeSync } from "node:fs";
      const temp = ${JSON.stringify(temp)};
      await measure({ times: 1, temp, keep: ${keep}, build(home) {
        writeFileSync(home + "/sample", "made up");
        writeSync(1, String(readdirSync(temp).filter(name => name.startsWith("herdr-stress-")).length));
        if (${kill}) process.kill(process.pid, "SIGKILL");
        throw new Error("stop before opening a window");
      }}).catch(error => { if (!error.message.startsWith("stop before")) throw error; });
    `,
    ],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        HERDR_APP: "false",
        TRY_HC: "false",
        TRY_LINE: join(temp, "line"),
        TEMP: temp,
        TMP: temp,
        TMPDIR: temp,
      },
    },
  );
}

test("two timing experiments leave at most one home, even when the first script is killed", () => {
  const temp = tempFolder("timings-");
  const first = timing(temp, { kill: true });
  assert.equal(first.stdout.trim(), "1", first.stderr);
  assert.notEqual(first.status, 0);
  assert.equal(readdirSync(temp).filter((name) => name.startsWith("herdr-stress-")).length, 1);
  const second = timing(temp);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(second.stdout.trim(), "1", "the second build found the first home still there");
  assert.deepEqual(
    readdirSync(temp).filter((name) => name.startsWith("herdr-stress-")),
    [],
  );
});

test("a kept timing home has a day even when its script never reached the end", () => {
  const temp = tempFolder("timings-"),
    first = timing(temp, { kill: true, keep: true });
  assert.equal(first.stdout, "1", first.stderr);
  assert.notEqual(first.status, 0);
  const work = join(temp, `herdr-stress-p${first.pid}-1`),
    sample = join(work, "home/sample");
  const next = timing(temp);
  assert.equal(next.status, 0, next.stderr);
  assert.equal(next.stdout, "2", "cleanup took the kept home before a day passed");
  assert.equal(readFileSync(sample, "utf8"), "made up");
  const old = new Date(Date.now() - 25 * 36e5);
  utimesSync(work, old, old);
  const later = timing(temp);
  assert.equal(later.status, 0, later.stderr);
  assert.equal(later.stdout, "1");
});

test("a new holder keeps a stopped run's home even before the window has a process id", () => {
  const temp = realpathSync(tempFolder("timings-")),
    lent = lending({ at: join(temp, "line") }),
    over = spawnSync(process.execPath, ["-e", ""]).pid,
    make = (size) => {
      const name = `herdr-stress-p${over}-${size}`,
        dir = join(temp, name, "home/try");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(temp, name, "timing"), name);
      return dir;
    };
  const taken = make(1);
  make(2); // Nothing took this one over, so the same down command should clear it.
  assert.ok(lent.tryFor({ id: 1, since: 1, name: "new run" }, () => taken, { holder: process.pid }));
  const reopened = make(3);
  assert.ok(lent.tryFor({ id: 2, since: 2, name: "by hand" }, () => reopened));
  const next = timing(temp);
  assert.equal(next.status, 0, next.stderr);
  assert.deepEqual(
    readdirSync(temp)
      .filter((name) => name.startsWith("herdr-stress-"))
      .sort(),
    [`herdr-stress-p${over}-1`, `herdr-stress-p${over}-3`],
  );
});

test("only a stopped timing run whose window is safe to close can go early", async () => {
  const temp = tempFolder("timings-"),
    over = spawnSync(process.execPath, ["-e", ""]).pid,
    now = Date.now(),
    make = (label, age = 0, pid = over) => {
      const name = `herdr-stress-p${pid}-1${label}`,
        mark = join(temp, name, "timing");
      mkdirSync(join(temp, name, "home/try"), { recursive: true });
      writeFileSync(mark, age ? `opening ${name}` : name);
      utimesSync(mark, new Date(now - age), new Date(now - age));
      return name;
    };
  const ready = make("ready"),
    late = make("late", 180_000),
    window = make("window"),
    core = make("core"),
    linked = make("linked"),
    wrong = make("wrong"),
    kept = [window, core, linked, wrong, make("starting", 179_999), make("busy", 0, process.pid)];
  writeFileSync(join(temp, window, "home/try/app.pid"), "still open");
  writeFileSync(join(temp, core, "home/try/core"), "still running");
  writeFileSync(join(temp, wrong, "timing"), ready);
  symlinkSync(tempFolder("elsewhere-"), join(temp, linked, "home/try/home"), "junction");
  const ended = [];
  await clearOld(
    temp,
    async (work) => {
      ended.push(basename(work));
    },
    now,
  );
  assert.deepEqual(ended.sort(), [ready, late, window, core].sort());
  assert.deepEqual(readdirSync(temp).sort(), kept.sort());
});

test("a killed run's folder goes a day later, once its window is ended, and no other", async () => {
  const temp = tempFolder("stress-old-"),
    over = spawnSync(process.execPath, ["-e", ""]).pid,
    old = new Date(Date.now() - 25 * 36e5),
    make = (name, when = old) => {
      mkdirSync(join(temp, name, "home/try"), { recursive: true });
      utimesSync(join(temp, name), when, when);
      return name;
    };
  const left = make(`herdr-stress-p${over}-1`),
    stuck = make(`herdr-stress-p${over}-2`),
    kept = [
      stuck,
      make(`herdr-stress-p${over}-3`, new Date()),
      make(`herdr-stress-p${process.pid}-1`),
      make(`herdr-stress-${over}-1`),
    ],
    ended = [];
  await clearOld(temp, async (work) => {
    ended.push(basename(work));
    if (basename(work) === stuck) throw new Error("its core still runs");
  });
  assert.deepEqual(ended.sort(), [left, stuck].sort());
  assert.deepEqual(readdirSync(temp).sort(), kept.sort());
});
