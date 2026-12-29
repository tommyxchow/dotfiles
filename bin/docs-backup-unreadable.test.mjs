import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DAY,
  KEY,
  NEXT_DAY,
  computer,
  day,
  history,
  lastOf,
  sent,
  stillThere,
  unreadable,
} from "./docs-backup.fixture.mjs";

test("what it passes over by name is in the status, and a close never is", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/closes/seen/nav-before-launch.md", "a whole close\n");
  sent(c);
  assert.ok(c.files("state").includes("hq/closes/seen/nav-before-launch.md"));
  const status = c.run("status").out;
  for (const file of ["hq/notes/board-before-trim.md", "hq/notes/memory-backup-1", "hq/closes/x.lock"])
    assert.ok(status.includes(`  state/${file} (a log, a lock or an old copy)`), `${file} in ${status}`);
  assert.equal(
    c.log().some(({ by }) => by === "docs-backup"),
    false,
    "and nobody is told",
  );
});

test("what the backup itself says in the log stays here", (t) => {
  const c = computer(t);
  history(c);
  c.doc("nav/key.md", KEY);
  for (let i = 0; i < 2; i++) sent(c);
  assert.equal(c.log().filter(({ by }) => by === "docs-backup").length, 1);
  assert.equal(c.everything().includes("nav/key.md"), false);
  // A session can have the same name.
  c.put("activity/reports/own.md", "what it built\n");
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    day({ id: "s", kind: "shipped", title: "a backup", by: "docs-backup", report: "own.md" }),
  );
  sent(c);
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /a backup/);
  assert.ok(c.files("state").includes("activity/reports/own.md"));
});

test(
  "what an unreadable day or report would say is waited for, and the days before stay as they were",
  { skip: process.getuid?.() === 0 && "root reads everything" },
  (t) => {
    const c = computer(t);
    history(c);
    c.words("quill feather");
    c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "for quill feather" }, { id: "p", title: "old p" }));
    c.put(
      `activity/${NEXT_DAY}.jsonl`,
      day({ id: "a", more: "a's later line" }, { id: "q", title: "q here", report: "q.md" }),
    );
    c.put("activity/reports/q.md", "for quill feather\n");
    const first = c.state(`../activity/${DAY}.jsonl`),
      report = c.state("../activity/reports/q.md");
    c.put("activity/reports/alone.md", "a report no line has yet\n");
    unreadable(first);
    unreadable(report);
    sent(c);
    assert.equal(/later line|q here|no line has/.test(c.everything()), false, "the first day may say why a stays");
    unreadable(first, false);
    sent(c);
    assert.equal(/later line|q here/.test(c.everything()), false, "q waits for its report");
    assert.match(lastOf(c, `activity/${DAY}.jsonl`), /old p/);
    unreadable(report, false);
    // p is found out while its first day can't be read, and still goes from it.
    unreadable(first);
    c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "p", more: "for quill feather" }));
    sent(c);
    assert.equal(c.files("state").includes(`activity/${DAY}.jsonl`), false);
    assert.deepEqual(stillThere(c), [`state/activity/${DAY}.jsonl`]);
    unreadable(first, false);
  },
);
