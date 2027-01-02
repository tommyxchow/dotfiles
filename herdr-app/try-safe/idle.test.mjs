import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  rmSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  closes,
  holds,
  holdsNow,
  isOver,
  isPrivate,
  lastCommand,
  lastTurn,
  newest,
  openedAt,
  reaches,
  sessionsIn,
} from "./idle.mjs";
import { tempFolder } from "../test/temp-folder.mjs";

// A window's folder as try.sh leaves it.
function opened(core = "try-1798000000-42") {
  const dir = tempFolder("idle-"),
    home = join(dir, "home");
  mkdirSync(join(home, "try-safe"), { recursive: true });
  writeFileSync(join(home, "try-safe/ready"), "");
  writeFileSync(join(dir, "app.pid"), "win 1 2");
  if (core) writeFileSync(join(dir, "core"), `${core}\n`);
  return { dir, home, marks: { HERDR_APP_HOME: home, ...(core && { HC_SESSION: core }) } };
}

test("only a window that try.sh opened is one to close, never the person's", () => {
  const { dir, home, marks } = opened();
  assert.equal(isPrivate(home, marks), true);
  assert.equal(isPrivate(home, { ...marks, HC_SESSION: "try-1-1" }), false, "it runs on another Herdr");
  assert.equal(isPrivate(home, { HERDR_APP_HOME: home }), false, "or on the person's");
  assert.equal(isPrivate(home, { ...marks, HERDR_APP_HOME: "" }), false, "the person's window names no home");
  assert.equal(isPrivate(home, marks, home), false, "this is the person's own home");
  writeFileSync(join(dir, "core"), "work");
  assert.equal(isPrivate(home, { ...marks, HC_SESSION: "work" }), false, "a name try.sh doesn't give");
  const own = tempFolder("idle-own-");
  mkdirSync(join(own, "home"));
  assert.equal(isPrivate(join(own, "home"), { HERDR_APP_HOME: join(own, "home") }), false, "try.sh left nothing there");
  const spaces = opened("");
  assert.equal(isPrivate(spaces.home, spaces.marks), true, "one on the person's real spaces, whose window goes alone");
});

test("a window that restarted itself as it was closed is still one to close, as old as its last use", () => {
  const { dir, home, marks } = opened(),
    used = join(dir, "used"),
    then = new Date(Date.now() - 3 * 3600_000);
  rmSync(join(dir, "app.pid"));
  rmSync(join(dir, "core"));
  assert.equal(isPrivate(home, marks), false, "try.sh never opened one here");
  writeFileSync(used, "");
  utimesSync(used, then, then);
  assert.equal(isPrivate(home, marks), true);
  assert.equal(isPrivate(home, { ...marks, HC_SESSION: "work" }), false, "a name try.sh doesn't give");
  assert.equal(isOver({ opened: openedAt(dir) }), "2 hours");
  writeFileSync(join(dir, "app.pid"), "win 1 2");
  assert.equal(isOver({ opened: openedAt(dir) }), null, "opened again, it has its own two hours");
});

test("a command counts for the window it names, and for every one when it doesn't say which", () => {
  const home = "C:/Users/sam/tmp/look/home";
  for (const command of [
    "HERDR_APP_HOME=C:/Users/sam/tmp/look/home herdr-app shot x.png",
    "export HERDR_APP_HOME='C:\\Users\\sam\\tmp\\look\\home'; herdr-app status",
    "S=/c/Users/sam/tmp; H=$S/look/home; HERDR_APP_HOME=$H herdr-app do tab.new",
    '$env:HERDR_APP_HOME = "C:/Users/sam/tmp/look/home"; herdr-app status',
    "cp main.js c:/users/sam/tmp/look/home/mods/x/",
    "HERDR_APP_HOME=$1 herdr-app shot x.png",
    "powershell -File herdr-app/pointer.ps1 123",
    "herdr-app/cloud.sh bash herdr-app/pointer.sh 123",
    "HERDR_APP_HOME=/tmp/look/home herdr-app shot x.png",
    "D=/private/tmp/look; HERDR_APP_HOME=$D/home herdr-app shot x.png",
  ])
    assert.equal(reaches(command, home), true, command);
  for (const command of [
    "HERDR_APP_HOME=C:/Users/sam/tmp/other/home herdr-app shot x.png",
    "HERDR_APP_HOME=C:/Users/kim/look/home herdr-app shot x.png",
    "HERDR_APP_HOME=C:/Users/sam/tmp/look-2/home herdr-app shot x.png",
    "S=C:/Users/sam/tmp; export HERDR_APP_HOME=$S/other/home; herdr-app shot x.png",
    "herdr-app status",
    "git commit -m 'look at home'",
    "",
  ])
    assert.equal(reaches(command, home), false, command);
});

