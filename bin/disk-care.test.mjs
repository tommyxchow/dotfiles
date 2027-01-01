import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs, { linkSync, mkdirSync, readFileSync, readdirSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { daysIn, lastCount } from "../herdr-app/mods/tc-side/disk-days.mjs";
import { applyLimits, count, countJob, limitsOf, over, sizeOf } from "./disk-care.mjs";

const DAY = 864e5,
  GB = 2 ** 30,
  NOW = Date.parse("2027-06-01T12:00:00Z");
const write = (file, text = "x", daysAgo = 0) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
  const at = new Date(NOW - daysAgo * DAY);
  utimesSync(file, at, at);
  return file;
};
const old = (dir, daysAgo) => {
  const at = new Date(NOW - daysAgo * DAY);
  utimesSync(dir, at, at);
};
const place = () => {
  const home = tempFolder("disk-care-"),
    temp = join(home, "temp");
  mkdirSync(temp);
  return { home, temp, state: join(home, ".local/state") };
};
const day = (at, kinds, more = {}) => ({ at, free: 500 * GB, total: 1000 * GB, kinds, cut: [], ...more });
const saved = (home, days) =>
  write(join(home, ".local/state/disk-care/days.jsonl"), `${days.map((one) => JSON.stringify(one)).join("\n")}\n`);

test("a file with two names counts once, and nothing behind a link counts", async () => {
  const { home } = place(),
    file = write(join(home, "a/one.bin"), "x".repeat(1000));
  linkSync(file, join(home, "a/again.bin"));
  write(join(home, "elsewhere/big.bin"), "x".repeat(5000));
  symlinkSync(join(home, "elsewhere"), join(home, "a/out"), "junction");
  write(join(home, "a/not/this.bin"), "x".repeat(300));
  assert.deepEqual(await sizeOf([join(home, "a"), join(home, "none")], { but: [join(home, "a/not")] }), {
    bytes: 1000,
    files: 1,
    cut: false,
  });
});

test("what's past its limit goes, and what changed since, is named otherwise or was there before stays", () => {
  const { home, temp, state } = place(),
    tries = join(state, "herdr-core"),
    make = (name, daysAgo, inside = daysAgo) => {
      write(join(tries, name, "log"), "x", inside);
      old(join(tries, name), daysAgo);
    };
  make("try-1-1", 8);
  make("try-2-2", 6);
  make("try-3-3", 8, 1); // Its window still writes.
  make("mine", 100);
  make("try-4-4", 300);
  const dropped = applyLimits(limitsOf(home, temp), { now: NOW, since: NOW - 200 * DAY });
  assert.deepEqual(readdirSync(tries).sort(), ["mine", "try-2-2", "try-3-3", "try-4-4"]);
  assert.deepEqual(dropped, { "herdr-core": 1 });
});

test("a private core can retire a link without following it", () => {
  const { home } = place(),
    cores = join(home, "cores"),
    one = join(cores, "try-1-1");
  const outside = write(join(home, "other/keep"));
  mkdirSync(one, { recursive: true });
  symlinkSync(dirname(outside), join(one, "link"), "junction");
  assert.deepEqual(applyLimits([{ at: cores, only: /^try-/, days: 7 }], { now: Date.now() + 10 * DAY, since: 0 }), {
    cores: 1,
  });
  assert.equal(readFileSync(outside, "utf8"), "x");
});

test("a private core can retire a socket as a leaf", (t) => {
  const { home } = place(),
    cores = join(home, "cores");
  write(join(cores, "try-1-1/core.sock"));
  const lstat = fs.lstatSync;
  t.mock.method(fs, "lstatSync", (file, ...args) => {
    const stat = lstat(file, ...args);
    if (file.endsWith("core.sock")) {
      stat.isFile = () => false;
      stat.isSocket = () => true;
    }
    return stat;
  });
  assert.deepEqual(
    applyLimits([{ at: cores, only: /^try-/, days: 7 }], { now: Math.max(NOW, Date.now()) + 10 * DAY, since: 0 }),
    { cores: 1 },
  );
});

test("a full log is set aside whole, and at most one old one is kept", () => {
  const { home } = place(),
    log = join(home, "windows.log"),
    drop = (since) => applyLimits([{ at: log, mb: 1 }], { now: NOW, since });
  write(log, "a".repeat(2 ** 20 - 1));
  assert.deepEqual(drop(0), {});
  write(log, "b".repeat(2 ** 20));
  assert.deepEqual(drop(0), { "windows.log": 1 });
  assert.equal(readFileSync(`${log}.old`, "utf8")[0], "b");
  write(log, "c".repeat(2 ** 20), 5);
  // What was written before the limits waits for a yes, and an old log can hold some of it whatever its own time says.
  assert.deepEqual(drop(NOW - 100 * DAY), {});
  assert.deepEqual(drop(0), { "windows.log": 1 });
  assert.deepEqual(
    [readFileSync(`${log}.old`, "utf8")[0], readdirSync(home).sort()],
    ["c", ["temp", "windows.log.old"]],
  );
});

