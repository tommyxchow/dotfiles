import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DAY,
  LAST_DAY,
  NEXT_DAY,
  computer,
  day,
  history,
  lastOf,
  sent,
  stillThere,
  unreadable,
} from "./docs-backup.fixture.mjs";

test("a day that can't be read when a work word is new doesn't stay in the copy with it", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "quill feather" }, { id: "z", title: "fine" }));
  sent(c);
  c.words("quill feather");
  unreadable(c.state(`../activity/${DAY}.jsonl`));
  sent(c);
  if (process.getuid?.() !== 0) assert.match(c.run("status").out, /\.jsonl \(can't be read\)/);
  assert.deepEqual(stillThere(c), [`state/activity/${DAY}.jsonl`]);
  assert.equal(c.files("state").includes(`activity/${DAY}.jsonl`), false);
});

test("a public project link and a row number do not hold back a board", (t) => {
  const c = computer(t);
  history(c);
  const text = "row-120\nhttps://github.com/git/git";
  c.put("hq/board.md", text);
  sent(c);
  assert.equal(lastOf(c, "hq/board.md"), text);
});

test("a board that stops being saved is told of, once", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, day({ id: "ask-1", title: "an ask" }));
  sent(c);
  const ticket = "WIN" + "-11";
  for (const file of ["hq/board.md", "hq/notes/deep/plan.txt", "hq/notes/new.md"])
    c.put(file, `one\n${ticket} looks like a ticket\n`);
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "ask-1", more: ticket }));
  for (let i = 0; i < 2; i++) sent(c);
  assert.deepEqual([lastOf(c, "hq/board.md"), lastOf(c, "hq/notes/deep/plan.txt")], ["# Board", "a note"]);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /an ask/, "only the line with the ticket stays");
  const told = c.log().filter(({ by }) => by === "docs-backup");
  assert.equal(told.length, 1);
  assert.match(
    told[0].more,
    /^state\/hq\/board\.md \(ticket id, line 2\), state\/hq\/notes\/deep\/plan\.txt \(ticket id, line 2\)\. /,
  );
});

test("a day of the log that hasn't changed isn't looked through again", (t) => {
  const c = computer(t);
  history(c);
  sent(c);
  // Its first look is what it goes by, so a mark put there shows that nothing looked again.
  const seen = JSON.parse(fs.readFileSync(c.state("log-seen.json"), "utf8")),
    of = seen.days[`activity/${DAY}.jsonl`];
  of.hits.push({ at: 3, kind: "ticket id", line: 1, why: "hit:x" });
  fs.writeFileSync(c.state("log-seen.json"), JSON.stringify(seen));
  sent(c);
  assert.equal(/"two"/.test(lastOf(c, `activity/${DAY}.jsonl`)), false);
});

test("an entry with a ticket in it sends nothing more of itself, and what GitHub had of it stays", (t) => {
  const c = computer(t);
  history(c);
  const ticket = "QF" + "X-1234";
  c.put(
    `activity/${DAY}.jsonl`,
    day({ id: "a", title: ticket, report: "a.md" }, { id: "b", title: "b so far", report: "b.md" }),
  );
  c.put("activity/reports/a.md", "a's whole story\n");
  c.put("activity/reports/b.md", "b's whole story\n");
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "a's later line" }));
  sent(c);
  assert.equal(/a's whole story|a's later line/.test(c.everything()), false);
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", more: ticket }, { id: "b", more: "b's later line" }));
  c.put("activity/reports/b.md", "b's longer story\n");
  sent(c);
  assert.equal(/b's later line|b's longer story/.test(c.everything()), false);
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /b so far/);
  assert.equal(lastOf(c, "activity/reports/b.md"), "b's whole story");
  assert.equal(c.git("rev-list", "--count", "state"), "2");
  // The day with the ticket is let go of, and the entry still adds nothing.
  fs.rmSync(c.state(`../activity/${NEXT_DAY}.jsonl`));
  c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "b", more: "b's last line" }));
  sent(c);
  assert.equal(c.everything().includes("b's last line"), false);
});
