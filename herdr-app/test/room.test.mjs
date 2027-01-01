// Run: node --test herdr-app/test/room.test.mjs
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, utimesSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";
import { until } from "./patience.mjs";
import { Room } from "./room.mjs";
import { tempFolder } from "./temp-folder.mjs";

const GB = 2 ** 30;
// A computer with this much free, and tests that come to it one after another.
const computer = (free) => {
  const dir = tempFolder("room-"),
    it = { free, dir, said: [], there: false, looks: 0 };
  let came = 0;
  it.comes = (need, more) => {
    const one = new Room(dir, {
      free: async () => it.free,
      there: async () => (it.looks++, it.there),
      most: 5,
      cores: more?.cores,
      has: () => one.has_ ?? 0,
      says: (words) => it.said.push(words),
    });
    one.file = join(dir, `${++came}-${process.pid}.in`);
    one.isIn = false;
    // Each turn either admits this job or appends a line to its own wait log.
    const waited = more?.waited ?? `${one.file}.waited`,
      size = () => statSync(waited, { throwIfNoEntry: false })?.size ?? 0;
    one.checked = () => {
      const before = size();
      return until(() => one.isIn || size() > before, `${basename(one.file)} to enter or report another wait`);
    };
    one.done = one.enter(need, { look: 5, waited, ...more }).then(() => (one.isIn = true));
    return one;
  };
  return it;
};
// Move the queue's clock only after it has observed the previous change. The
// shared until() keeps its real clock even while this one stands still.
function clock(t) {
  let now = 0;
  t.mock.method(performance, "now", () => now);
  return (ms) => (now += ms);
}

test("a test waits while the ones inside may still take the memory, and goes in once they have left", async () => {
  const pc = computer(6 * GB),
    first = pc.comes(2 * GB);
  await first.done;
  const waited = join(pc.dir, "waited"),
    second = pc.comes(2 * GB, { name: "big.test.mjs", waited });
  await second.checked();
  assert.equal(second.isIn, false);
  assert.deepEqual(pc.said, ["big.test.mjs waits for room: other tests have this computer's memory."]);
  assert.match(readFileSync(waited, "utf8"), /^\d{10}\n/);
  first.leave();
  await second.done;
  second.leave();
});

test("what one inside has by now isn't counted twice", async () => {
  const pc = computer(6 * GB),
    first = pc.comes(2 * GB);
  await first.done;
  first.has_ = 2 * GB;
  first.write(true);
  const second = pc.comes(2 * GB);
  await second.done;
  for (const one of [first, second]) one.leave();
});

test("they go in as they came, so a big one isn't passed by small ones for ever", async () => {
  const pc = computer(6 * GB),
    first = pc.comes(1 * GB);
  await first.done;
  const big = pc.comes(3 * GB);
  await big.checked();
  const small = pc.comes(0.1 * GB);
  await small.checked();
  assert.deepEqual([big.isIn, small.isIn], [false, false]);
  pc.free = 9 * GB;
  await Promise.all([big.done, small.done]);
  for (const one of [first, big, small]) one.leave();
});

test("one runs however little is free, and one that waited for long goes in too", async (t) => {
  const advance = clock(t),
    pc = computer(0),
    first = pc.comes(2 * GB);
  await first.done;
  const second = pc.comes(2 * GB, { longest: 50 });
  for (const step of [49, 1]) {
    advance(step);
    await second.checked();
    assert.equal(second.isIn, false);
  }
  advance(1);
  await second.checked();
  assert.equal(second.isIn, true);
  for (const one of [first, second]) one.leave();
});

