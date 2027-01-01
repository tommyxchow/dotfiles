import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { computer, sent } from "./docs-backup.fixture.mjs";

const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);

test("Activity keeps a listed path's Windows short spellings and their reports here", (t) => {
  const c = computer(t);
  c.doc("Private Talks/plan.md", "draft");
  list(c, "docs/Private Talks/plan.md");
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  c.put(
    `activity/${day}.jsonl`,
    [
      { id: "a", title: "wrote docs\\PRIVAT~1\\plan.md today", report: "a.md" },
      { id: "b", title: "wrote docs/Private Talks/plan.md today" },
      { id: "c", title: "ordinary note" },
    ]
      .map((entry) => JSON.stringify(entry))
      .join("\n") + "\n",
  );
  c.put("activity/reports/a.md", "private report");
  sent(c);
  assert.doesNotMatch(c.everything(), /wrote docs|private report/);
  assert.match(c.everything(), /ordinary note/);
});

test("Activity checks the listed full path before and after reading JSON whitespace", (t) => {
  const c = computer(t);
  c.doc("notes/x.md", "private");
  list(c, "docs/notes/x.md");
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const entries = [
    { id: "split", title: "docs\notes\\x.md", report: "split.md" },
    { id: "safe", title: "unrelated" },
  ];
  c.put(`activity/${day}.jsonl`, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  c.put("activity/reports/split.md", "private report");
  sent(c);
  assert.equal(c.git("show", `state:activity/${day}.jsonl`), JSON.stringify(entries[1]));
  assert.doesNotMatch(c.everything(), /private report/);
});

test("a short name with an apostrophe or without a slash stays local", (t) => {
  const c = computer(t);
  c.doc("Private Talks/plan.md", "draft");
  list(c, "docs/Private Talks/plan.md");
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const entries = ["docs/JOHN'S~1", "PRIVAT~1", "unrelated"].map((title, i) => ({ id: `entry-${i}`, title }));
  c.put(`activity/${day}.jsonl`, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  sent(c);
  assert.equal(c.git("show", `state:activity/${day}.jsonl`), JSON.stringify(entries[2]));
});

test("Activity sends estimates when nothing is left out", (t) => {
  const c = computer(t);
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const entries = [
    { id: "estimate", title: "took ~30 s" },
    { id: "other", title: "ordinary" },
  ];
  const text = entries.map((entry) => JSON.stringify(entry)).join("\n");
  c.put(`activity/${day}.jsonl`, `${text}\n`);
  sent(c);
  assert.equal(c.git("show", `state:activity/${day}.jsonl`), text);
});

test("Activity holds ambiguous short names and makes exceptions only for known Git refs", (t) => {
  const c = computer(t);
  c.doc("Private Talks/plan.md", "draft");
  c.doc("head.reviews/salary.md", "draft");
  list(c, "docs/Private Talks/plan.md", "docs/head.reviews");
  const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const held = [
    "`docs/PRIVAT~1`",
    "(docs/PRIVAT~1)",
    "docs/PRIVAT~1,",
    "docs/PRIVAT~1:",
    "[plan](docs/PRIVAT~1)",
    "PRIVAT~1/plan.md",
    "docs%2FPRIVAT~1.TXT!",
    "docs\\PRIVAT~1)",
    "docs\\nav~1",
    "10~20",
    "feature~2",
    "docs/main~1",
    "other/main~1",
    "HEAD~1 and PRIVAT~1",
    "abcdef~1",
    "docs/PRIVAT~1x",
    "docs/PRIVAT~1_2",
    "docs/PRIVAT~1-more",
    "docs/PRIVAT~1文",
    "HEAD~1\\salary.md",
    "HEAD~1/salary.md",
    '"HEAD~1/salary.md"',
    "[HEAD~1/salary.md]",
    "HEAD~1.REV",
    "main~1/salary.md",
    "origin/main~1.rev/x.md",
    "docs/(HEAD~1/x",
    "HEAD~12.2",
    "main~12.文",
  ];
  const free = [
    "HEAD~1",
    "@~2",
    "change\nHEAD~1",
    "main~1",
    "origin/main~1",
    "abcdef0~1",
    `${"a".repeat(40)}~3`,
    "HEAD~1..HEAD",
    "HEAD~1.",
    "HEAD~1:bin/a.mjs",
    "main~12,",
    '"HEAD~1"',
  ];
  const entries = [...held, ...free].map((title, i) => ({ id: `entry-${i}`, title }));
  entries.push({ id: "report", title: "see report", report: "private.md" });
  c.put("activity/reports/private.md", "[plan](docs/PRIVAT~1)");
  c.put(`activity/${day}.jsonl`, entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  sent(c);
  const titles = c
    .git("show", `state:activity/${day}.jsonl`)
    .split("\n")
    .map((line) => JSON.parse(line).title);
  const notices = c.log().filter(({ by }) => by === "docs-backup");
  assert.deepEqual(titles, free);
  assert.ok(!c.files("state").includes("activity/reports/private.md"));
  assert.match(JSON.stringify(notices), /short path/);
  assert.doesNotMatch(JSON.stringify(notices), /PRIVAT~1|Private Talks/);
});

test("Activity gives one count per release and no names", (t) => {
  const c = computer(t);
  c.doc("private-a.md", "first");
  c.doc("private-b.md", "second");
  list(c, "docs/private-a.md", "docs/private-b.md");
  sent(c);
  list(c, "// intentionally empty");
  assert.equal(c.run("preview").code, 0);
  assert.deepEqual(c.log(), []);
  sent(c);
  assert.equal(c.log().length, 1);
  assert.match(c.log()[0].title, /2 .*removed/);
  assert.doesNotMatch(JSON.stringify(c.log()), /private-[ab]/);
  sent(c);
  assert.equal(c.log().length, 1);
});
