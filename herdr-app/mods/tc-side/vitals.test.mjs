import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { totalmem } from "node:os";
import { join } from "node:path";
import {
  ENDED,
  busiest,
  ofSessions,
  programsNow,
  readMacGpu,
  readMacNetwork,
  readNvidia,
  readUnixPrograms,
  readWindows,
  vitals,
} from "./vitals.mjs";
import { plainName } from "./program-names.mjs";
import { readMacCores, readWindowsParts, shortCpu, shortDisk, shortGpu } from "./parts.mjs";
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
  const cpu = (it) => it.programs.map(({ name, file, cpu }) => [name, file, cpu]);
  assert.deepEqual(cpu(busiest(was, now, 2000, 10)), [
    ["Node scripts", "node", 30],
    ["chrome", "chrome", 10],
    ["Python scripts", "python", 5],
  ]);
  assert.deepEqual(cpu(busiest(was, was, 2000, 10)), []);
  assert.deepEqual(
    cpu(busiest(was, now, 2000, 10, { busy: 70 }))[1],
    [ENDED, undefined, 25],
    "what ended in between is known only by the work it left",
  );
  assert.equal(busiest(was, now, 2000, 10, { busy: 47 }).programs.length, 3, "and a little is only rounding");
});

test("your sessions are one, with all they started, and count nowhere else", () => {
  const at = (seconds) => [
    [10, "1", 0, "herdr-core", 9, 5 * MB, "C:\\h\\herdr-core.exe"],
    [11, "2", seconds, "claude", 10, 50 * MB, "C:\\c\\claude.exe"],
    [12, "3", 2 * seconds, "git", 11, 5 * MB, "C:\\g\\git.exe"],
    [13, "4", seconds, "node", 999, 5 * MB, "C:\\n\\node.exe"], // The shell that started it is gone.
    [14, "0", seconds, "Code", 12, 70 * MB, "C:\\v\\Code.exe"], // Older than what now has its starter's number.
    [15, "5", seconds, "node", 14, 5 * MB, "C:\\n\\node.exe"],
    [16, "5", seconds, "chrome", 998, 90 * MB, "C:\\b\\chrome.exe"],
  ];
  assert.deepEqual([...ofSessions(at(1))].sort(), [10, 11, 12, 13]);
  const it = busiest(at(0), at(1), 1000, 10, { about: { "C:\\v\\Code.exe": "Visual Studio Code" } });
  assert.deepEqual(it.own, {
    cpu: 40,
    of: [
      { name: "git", cpu: 20 },
      { name: "claude", cpu: 10 },
      { name: "node", cpu: 10 },
    ],
  });
  assert.deepEqual(
    it.programs.map(({ name }) => name),
    ["Visual Studio Code", "Node scripts", "chrome"],
  );
  assert.deepEqual(
    it.most.map(({ name, bytes }) => [name, bytes / MB]),
    [
      ["chrome", 90],
      ["Visual Studio Code", 70],
      ["Node scripts", 5],
    ],
  );
  assert.equal(ofSessions([[13, "4", 1, "node", 999, 0, ""]]).size, 0, "with no Herdr there are none");
  const mac = [
    [1, "", 0, "launchd", 0, 0, "/sbin/launchd"],
    [7, "", 0, "hc", 1, 0, "/opt/hc"],
    [8, "", 0, "bash", 1, 0, "/bin/bash"],
    [9, "", 0, "Finder", 1, 0, "/System/Library/CoreServices/Finder.app/Contents/MacOS/Finder"],
  ];
  assert.deepEqual([...ofSessions(mac)], [7, 8]);
});

test("a program goes by a plain name, else by what it says it is, else by its file", () => {
  assert.equal(plainName("MsMpEng"), "Windows antivirus");
  assert.equal(plainName("mds_stores"), "Spotlight search");
  assert.equal(plainName("OpenThing", "Console Host(TM) for Things (Open Source)"), "Console Host for Things");
  assert.equal(plainName("LockApp", "LockApp.exe"), "LockApp");
  assert.equal(plainName("blender"), "blender");
});

