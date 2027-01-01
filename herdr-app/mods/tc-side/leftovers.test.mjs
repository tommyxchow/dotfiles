import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inspect } from "node:util";
import { locked, releaseLock, takeLock } from "./owner-lock.mjs";
import {
  claudesNow,
  end,
  endedToday,
  isMarked,
  isListening,
  isServing,
  leftovers,
  manyConsoles,
  named,
  programsNow,
  readFolders,
  readLsof,
  readMac,
  readNetstat,
  readWindows,
  run,
  starterOf,
  sweep,
} from "./leftovers.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { PATIENCE } from "../../test/patience.mjs";

const NOW = 1_800_000_000_000,
  MIN = 60_000,
  HOUR = 60 * MIN;
const LIVE = [["t9", "C:\\Users\\sam\\code\\other"]];
// The marks of a Claude session that had number 500 and terminal t1.
const MARKS = { CLAUDECODE: "1", CLAUDE_PID: "500", CLAUDE_CODE_SESSION_ID: "s1", HC_TERMINAL_ID: "t1" };
const program = (pid, more = {}) => ({
  pid,
  from: 400, // One that has ended.
  at: NOW - 3 * HOUR,
  bytes: 1000,
  name: "node",
  folder: "C:\\Users\\sam\\code\\my-app",
  command: '"C:\\Program Files\\nodejs\\node.exe" server.mjs --token hunter2',
  marks: MARKS,
  ...more,
});
const find = (programs, { live = LIVE, ...more } = {}) =>
  leftovers(programs, live, {
    now: NOW,
    home: "C:/Users/sam",
    appHome: "C:/Users/sam/.config/herdr-app",
    config: "C:/Users/sam/.claude",
    claudes: [],
    isTest: () => true,
    real: (path) => path,
    ...more,
  });
const pids = (...args) => find(...args).map(({ pid }) => pid);

test("a server whose session has ended is one, with what it started, and says no more of its command than its script", () => {
  assert.deepEqual(find([program(10), program(11, { from: 10, name: "esbuild", at: NOW - 2 * HOUR })]), [
    {
      pid: 10,
      at: NOW - 3 * HOUR,
      what: "server.mjs",
      folder: "my-app",
      bytes: 2000,
      near: false,
      rests: false,
      serves: true,
      work: 0,
      by: "s1",
      all: [
        { pid: 10, at: NOW - 3 * HOUR, from: 400 },
        { pid: 11, at: NOW - 2 * HOUR, from: 10 },
      ],
    },
  ]);
  for (const name of ["bun", "deno", "python", "python3.12", "jq", "bash"])
    assert.deepEqual(pids([program(10, { name })]), [10], name);
});

test("one of a session that's still up is never one", () => {
  const claude = {
    pid: 500,
    from: 1,
    at: NOW - 5 * HOUR,
    bytes: 1,
    name: "claude",
    folder: "",
    command: "claude",
    marks: {},
  };
  assert.deepEqual(pids([program(10), claude]), []);
  assert.deepEqual(pids([program(10)], { live: [["t1", "C:/elsewhere"]] }), [], "its terminal is up");
  // The same session picked up again under another number, and in another terminal.
  const again = { ...claude, pid: 700, at: NOW - HOUR };
  assert.deepEqual(pids([program(10), again], { claudes: [{ pid: 700, sessionId: "s1" }] }), []);
  assert.deepEqual(pids([program(10), again], { claudes: [{ pid: 700, sessionId: "s2" }] }), [10]);
  assert.deepEqual(pids([program(10)], { claudes: [{ pid: 700, sessionId: "s1" }] }), [10], "that one has ended too");
});

test("a number that's used again proves nothing: the new program isn't the session, nor what started this", () => {
  const reused = { pid: 500, from: 1, at: NOW - HOUR, bytes: 1, name: "notepad", folder: "", command: "", marks: {} };
  assert.deepEqual(pids([program(10), reused]), [10], "its session's number is another program's now");
  assert.deepEqual(pids([program(10), { ...reused, pid: 400 }]), [10], "and so is that of what started it");
  assert.deepEqual(
    pids([program(10), { ...reused, pid: 400, at: NOW - 4 * HOUR }]),
    [],
    "this one did start it, and is still up",
  );
});

test("what can't be told is left out", () => {
  for (const [why, more] of [
    ["its marks can't be read", { marks: null }],
    ["it has none, so it's the person's own", { marks: {} }],
    ["an agent made it, and nothing says which", { marks: { CLAUDECODE: "1" } }],
    ["it only has a terminal, so a person can have typed it", { marks: { HC_TERMINAL_ID: "t1" } }],
    ["it only just started", { at: NOW - 9 * MIN }],
    ["another kind of program", { name: "Code" }],
    ["Herdr's own", { name: "hc" }],
    ["one of our mods started it", { command: "node C:/Users/sam/.config/herdr-app/mods/tc-side/let-finish.mjs" }],
    ["joined to the person's Chrome", { command: "node chrome-devtools-mcp/build/index.js --auto-connect" }],
    ["an agent itself", { command: "node C:/x/node_modules/@anthropic-ai/claude-code/cli.js" }],
    ["its folder isn't known, so it may be in use", { folder: "" }],
    ["a terminal that's up works in its folder", { folder: "C:/Users/sam/code/other" }],
    ["and one below it", { folder: "c:/users/sam/code/other/web" }],
    ["it's in a test window, which goes as a whole", { marks: { ...MARKS, HC_SESSION: "try-1" } }],
  ])
    assert.deepEqual(pids([program(10, more)]), [], why);
  assert.deepEqual(pids([program(10)], { live: [] }), [], "no terminal is up, or the list couldn't be had");
  assert.deepEqual(
    pids([program(10)], { live: [["t9", "C:/Users/sam"]] }),
    [10],
    "a terminal at home isn't in every folder",
  );
  assert.deepEqual(pids([program(10, { name: "jq", folder: "C:/Users/sam/code/other" })]), [10], "a jq serves nobody");
});

