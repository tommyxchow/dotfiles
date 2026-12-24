import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { host, loadMod } from "../test/fake-host.mjs";
import { tempFolder } from "../test/temp-folder.mjs";
import { ACTIVITY_DIR, dayFile, dayOf } from "./activity.js";

const line = (id, at = new Date()) =>
  `${JSON.stringify({ id, at: at.toISOString(), kind: "shipped", title: `Work ${id}` })}\n`;
async function logs(lines) {
  const home = tempFolder("activity-view-"),
    folder = join(home, ACTIVITY_DIR),
    file = join(folder, dayFile(dayOf(Date.now()))),
    changes = [];
  mkdirSync(folder, { recursive: true });
  writeFileSync(file, lines.map((id) => line(id)).join(""));
  host.reset({
    home,
    readTextFile: async (path) => readFileSync(path, "utf8"),
    watchFolder: () => new Promise((resolve) => changes.push(resolve)),
  });
  return {
    ...(await loadMod("../shared/activity-view.js")),
    folder,
    add: (id) => appendFileSync(file, line(id)),
    changed: () => changes.splice(0).forEach((tell) => tell()),
  };
}
const soon = () => new Promise((resolve) => setTimeout(resolve, 20));

test("lines that come close together are read once, and those that keep coming after three seconds", async (t) => {
  const { LogReader, changed } = await logs(["a"]);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const naps = [];
  let loads = 0;
  new LogReader(1).watch({ sleep: () => new Promise((resolve) => naps.push(resolve)) }, async () => void loads++);
  await soon();
  assert.equal(loads, 1);
  for (let i = 0; i < 5; i++) {
    changed();
    await soon();
  }
  assert.equal(loads, 1, "not while they still come");
  naps.at(-1)();
  await soon();
  assert.equal(loads, 2);
  for (let i = 0; i < 4; i++) {
    t.mock.timers.tick(1000);
    changed();
    await soon();
  }
  assert.equal(loads, 3, "one that never rests is read anyway");
});

test("two pages have what the log says from one working out, until it says more", async () => {
  const { ActivityLog, add } = await logs(["a"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} },
    [one, other, short] = [new ActivityLog(7), new ActivityLog(7), new ActivityLog(1)];
  await Promise.all([one, other, short].map((log) => log.load(cx)));
  assert.deepEqual(
    one.entries.map(({ id }) => id),
    ["a"],
  );
  assert.equal(other.entries, one.entries);
  const was = one.entries;
  add("b");
  await other.load(cx);
  assert.equal(one.entries, was);
  assert.deepEqual(other.entries.map(({ id }) => id).sort(), ["a", "b"]);
});

test("a page that asks for more days has each read once, and one that asks while it reads has them all", async () => {
  const { ActivityLog, folder } = await logs(["today"]),
    cx = { notify() {}, spawn() {}, sleep: async () => {} };
  for (let i = 1; i < 10; i++) {
    const at = new Date(Date.now() - i * 24 * 60 * 60_000);
    writeFileSync(join(folder, dayFile(dayOf(at))), line(`day-${i}`, at));
  }
  const page = new ActivityLog(7),
    first = page.load(cx);
  page.days = 90;
  await first;
  await page.load(cx);
  assert.equal(page.entries.length, 10);
  assert.equal(page.more, false);
  const [was, now] = [await page.byDay(), await page.byDay()];
  assert.ok(was.days.every((lines, i) => lines === now.days[i]));
});

test("the log is read once for all who show it, and leaves memory with the last of them", async () => {
  setFlagsFromString("--expose-gc");
  const { LogReader } = await logs(["a"]),
    collect = runInNewContext("gc"),
    show = async () => {
      const readers = [new LogReader(1), new LogReader(1)],
        [mine, others] = [await readers[0].lines(), await readers[1].lines()];
      assert.equal(mine[0], others[0], "the very same line");
      return new WeakRef(mine[0]);
    };
  const line = await show();
  await soon();
  collect();
  assert.equal(line.deref(), undefined);
});