test("one old picture keeps a set that something new was put in, and a store that's a link is left alone", () => {
  const { home } = place(),
    sets = join(home, "photos"),
    limits = [{ at: sets, days: 30 }],
    drop = () => applyLimits(limits, { now: NOW, since: NOW - 100 * DAY });
  write(join(sets, "shop/before.png"), "x", 120);
  write(join(sets, "shop/after.png"), "x", 40);
  old(join(sets, "shop"), 40);
  assert.deepEqual(drop(), {});
  write(join(home, "elsewhere/mine/a.txt"), "x", 50);
  old(join(home, "elsewhere/mine"), 50);
  symlinkSync(join(home, "elsewhere"), join(home, "linked"), "junction");
  assert.deepEqual(applyLimits([{ at: join(home, "linked"), days: 30 }], { now: NOW, since: 0 }), {});
  assert.deepEqual(readdirSync(join(home, "elsewhere")), ["mine"]);
});

test("an unreadable descendant keeps the whole folder", (t) => {
  const { home } = place(),
    folder = join(home, "old"),
    child = join(folder, "child");
  write(join(child, "first"), "keep", 90);
  old(child, 90);
  old(folder, 90);
  const fs = process.getBuiltinModule("fs"),
    read = fs.readdirSync;
  t.mock.method(fs, "readdirSync", (at, ...args) => {
    if (at === child) throw new Error("can't list");
    return read(at, ...args);
  });
  assert.deepEqual(applyLimits([{ at: home, only: /old/, days: 7 }], { now: NOW, since: 0 }), {});
  assert.equal(readFileSync(join(child, "first"), "utf8"), "keep");
});

test("interrupted removals get their names back before any later sweep, without replacing new work", () => {
  const { home } = place(),
    prefix = ".gone-12345678-abcd-4def-8123-123456789abc-";
  for (const name of [".gone-first", `${prefix}second`, `${prefix}third`]) {
    write(join(home, name, "kept"), "saved", 90);
    old(join(home, name), 90);
  }
  write(join(home, "third", "new"), "new");
  const run = () => applyLimits([{ at: home, only: /^(first|second|third)$/, days: 7 }], { now: NOW, since: 0 });
  assert.deepEqual(run(), {});
  for (const name of ["first", "second"]) assert.equal(readFileSync(join(home, name, "kept"), "utf8"), "saved");
  assert.equal(readFileSync(join(home, "third", "new"), "utf8"), "new");
  assert.equal(readFileSync(join(home, `${prefix}third`, "kept"), "utf8"), "saved");
  assert.equal(run()[home.split(/[\\/]/).at(-1)], 2);
});

test("new children and unknown leftovers survive a daily sweep", (t) => {
  const { home } = place(),
    folder = join(home, "old");
  write(join(folder, "first"), "x", 90);
  old(folder, 90);
  write(join(home, ".gone-mine/new"));
  const fs = process.getBuiltinModule("fs"),
    rename = fs.renameSync;
  t.mock.method(fs, "renameSync", (from, to) => {
    if (from === folder) write(join(folder, "later"), "keep");
    return rename(from, to);
  });
  assert.deepEqual(applyLimits([{ at: home, only: /^old$/, days: 7 }], { now: NOW, since: 0 }), {});
  assert.equal(readFileSync(join(folder, "later"), "utf8"), "keep");
  assert.equal(readFileSync(join(home, ".gone-mine/new"), "utf8"), "x");
});

test(
  "one in use stays whole, as does an unknown leftover",
  { skip: process.platform !== "win32" && "only Windows holds a folder a program is in" },
  async () => {
    const { home } = place(),
      cores = join(home, "cores"),
      one = join(cores, "try-1-1");
    write(join(one, "a/log"), "x", 9);
    write(join(one, "b"), "x", 9);
    write(join(cores, ".gone-try-2-2/log"));
    write(join(cores, ".gone-theirs/log"));
    for (const dir of [join(one, "a"), one]) old(dir, 9);
    const child = spawn(process.execPath, ["-e", "console.log('up'); setInterval(() => {}, 1e3)"], {
      cwd: join(one, "a"),
    });
    await once(child.stdout, "data");
    const drop = () => applyLimits([{ at: cores, only: /^try-/, days: 7 }], { now: NOW, since: 0 });
    try {
      assert.deepEqual(drop(), {});
      assert.deepEqual(
        [readdirSync(cores), readdirSync(one).sort()],
        [
          [".gone-theirs", "try-1-1", "try-2-2"],
          ["a", "b"],
        ],
      );
    } finally {
      child.kill();
      await once(child, "exit");
    }
    assert.deepEqual([drop(), readdirSync(cores)], [{ cores: 1 }, [".gone-theirs", "try-2-2"]]);
  },
);