test("it's left alone when anything it started is somebody's", () => {
  const child = (more) => [program(10, { name: "bash" }), program(11, { from: 10, at: NOW - HOUR, ...more })];
  assert.equal(pids(child({})).length, 1);
  assert.equal(pids(child({ name: "conhost", marks: null })).length, 1, "only the console Windows gives each");
  for (const more of [
    { marks: null },
    { marks: { ...MARKS, HC_TERMINAL_ID: "t9" } },
    { name: "Code" },
    { name: "chrome", command: "chrome.exe https://example.com" },
  ])
    assert.deepEqual(pids(child(more)), []);
  const browser = child({ name: "chrome", command: "chrome.exe --headless --user-data-dir=x" });
  assert.equal(pids(browser).length, 1);
  const part = (from) => program(12, { from, at: NOW - MIN, name: "chrome", command: "chrome.exe --type=gpu" });
  assert.equal(pids([...browser, part(11)]).length, 1, "a part of that one");
  assert.deepEqual(pids([...browser, part(10)]), [], "one with a window, beside it");
});

test("OpenCode says only which terminal it was in, and nothing at all while any OpenCode is up", () => {
  const one = program(10, { marks: { OPENCODE: "1", HC_TERMINAL_ID: "t1" } }),
    up = (more) => ({ ...program(30), at: NOW - 5 * HOUR, marks: {}, ...more });
  assert.deepEqual(pids([one]), [10]);
  assert.deepEqual(pids([one], { live: [["t1", ""]] }), []);
  // Its sessions share a service, which keeps the first one's terminal.
  assert.deepEqual(pids([one, up({ name: "opencode", command: "opencode serve" })]), []);
  assert.deepEqual(pids([one, up({ command: "node C:/x/node_modules/opencode-ai/bin/opencode" })]), []);
  assert.deepEqual(
    pids([program(10, { marks: { ...MARKS, OPENCODE: "1" } }), up({ name: "opencode" })]),
    [],
    "with Claude's marks too",
  );
});

test("asked from a test window it lists nothing, since the person's own terminals aren't known there", () => {
  assert.deepEqual(pids([program(10)], { own: "try-10-1" }), []);
  assert.deepEqual(pids([program(10)], { own: "other" }), [], "nor in another Herdr than the one it was started in");
});

test("both accounts can leave programs behind and a live session on either protects them", () => {
  const home = tempFolder("accounts-"),
    config = join(home, ".claude"),
    second = join(home, ".claude2"),
    one = program(10, { marks: { ...MARKS, CLAUDE_CONFIG_DIR: second } }),
    up = program(700, { name: "claude", marks: {} });
  for (const dir of [config, second]) mkdirSync(join(dir, "sessions"), { recursive: true });
  const check = (config) => pids([one, up], { home, config, claudes: undefined });
  assert.deepEqual(check(config), [10]);
  for (const dir of [second, config]) {
    writeFileSync(join(dir, "sessions/700.json"), '{"sessionId":"s1"}');
    assert.deepEqual(check(dir === second ? config : second), []);
    writeFileSync(join(dir, "sessions/700.json"), '{"sessionId":"other"}');
  }
  assert.deepEqual(check(second), [10]);
  assert.deepEqual(check(join(home, "other")), []);
});

test("while a session can't be read there's no telling what is its own", () => {
  const up = { pid: 700, from: 1, at: NOW - HOUR, bytes: 1, name: "claude", folder: "", command: "claude", marks: {} };
  assert.deepEqual(pids([program(10), up], { claudes: null }), []);
  assert.deepEqual(pids([program(10), up], { claudes: [{ pid: 700 }] }), []);
  assert.deepEqual(pids([program(10)], { claudes: [{ pid: 700 }] }), [10], "that one isn't up");
  const elsewhere = program(10, { marks: { ...MARKS, CLAUDE_CONFIG_DIR: "C:/Users/sam/other" } });
  assert.deepEqual(pids([elsewhere]), [], "its sessions are kept in another folder");

  const folder = tempFolder("claudes-");
  writeFileSync(join(folder, "700.json"), '{"pid":700,"sess');
  writeFileSync(join(folder, "701.json"), '{"pid":701,"sessionId":"s1","cwd":"/x"}');
  assert.deepEqual(claudesNow(folder), [{ pid: 700 }, { pid: 701, sessionId: "s1", cwd: "/x" }]);
  assert.equal(claudesNow(join(folder, "none")), null);
});

test("a server is left where a session outside Herdr works, also by another name of the same folder", () => {
  const up = { pid: 700, from: 1, at: NOW - HOUR, bytes: 1, name: "claude", folder: "", command: "claude", marks: {} },
    claudes = [{ pid: 700, sessionId: "s2", cwd: "C:/Users/sam/code/my-app" }];
  assert.deepEqual(pids([program(10), up], { claudes }), []);
  const real = (path) => path.replace("/tmp/", "/private/tmp/");
  assert.deepEqual(pids([program(10, { folder: "/private/tmp/x" })], { live: [["t9", "/tmp/x"]], real }), []);
});

const WINDOW = { CLAUDECODE: "1", CLAUDE_PID: "500", HERDR_APP_HOME: "C:/tmp/look/home", HC_SESSION: "try-10-1" };
// As they really run: the window's own Herdr started before it, and says only its name.
const testWindow = () => [
  program(20, { name: "herdr-app", marks: WINDOW }),
  program(21, { name: "hc", at: NOW - 4 * HOUR, marks: { HC_SESSION: "try-10-1" } }),
  program(22, { name: "OpenConsole", from: 21, marks: { HC_SESSION: "try-10-1" } }),
  program(23, { name: "pwsh", from: 21, marks: { HC_SESSION: "try-10-1", HC_TERMINAL_ID: "t9" } }),
];
test("a test window goes with its own Herdr and all that runs in it, and the person's window never", () => {
  const all = testWindow(),
    [window] = all;
  const [found, ...rest] = find([...all, program(24, { from: 1, marks: { HC_SESSION: "try-10-2" } })]);
  assert.deepEqual(
    [found.what, found.folder, found.all.map(({ pid }) => pid)],
    ["Test window", "look", [20, 21, 22, 23]],
  );
  assert.deepEqual(rest, [], "what's in it isn't one of its own, nor is another window's");
  assert.deepEqual(find(all, { isTest: () => false }), [], "a window that try.sh didn't make");
  const animal = (marks) => find([{ ...window, marks }]);
  assert.deepEqual(animal({ ...WINDOW, HERDR_APP_HOME: "C:\\Users\\sam\\.config\\herdr-app" }), []);
  assert.deepEqual(animal({ CLAUDECODE: "1", CLAUDE_PID: "500" }), []);
  assert.deepEqual(animal({ ...WINDOW, HC_SESSION: undefined }), [], "one on the person's own spaces");
});

