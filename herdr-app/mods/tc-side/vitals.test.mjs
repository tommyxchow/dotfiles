import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { busiest, readMacGpu, readMacNetwork, readNvidia, readUnixPrograms, readWindows, vitals } from "./vitals.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const NOW = 1_800_000_000_000,
  MB = 2 ** 20;

test("what each program did since the last reading, by name, as a share of the whole computer", () => {
  const was = [
      [1, "a", 100, "node"],
      [2, "a", 50, "node"],
      [3, "a", 10, "chrome"],
      [4, "a", 900, "Code"],
    ],
    now = [
      [1, "a", 104, "node"],
      [2, "a", 52, "node"],
      [3, "b", 2, "chrome"], // Its number, used again.
      [4, "a", 900.01, "Code"],
      [9, "b", 1, "python"], // New since.
    ];
  assert.deepEqual(busiest(was, now, 2000, 10), [
    { name: "node", cpu: 30 },
    { name: "chrome", cpu: 10 },
    { name: "python", cpu: 5 },
  ]);
  assert.deepEqual(busiest(was, was, 2000, 10), []);
});

test("Windows: its programs without the idle one and the one that asks, and the network of its own cards", () => {
  assert.deepEqual(
    readWindows(
      "network 1000 200\r\nown 44\r\nat 1800000000000\r\n0 0 999999 System Idle Process\r\n4 0 12.5 System\r\n44 638 0.9 powershell.exe\r\n51 639 3,25 My App.exe\r\n",
    ),
    {
      at: NOW,
      network: { down: 1000, up: 200 },
      programs: [
        [4, "0", 12.5, "System"],
        [51, "639", 3.25, "My App"],
      ],
    },
  );
  assert.equal(readWindows("own 1\r\nat 5\r\n").network, null);
});

test("macOS: an app's helpers count as the app, and tunnels and bridges aren't counted again", () => {
  assert.deepEqual(
    readUnixPrograms(
      "    1   2:03.45 /sbin/launchd\n  612 1-02:00:01.00 /Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Helper (Renderer)\n",
    ),
    [
      [1, "", 123.45, "launchd"],
      [612, "", 93_601, "Google Chrome"],
    ],
  );
  const table = `Name       Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll
lo0        16384 <Link#1>                        9000     0    5000000     9000     0    5000000     0
en0        1500  <Link#11>   a4:83:e7:00:11:22   8000     0    7000000     4000     0     900000     0
en0        1500  192.168.1     192.168.1.20      8000     -    7000000     4000     -     900000     -
en4*       1500  <Link#12>   a4:83:e7:00:11:23      0     0          0        0     0          0     0
utun3      1380  <Link#18>                       7000     0    6900000     3900     0     880000     0
`;
  assert.deepEqual(readMacNetwork(table), { down: 7_000_000, up: 900_000 });
  assert.equal(readMacNetwork(""), null);
});

test("the graphics card, with what it doesn't tell left out", () => {
  assert.deepEqual(readNvidia("9, 6459, 32607, 39, 56.12\n0, 1, 2, 3, 4\n"), {
    used: 9,
    memory: { used: 6459 * MB, total: 32607 * MB },
    heat: 39,
    watts: 56.12,
  });
  assert.deepEqual(readNvidia("9, [N/A], [N/A], 39, [Not Supported]"), {
    used: 9,
    memory: null,
    heat: 39,
    watts: null,
  });
  assert.equal(readNvidia("No devices were found"), null);
  const own =
    '"PerformanceStatistics" = {"In use system memory (driver)"=0,"Device Utilization %"=18,"In use system memory"=2147483648}';
  assert.deepEqual(readMacGpu(own), { used: 18, memory: { used: 2 ** 31, total: null }, heat: null, watts: null });
  const more = readMacGpu(own, '{"temp":{"cpu_temp_avg":43.7,"gpu_temp_avg":36.9},"gpu_power":0.02}\n');
  assert.deepEqual([more.heat, more.watts], [36.9, 0.02]);
  assert.equal(readMacGpu(""), null);
});

