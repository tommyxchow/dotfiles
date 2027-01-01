import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DAY, LAST_DAY, NEXT_DAY, computer, day, history, sent, unreadable } from "./docs-backup.fixture.mjs";

test("two entries with one report stay together, and a work word may start or end with a sign", (t) => {
  const c = computer(t);
  history(c);
  c.words("@quillmark.com", ".zebra.dev", "quill feather");
  c.doc("nav/a.md", `mail someone${"@"}quillmark.com\n`);
  c.doc("nav/b.md", "see app.zebra.dev/x\n");
  c.doc("nav/c.md", "quillmark.com and zebra.dev alone are fine\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day({ id: "a", title: "for quill feather", report: "x.md" }, { id: "b", title: "calm words", report: "x.md" }),
  );
  c.put("activity/reports/x.md", "nothing of note\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/c.md", "nav/plan.md"]);
  assert.equal(/calm words|nothing of note/.test(c.everything()), false);
});

test("a list written another way still knows what moved and which days are gone", (t) => {
  const c = computer(t, {
    docs: {
      "nav/plan.md": "one\n",
      "client a/plan.md": "theirs\n",
      "client a/logo.md": "a logo\n",
      "client a/b.md": "b\n",
    },
  });
  history(c);
  c.words("quill feather");
  fs.writeFileSync(c.state("left-out"), "docs/client a/plan.md\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "for quill feather" },
      { id: "b", title: "file:///C:/me/docs/client%20a/plan.md" },
      { id: "d", title: "d here", report: "d.md" },
    ),
  );
  c.put("activity/reports/d.md", "theirs\n");
  sent(c);
  assert.equal(/client%20a|d here/.test(c.everything()), false);
  fs.mkdirSync(path.join(c.docs, "done"));
  fs.renameSync(path.join(c.docs, "client a", "plan.md"), path.join(c.docs, "done", "x.md"));
  fs.rmSync(c.state(`../activity/${DAY}.jsonl`));
  fs.rmSync(c.state("../activity/reports/d.md"));
  c.put(`activity/${NEXT_DAY}.jsonl`, day(...["a", "b", "d"].map((id) => ({ id, more: `${id}'s later line` }))));
  c.words("/quill/");
  fs.writeFileSync(c.state("left-out"), "docs/client a\n");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.equal(/later line/.test(c.everything()), false);
  // Narrowed again, the file that was only in the folder goes, and the one that moved doesn't.
  fs.writeFileSync(c.state("left-out"), "docs/client a/logo.md\n");
  assert.match(sent(c), /held until the next send/);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  sent(c);
  assert.deepEqual(c.files("docs"), ["client a/b.md", "nav/plan.md"]);
});

test("a report on the list since it was rewritten, and a day that grew before it couldn't be read, keep their entries here", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "a here", report: "a.md" }));
  c.put("activity/reports/a.md", "as it was\n");
  sent(c);
  c.put("activity/reports/a.md", "written over\n");
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "a", more: "a's later line" }));
  fs.writeFileSync(c.state("left-out"), "state/activity/reports/a.md\n");
  sent(c);
  assert.equal(/a's later line/.test(c.everything()), false);
  if (process.getuid?.() === 0) return;
  const grown = c.state(`../activity/${NEXT_DAY}.jsonl`);
  fs.appendFileSync(grown, day({ id: "g", title: "for quill feather" }));
  unreadable(grown);
  c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "g", more: "g's later line" }));
  sent(c);
  unreadable(grown, false);
  assert.equal(/g's later line/.test(c.everything()), false);
});