test("a test window stays while anything in it is a live session's, an agent, or can't be told", () => {
  const claude = { ...program(700), name: "claude", from: 1, at: NOW - 5 * HOUR, marks: {}, folder: "" },
    claudes = [{ pid: 700, sessionId: "s2", cwd: "" }],
    inside = (more) => [...testWindow(), claude, program(25, { from: 23, ...more })],
    marks = { HC_SESSION: "try-10-1", HC_TERMINAL_ID: "t9" };
  assert.equal(find(inside({ marks }), { claudes }).length, 1);
  assert.equal(find(inside({ marks, name: "chrome", command: "chrome --headless" }), { claudes }).length, 1);
  assert.equal(find(inside({ marks: {}, name: "sleep" }), { claudes }).length, 1, "Git Bash hides that one's");
  for (const more of [
    { marks: { ...marks, CLAUDECODE: "1", CLAUDE_PID: "700" } },
    { marks: { ...marks, CLAUDECODE: "1", CLAUDE_PID: "501", CLAUDE_CODE_SESSION_ID: "s2" } },
    { marks, name: "opencode" },
    { marks, name: "codex" },
    { marks: null },
    { marks: { HC_TERMINAL_ID: "t9" } },
    { marks, name: "Code", command: "Code.exe ." },
    { marks, name: "chrome", command: "chrome.exe https://example.com" },
    { marks: {} },
  ])
    assert.deepEqual(find(inside(more), { claudes }), [], JSON.stringify(more));
});

test("a command that fails says nothing of what it had printed, which can be another program's password", async () => {
  const prints = ["-e", "process.stdout.write('hunter2'); setTimeout(() => process.exit(3), 50)"];
  await assert.rejects(run(process.execPath, prints), (error) => {
    assert.match(error.message, /failed \(3\)$/);
    assert.doesNotMatch(inspect(error, { showHidden: true }), /hunter2/);
    return true;
  });
  assert.equal(await run(process.execPath, prints, { some: true }), "hunter2");
});

test("ending looks again first, and leaves alone a number that's another program's by now", async () => {
  const killed = [];
  const look = (...all) => {
    let i = 0;
    return async () => find(all[Math.min(i++, all.length - 1)]);
  };
  const kill = async (all) => killed.push(...all.map(({ pid }) => pid)),
    ask = (now) => end([{ pid: 10, at: NOW - 3 * HOUR }], now, { kill, wait: async () => {} });
  assert.deepEqual(
    await ask(look([program(10, { at: NOW - HOUR })])),
    [],
    "started later than the one that was listed",
  );
  assert.deepEqual(await ask(look([program(10, { marks: {} })])), []);
  assert.deepEqual(killed, []);
  assert.deepEqual(await ask(look([program(10), program(11, { from: 10, at: NOW - HOUR })], [])), [
    { pid: 10, at: NOW - 3 * HOUR },
  ]);
  assert.deepEqual(killed, [10, 11], "the one that started the others first");
  assert.deepEqual(await ask(look([program(10)])), [], "it's still there");
});

test("what one is called", () => {
  const say = (command, name = "node") => named({ name, command });
  assert.equal(
    say('"C:\\Program Files\\nodejs\\node.exe" C:\\x\\node_modules\\next\\dist\\bin\\next dev -p 3000'),
    "next dev",
  );
  assert.equal(say("node /x/node_modules/.pnpm/vite@7/node_modules/vite/bin/vite.js --host"), "vite");
  assert.equal(say("node --watch src/server.ts"), "server.ts");
  assert.equal(say("node -e process.env.SECRET"), "node");
  assert.equal(say("python -m http.server 8000", "python"), "http.server");
  assert.equal(say("bash -c 'TOKEN=x run'", "bash"), "bash");
  assert.equal(say("jq .password", "jq"), "jq");
});

test("Windows' list, with folders that have spaces and marks that couldn't be read", () => {
  assert.deepEqual(
    readWindows(
      "10\t400\t1800000000000\t2048\t70\tnode.exe\tC:\\my app\tnode a.mjs\tCLAUDECODE=1\tHERDR_APP_HOME=C:/a=b c\r\n4\t0\t0\t1\t0\tSystem\t\t\t?",
    ),
    [
      {
        pid: 10,
        from: 400,
        at: NOW,
        bytes: 2048,
        work: 70,
        name: "node",
        folder: "C:\\my app",
        command: "node a.mjs",
        marks: { CLAUDECODE: "1", HERDR_APP_HOME: "C:/a=b c" },
      },
      { pid: 4, from: 0, at: 0, bytes: 1, work: 0, name: "System", folder: "", command: "", marks: null },
    ],
  );
});

test("over 50 embedded Windows consoles are counted once each and never offered for ending", () => {
  const windows = readWindows(
    Array.from(
      { length: 51 },
      (_, i) =>
        `${900 + i}\t400\t${NOW}\t2048\t70\tOpenConsole.exe\t\t"C:\\Program Files\\OpenConsole.exe" -Embedding\t?`,
    ).join("\r\n"),
  );
  const others = [
    program(801, { name: "OpenConsole", command: "OpenConsole.exe --headless" }),
    program(802, { name: "conhost", command: "conhost.exe 0x4" }),
    program(803, { name: "other", command: "other.exe -Embedding" }),
  ];
  assert.equal(manyConsoles([...windows.slice(1), ...others]), undefined);
  assert.equal(manyConsoles([...windows, ...others]), 51);
  assert.deepEqual(find(windows), []);
});