test("one in a line that moves goes on waiting, and only one that nothing moves for goes in anyway", async (t) => {
  const advance = clock(t),
    pc = computer(4 * GB),
    first = pc.comes(3 * GB);
  await first.done;
  const last = pc.comes(3 * GB, { longest: 1000 });
  await last.checked();
  for (let i = 0; i < 14; i++) {
    const other = new Room(pc.dir, { free: async () => 0, has: () => 0, says() {} });
    other.file = join(pc.dir, `0${String(i).padStart(2, "0")}-${process.pid}.in`);
    other.need = GB;
    other.write(true);
    advance(100);
    await last.checked();
    assert.equal(last.isIn, false);
    other.leave();
  }
  await last.checked();
  advance(1000);
  await last.checked();
  assert.equal(last.isIn, false);
  advance(1);
  await last.checked();
  assert.equal(last.isIn, true);
  for (const one of [first, last]) one.leave();
});

test("one that others took for gone while the computer slept is in line again", async () => {
  const pc = computer(4 * GB),
    first = pc.comes(3 * GB);
  await first.done;
  const second = pc.comes(3 * GB);
  await second.checked();
  rmSync(second.file);
  await second.checked();
  assert.ok(readdirSync(pc.dir).includes(basename(second.file)));
  first.leave();
  await second.done;
  second.leave();
});

test("a line that waited out one that never ends goes in one by one, not all at once", async (t) => {
  const advance = clock(t),
    pc = computer(0),
    first = pc.comes(1 * GB);
  await first.done;
  const line = [1, 2, 3].map(() => pc.comes(1 * GB, { longest: 300 }));
  await Promise.all(line.map((one) => one.checked()));
  for (const [i, next] of line.entries()) {
    advance(301);
    await next.checked();
    await Promise.all(line.map((one) => one.checked()));
    assert.deepEqual(
      line.map(({ isIn }) => isIn),
      line.map((_, index) => index <= i),
    );
  }
  for (const one of [first, ...line]) one.leave();
});

test("a killed program leaves no place taken, also when another has its number since", async () => {
  const pc = computer(4 * GB),
    program = spawn(
      process.execPath,
      [
        "-e",
        `import(${JSON.stringify(new URL("./room.mjs", import.meta.url).href)}).then(({ room }) => room()).then(() => { console.log("in"); setInterval(() => {}, 1000); })`,
      ],
      { env: { ...process.env, CI: "", TEST_ROOM: pc.dir }, stdio: ["ignore", "pipe", "inherit"], windowsHide: true },
    );
  await new Promise((done) => program.stdout.once("data", done));
  assert.equal(readdirSync(pc.dir).length, 1);
  const over = new Promise((done) => program.once("exit", done));
  program.kill("SIGKILL");
  await over;
  const next = pc.comes(2 * GB);
  await next.done;
  assert.equal(readdirSync(pc.dir).length, 1);
  // Now its number is a program's that still runs, but it has said nothing for two minutes.
  const old = Date.now() / 1000 - 120;
  utimesSync(next.file, old, old);
  clearInterval(next.timer);
  const last = pc.comes(2 * GB);
  await last.done;
  assert.equal(readdirSync(pc.dir).length, 1);
  last.leave();
});

test("a program that ends leaves nothing, and remembers what each test took", () => {
  const pc = computer(4 * GB),
    ends = (body, file = "one/some.test.mjs") =>
      spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `process.argv[1] = ${JSON.stringify(file)}; const { room } = await import(${JSON.stringify(new URL("./room.mjs", import.meta.url).href)}); await room(); ${body}`,
        ],
        {
          env: { ...process.env, CI: "", TEST_ROOM: pc.dir },
          encoding: "utf8",
          windowsHide: true,
        },
      );
  assert.equal(ends("globalThis.all = Buffer.alloc(400 * 2 ** 20, 1);").stderr, "");
  const took = join(pc.dir, "one_some.test.mjs.took"),
    remembered = () => Number(readFileSync(took, "utf8")) / 2 ** 20;
  assert.deepEqual(readdirSync(pc.dir), [basename(took)]);
  assert.ok(remembered() > 400);
  // Another of that name, and a run of only a few of its tests, change little.
  ends("", "two/some.test.mjs");
  ends("");
  assert.ok(remembered() > 350);
  const old = Date.now() / 1000 - 40 * 24 * 60 * 60;
  utimesSync(took, old, old);
  ends("", "three/some.test.mjs");
  assert.deepEqual(readdirSync(pc.dir), ["three_some.test.mjs.took", "two_some.test.mjs.took"]);
});

