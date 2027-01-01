import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DAY,
  KEY,
  NEXT_DAY,
  computer,
  day,
  history,
  lastOf,
  sent,
  startedOver,
  stillThere,
} from "./docs-backup.fixture.mjs";

test("a report and a name that turn out to be about work go from the copy, and from GitHub's history once it's told to start over", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  // Its line stayed for the key in it, so only the report went.
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: KEY, report: "a.md" }));
  c.put("hq/notes/zebra.md", "fine\n");
  sent(c);
  assert.ok(c.files("state").includes("activity/reports/a.md"));
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "for quill feather" }));
  sent(c);
  assert.equal(c.files("state").includes("activity/reports/a.md"), false);
  assert.deepEqual(stillThere(c), ["state/activity/reports/a.md"]);
  startedOver(c, "state");
  assert.equal(c.git("log", "--format=", "--name-only", "state").includes("reports/a.md"), false);
  assert.deepEqual(stillThere(c), []);
  fs.rmSync(c.state("../hq/notes/zebra.md"));
  c.words("quill feather", "zebra");
  sent(c);
  assert.deepEqual(stillThere(c), ["state/hq/notes/zebra.md"]);
  startedOver(c, "state");
  assert.equal(c.git("log", "--format=", "--name-only", "state").includes("zebra"), false);
});

test("a key or a work word taken out of the log and its reports lets them go", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: KEY, report: "a.md" }));
  c.put("activity/reports/a.md", `${KEY}\n`);
  c.words("quill feather");
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", title: "b here", report: "b.md" }));
  c.put("activity/reports/b.md", "for quill feather\n");
  sent(c);
  assert.equal(c.everything().includes("b here"), false);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "clean now", report: "a.md" }));
  c.put("activity/reports/a.md", "clean too\n");
  c.put("activity/reports/b.md", "clean as well\n");
  sent(c);
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /b here/);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /clean now/);
  assert.equal(lastOf(c, "activity/reports/a.md"), "clean too");
});

test("a refused local commit never goes into history after the rules change", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put("hq/notes/later.md", "for quill feather\n");
  sent(c);
  c.words("");
  sent(c);
  assert.doesNotMatch(c.everything(), /for quill feather/);
  const hook = path.join(c.remote, "hooks", "update"),
    previous = c.git("rev-parse", "state");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/state ]\n', { mode: 0o755 });
  assert.equal(c.run("send").code, 1);
  assert.equal(c.git("rev-parse", "state"), previous);
  assert.notEqual(fs.readFileSync(c.state("state.git/refs/heads/main"), "utf8").trim(), previous);
  fs.unlinkSync(hook);
  c.words("quill feather");
  sent(c);
  assert.deepEqual(stillThere(c), []);
  assert.equal(c.git("log", "-p", "state").includes("for quill feather"), false);
  startedOver(c, "state");
  assert.equal(c.git("log", "-p", "state").includes("for quill feather"), false);
});