test("macOS' list takes marks from the environment alone, never from an argument, and none where it's held back", () => {
  const line = (pid, name, command) => `  ${pid}   400  2048 2:03.45 Wed Dec 23 20:15:01 2026     ${name} ${command}\n`,
    commands =
      line(10, "node", "node a.mjs") + line(11, "bash", "bash -c CLAUDECODE=1 x") + line(12, "node", "node b.mjs"),
    whole =
      line(10, "node", "node a.mjs PATH=/bin CLAUDECODE=1 CLAUDE_PID=500 HERDR_APP_HOME=/tmp/my home/x TERM=xterm") +
      line(11, "bash", "bash -c CLAUDECODE=1 x") +
      line(12, "node", "node b.mjs PATH=/bin");
  assert.deepEqual(
    readMac(commands, whole).map(({ pid, name, bytes, work, marks }) => [pid, name, bytes, work, marks]),
    [
      [10, "node", 2048 * 1024, 12345, { CLAUDECODE: "1", CLAUDE_PID: "500", HERDR_APP_HOME: "/tmp/my home/x" }],
      [11, "bash", 2048 * 1024, 12345, null],
      [12, "node", 2048 * 1024, 12345, {}],
    ],
  );
  assert.equal(readMac(commands, whole)[0].at, Date.UTC(2026, 11, 23, 20, 15, 1));
  assert.deepEqual(
    [...readFolders("p10\nfcwd\nn/code/my app\np12\nfcwd\nn/caf\\xc3\\xa9\n")],
    [
      [10, "/code/my app"],
      [12, ""],
    ],
  );
});

// Cold PowerShell on a busy Windows runner can take the app's whole 15 seconds.
async function list() {
  if (process.platform !== "win32") return programsNow();
  const script = fileURLToPath(new URL("leftovers.ps1", import.meta.url));
  const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script];
  return readWindows(await run("powershell.exe", args, { timeout: PATIENCE }));
}

test("on this computer it finds this very program", async () => {
  const all = await list();
  if (!["win32", "darwin"].includes(process.platform)) return;
  const me = all.find(({ pid }) => pid === process.pid);
  assert.equal(me.from, process.ppid);
  assert.ok(Math.abs(Date.now() - process.uptime() * 1000 - me.at) < 2500, "started when it says");
  // Once warm, exercise the app's own call too.
  assert.ok((await programsNow()).find(({ pid }) => pid === process.pid).work > me.work, "asking was work");
});

test("on a Mac, one that lost what started it belongs to the first program of all, and still counts", () => {
  const first = {
    pid: 1,
    from: 0,
    at: 0,
    bytes: 1,
    name: "launchd",
    folder: "",
    command: "/sbin/launchd",
    marks: null,
  };
  assert.deepEqual(pids([first, program(10, { from: 1 })]), [10]);
});

test("a command that's done in a moment counts when it froze, and Herdr's own that stay up never do", () => {
  const hc = (command) => program(10, { name: "hc", command });
  const [frozen] = find([hc('C:/x/herdr-core/hc.exe label t1 "usage=7d 6%"')]);
  assert.equal(frozen.what, "stuck hc label");
  assert.equal(
    find([program(10, { name: "herdr-app", command: '"C:/x/herdr-app.exe" status' })])[0].what,
    "stuck herdr-app status",
  );
  for (const command of ["hc.exe serve", "hc run --outlive-parent -- node label", "hc.exe wait label"])
    assert.deepEqual(find([hc(command)]), [], command);
  assert.deepEqual(find([program(10, { name: "herdr-app", command: '"C:/x/herdr-app.exe"' })]), []);
});

test("one that froze before it began ends by itself, also with a session in its folder, and one that did something doesn't", () => {
  const of = (more) => find([program(10, more)], { live: [["t9", "C:/Users/sam/code/my-app"]] })[0];
  for (const more of [
    { name: "jq", command: "jq -r ." },
    { name: "hc", command: "hc.exe label t1 ctx=5%" },
  ]) {
    const { near, rests } = of({ ...more, work: 0 });
    assert.deepEqual({ near, rests }, { near: false, rests: true }, more.name);
    assert.equal(of({ ...more, work: 3 }).near, true, more.name);
  }
  assert.equal(of({ name: "jq", command: "jq -r .", work: 3 }).rests, false);
  assert.equal(of({ name: "bash", command: "bash a.sh", work: 0 }).rests, false);
});

test("git's own watcher isn't part of what happened to start it", () => {
  const git = program(11, { from: 10, name: "git", command: "git fsmonitor--daemon run --detach", at: NOW - HOUR });
  const [found] = find([program(10), git, program(12, { from: 11, name: "conhost" })]);
  assert.deepEqual(
    found.all.map(({ pid }) => pid),
    [10],
  );
});

