import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { holds, holdsNow, isPrivate, lastCommand, lastTurn, newest, reaches, sessionsIn } from "./idle.mjs";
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
