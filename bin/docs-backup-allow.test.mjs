import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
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

test("an exception belongs to one path and the bytes approved there", (t) => {
  const c = computer(t);
  const example = ["-----BEGIN", "PRIVATE KEY-----\nexample only"].join(" ");
  c.doc("lesson.md", example);
  c.doc("twin.md", example);
  c.doc("other.md", `${example} two`);
  assert.equal(c.run("allow", "docs/../docs/lesson.md").code, 1);
  assert.equal(c.run("allow", "docs/lesson.md").code, 0);
  sent(c);
  assert.deepEqual(c.files("docs"), ["lesson.md", "nav/plan.md"]);
  c.doc("lesson.md", `${example} changed`);
  sent(c);
  assert.equal(c.git("show", "docs:lesson.md"), example);
});

test("allow lets go only of what it names, a secret before anything else", (t) => {
  const c = computer(t);
  history(c);
  const ticket = "QF" + "X-1234";
  c.put("hq/notes/both.md", `token ${KEY}\nticket ${ticket}\n`);
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: ticket }, { id: "b", title: KEY }));
  sent(c);
  assert.match(c.run("status").out, /\(2 of its 2 lines: GitHub token, ticket id\)/);
  assert.match(
    c.run("allow", `state/activity/${DAY}.jsonl`).out,
    /GitHub token on line 4[^]+still stays here: ticket id on line 2/,
  );
  sent(c);
  assert.equal(c.everything().includes(ticket), false);
  assert.ok(c.everything().includes(KEY));
  assert.match(c.run("allow", "state/hq/notes/both.md").out, /GitHub token on line 1/);
  assert.match(c.run("allow", "state/hq/notes/both.md").out, /ticket id on line 2\. It goes with the next send\./);
  sent(c);
  assert.match(lastOf(c, "hq/notes/both.md"), new RegExp(ticket));
});

test("a file left out goes from GitHub with every copy of it, whatever it was called there, and so does what names it in the log", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/closes/seen/theirs.md", "a note from there\n");
  c.put("hq/notes/twin.md", "a note from there\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "read this", links: ["C:\\\\Users\\\\me\\\\docs\\\\client\\\\plan.md"] },
      { id: "z", title: "fine" },
    ),
  );
  c.doc("client/plan.md", "x\n");
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    day(
      { id: "a", more: "a's later line" },
      { id: "r", title: "calm words", report: "r.md" },
      { id: "s", title: "its twin", report: "r.md" },
    ),
  );
  c.put("activity/reports/r.md", "see file:///C:/me/docs/client%2Fplan.md\n");
  sent(c);
  fs.renameSync(c.state("../hq/closes/seen/theirs.md"), c.state("../hq/closes-archive/theirs-2026.md"));
  fs.writeFileSync(c.state("left-out"), "state/hq/closes-archive/theirs-2026.md\ndocs/client\n");
  sent(c);
  assert.deepEqual(stillThere(c), [
    "docs/client/plan.md",
    `state/activity/${DAY}.jsonl`,
    `state/activity/${NEXT_DAY}.jsonl`,
    "state/activity/reports/r.md",
    "state/hq/closes/seen/theirs.md",
    "state/hq/notes/twin.md",
  ]);
  startedOver(c, "state");
  const work = /a note from there|read this|later line|calm words|its twin|client%2F/;
  assert.equal(work.test(c.git("log", "-p", "state")), false);
  // The day that named it is let go of, and its entry stays all the same.
  fs.rmSync(c.state(`../activity/${DAY}.jsonl`));
  sent(c);
  assert.equal(work.test(c.git("log", "-p", "state")), false);
  assert.match(c.run("status").out, /state\/hq\/notes\/twin\.md \(a copy of one on the left-out list\)/);
  // What stayed before is only known from these once a file moved or a day is gone, so a broken one stops the send.
  for (const name of ["left-out-ids.json", "held.json"]) {
    const was = fs.readFileSync(c.state(name));
    fs.writeFileSync(c.state(name), '["abc');
    assert.ok(c.run("send").out.includes(`${name} can't be read, so nothing was sent`), name);
    fs.writeFileSync(c.state(name), was);
  }
  // Off the list, all of it goes again. What was only on it for a preview was never kept.
  fs.writeFileSync(c.state("left-out"), "state/hq/board.md\n");
  assert.equal(c.run("preview").code, 0);
  c.doc("other.md", "unrelated\n");
  fs.writeFileSync(c.state("left-out"), "docs/other.md\n");
  assert.match(sent(c), /held until the next send/);
  sent(c);
  assert.ok(
    ["hq/board.md", "hq/notes/twin.md", "activity/reports/r.md"].every((file) => c.files("state").includes(file)),
  );
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /later line[^]+calm words/);
});