test("a window with a made-up home looks for commands where the sessions really are", () => {
  assert.equal(
    sessionsIn({ TRY_SESSIONS: "C:/real/.claude/projects", CLAUDE_CONFIG_DIR: "C:/else" }),
    "C:/real/.claude/projects",
  );
  assert.equal(sessionsIn({ CLAUDE_CONFIG_DIR: "/else" }), join("/else", "projects"));
  assert.equal(sessionsIn({}), join(homedir(), ".claude/projects"));
});

test("the session's last command is found, a helper's too, and what's older or for another window isn't", () => {
  const projects = tempFolder("idle-projects-"),
    now = Date.now(),
    line = (minutes, command) =>
      JSON.stringify({
        type: "assistant",
        timestamp: new Date(now - minutes * 60_000).toISOString(),
        message: {
          content: [
            { type: "text", text: "x" },
            { type: "tool_use", input: { command } },
          ],
        },
      });
  const at = join(projects, "shop"),
    home = "/tmp/look/home",
    last = (since = 30) => Math.round((now - lastCommand("s1", home, now - since * 60_000, projects)) / 60_000);
  mkdirSync(join(at, "s1/subagents"), { recursive: true });
  const other = line(2, "HERDR_APP_HOME=/tmp/other/home herdr-app status");
  writeFileSync(
    join(at, "s1.jsonl"),
    ['tool_use"half', line(40, `ls ${home}`), line(20, `ls ${home}`), other].join("\n"),
  );
  assert.equal(last(), 20);
  writeFileSync(join(at, "s1/subagents/agent-1.jsonl"), line(5, `ls ${home}`));
  assert.equal(last(), 5);
  assert.equal(lastCommand("s1", "/tmp/none/home", now - 1_800_000, projects), 0);
  // A session that was given the window, and one with a window of its own.
  writeFileSync(join(at, "s3.jsonl"), [line(4, `ls ${home}`), line(1, "HERDR_APP_HOME=$1 herdr-app shot")].join("\n"));
  assert.equal(last(), 4);
  // A compaction's summary has the time it was started from.
  const summary = JSON.stringify({
    type: "user",
    timestamp: new Date(now - 62 * 60_000).toISOString(),
    message: { content: "x" },
  });
  writeFileSync(join(at, "s4.jsonl"), [line(3, `ls ${home}`), summary].join("\n"));
  assert.equal(last(), 3, "the newest, under the summary");
  // As a workflow's helpers are kept, and with pictures it looked at since.
  mkdirSync(join(at, "s1/subagents/workflows/w1"), { recursive: true });
  const picture = JSON.stringify({
    timestamp: new Date(now).toISOString(),
    message: { content: "x".repeat(2_300_000) },
  });
  writeFileSync(
    join(at, "s1/subagents/workflows/w1/agent-2.jsonl"),
    [line(3, `ls ${home}`), ...Array(8).fill(picture)].join("\n"),
  );
  assert.equal(last(), 3);
  for (const none of [undefined, "../s1", "s2"])
    assert.equal(lastCommand(none, home, 0, projects), null, "no transcript says nothing");
  assert.equal(lastCommand("s1", home, 0, join(projects, "none")), null);
});