test("a count has every kind apart, and Temp without the sessions' scratch", async () => {
  const { home, temp } = place();
  write(join(temp, "claude/s/1/scratchpad/a"), "x".repeat(700));
  write(join(temp, "left/b"), "x".repeat(50));
  write(join(home, ".herdr/worktrees/app/one/c"), "x".repeat(20));
  write(join(home, "docs/d.md"), "x".repeat(9));
  const now = await count({ home, temp, now: NOW });
  assert.deepEqual(
    { ...now.kinds, state: 0, packages: 0 },
    { scratch: 700, temp: 50, folders: 20, chats: 0, state: 0, docs: 9, packages: 0 },
  );
  assert.ok(now.free > 0 && now.total > now.free);
  assert.deepEqual(now.scratch, { paths: 0, bytes: 0, stopped: "" });
  assert.equal(daysIn(home).length, 1);
});

test("old scratch goes before the count, and a fault in that doesn't stop it", async () => {
  const { home, temp } = place(),
    pad = join(temp, "claude/0123456789abcdef/00000000-0000-4000-8000-000000000001");
  write(join(pad, "a.png"), "x".repeat(300), 30);
  write(join(home, "docs/d.md"));
  const broken = await count({ home, temp, now: NOW, programs: async () => "" });
  assert.deepEqual([broken.kinds.scratch, broken.kinds.docs], [300, 1]);
  assert.match(broken.scratch.stopped, /recent chat/); // There are none here.
  assert.equal(lastCount(home).scratch.stopped, broken.scratch.stopped);
});

test("counting again and again keeps one small file", async () => {
  const { home, temp, state } = place();
  saved(
    home,
    Array.from({ length: 450 }, (_, i) => day(NOW - (450 - i) * DAY, { docs: i })),
  );
  for (let i = 0; i < 3; i++) await count({ home, temp, now: NOW + i });
  assert.equal(daysIn(home).length, 400);
  assert.deepEqual(readdirSync(join(state, "disk-care")).sort(), ["days.jsonl", "days.jsonl.lock"]);
});

test("the change is since a week before, and nothing is said of one without a week or that was cut off", () => {
  const { home } = place();
  assert.equal(lastCount(home), null);
  saved(home, [day(NOW - 3 * DAY, { docs: 5 }), day(NOW, { docs: 9 })]);
  assert.equal(lastCount(home).week, null);
  saved(home, [
    day(NOW - 9 * DAY, { docs: 1 }),
    day(NOW - 8 * DAY, { docs: 2, scratch: 10 }),
    day(NOW - 7 * DAY, { docs: 0 }, { cut: ["docs"] }),
    day(NOW, { docs: 9, scratch: 4 }),
  ]);
  const { all, week, weeks } = lastCount(home);
  assert.deepEqual([all, week, weeks], [13, 1, { docs: 7, scratch: -6 }]);
  saved(home, [day(NOW - 8 * DAY, { docs: 2 }), day(NOW, { docs: 1 }, { cut: ["docs"] })]);
  assert.equal(lastCount(home).week, null);
  // A line a full disk cut off is passed over.
  writeFileSync(join(home, ".local/state/disk-care/days.jsonl"), `${JSON.stringify(day(NOW, { docs: 3 }))}\n{"at":`);
  assert.equal(lastCount(home).all, 3);
});

test("HQ hears of a kind past its size and of a disk that's nearly full, once for each step", () => {
  const { home, temp } = place(),
    names = () => over({ home, temp }).map(([name]) => name);
  saved(home, [day(NOW, { docs: 4 * GB })]);
  assert.deepEqual(names(), []);
  saved(home, [day(NOW, { docs: 6 * GB, scratch: 184 * GB }, { free: 20 * GB })]);
  assert.deepEqual(names(), ["disk free low", "disk scratch 3", "disk docs 1"]);
  assert.match(over({ home, temp })[1][1], /Scratch of sessions takes 184 GB, past the 60 GB/);
  saved(home, [day(NOW, {}, { free: 14 * GB })]);
  assert.deepEqual(names(), ["disk free full"]);
  const stuck = (stopped) => day(NOW, {}, { scratch: { paths: 0, bytes: 0, stopped } });
  saved(home, ["", "x", "x"].map(stuck));
  assert.deepEqual(names(), []);
  saved(home, ["", "x", "y", "z"].map(stuck));
  assert.deepEqual(names(), ["disk scratch stopped"]);
});

test("the daily job is due a day after it was set up, and a day after a count that failed", async () => {
  const { home } = place();
  let ran = 0;
  const job = countJob({
    home,
    work: async () => {
      ran++;
      throw new Error("full");
    },
  });
  assert.equal(job.due(), Infinity);
  const due = join(home, ".local/state/disk-care/due");
  assert.ok(Number(readFileSync(due, "utf8")) > Date.now());
  writeFileSync(due, "5");
  assert.equal(job.due(), 5);
  await assert.rejects(job.run());
  assert.equal(ran, 1);
  assert.ok(job.due() > Date.now() + 0.9 * DAY);
});

test("a history that can't be read isn't begun again", async () => {
  const { home, temp, state } = place();
  mkdirSync(join(state, "disk-care/days.jsonl"), { recursive: true });
  await assert.rejects(count({ home, temp, now: NOW }));
});