test("each part has the short name people call it by", () => {
  for (const [said, short] of [
    ["AMD Ryzen 7 7800X3D 8-Core Processor           ", "Ryzen 7 7800X3D"],
    ["AMD Ryzen 7 7840HS w/ Radeon 780M Graphics", "Ryzen 7 7840HS"],
    ["AMD Ryzen Threadripper PRO 7995WX 96-Cores", "Ryzen Threadripper PRO 7995WX"],
    ["13th Gen Intel(R) Core(TM) i7-13700K CPU @ 3.40GHz", "Core i7-13700K"],
    ["Intel(R) Core(TM) Ultra 9 285K", "Core Ultra 9 285K"],
    ["Apple M4 Max", "M4 Max"],
    ["Snapdragon(R) X Elite - X1E80100 - Qualcomm(R) Oryon(TM) CPU", "Snapdragon X Elite"],
    [undefined, null],
  ])
    assert.equal(shortCpu(said), short);
  assert.equal(shortGpu("NVIDIA GeForce RTX 5090"), "RTX 5090");
  assert.equal(shortGpu("NVIDIA GeForce RTX 4070 Laptop GPU"), "RTX 4070 Laptop");
  assert.equal(shortDisk("Samsung SSD 990 PRO 2TB"), "990 PRO 2TB");
  assert.equal(shortDisk("NVMe SSD Drive"), null);
  assert.deepEqual(readWindowsParts("ram 17179869184\r\nram 17179869184\r\ndisk Samsung SSD 990 PRO 2TB\r\n"), {
    ram: "32 GB",
    disk: "990 PRO 2TB",
  });
  assert.deepEqual(readWindowsParts(""), { ram: null, disk: null });
  assert.equal(readMacCores('"gpu-core-count" = 40'), "40 cores");
  assert.equal(readMacCores(""), null);
});

test("Windows: its programs without the idle one and the one that asks, and the network of its own cards", () => {
  assert.deepEqual(
    readWindows(
      "network 1000 200\r\nown 44\r\nat 1800000000000\r\nabout C:\\a\\My App.exe|My App\r\n0 0 999999 0 0 System Idle Process|\r\n4 0 12.5 0 100 System|\r\n44 638 0.9 4 100 powershell.exe|C:\\p.exe\r\n51 639 3,25 4 2048 My App.exe|C:\\a\\My App.exe\r\n",
    ),
    {
      at: NOW,
      network: { down: 1000, up: 200 },
      programs: [
        [4, "0", 12.5, "System", 0, 100, ""],
        [51, "639", 3.25, "My App", 4, 2048, "C:\\a\\My App.exe"],
      ],
      about: { "C:\\a\\My App.exe": "My App" },
    },
  );
  assert.equal(readWindows("own 1\r\nat 5\r\n").network, null);
});