test("a test window's Herdr that lost its window counts once the session that opened it is over", () => {
  const [, core, console, shell] = testWindow(),
    serve = { ...core, command: "C:/x/hc.exe serve" },
    all = [serve, console, shell],
    look = (starter, programs = all, more) => find(programs, { starter: () => starter, ...more });
  const [found, ...rest] = look(MARKS);
  assert.deepEqual([found.what, found.by, found.all.map(({ pid }) => pid)], ["Test window", "s1", [21, 22, 23]]);
  assert.deepEqual(rest, []);
  assert.deepEqual(look(null), [], "nothing says who opened it");
  assert.deepEqual(look(MARKS, all, { live: [["t1", "C:/x"]] }), [], "that session's terminal is up");
  const up = { ...program(700), name: "claude", at: NOW - 5 * HOUR, marks: {} };
  assert.deepEqual(
    look(MARKS, [...all, up], { claudes: [{ pid: 700, sessionId: "s1" }] }),
    [],
    "and so is the session",
  );
  const window = program(20, { name: "herdr-app", marks: { ...WINDOW, CLAUDE_PID: "700" } });
  assert.deepEqual(look(MARKS, [...all, window, up]), [], "its window is still there, and somebody's");
  assert.equal(look(MARKS, [program(20, { name: "herdr-app", marks: WINDOW }), ...all]).length, 1, "it's listed once");
  const agent = program(25, { from: 23, name: "claude", marks: { HC_SESSION: "try-10-1", HC_TERMINAL_ID: "t9" } });
  assert.deepEqual(look(MARKS, [...all, agent]), [], "an agent works in it");
  assert.deepEqual(look(MARKS, [{ ...serve, marks: {} }]), [], "the person's own Herdr");

  // That session goes on, and left it alone for half an hour.
  const mine = { ...MARKS, TRY_DIR: "C:/tmp/look" },
    upStill = { live: [["t1", serve.folder]] },
    rested = (minutes, programs = all) => look(mine, programs, { ...upStill, lastUse: () => NOW - minutes * MIN });
  assert.deepEqual([rested(30).length, rested(30)[0].near], [1, false]);
  assert.deepEqual(rested(29), []);
  assert.deepEqual(rested(30, [...all, agent]), [], "an agent works in it");
  assert.deepEqual(rested(300, [...all, window, up]), [], "with a window, that closes by itself");
  for (const other of [{ name: "Herdr" }, { marks: null }])
    assert.deepEqual(rested(300, [...all, { ...window, ...other }, up]), [], "one that can't be told apart counts");
  assert.deepEqual(look(mine, all, upStill), [], "nothing says when it was used");
  assert.deepEqual(rested(300, [{ ...serve, marks: {} }]), [], "the person's own Herdr, however old");

  // Its session is over, and another one may have been given it.
  const ended = (minutes) => look({ ...MARKS, TRY_DIR: "C:/tmp/look" }, all, { lastUse: () => NOW - minutes * MIN });
  assert.deepEqual([ended(29)[0].near, ended(30)[0].near], [true, false], "used since, so it's only yours to end");
  assert.equal(look(MARKS, all)[0].near, true, "nothing says when it was used");
});

test("the person's window stays when its parent's number belongs to a younger program that ends", () => {
  // The program that opened the window has ended, and Windows gave its number to a shell in a test window's Herdr.
  const [, core, console, shell] = testWindow(),
    serve = { ...core, command: "C:/x/hc.exe serve" },
    window = program(30, {
      from: shell.pid,
      at: shell.at - 38 * MIN,
      name: "herdr-app",
      command: "herdr-app.exe",
      marks: {},
    }),
    inIt = program(31, { from: 30, at: NOW - HOUR, name: "pwsh", marks: { HC_TERMINAL_ID: "t9" } });
  const [found, ...rest] = find([serve, console, shell, window, inIt], { starter: () => MARKS });
  assert.deepEqual([found.all.map(({ pid }) => pid), rest], [[21, 22, 23], []]);
  // The same with a leftover server.
  const server = program(10, { at: window.at + 38 * MIN }),
    [one, ...more] = find([server, { ...window, from: 10 }, inIt]);
  assert.deepEqual([one.all.map(({ pid }) => pid), more], [[10], []]);
  // One it did start is younger than it, and then nothing of the lot goes.
  const own = { ...window, at: shell.at + MIN };
  assert.deepEqual(find([serve, console, shell, own, inIt], { starter: () => MARKS }), []);
});

test("who opened a test window is read from the folder its script was told to use", () => {
  const [one, two] = [tempFolder("state-"), tempFolder("state-")],
    at = join(two, "herdr-core", "try-1-2");
  mkdirSync(at, { recursive: true });
  writeFileSync(join(at, "started-by"), "CLAUDECODE=1\nCLAUDE_PID=500\nSECRET=x\n");
  assert.deepEqual(starterOf("try-1-2", [undefined, one, two]), { CLAUDECODE: "1", CLAUDE_PID: "500" });
  assert.equal(starterOf("try-1-3", [one, two]), null);
});

test("a server somebody is connected to is in use, and one only its own programs talk to isn't", () => {
  const listens = "  TCP    0.0.0.0:3000    0.0.0.0:0    LISTENING    10\r\n",
    asks = (text, ...all) =>
      isServing(
        all.map((pid) => ({ pid })),
        readNetstat(text),
        new Set([0, 10, 77]),
      ),
    tab =
      "  TCP    [::1]:3000    [::1]:5123    ESTABLISHED    10\r\n  TCP    [::1]:5123    [::1]:3000    ESTABLISHED    77\r\n";
  assert.equal(asks(listens, 10), false);
  assert.equal(asks(listens + tab, 10), true);
  assert.equal(asks(listens + tab, 10, 77), false, "its own test browser");
  assert.equal(asks(listens + tab, 77), false, "the one that's connected serves nobody");
  assert.equal(asks(`${listens}  TCP    127.0.0.1:3000    127.0.0.1:9    TIME_WAIT    0\r\n`, 10), true, "just now");
  assert.equal(asks(`${listens}  TCP    127.0.0.1:4000    1.1.1.1:443    ESTABLISHED    10\r\n`, 10), false);
  assert.equal(
    asks((listens + tab).replace(/ 10\r/g, " 9\r"), 10),
    true,
    "the port is still under the number of what started it, which has ended",
  );
  assert.equal(
    isServing([{ pid: 10, from: 9 }], readNetstat((listens + tab).replace(/ 10\r/g, " 9\r")), new Set([0, 9, 10, 77])),
    true,
    "and also once another program has that number",
  );
  assert.equal(isServing([{ pid: 10 }], null, new Set()), true, "when it can't be told");
  const mac = "p10\nf21\nn*:3000\nf22\nn127.0.0.1:3000->127.0.0.1:5123\np77\nf9\nn127.0.0.1:5123->127.0.0.1:3000\n";
  assert.equal(isServing([{ pid: 10 }], readLsof(mac), new Set([10, 77])), true);
  assert.equal(isServing([{ pid: 10 }, { pid: 77 }], readLsof(mac), new Set([10, 77])), false);
  const waits = (sockets, pid) => isListening([{ pid }], sockets);
  assert.deepEqual([waits(readLsof(mac), 10), waits(readLsof(mac), 77)], [true, false]);
  assert.deepEqual(
    [waits(readNetstat(listens), 10), waits(readNetstat(listens), 77), waits(null, 10)],
    [true, false, false],
  );
  assert.equal(waits(readLsof("p10\nf21\nn*:*\n"), 10), false, "one it only made");
  assert.equal(waits(readLsof("p10\nf21\nn127.0.0.1:9229\n"), 10), false, "a debugger's");
  const away = "f22\nn10.0.0.2:5200->1.1.1.1:443\n";
  assert.equal(waits(readLsof(`p10\nf21\nn*:3000\n${away}`), 10), false, "it waits for an answer itself");
  assert.equal(isListening([{ pid: 10 }, { pid: 77 }], readLsof(mac)), true, "its own test browser");
});

