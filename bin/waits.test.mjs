// Tests for what counts as a wait. Run: node --test bin/waits.test.mjs
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { readInto, waitedDays } from "./waits.mjs";

test("a loop round a sleep is a wait for as long as it took, and a sleep in a command that works only for its own seconds", () => {
  const waitOf = (command, seconds) => {
    const lines = [
      { type: "tool_use", id: "a", input: { command } },
      { type: "tool_result", tool_use_id: "a" },
    ].map((part, i) =>
      JSON.stringify({ timestamp: new Date(1000 + i * seconds * 1000), message: { content: [part] } }),
    );
    const { days } = readInto({ days: {}, open: {} }, lines, () => 0);
    const [wait] = Object.entries(days[0].waits);
    return wait ? { kind: wait[0], seconds: wait[1] } : null;
  };
  const loop = 'for i in $(seq 50); do grep -q exited "$O/b1.output" && break; sleep 1; done; cat $O/b1.output';
  assert.deepEqual(waitOf(loop, 42), { kind: "a job they started", seconds: 42 });
  assert.deepEqual(waitOf("herdr-app/try.sh up $S/w; sleep 4; herdr-app/try.sh shot $S/w a.png", 30), {
    kind: "a private Herdr window",
    seconds: 4,
  });
  const drawn = "for i in 1 2 3; do test -f out/beach-house.png && break; sleep 10; done; ls out";
  assert.deepEqual(waitOf(drawn, 30), { kind: "a job they started", seconds: 30 }, "a picture it renders itself");
  assert.deepEqual(waitOf("sleep 25; git fetch -q; git log --oneline HEAD..origin/main", 26), {
    kind: "CI or a push",
    seconds: 25,
  });
  assert.equal(waitOf("sleep 60", 12).seconds, 12, "one that was stopped");
  assert.equal(waitOf("node --test bin/x.test.mjs", 90), null);
  for (const written of [
    `git commit -m "fix: sleep 30 is gone"`,
    "grep -c 'sleep 30' try.sh # don't sleep 5",
    "echo ok;# sleep 30",
    `bash -c 'echo "sleep 30"'`,
    String.raw`bash -c "echo \"sleep 30\""`,
    "cat > a.sh <<'E'\nwhile true; do sleep 9; done\nE\nbash -n a.sh",
  ])
    assert.equal(waitOf(written, 90), null, written);
  for (const run of [
    `grep -c "x" a; timeout 9 bash -c 'sleep 5; ls'`,
    `pwsh -NoProfile -c "Start-Sleep 5"`,
    "bash <<'E'\necho 'sleep 9'\nsleep 5\nE",
    `out="$(sleep 5; grep -c 'sleep 9' f)"`,
    `out="$(sleep 5; grep -c "sleep 9" f)"`,
    `sh -c 'echo "sleep 9"; sleep 5'`,
    "echo it\\'s; sleep 5; echo 'x'",
  ])
    assert.equal(waitOf(run, 90)?.seconds, 5, run);
  assert.equal(waitOf('out="$(until grep -q GREEN f; do sleep 5; done; cat f)"', 90).seconds, 90);
  // With the end cut off, trying every substitution again as plain text doubled the work for each one.
  const cut = 'sleep 5; echo "' + "$(echo ok)".repeat(26),
    start = process.cpuUsage();
  assert.equal(waitOf(cut, 90).seconds, 5);
  const { user } = process.cpuUsage(start);
  assert.ok(user < 1_000_000, `an unclosed quote took ${user / 1000}ms of CPU time`);
});

test("each look adds only what's new, over a day's end and a command still running at the last one", () => {
  const home = tempFolder("waits"),
    file = path.join(home, "projects/one/a.jsonl"),
    cache = path.join(home, "waits.json"),
    midnight = Date.parse("2026-12-20T00:00:00Z"),
    dayStart = (at) => Math.floor(at / 86400_000) * 86400_000;
  const line = (at, part) =>
    `${JSON.stringify({ timestamp: new Date(midnight + at * 1000).toISOString(), message: { content: [part] } })}\n`;
  const ran = (id, at, command, more) => line(at, { type: "tool_use", id, input: { command, ...more } }),
    ended = (id, at) => line(at, { type: "tool_result", tool_use_id: id });
  const look = () => waitedDays({ cache, since: 0, first: 0, dayStart, root: path.join(home, "projects") });
  mkdirSync(path.dirname(file), { recursive: true });
  const half = ended("b", 90);
  writeFileSync(
    file,
    ran("a", 0, "sleep 10") +
      ended("a", 10) +
      ran("bg", 11, "sleep 99", { run_in_background: true }) +
      ended("bg", 12) +
      ran("b", 60, "node build.mjs") +
      half.slice(0, 30),
  );
  assert.deepEqual(look()[midnight], { all: 10, waits: { "something else": 10 } });
  appendFileSync(file, half.slice(30) + ran("c", 86400 + 5, "sleep 3") + ended("c", 86400 + 8));
  const days = look();
  assert.deepEqual(days[midnight], { all: 40, waits: { "something else": 10 } });
  assert.deepEqual(days[midnight + 86400_000], { all: 3, waits: { "something else": 3 } });
  assert.deepEqual(look(), days, "nothing is counted twice");
  // One still running can have a key in it, and only what it waits for is ever kept.
  appendFileSync(file, ran("d", 86400 + 20, "TOKEN=hunter2 deploy; sleep 4"));
  look();
  assert.equal(readFileSync(cache, "utf8").includes("hunter2"), false);
  const old = JSON.parse(readFileSync(cache, "utf8"));
  old.files[file].open.d = [midnight + (86400 + 20) * 1000, "TOKEN=hunter2 deploy; sleep 4"];
  writeFileSync(cache, JSON.stringify(old));
  look();
  assert.equal(readFileSync(cache, "utf8").includes("hunter2"), false, "nor what an older one kept");
  appendFileSync(file, ended("d", 86400 + 30));
  assert.deepEqual(look()[midnight + 86400_000], { all: 13, waits: { "something else": 7 } });
});
