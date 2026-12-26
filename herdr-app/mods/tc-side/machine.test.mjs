import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { KEEP_DAYS, dayOf } from "../../shared/activity.js";
import { KINDS, noteFile, notesIn } from "../../shared/day-notes.js";
import { busyFrom, counted, note, now, readMacSwap, readUnixList, readWindowsList, since, sums } from "./machine.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const NOW = 1_800_000_000_000;

test("busy is the share of the time the cores weren't idle, and nothing once the counts can't be compared", () => {
  assert.equal(busyFrom({ idle: 100, total: 200 }, { idle: 125, total: 300 }), 75);
  assert.equal(busyFrom({ idle: 100, total: 200 }, { idle: 100, total: 300 }), 100);
  assert.equal(busyFrom({ idle: 900, total: 2000 }, { idle: 10, total: 30 }), null, "restarted since");
  assert.equal(busyFrom({ idle: 1, total: 2 }, { idle: 1, total: 2 }), null);
  const cores = (idle, user) => ({ times: { user, nice: 0, sys: 0, irq: 0, idle } });
  assert.deepEqual(counted([cores(5, 1), cores(3, 1)]), { idle: 8, total: 10 });
});

test("it counts from the oldest reading of the last 25 seconds, and never from one of before a sleep", () => {
  const at = (...ago) => ago.map((s) => ({ at: NOW - s * 1000 }));
  assert.equal(since(at(31, 21, 11), NOW).at, NOW - 21_000);
  assert.equal(since(at(40), NOW).at, NOW - 40_000);
  assert.equal(since(at(3600), NOW), null);
  assert.equal(since(at(1), NOW), null);
});

test("windows share one reading: the first takes it, and the next ones only read what it kept", async () => {
  const file = join(tempFolder("machine-"), "state", "machine.json");
  let time = NOW,
    idle = 0,
    total = 0,
    counts = 0,
    waits = 0;
  const pass = (ms, busy) => {
    time += ms;
    total += ms;
    idle += ms * (1 - busy);
  };
  const tools = {
    clock: () => time,
    count: () => {
      counts++;
      return { idle, total };
    },
    wait: async (ms) => {
      waits++;
      pass(ms, 0.4);
    },
    memory: async () => 71,
  };
  const read = async () => {
    const { at, busy, memory } = await now(9000, file, tools);
    return { at, busy, memory };
  };

  assert.deepEqual(
    await read(),
    { at: NOW + 1000, busy: 40, memory: 71 },
    "with nothing kept it waits a second between two of its own",
  );
  assert.deepEqual([counts, waits], [2, 1]);
  pass(5000, 0.9);
  await read();
  assert.equal(counts, 2, "another window, right after");
  pass(5000, 0.9);
  assert.equal((await read()).busy, 90);
  assert.deepEqual([counts, waits], [3, 1], "nothing waits any more");
  pass(10_000, 0.1);
  assert.equal((await read()).busy, 50, "over the last 20 seconds, so one short command never shows as full");
  pass(3_600_000, 0);
  assert.equal((await read()).busy, 40);
  assert.equal(waits, 2, "after a sleep it starts over");
  time -= 86_400_000;
  assert.equal((await read()).busy, 40, "and after the clock was set back");
  assert.equal(waits, 3);

  writeFileSync(file, '{"at":');
  pass(1000, 0.2);
  assert.equal((await read()).memory, 71, "a file cut in half is no reading");
  assert.doesNotThrow(() => JSON.parse(readFileSync(file, "utf8")));
});

test("a session holds what it and all it started do, and not what another program with a used number did", () => {
  const programs = [
    [10, 1, 100, 5],
    [11, 10, 20, 6],
    [12, 11, 3, 7],
    [13, 10, 1000, 2],
    [20, 1, 7, 5],
    [30, 30, 4, 1],
  ];
  assert.deepEqual(
    sums(programs, [10, 20, 30, 99]),
    { 10: 123, 20: 7, 30: 4 },
    "13 is older than the 10 there is now, and 99 has ended",
  );
});