test("while I'm at the computer only a few run at once, and all that fit once I'm away", async () => {
  const pc = computer(100 * GB);
  pc.there = true;
  const suites = [1, 2].map(() => pc.comes(0.1 * GB, { cores: 2 }));
  await Promise.all(suites.map(({ done }) => done));
  suites.push(pc.comes(0.1 * GB, { cores: 2 }));
  await suites[2].checked();
  assert.equal(suites[2].isIn, false);
  assert.equal(pc.said.at(-1), "This test waits for room: I'm at this computer, and a few tests run already.");
  suites[0].leave();
  await suites[2].done; // The place of one that's over is the next one's.
  const other = pc.comes(0.1 * GB, { cores: 2 });
  await other.checked();
  assert.equal(other.isIn, false);
  assert.equal(pc.looks, 1, "one look at whether I'm there does for all of them");
  pc.there = false;
  rmSync(join(pc.dir, "there.json")); // Half a minute later.
  await other.done;
  for (const one of [suites[1], suites[2], other]) one.leave();
});

test("a test by itself never asks whether I'm there, and one started by a suite is in the suite's place", async () => {
  const pc = computer(100 * GB);
  pc.there = true;
  const suites = [1, 2].map(() => pc.comes(0.1 * GB, { cores: 2.5 }));
  await Promise.all(suites.map(({ done }) => done));
  const its = pc.comes(0.1 * GB, { cores: 0 });
  await its.done;
  assert.equal(pc.looks, 0);
  for (const one of [...suites, its]) one.leave();
});

test("one started by a suite never waits behind a suite that waits for that one's place", async () => {
  const pc = computer(100 * GB);
  pc.there = true;
  const suites = [1, 2].map(() => pc.comes(0.1 * GB, { cores: 2 }));
  await Promise.all(suites.map(({ done }) => done));
  const next = pc.comes(0.1 * GB, { cores: 2 });
  await next.checked();
  assert.equal(next.isIn, false);
  const its = pc.comes(0.1 * GB, { cores: 0 });
  await its.checked();
  assert.deepEqual([its.isIn, next.isIn], [true, false]);
  for (const one of [its, ...suites]) one.leave();
  await next.done;
  next.leave();
});

test("no test fails where whether I'm there can't be told or kept", async () => {
  const pc = computer(100 * GB),
    first = pc.comes(0.1 * GB, { cores: 4 });
  await first.done;
  mkdirSync(join(pc.dir, "there.json")); // So nothing can be written there.
  const second = pc.comes(0.1 * GB, { cores: 4 });
  second.there = async () => {
    throw new Error("no such file");
  };
  await second.done;
  for (const one of [first, second]) one.leave();
});

test("a suite keeps its place until its program ends, though it says nothing", async () => {
  const pc = computer(100 * GB),
    suite = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", windowsHide: true });
  pc.there = true;
  const kept = spawnSync(
    process.execPath,
    [new URL("./room.mjs", import.meta.url).pathname.replace(/^\/(?=\w:)/, ""), "some.test.sh", String(suite.pid)],
    { env: { ...process.env, CI: "", TEST_ROOM: pc.dir }, encoding: "utf8", windowsHide: true },
  ).stdout.trim();
  assert.deepEqual(readdirSync(pc.dir), [basename(kept)]);
  const old = Date.now() / 1000 - 5 * 60;
  utimesSync(kept, old, old);
  const next = pc.comes(0.1 * GB, { cores: 4 });
  await next.checked();
  assert.equal(next.isIn, false);
  const over = new Promise((done) => suite.once("exit", done));
  suite.kill("SIGKILL");
  await over;
  await next.done;
  next.leave();
});
