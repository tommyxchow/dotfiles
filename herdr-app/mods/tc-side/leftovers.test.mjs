import { test } from "node:test";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "node:util";
import {
  claudesNow,
  end,
  leftovers,
  named,
  programsNow,
  readFolders,
  readMac,
  readWindows,
  run,
} from "./leftovers.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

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
      all: [
        { pid: 10, at: NOW - 3 * HOUR },
        { pid: 11, at: NOW - 2 * HOUR },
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
  const wears = (marks) => find([{ ...window, marks }]);
  assert.deepEqual(wears({ ...WINDOW, HERDR_APP_HOME: "C:\\Users\\sam\\.config\\herdr-app" }), []);
  assert.deepEqual(wears({ CLAUDECODE: "1", CLAUDE_PID: "500" }), []);
  assert.deepEqual(wears({ ...WINDOW, HC_SESSION: undefined }), [], "one on the person's own spaces");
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
      "10\t400\t1800000000000\t2048\tnode.exe\tC:\\my app\tnode a.mjs\tCLAUDECODE=1\tHERDR_APP_HOME=C:/a=b c\r\n4\t0\t0\t1\tSystem\t\t\t?",
    ),
    [
      {
        pid: 10,
        from: 400,
        at: NOW,
        bytes: 2048,
        name: "node",
        folder: "C:\\my app",
        command: "node a.mjs",
        marks: { CLAUDECODE: "1", HERDR_APP_HOME: "C:/a=b c" },
      },
      { pid: 4, from: 0, at: 0, bytes: 1, name: "System", folder: "", command: "", marks: null },
    ],
  );
});

test("macOS' list takes marks from the environment alone, never from an argument, and none where it's held back", () => {
  const line = (pid, name, command) => `  ${pid}   400  2048 Wed Dec 23 20:15:01 2026     ${name} ${command}\n`,
    commands =
      line(10, "node", "node a.mjs") + line(11, "bash", "bash -c CLAUDECODE=1 x") + line(12, "node", "node b.mjs"),
    whole =
      line(10, "node", "node a.mjs PATH=/bin CLAUDECODE=1 CLAUDE_PID=500 HERDR_APP_HOME=/tmp/my home/x TERM=xterm") +
      line(11, "bash", "bash -c CLAUDECODE=1 x") +
      line(12, "node", "node b.mjs PATH=/bin");
  assert.deepEqual(
    readMac(commands, whole).map(({ pid, name, bytes, marks }) => [pid, name, bytes, marks]),
    [
      [10, "node", 2048 * 1024, { CLAUDECODE: "1", CLAUDE_PID: "500", HERDR_APP_HOME: "/tmp/my home/x" }],
      [11, "bash", 2048 * 1024, null],
      [12, "node", 2048 * 1024, {}],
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

test("on this computer it finds this very program", async () => {
  const all = await programsNow();
  if (!["win32", "darwin"].includes(process.platform)) return;
  const me = all.find(({ pid }) => pid === process.pid);
  assert.equal(me.from, process.ppid);
  assert.ok(Math.abs(Date.now() - process.uptime() * 1000 - me.at) < 2500, "started when it says");
});