// One sweep after another at the times given, each finding what `looks` says by then. A look right before an end is one too.
function sweeping() {
  const folder = tempFolder("sweep-"),
    seen = join(folder, "seen.json"),
    log = join(folder, "log.jsonl"),
    killed = [];
  const at = (minutes, ...looks) => {
    let i = 0;
    return sweep(async () => looks[Math.min(i++, looks.length - 1)], {
      now: () => NOW + minutes * MIN,
      elapsed: () => (minutes + 1000) * MIN,
      kill: async (all) => killed.push(...all.map(({ pid }) => pid)),
      wait: async () => {},
      seen,
      log,
    });
  };
  return {
    at,
    killed,
    log,
    lines: () =>
      readFileSync(log, "utf8")
        .trim()
        .split("\n")
        .map((one) => JSON.parse(one)),
    seen,
  };
}
const one = (more = {}) => ({ ...find([program(10)])[0], serving: false, listens: true, ...more });

test("one ends by itself once it has been left over for half an hour, with a line that says which", async () => {
  const { at, killed, lines } = sweeping();
  assert.deepEqual((await at(0, [one()])).left.length, 1);
  await at(29, [one()]);
  assert.deepEqual(killed, []);
  const { left, ended } = await at(30, [one()], [one()], []);
  assert.deepEqual([killed, left], [[10], []]);
  assert.deepEqual(ended, [{ at: NOW + 30 * MIN, what: "server.mjs", folder: "my-app" }]);
  const [line] = lines();
  assert.deepEqual([line.pid, line.by, line.since, line.gone], [10, "s1", NOW, true]);
  assert.ok(!JSON.stringify(line).includes("hunter2"));
});

test("one that's used, or near a live session, stays, and half an hour starts over from there", async () => {
  for (const used of [{ serving: true }, { near: true }]) {
    const { at, killed } = sweeping();
    await at(0, [one()]);
    assert.equal((await at(31, [one(used)])).left.length, 1, "it's still in the card");
    await at(40, [one()]);
    await at(69, [one()]);
    assert.deepEqual(killed, []);
    // Used between the look that found it due and the one right before the end.
    assert.equal((await at(70, [one()], [one(used)])).ended.length, 0);
    assert.deepEqual(killed, []);
  }
  const { at, killed } = sweeping();
  await at(0, [one()]);
  await at(10, []); // Its session was picked up again.
  await at(35, [one()]);
  assert.deepEqual(killed, []);
});

test("a job that may still be working never ends by itself, and is listed as one that may be", async () => {
  // A script that serves nobody can be waiting for its next step, however long it stands still.
  for (const looks of [
    [one({ listens: false }), one({ listens: false })],
    [one({ work: 5 }), one({ work: 6 })],
  ]) {
    const { at, killed } = sweeping();
    await at(0, [looks[0]]);
    const { left } = await at(31, [looks[1]]);
    assert.deepEqual([killed, left.map(({ maybe }) => maybe)], [[], [true]]);
  }
  // It did something between the look that found it due and the one right before the end.
  const { at, killed } = sweeping();
  await at(0, [one({ work: 5 })]);
  await at(30, [one({ work: 5 })], [one({ work: 6 })]);
  assert.deepEqual(killed, []);
  await at(31, [one({ work: 6 })]);
  await at(61, [one({ work: 6 })], [one({ work: 6 })], []);
  assert.deepEqual(killed, [10], "half an hour starts over from the last time it did something");
});

test("only what is done in a moment is known to have nothing left to do without a server's port", () => {
  const rests = (...more) => find(more.map((it, i) => program(10 + i, i ? { from: 10, ...it } : it)))[0].rests;
  assert.equal(rests({ name: "jq", command: "jq ." }), false, "what feeds it may still be at work");
  assert.equal(rests({ name: "hc", command: "hc label t1 a=b" }), true);
  assert.equal(rests({ name: "bash", command: "bash upload.sh" }, { name: "jq", command: "jq ." }), false);
  assert.equal(rests({}), false);
  assert.equal(find([program(10, { work: 2 }), program(11, { from: 10, work: 3 })])[0].work, 5);
});

test("a server's port says nothing of a script that has more to do than run it", async () => {
  const tree = (...more) => find(more.map((it, i) => program(10 + i, i ? { from: 10, ...it } : it)))[0],
    bash = { name: "bash", command: "bash nightly.sh" };
  assert.deepEqual(
    [
      tree({}),
      tree({}, { from: 10 }),
      tree(bash, {}),
      tree(bash, {}, { name: "conhost" }),
      tree(bash, {}, { name: "sleep", marks: {} }),
      tree(bash, {}, {}),
      tree(bash),
      tree({}, { name: "jq", command: "jq ." }),
    ].map(({ serves }) => serves),
    [true, true, true, true, false, false, false, false],
  );
  const { at, killed } = sweeping();
  await at(0, [one({ serves: false })]);
  const { left } = await at(31, [one({ serves: false })]);
  assert.deepEqual([killed, left.map(({ maybe }) => maybe)], [[], [true]]);
});

