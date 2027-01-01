import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { hold } from "../../../../bin/replace-file.mjs";
import { PATIENCE } from "../../../../herdr-app/test/patience.mjs";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { record, timesIn } from "./job-times.mjs";
import { tookIn } from "../../../../herdr-app/shared/plan-order.js";

const minute = 60000,
  base = 1.8e12;
const start = ["start", "cart", "t1", "shop", "opus", "high", "1", "small", "10-30", "2"];
const input = "# Secret goal";
function setup() {
  const file = join(tempFolder("job-times-"), "job-times.jsonl");
  const write = (args, at, terminals = []) => record(file, args, base + at * minute, input, terminals);
  return { file, write, read: () => timesIn(file) };
}

test("start with no file, sample work once, finish at the last turn, never keep the brief", async () => {
  const { file, read, write } = setup();
  assert.deepEqual(read(), []);
  await write(["room", "cart"], -1);
  await write(start, 0);
  const sample = (at, step, state = "working") =>
    write(["sample"], at, [
      { address: "t1", name: "cart", labels: { "tc.step": step }, status: { state }, created_ms: base },
    ]);
  await sample(1, "plan,build");
  await sample(3, "review");
  await sample(4, "uat");
  await sample(5, "ci");
  await sample(6, "ci", "blocked");
  await write(["end", "cart", "t1", String(base + 7 * minute)], 30);
  const [row] = read();
  assert.equal(row.min, 7);
  assert.equal(row.parts, 2);
  assert.equal(row.size, "small");
  assert.deepEqual(row.guess, [10, 30]);
  assert.deepEqual(row.split, {
    room: minute,
    build: 2 * minute,
    check: minute,
    review: minute,
    ci: minute,
    you: minute,
    unknown: minute,
  });
  assert.doesNotMatch(readFileSync(file, "utf8"), /Secret|First/);
});

test("a missing finish, a pause and a sleeping PC never teach Today an elapsed time", async () => {
  const { file, read, write } = setup();
  for (let i = 0; i < 10; i++) {
    await write([...start.slice(0, 2), `t${i}`, ...start.slice(3, 7), "", ""], i);
    if (i > 0) await write([i === 1 ? "pause" : "end", "cart", `t${i}`, String(base + (i + 600) * minute)], i + 600);
  }
  assert.equal(read().length, 10);
  assert.equal(read()[0].end, undefined);
  assert.equal(read()[1].min, undefined);
  assert.equal(read()[2].split.unknown, 600 * minute);
  assert.equal(read()[2].gap, true);
  assert.equal(tookIn(readFileSync(file, "utf8")), null);
});

test("a second round after twelve minutes of observed rest still counts", async () => {
  for (const state of ["done", "idle"]) {
    const { write, read } = setup();
    const sample = (at, state) =>
      write(["sample"], at, [{ address: "t1", name: "cart", status: { state }, labels: { "tc.step": "build" } }]);
    await write(start, 0);
    await sample(2, "working");
    for (let at = 4; at < 16; at += 2) await sample(at, state);
    await sample(16, "working");
    await write(["end", "cart", "t1", String(base + 18 * minute)], 20);
    const [row] = read();
    assert.equal(row.min, 18);
    assert.equal(row.gap, undefined);
    assert.equal(row.split.build, 2 * minute, "the unlabelled interval is not building");
  }
});

test("an observed rest doesn't move the last turn or hide sleep before a second round", async () => {
  for (const resumed of [false, true]) {
    const { write, read } = setup();
    await write(start, 0);
    const sample = (at, state) => write(["sample"], at, [{ address: "t1", name: "cart", status: { state } }]);
    for (const at of [4, 6, 8]) await sample(at, "done");
    if (resumed) await sample(20, "working");
    const end = base + (resumed ? 21 : 3) * minute;
    await write(["end", "cart", "t1", String(end)], 22);
    const [row] = read();
    assert.equal(row.end, end);
    assert.equal(row.min, resumed ? undefined : 3);
  }
});

test("refusals either side of a long break leave the whole room wait unknown", async () => {
  const { write, read } = setup();
  for (const at of [-20, -18, -4, -2]) await write(["room", "cart"], at);
  await write(start, 0);
  assert.equal(read()[0].split.room, null);
});

test("a late look at a done worker only counts as sleep if the turn ran into the gap", async () => {
  for (const end of [4, 10]) {
    const { write, read } = setup();
    await write(start, 0);
    await write(["sample"], 12, [{ address: "t1", name: "cart", status: { state: "done" } }]);
    await write(["end", "cart", "t1", String(base + end * minute)], 13);
    assert.equal(read()[0].min, end === 4 ? 4 : undefined);
  }
});

test("two simultaneous starts keep both estimates, even after a torn last line at the limit", async () => {
  const { file, read } = setup();
  writeFileSync(
    file,
    Array.from({ length: 256 }, (_, i) => JSON.stringify({ name: `job${i}`, start: base, end: base + 1 })).join("\n") +
      '\n{"name":',
  );
  const script = fileURLToPath(new URL("./job-times.mjs", import.meta.url));
  const launch = async (name, address) => {
    const child = spawn(process.execPath, [script, dirname(file), "start", name, address, ...start.slice(3)], {
      stdio: "ignore",
      windowsHide: true,
      timeout: PATIENCE,
    });
    const [code] = await once(child, "exit");
    return code;
  };
  const release = hold(`${file}.lock`);
  try {
    assert.equal(await launch("blocked", "t3"), 1, "another process owns the file");
    assert.equal(read().at(-1).name, "job255");
  } finally {
    release();
  }
  assert.deepEqual(await Promise.all([launch("cart", "t1"), launch("nav", "t2")]), [0, 0]);
  assert.equal(read().length, 256);
  assert.deepEqual(
    read()
      .slice(-2)
      .map((j) => j.address)
      .sort(),
    ["t1", "t2"],
  );
});

test("continuous retries count all the room wait, and a reused address cannot finish the old job", async () => {
  const { read, write } = setup();
  for (let i = -10; i < 0; i += 2) await write(["room", "cart"], i);
  await write(start, 0);
  const later = base + minute;
  await write(["sample"], 2, [{ address: "t1", name: "cart", created_ms: later, status: { state: "working" } }]);
  await write(["end", "cart", "t1", String(later + minute), "-", String(later)], 3);
  const [row] = read();
  assert.equal(row.at, base);
  assert.equal(row.end, undefined);
  assert.equal(row.split.room, 10 * minute);
});