test("what each system prints is read, and what isn't there is null", () => {
  assert.deepEqual(
    readWindowsList("swap 823 21962\r\n4 0 1024 0\r\n88 4 2048 639000000000000000\r\nGet-CimInstance : no\r\n"),
    {
      swap: { used: 823 * 2 ** 20, total: 21962 * 2 ** 20 },
      programs: [
        [4, 0, 1024, 0],
        [88, 4, 2048, 639000000000000000],
      ],
    },
  );
  assert.equal(readWindowsList("swap  \n").swap, null, "with no page file");
  assert.deepEqual(readMacSwap("total = 2048.00M  used = 1.50G  free = 512.00M  (encrypted)"), {
    used: 1.5 * 2 ** 30,
    total: 2 ** 31,
  });
  assert.equal(readMacSwap("total = 0.00M  used = 0.00M  free = 0.00M"), null);
  assert.deepEqual(readUnixList("    1     0  1200\n  412   1 88\n\n"), [
    [1, 0, 1200 * 1024, 0],
    [412, 1, 88 * 1024, 0],
  ]);
});

test("a file it can't write, as while another window has it open, costs it nothing and leaves nothing behind", async () => {
  const file = join(tempFolder("machine-"), "machine.json");
  mkdirSync(join(file, "taken"), { recursive: true });
  let time = NOW;
  const it = await now(9000, file, {
    clock: () => time,
    count: () => ({ idle: (time - NOW) / 2, total: time - NOW }),
    wait: async (ms) => {
      time += ms;
    },
    memory: async () => 71,
  });
  assert.deepEqual([it.busy, it.memory], [50, 71]);
  assert.deepEqual(readdirSync(join(file, "..")), ["machine.json"]);
});

test("one reading a minute is noted for Analytics, in the file and the days its page reads", async () => {
  const home = tempFolder("machine-"),
    file = join(home, ".local", "state", "herdr-machine.json"),
    read = (at) => notesIn(readFileSync(noteFile(home, "machine", at), "utf8"));
  let time = NOW;
  const look = () =>
    now(9000, file, {
      clock: () => time,
      count: () => ({ idle: (time - NOW) / 2, total: time - NOW }),
      wait: async (ms) => {
        time += ms;
      },
      memory: async () => 71,
    });
  for (let i = 0; i < 13; i++) {
    await look();
    time += 10_000;
  }
  assert.deepEqual(
    read(NOW).map(({ at, ...more }) => [Math.round((at - NOW) / 60_000), more]),
    [0, 1, 2].map((minute) => [minute, { busy: 50, memory: 71 }]),
  );
});

test("as a day begins, the notes that are older than what's kept go, of every kind", () => {
  const home = tempFolder("machine-"),
    folder = join(home, ".local", "state", "analytics"),
    ago = (days) => new Date(NOW).setDate(new Date(NOW).getDate() - days);
  for (const kind of KINDS)
    for (const days of [KEEP_DAYS, KEEP_DAYS - 1, 1]) {
      mkdirSync(join(folder, kind), { recursive: true });
      writeFileSync(noteFile(home, kind, ago(days)), "{}\n");
    }
  writeFileSync(join(folder, "limits", "other.txt"), "");
  note(folder, { at: NOW, busy: 1, memory: 2 });
  const left = [KEEP_DAYS - 1, 1].map((days) => `${dayOf(ago(days))}.jsonl`);
  assert.deepEqual(readdirSync(join(folder, "stood")).sort(), left);
  assert.deepEqual(readdirSync(join(folder, "machine")).sort(), [...left, `${dayOf(NOW)}.jsonl`]);
  assert.deepEqual(readdirSync(join(folder, "limits")).sort(), [...left, "other.txt"]);
});