test("macOS: an app's helpers count as the app, and tunnels and bridges aren't counted again", () => {
  assert.deepEqual(
    readUnixPrograms(
      "    1 0 20   2:03.45 /sbin/launchd\n  612 1 1024 1-02:00:01.00 /Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Helper (Renderer)\n",
    ),
    [
      [1, "", 123.45, "launchd", 0, 20_480, "/sbin/launchd"],
      [
        612,
        "",
        93_601,
        "Google Chrome",
        1,
        2 ** 20,
        "/Applications/Google Chrome.app/Contents/Frameworks/Google Chrome Helper (Renderer)",
      ],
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
  assert.deepEqual([first.cpu, first.programs, first.network, first.most.length], [null, null, null, 1]);
  assert.equal(first.ram.used * 2, first.ram.total);
  time += 2000;
  const next = await read(11, 25, 100);
  assert.deepEqual(
    [next.cpu, next.network, next.programs],
    [
      75,
      { down: 500, up: 0 },
      [
        { name: ENDED, cpu: 50 },
        { name: "secret-name", file: "secret-name", cpu: 25 },
      ],
    ],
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
  assert.deepEqual([without.most, without.programs, without.disk], [null, null, { free: 1, total: 2 }]);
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
  assert.deepEqual([asked, next.network, next.programs.length], [2, { down: 1000, up: 0 }, 2]);
  time += 100;
  const quick = await read({ quick: true });
  assert.deepEqual([asked, quick.programs, quick.most, quick.disk], [2, null, null, { free: 1, total: 2 }]);
  assert.deepEqual(await read(), next, "a quick one isn't kept, since it has nothing to compare with");
});

test("on this computer it finds the programs, the memory and the disk", async () => {
  const file = join(tempFolder("vitals-real-"), "vitals.json");
  // PowerShell's first start on a busy CI machine can take longer than a reading may, and then the card reads again too.
  for (let left = 3; left-- && (await vitals(file)).most === null;);
  const it = await vitals(file); // Which waits by itself until the two are far enough apart to be compared.
  assert.ok(it.cpu >= 0 && it.cpu <= 100, `CPU ${it.cpu}`);
  if (["win32", "darwin"].includes(process.platform))
    assert.ok(it.network && it.programs, "how fast, from the second on");
  assert.ok(it.most[0].bytes > MB && it.most[0].name, "what holds the most memory");
  assert.ok(it.ram.used > 0 && it.ram.used < it.ram.total);
  assert.ok(it.disk.free > 0 && it.disk.free < it.disk.total);
});

test("what a program says it is gets asked once, in the reading after it was among the busiest", async () => {
  const file = join(tempFolder("vitals-about-"), "vitals.json"),
    path = "C:\\x\\odd.exe",
    asked = [];
  let time = NOW;
  const read = () =>
    vitals(file, {
      clock: () => time,
      programs: async (about) => {
        asked.push(about);
        const n = asked.length;
        return {
          at: time,
          network: null,
          about: Object.fromEntries(about.map((one) => [one, "Odd Thing"])),
          programs: [
            [7, "a", n, "odd", 1, 5, path],
            [8, "a", n, "MsMpEng", 1, 9, "C:\\d\\MsMpEng.exe"],
          ],
        };
      },
      gpu: async () => null,
      memory: async () => 50,
      disk: () => null,
      count: () => ({ idle: 0, total: asked.length * 100 }),
      cores: 2,
      windows: true,
    });
  await read();
  time += 2000;
  const second = await read();
  time += 2000;
  await read();
  assert.deepEqual(asked, [[], [path], []], "and never of one that has a plain name");
  assert.ok(second.programs.some(({ name, file }) => name === "Odd Thing" && file === "odd"));
  assert.ok(!JSON.stringify(second).includes("C:"), "the card isn't told where it is");
});

test("on this computer it finds the parts that can be found, each in a few words", () => {
  const it = JSON.parse(execFileSync(process.execPath, [join(import.meta.dirname, "parts.mjs")], { encoding: "utf8" }));
  assert.ok(it.cpu && it.cpu.length < 40, it.cpu);
  for (const name of Object.values(it)) assert.ok(name && !/unknown|\((R|TM)\)/i.test(name), name);
  if (process.platform === "darwin") assert.equal(it.ram, `${Math.round(totalmem() / 2 ** 30)} GB`);
});

test("a reading that failed doesn't ask the same again, and none asks after a break", async () => {
  const file = join(tempFolder("vitals-asks-"), "vitals.json"),
    asked = [];
  let time = NOW,
    fails = false;
  const read = () =>
      vitals(file, {
        clock: () => time,
        programs: async (about) => {
          asked.push(about);
          if (fails) throw new Error("it took too long");
          return { at: time, network: null, programs: [[7, "a", asked.length, "odd", 1, 5, "Z:\\gone\\odd.exe"]] };
        },
        gpu: async () => null,
        memory: async () => 50,
        disk: () => null,
        count: () => ({ idle: 0, total: asked.length * 100 }),
        cores: 2,
        windows: true,
      }),
    asks = () => JSON.parse(readFileSync(file, "utf8")).asks;
  await read();
  assert.deepEqual(asks(), ["Z:\\gone\\odd.exe"]);
  fails = true;
  time += 2000;
  assert.equal((await read()).programs, null);
  fails = false;
  time += 2000;
  assert.ok((await read()).programs.length, "and the next one is whole again");
  assert.deepEqual(asked.splice(0), [[], ["Z:\\gone\\odd.exe"], []]);

  const it = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...it, about: {}, asks: ["Z:\\gone\\odd.exe"] }));
  time += 86_400_000;
  await read();
  assert.deepEqual(asked, [[]]);
});

test(
  "on Windows a path and a description keep the letters a console doesn't have",
  { skip: process.platform !== "win32" && "only Windows asks a console" },
  async () => {
    const system = join(process.env.SystemRoot, "System32"),
      folder = join(tempFolder("vitals-letters-"), "José 日"),
      path = join(folder, "odd.exe");
    mkdirSync(folder);
    copyFileSync(join(system, "PING.EXE"), path);
    const it = spawn(path, ["-n", "30", "127.0.0.1"], { stdio: "ignore", windowsHide: true });
    try {
      await once(it, "spawn");
      const msi = join(system, "msiexec.exe"),
        { about, programs } = await programsNow([path, msi]);
      assert.equal(programs.find(([pid]) => pid === it.pid)?.[6], path);
      assert.ok(about[path], JSON.stringify(about));
      assert.match(about[msi], /^Windows®/);
    } finally {
      it.kill();
      await once(it, "exit");
    }
  },
);
