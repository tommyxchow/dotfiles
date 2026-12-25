// Tests for what counts as a wait. Run: node --test bin/waits.test.mjs
import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { waitOf, waitedDays } from "./waits.mjs";

test("a loop round a sleep is a wait for as long as it took, and a sleep in a command that works only for its own seconds", () => {
  const loop = 'for i in $(seq 50); do grep -q exited "$O/b1.output" && break; sleep 1; done; cat $O/b1.output';
  assert.deepEqual(waitOf(loop, 42), { kind: "a job they started", seconds: 42 });
  assert.deepEqual(waitOf("herdr-app/try.sh up $S/w; sleep 4; herdr-app/try.sh shot $S/w a.png", 30), {
    kind: "a private Herdr window",
    seconds: 4,
  });
  assert.deepEqual(waitOf("sleep 25; git fetch -q; git log --oneline HEAD..origin/main", 26), {
    kind: "CI or a push",
    seconds: 25,
  });
  assert.equal(waitOf("sleep 60", 12).seconds, 12, "one that was stopped");
  assert.equal(waitOf("node --test bin/x.test.mjs", 90), null);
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
});