test("one that wouldn't end is said to be there, and isn't tried again at each look", async () => {
  const { at, killed, lines } = sweeping();
  await at(0, [one()]);
  const { left, ended } = await at(30, [one()]);
  assert.deepEqual([killed, left.length, ended], [[10], 1, []]);
  assert.deepEqual(
    lines().map(({ gone }) => gone),
    [true, false],
  );
  await at(40, [one()]);
  assert.deepEqual(killed, [10]);
});

test("one that ended has its line also when nothing can be told right after", async () => {
  const { at, killed, log } = sweeping();
  await at(0, [one()]);
  const folder = tempFolder("sweep-cut-");
  writeFileSync(
    join(folder, "seen.json"),
    JSON.stringify({ [`10 ${NOW - 3 * HOUR}`]: { since: NOW, started: 0, work: 0 } }),
  );
  let looks = 0;
  const { left, ended } = await sweep(
    async () => {
      if (++looks > 2) throw new Error("hc failed");
      return [one()];
    },
    {
      now: () => NOW + 30 * MIN,
      elapsed: () => 30 * MIN,
      kill: async (all) => killed.push(...all),
      wait: async () => {},
      seen: join(folder, "seen.json"),
      log,
    },
  );
  assert.deepEqual([killed.length, left, ended.length], [1, [], 1]);
});

test("one whose end failed partway has a second line that it stayed", async () => {
  const folder = tempFolder("sweep-fail-"),
    log = join(folder, "log.jsonl");
  writeFileSync(
    join(folder, "seen.json"),
    JSON.stringify({ [`10 ${NOW - 3 * HOUR}`]: { since: NOW, started: 0, work: 0 } }),
  );
  const { left, ended } = await sweep(async () => [one()], {
    now: () => NOW + 30 * MIN,
    elapsed: () => 30 * MIN,
    kill: async () => {
      throw new Error("timed out");
    },
    wait: async () => {},
    seen: join(folder, "seen.json"),
    log,
  });
  assert.deepEqual([left.length, ended], [1, []]);
});

test("each that's left says when it may end, or that it's in use", async () => {
  const { at } = sweeping();
  const { left } = await at(0, [one(), { ...one(), pid: 11, near: true }]);
  assert.deepEqual(
    left.map(({ ends }) => ends),
    [NOW + 30 * MIN, null],
  );
});

test("in a test window it touches nothing of the person's, whose clocks it would start over", () => {
  const state = tempFolder("state-test-"),
    said = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("leftovers.mjs", import.meta.url)), "sweep", '[["t1","/x"]]'],
      {
        env: { ...process.env, HC_SESSION: "try-1-1", XDG_STATE_HOME: state },
        encoding: "utf8",
      },
    );
  assert.deepEqual(JSON.parse(said.stdout), { left: [], ended: [] });
  assert.deepEqual(readdirSync(state), []);
});

test("a jump of the clock alone never ends an idle program", async () => {
  const { seen, log, at } = sweeping();
  await at(0, [one()]);
  let ended = false;
  await sweep(async () => [one()], {
    seen,
    log,
    now: () => NOW + 100 * HOUR,
    elapsed: () => 1,
    kill: async () => {
      ended = true;
    },
    wait: async () => {},
  });
  assert.equal(ended, false);
});

test("a live owner keeps its lock, and a reused id has a different start", () => {
  const { seen } = sweeping(),
    lock = `${seen}.lock`;
  const token = takeLock(lock);
  assert.ok(token);
  assert.equal(takeLock(lock), null);
  releaseLock(lock, token);
  mkdirSync(lock);
  writeFileSync(join(lock, token.replace(/^(\d+)-\d+-/, "$1-1-")), "");
  assert.equal(locked(lock), false);
});

test("an unexpected file under a dead owner's name stays", () => {
  const { seen } = sweeping(),
    lock = `${seen}.lock`;
  mkdirSync(lock);
  const marker = join(lock, "2147483646-1-01234567-89ab-4cde-8123-456789abcdef");
  writeFileSync(marker, "keep");
  assert.ok(locked(lock));
  assert.equal(readFileSync(marker, "utf8"), "keep");
});

test("an interrupted unlock allows a later sweep", () => {
  const { seen } = sweeping(),
    lock = `${seen}.lock`;
  mkdirSync(lock);
  assert.equal(locked(lock), false);
  const token = takeLock(lock);
  releaseLock(lock, token);
  releaseLock(lock, token);
});