test("an edit and a new turn in it each count as use, and an answer that didn't come never as rest", () => {
  const { home } = opened(),
    file = join(home, "try-safe/ready");
  utimesSync(file, 1000, 1000);
  utimesSync(join(home, "try-safe"), 1000, 1000);
  assert.equal(newest(join(home, "try-safe")), 1_000_000);
  writeFileSync(file, "x");
  assert.ok(newest(join(home, "try-safe")) > 1_000_000);
  assert.equal(newest(join(home, "none")), 0);

  const of = (status, turn) => holds({ terminals: [{ address: "t1", state: "live", status, turn }] });
  assert.equal(of("working", 0), null, "an agent in the middle of a turn, however long");
  const works = () =>
    JSON.stringify({
      terminals: [
        { address: "t1", status: "working" },
        { address: "t2", status: "working" },
      ],
    });
  assert.notEqual(holdsNow(["t1", "t2"], works), null, "unless they're made-up ones, which only say so");
  assert.equal(holdsNow(["t1"], works), null, "and a real one among those counts");
  assert.notEqual(of("done", 1), of("blocked", 1));
  assert.equal(of("done", 1), of("done", 1));

  const kept = join(home, "holds.json");
  assert.deepEqual(
    [
      lastTurn(kept, "a", 10),
      lastTurn(kept, "a", 20),
      lastTurn(kept, "b", 30),
      lastTurn(kept, null, 40),
      lastTurn(kept, "b", 50),
    ],
    [10, 10, 30, 40, 40],
  );
});

// Runs the judge as the window does, beside a try.sh that only writes down what it was asked. What's in this window is always in use: its
// Herdr gives no answer, which counts as an agent at work. Gives what closed it, or null.
function judged({ turn = {}, hours = 0, marks = (its) => its, rested = false, core = true } = {}) {
  const { dir, home, marks: its } = opened(),
    line = tempFolder("idle-line-"),
    mods = join(home, "mods/try-safe"),
    beside = new URL("../", import.meta.url),
    at = Date.now() - hours * 3600_000;
  if (typeof turn === "function") turn = turn(dir);
  mkdirSync(mods, { recursive: true });
  for (const name of ["try-safe/idle.mjs", "windows.mjs", "in-linux.mjs"])
    copyFileSync(new URL(name, beside), join(mods, name.replace("try-safe/", "")));
  writeFileSync(
    join(mods, "try.sh"),
    'printf "%s|%s" "$1" "${TRY_UNUSED:-${TRY_OVER:-}}" > "$2/asked.part"; mv "$2/asked.part" "$2/asked"\n',
  );
  writeFileSync(join(dir, "app.pid"), `win ${process.pid} 1`); // The window itself is up.
  utimesSync(join(dir, "app.pid"), at / 1000, at / 1000);
  if (turn)
    writeFileSync(
      join(line, "lent.json"),
      JSON.stringify({ turns: [{ turn: "1", dir, at: Date.now(), state: "open", ...turn }], line: [] }),
    );
  if (!core) rmSync(join(dir, "core"));
  if (rested)
    for (const name of [...readdirSync(dir, { recursive: true }).reverse(), "."])
      utimesSync(join(dir, name), at / 1000, at / 1000);
  const { TRY_HOLDER: _holder, ...env } = process.env,
    { status, stderr } = spawnSync(process.execPath, [join(mods, "idle.mjs"), "0"], {
      env: { ...env, HERDR_APP_HOME: "", TRY_SESSIONS: line, ...marks(its), TRY_LINE: line },
      encoding: "utf8",
    });
  assert.equal(status, 0, stderr);
  const asked = join(dir, "asked");
  // What closes it is started and left to itself, so it's given a moment, and a window that stays needs only a short one.
  for (let left = turn?.stays ? 10 : 200; left-- && !existsSync(asked);)
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
  return existsSync(asked) ? readFileSync(asked, "utf8").replace(/\|\d+ ?/, " ") : null;
}

// One that came back after its close had its own Herdr gone, and the question to that, never answered, had it stay for two hours (2027-01-02).
test("a window that restarted itself goes once nobody uses it, since it has no Herdr left to ask", () => {
  assert.equal(judged({ hours: 1, rested: true, core: false }), "down ");
  assert.equal(
    judged({ turn: { stays: true }, hours: 1, rested: true }),
    null,
    "one whose Herdr only gives no answer stays",
  );
  assert.equal(judged({ turn: { stays: true }, core: false }), null, "and so does one that's in use");
});

