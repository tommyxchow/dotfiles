import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { until } from "./test/patience.mjs";
import { nodeAs } from "./test/node-as.mjs";
import { tempFolder } from "./test/temp-folder.mjs";
import { SHELL_SAYS, coreOf, envOf, setOf, startedWith, written } from "./stand-ins.mjs";

const program = fileURLToPath(new URL("stand-ins.mjs", import.meta.url));

test("a week's sessions hold each kind that comes about, and the small set one with no HQ", () => {
  const week = setOf("after"),
    states = new Set(week.map(({ says }) => says.join()));
  for (const kind of ["idle", "working", "working,done", "working,idle", "working,blocked", "working,error"])
    assert.ok(states.has(kind), kind);
  assert.ok(week.some((one) => !one.name) && week.some((one) => one.under === "hq") && week.some((one) => one.app));
  assert.ok(
    week.some((one) => !one.labels?.["tc.step"] && one.where === "footer-year"),
    "a small fix with no steps",
  );
  assert.deepEqual([setOf("few").length, setOf("few").some(({ name }) => name === "hq")], [1, false]);
  const named = setOf("heavy").flatMap(({ name }) => name ?? []);
  assert.equal(new Set(named).size, named.length);
  assert.ok(
    named.every((name) => name.length <= 32),
    "as long as Herdr takes",
  );
});

test("one says its states one after another, and its last word only with the last", () => {
  const [screen, first, last] = written({ name: "x", says: ["working", "done"], line: "Live", runs: "Wait" });
  assert.match(screen, /● Live/);
  assert.match(screen, /id=b1:state=working/);
  assert.deepEqual(
    [first, last],
    [
      "\x1b]7501;state=working:app=claude-code\x1b\\",
      `\x1b]7501;state=done:app=claude-code:msg=${Buffer.from("Live").toString("base64")}\x1b\\`,
    ],
  );
});

test("they never start among your own sessions", () => {
  const dir = tempFolder("stand-ins-");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "core"), "default\n");
  assert.throws(() => coreOf(dir), /no core of its own/);
});

if (process.platform === "win32")
  test("asking the private core from the detached keeper leaves no console behind", () => {
    const dir = tempFolder("keeper-");
    nodeAs(join(dir, "hc"));
    writeFileSync(join(dir, "core"), "try-1-2\n");
    // Only count the console of this call. Other tests can be opening their own at the same time.
    const run = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { coreOf } from ${JSON.stringify(new URL("stand-ins.mjs", import.meta.url).href)};
         console.log(await coreOf(process.cwd(), { PATH: process.cwd() })("-p", "process.pid"));`,
      ],
      { cwd: dir, detached: true, windowsHide: true, encoding: "utf8" },
    );
    assert.equal(run.status, 0, run.stderr);
    const client = Number(run.stdout);
    assert.ok(client > 0);
    const left = execFileSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-Command",
        `@(Get-CimInstance Win32_Process -Filter "Name='conhost.exe' AND ParentProcessId=${client}" -ErrorAction Stop).Count`,
      ],
      { windowsHide: true, encoding: "utf8" },
    );
    assert.equal(Number(left), 0, `consoles left by ${client}: ${left.trim()}`);
  });

test("its core is asked with the window's own surroundings, so a setup of yours can't name another", () => {
  const dir = tempFolder("stand-ins-env-");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "core"), "try-1-2\n");
  const env = envOf(dir, { HOME: "/made", XDG_CONFIG_HOME: "/made/.config", HC_SOCKET: "/home/me/core.sock" });
  assert.deepEqual(env, { HOME: "/made", XDG_CONFIG_HOME: "/made/.config", HC_SESSION: "try-1-2" });
});

test("one somebody starts says at once that it's made up, whatever it was started with", () => {
  const { app, says, line } = startedWith("claude", ["--model", "opus", "Fix the nav"]);
  assert.deepEqual([app, says.at(-1), line], ["claude-code", "done", "Made up, so nothing was done: Fix the nav"]);
  assert.deepEqual(startedWith("opencode", ["mini"]).says, ["idle"]);
});
// A core on Windows hands a program the person's own home, whatever the window was started with, so it's told where its window is.
test("one in the made-up window answers what's typed, goes where the strip puts it, and closes", async () => {
  const kind = { name: "a", says: ["idle"], line: "" };
  for (const how of [
    ["new", "claude"],
    ["be", Buffer.from(JSON.stringify(kind)).toString("base64")],
  ])
    await isUsed(how);
});
async function isUsed(how) {
  const home = tempFolder("stand-ins-home-"),
    file = join(home, "mock/sessions/t1.json");
  mkdirSync(join(home, "mock/sessions"), { recursive: true });
  writeFileSync(join(home, "mock/state.json"), "{}");
  const one = spawn(process.execPath, [program, `--desk=${home}/mock`, ...how], {
    env: { ...process.env, HC_TERMINAL_ID: "t1" },
  });
  try {
    let said = "";
    one.stdout.setEncoding("utf8").on("data", (words) => (said += words));
    const says = (words) => until(() => said.includes(words), words);
    await says("state=idle");
    await says("\x1b[?1000h"); // Or a middle click on Windows would paste the real clipboard.
    one.stdin.write("hello\r");
    await says("> hello");
    await says("state=working");
    writeFileSync(file, JSON.stringify({ n: 1, state: "asks" }));
    await says("Push it to main?");
    await says("state=blocked");
    assert.ok(!said.includes("nothing was done"), "the turn before says nothing over it");
    writeFileSync(file, JSON.stringify({ n: 2, state: "closed" }));
    await until(() => one.exitCode !== null, "it closes");
  } finally {
    one.kill();
  }
}
test("a plain terminal there runs nothing, but for a made-up agent", async () => {
  const home = tempFolder("stand-ins-shell-"),
    made = join(home, "it-ran"),
    one = spawn(process.execPath, [program, "shell"], {
      env: { ...process.env, HOME: home, USERPROFILE: home },
    });
  try {
    let said = "";
    one.stdout.setEncoding("utf8").on("data", (words) => (said += words));
    const says = (words) => until(() => said.includes(words), words);
    await says(SHELL_SAYS);
    one.stdin.write(`mkdir ${made}\r`);
    await says("mkdir: made up, so nothing was run");
    assert.ok(!existsSync(made));
    one.stdin.write("claude --model opus fix the nav\r");
    await says("Made up, so nothing was done: opus fix the nav");
  } finally {
    one.kill();
  }
});