test("a protected process keeps the lock unless its start proves the pid was reused", (t) => {
  const { seen } = sweeping(),
    lock = `${seen}.lock`,
    windows = process.platform === "win32",
    start = windows ? "639000000049999997" : "1000",
    marker = `123-${start}-01234567-89ab-4cde-8123-456789abcdef`;
  mkdirSync(lock);
  writeFileSync(join(lock, marker), "");
  t.mock.method(process, "kill", () => {
    throw Object.assign(Error("protected"), { code: "EPERM" });
  });
  const lookup = t.mock.method(child, "execFileSync", () => "");
  syncBuiltinESMExports();
  try {
    assert.ok(locked(lock), "no creation date");
    if (windows) assert.match(lookup.mock.calls[0].arguments[1].at(-1), /Win32_Process.*ProcessId=123.*CreationDate/);
    lookup.mock.mockImplementation(() => (windows ? "639000000049999990" : new Date(1000).toUTCString()));
    assert.ok(locked(lock), "same second at lower precision");
    if (windows) {
      lookup.mock.mockImplementation(() => "639000000050000000");
      assert.ok(locked(lock), "CIM rounded the start up across the second");
    }
    assert.deepEqual(readdirSync(lock), [marker]);
    lookup.mock.mockImplementation(() => (windows ? "639000000059999997" : new Date(2000).toUTCString()));
    assert.equal(locked(lock), false, "a full second later");
    assert.ok(!existsSync(lock));
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test("the sweep can take its lock after a slow start lookup, but a missing answer never grants it", () => {
  const folder = tempFolder("owner-"),
    script = fileURLToPath(new URL("./owner-lock.mjs", import.meta.url)),
    lock = join(folder, "kept.lock"),
    stub = join(folder, "slow.cjs");
  writeFileSync(
    stub,
    `
    const child = require("node:child_process");
    let attempts = 0;
    child.execFileSync = (file, args, options) => {
      if (++attempts > 2) throw Error("unbounded retry");
      if (options.timeout < Number(process.env.LOOKUP_TIME))
        throw Object.assign(Error("slow"), {code: "ETIMEDOUT"});
      return process.platform === "win32" ? "1000" : new Date(1000).toUTCString();
    };
    require("node:module").syncBuiltinESMExports();
  `,
  );
  const take = (ms, ...args) =>
    spawnSync(process.execPath, ["--require", stub, script, "take", lock, String(process.pid), ...args], {
      encoding: "utf8",
      env: { ...process.env, LOOKUP_TIME: String(ms) },
      timeout: PATIENCE,
    });
  const slow = take(5250);
  assert.equal(slow.status, 0, slow.stderr);
  assert.deepEqual(readdirSync(lock), [slow.stdout]);
  releaseLock(lock, slow.stdout);
  for (const result of [take(Infinity), take(2500, "1200", "--stop-hook")]) {
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Couldn't read the lock owner's start time/);
    assert.equal(result.stdout, "");
    assert.ok(!existsSync(lock));
  }
});

test("a timed out owner stays protected through one retry and process errors stay off the terminal", (t) => {
  const { seen } = sweeping(),
    lock = `${seen}.lock`;
  mkdirSync(lock);
  writeFileSync(join(lock, "123-1-01234567-89ab-4cde-8123-456789abcdef"), "");
  t.mock.method(process, "kill", () => true);
  const tries = [];
  const stub = t.mock.method(child, "execFileSync", (_file, _args, opts) => {
    tries.push([opts.timeout, opts.stdio[2]]);
    throw Object.assign(Error("timeout"), { code: "ETIMEDOUT" });
  });
  syncBuiltinESMExports();
  try {
    assert.ok(locked(lock));
    assert.deepEqual(tries, [
      [5000, "ignore"],
      [10000, "ignore"],
    ]);
    assert.deepEqual(readdirSync(lock), ["123-1-01234567-89ab-4cde-8123-456789abcdef"]);
  } finally {
    stub.mock.restore();
    syncBuiltinESMExports();
  }
});

test("a dead window's sweep lock lets a later sweep finish", async () => {
  const { at, seen } = sweeping();
  const lock = `${seen}.lock`;
  mkdirSync(lock);
  writeFileSync(join(lock, "2147483646-1-01234567-89ab-4cde-8123-456789abcdef"), "");
  await at(0, [one()]);
  assert.ok(!existsSync(lock) && existsSync(seen));
});

test("a jump of the clock cannot take another window's lock", async () => {
  const { at, killed, seen } = sweeping();
  // The lock's own age is by this computer's clock.
  const real = (Date.now() - NOW) / MIN,
    old = one({ at: Date.now() - 3 * HOUR });
  await at(real - 60, [old]);
  writeFileSync(`${seen}.lock`, "1");
  assert.equal((await at(real, [old])).left.length, 1);
  assert.deepEqual(killed, []);
  assert.ok(existsSync(`${seen}.lock`), "it's the other one's");
  await at(real + 3, [old], [old], []);
  assert.deepEqual(killed, []);
  assert.equal(readFileSync(`${seen}.lock`, "utf8"), "1");
});

test("a day's list starts at midnight, and half a line in the log is passed over", () => {
  const day = new Date(2026, 11, 24, 9).getTime(),
    line = (at, pid, gone = true) => JSON.stringify({ at, gone, what: "vite", folder: "x", pid, began: 1 });
  const text = [line(day - 10 * HOUR, 1), line(day - HOUR, 2), line(day, 3), line(day, 3, false), '{"at":1'].join("\n");
  assert.deepEqual(endedToday(text, day), [{ at: day - HOUR, what: "vite", folder: "x" }]);
});

test("on this computer a program whose session is over ends, and one beside it with no such marks stays", async (t) => {
  if (!["win32", "darwin"].includes(process.platform)) return;
  const folder = tempFolder("left-"),
    gone = spawnSync(process.execPath, ["-e", ""]).pid,
    bare = Object.fromEntries(
      Object.entries(process.env).filter(([name]) => !/^(CLAUDE|OPENCODE|HC_|HERDR)/.test(name)),
    ),
    marks = { CLAUDECODE: "1", CLAUDE_PID: String(gone), CLAUDE_CODE_SESSION_ID: "over", HC_TERMINAL_ID: "t1" };
  // Started by a program that ends right after, as an agent's shell does.
  const starts = (env) =>
    Number(
      spawnSync(
        process.execPath,
        [
          "-e",
          `const c = require("child_process").spawn(process.execPath, ["-e", "setTimeout(() => {}, 90000)"], { detached: true, stdio: "ignore", windowsHide: true });
           c.unref(); console.log(c.pid)`,
        ],
        { cwd: folder, env: { ...bare, ...env }, encoding: "utf8", windowsHide: true },
      ).stdout,
    );
  const [left, theirs] = [starts(marks), starts({})];
  const isUp = (pid) => {
    try {
      return process.kill(pid, 0);
    } catch {
      return false;
    }
  };
  t.after(() => [left, theirs].filter(isUp).forEach((pid) => process.kill(pid)));
  const look = async () =>
    leftovers(await list(), [["t9", homeless]], { old: 0, claudes: [], config: "", home: "/nowhere" }).filter(
      ({ pid }) => pid === left || pid === theirs,
    );
  const homeless = join(folder, "..", "elsewhere"),
    found = await look();
  assert.deepEqual(
    found.map(({ pid }) => pid),
    [left],
  );
  assert.equal((await end(found, look)).length, 1);
  assert.deepEqual([left, theirs].map(isUp), [false, true]);
});

test("a Mac is asked for the folder of a test window's own Herdr too, which says only its name", () => {
  assert.deepEqual(
    [{ HC_SESSION: "try-1-2" }, { CLAUDECODE: "1" }, { HC_SESSION: "mine" }, {}, null].map((marks) =>
      isMarked({ marks }),
    ),
    [true, true, false, false, false],
  );
});