// A timing run that was stopped left its window open for 33 hours (2026-12-25).
test("a window goes once the script that opened it was stopped, whatever is at work in it", () => {
  const gone = spawnSync(process.execPath, ["-e", ""]).pid;
  assert.equal(judged({ turn: { holder: gone } }), "down its script was stopped");
  const link = join(tempFolder("idle-link-"), "w");
  assert.equal(
    judged({ turn: (dir) => (symlinkSync(dir, link, "junction"), { holder: gone, dir: link }) }),
    "down its script was stopped",
    "also where the list has the folder by another name, as a Mac's temp folder has two",
  );
  assert.equal(judged({ turn: { holder: process.pid, stays: true } }), null, "not while it runs");
  assert.equal(judged({ turn: { holder: null, stays: true } }), null, "nor one that was left open on purpose");
  assert.equal(judged({ turn: { holder: gone, bed: true, stays: true } }), null, "nor one its session goes back to");
  assert.equal(
    judged({ turn: { holder: gone, stays: true }, hours: 90, marks: () => ({}) }),
    null,
    "and never the person's own, which was started with no home of its own",
  );
});

test("after two hours it goes in any case, and after eight when it was left open on purpose", () => {
  assert.equal(judged({ turn: { holder: process.pid }, hours: 2.1 }), "down 2 hours", "its script can hang");
  assert.equal(judged({ turn: { holder: process.pid, stays: true }, hours: 1.9 }), null);
  assert.equal(
    judged({ turn: { holder: process.pid, heldAt: Date.now() - 3600_000, stays: true }, hours: 7 }),
    null,
    "a run that took over one left open has its own two",
  );
  assert.equal(
    judged({ turn: { holder: process.pid, state: "closing", stays: true }, hours: 2.1 }),
    null,
    "it's going",
  );
  assert.equal(judged({ turn: { bed: true }, hours: 2.1 }), "down 2 hours");
  assert.equal(judged({ turn: null, hours: 2.1 }), "down 2 hours", "also one the list has lost");
  assert.equal(judged({ turn: { holder: null, stays: true }, hours: 7.9 }), null);
  assert.equal(judged({ turn: { holder: null }, hours: 8.1 }), "down 8 hours");
});

test("the made-up Herdr stays for as long as somebody looks at it now and then", () => {
  const HOUR = 3600_000,
    now = 100 * HOUR,
    mock = { mock: true, holder: 1 };
  assert.equal(isOver({ turn: mock, opened: now - 30 * HOUR, seen: now - HOUR, now }), null);
  assert.equal(isOver({ turn: mock, opened: now - 7 * HOUR, now }), null, "one nobody has had in front yet");
  assert.equal(isOver({ turn: mock, opened: now - 30 * HOUR, seen: now - 8 * HOUR, now }), "8 hours");
  assert.equal(isOver({ turn: mock, opened: now, seen: now, now, stopped: "x" }), "its script was stopped");
  assert.equal(isOver({ turn: { holder: 1 }, opened: now - 3 * HOUR, seen: now, now }), "2 hours");
});
test("a made-up home goes with its window when what opened it is gone, and no other folder ever does", () => {
  const root = tempFolder("idle-made-"),
    run = (dir, turn, code) => {
      const by = join(root, "closes.sh");
      writeFileSync(by, `exit ${code}\n`);
      const { args, cwd } = closes(dir, turn, by);
      spawnSync(process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash", args, { cwd });
    },
    make = (name, isMade = true) => {
      mkdirSync(join(root, name, "try"), { recursive: true });
      if (isMade) mkdirSync(join(root, name, "mock"));
      if (isMade) writeFileSync(join(root, name, "mock/state.json"), "{}");
      writeFileSync(join(root, `${name}.log`), "");
      return join(root, name, "try");
    };
  const made = make("it's made");
  run(made, { mock: true }, 1);
  assert.ok(existsSync(made), "its window wouldn't close");
  run(made, {}, 0);
  assert.ok(existsSync(made), "somebody else's turn");
  writeFileSync(join(made, "app.pid"), "win 1 2");
  run(made, { mock: true }, 0);
  assert.ok(existsSync(made), "its window is still there, though closing it said nothing was wrong");
  rmSync(join(made, "app.pid"));
  run(made, { mock: true }, 0);
  assert.ok(!existsSync(join(root, "it's made")) && !existsSync(join(root, "it's made.log")));
  const other = make("other", false);
  run(other, { mock: true }, 0);
  assert.ok(existsSync(other), "a folder with nothing made up in it");
});