test("the first reading can't say how fast, the next one can, and one from before a sleep isn't compared with", async () => {
  const file = join(tempFolder("vitals-"), "state", "vitals.json");
  let time = NOW,
    asked = 0,
    fails = false;
  const at = (seconds) => ({
    at: time,
    network: { down: seconds * 1000, up: 0 },
    programs: [[7, "a", seconds, "secret-name"]],
  });
  const read = (seconds, idle, total) =>
    vitals(file, {
      clock: () => time,
      programs: async () => {
        asked++;
        if (fails) throw new Error("no");
        return at(seconds);
      },
      gpu: async () => null,
      memory: async () => 50,
      disk: () => ({ free: 1, total: 2 }),
      count: () => ({ idle, total }),
      cores: 2,
    });
  const first = await read(10, 0, 0);
  assert.deepEqual([first.cpu, first.programs, first.network, first.count], [null, null, null, 1]);
  assert.equal(first.ram.used * 2, first.ram.total);
  time += 2000;
  const next = await read(11, 25, 100);
  assert.deepEqual(
    [next.cpu, next.network, next.programs],
    [75, { down: 500, up: 0 }, [{ name: "secret-name", cpu: 25 }]],
  );
  time += 500;
  assert.deepEqual(await read(12, 30, 200), next, "another window's a moment ago does");
  assert.equal(asked, 2);
  time += 3_600_000;
  assert.equal((await read(99, 40, 300)).network, null);
  assert.ok(!JSON.stringify(JSON.parse(readFileSync(file, "utf8")).programs).includes("secret"), "names aren't kept");
  time += 2000;
  fails = true;
  const without = await read(0, 50, 400);
  assert.deepEqual([without.count, without.programs, without.disk], [null, null, { free: 1, total: 2 }]);
});

test("the reading after one that couldn't say how fast is a new one, however soon it's asked for", async () => {
  const file = join(tempFolder("vitals-soon-"), "vitals.json");
  let time = NOW,
    asked = 0;
  const read = (more = {}) =>
    vitals(file, {
      clock: () => time,
      programs: async () => ({
        at: time,
        network: { down: asked * 700, up: 0 },
        programs: [[7, "a", asked++, "node"]],
      }),
      gpu: async () => null,
      memory: async () => 50,
      disk: () => ({ free: 1, total: 2 }),
      count: () => ({ idle: asked * 25, total: asked * 100 }),
      cores: 2,
      ...more,
    });
  assert.equal((await read()).programs, null);
  time += 200; // As quick as a Mac is, where two so close say nothing, so it waits for the rest of half a second.
  const next = await read({ sleep: async (ms) => (time += ms + 200) });
  assert.deepEqual([asked, next.network, next.programs.length], [2, { down: 1000, up: 0 }, 1]);
  time += 100;
  const quick = await read({ quick: true });
  assert.deepEqual([asked, quick.programs, quick.count, quick.disk], [2, null, null, { free: 1, total: 2 }]);
  assert.deepEqual(await read(), next, "a quick one isn't kept, since it has nothing to compare with");
});

test("on this computer it finds the programs, the memory and the disk", async () => {
  const file = join(tempFolder("vitals-real-"), "vitals.json");
  // PowerShell's first start on a busy CI machine can take longer than a reading may, and then the card reads again too.
  for (let left = 3; left-- && (await vitals(file)).count === null;);
  const it = await vitals(file); // Which waits by itself until the two are far enough apart to be compared.
  assert.ok(it.cpu >= 0 && it.cpu <= 100, `CPU ${it.cpu}`);
  if (["win32", "darwin"].includes(process.platform))
    assert.ok(it.network && it.programs, "how fast, from the second on");
  assert.ok(it.count > 5, `${it.count} programs`);
  assert.ok(it.ram.used > 0 && it.ram.used < it.ram.total);
  assert.ok(it.disk.free > 0 && it.disk.free < it.disk.total);
});
