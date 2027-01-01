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
  startedOver,
  stillThere,
} from "./docs-backup.fixture.mjs";

test("an entry and its report stay together, whichever of the two is about work and whenever it's found out", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put(
    `activity/${DAY}.jsonl`,
    day(
      { id: "a", title: "calm words", report: "a.md" },
      { id: "b", title: "later", report: "b.md" },
      { id: "z", title: "fine" },
    ),
  );
  c.put("activity/reports/a.md", "it was for quill feather\n");
  c.put("activity/reports/b.md", "b's whole story\n");
  sent(c);
  assert.equal(c.everything().includes("calm words"), false, "its report is about work");
  assert.ok(c.files("state").includes("activity/reports/b.md"));
  // A later line says what b was about, so all of it goes from the copy, and from the older days once they do.
  c.put(`activity/${NEXT_DAY}.jsonl`, day({ id: "b", more: "for quill feather" }));
  sent(c);
  assert.equal(lastOf(c, `activity/${DAY}.jsonl`).includes('"later"'), false);
  assert.deepEqual(stillThere(c), [`state/activity/${DAY}.jsonl`, "state/activity/reports/b.md"]);
  startedOver(c, "state");
  const log = c.git("log", "-p", "state");
  for (const gone of ["b's whole story", '"later"']) assert.equal(log.includes(gone), false, gone);
  assert.match(c.run("status").out, /state\/activity\/reports\/b\.md \(the report of a line that stays here\)/);
  // The day that said so is let go after a while, or can't be read, and b still stays.
  fs.rmSync(c.state(`../activity/${NEXT_DAY}.jsonl`));
  c.put(`activity/${LAST_DAY}.jsonl`, day({ id: "b", title: "carried on" }, { id: "y", title: "fine too" }));
  sent(c);
  assert.equal(/carried on|b's whole story/.test(c.git("log", "-p", "state")), false);
  assert.match(lastOf(c, `activity/${LAST_DAY}.jsonl`), /fine too/);
  // A day that grew is looked through again.
  fs.appendFileSync(c.state(`../activity/${LAST_DAY}.jsonl`), day({ id: "x", title: "more for quill feather" }));
  sent(c);
  assert.equal(c.git("log", "-p", "state").includes("more for quill"), false);
  // A word taken off the list still protects one complete send.
  c.words("another word");
  sent(c);
  assert.doesNotMatch(lastOf(c, `activity/${LAST_DAY}.jsonl`), /carried on/);
  sent(c);
  assert.match(lastOf(c, `activity/${LAST_DAY}.jsonl`), /carried on/);
});

test("a work word is found however a name is written, and in a list or a file PowerShell wrote", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather", "Quillmark", "caf\u00e9zebra", '/says "zebra"/');
  const ways = [
    "quill-feather-login",
    "quill_feather",
    "theQuillFeatherApp",
    "quill%20feather",
    "x%2Fquillmark",
    "\u001b[31mquillmark\u001b[0m",
    "QUILLMARK",
    "com.quill.feather.app",
    "q=quill+feather",
    "quill/feather",
    "**Quill** Feather",
    "quill&nbsp;feather",
    "quill\u200bfeather",
    "'quill' 'feather'",
    "quillfeather2",
    "cafe\u0301zebra",
    'he says \\"zebra\\" now',
  ];
  for (const [i, way] of ways.entries()) c.put(`hq/notes/n${i}.md`, `a ${way} b\n`);
  c.put("hq/notes/quill-feather.md", "fine\n");
  c.put("hq/notes/fine.md", "quillmarks and a quill, feathers\n");
  c.put(
    `activity/${DAY}.jsonl`,
    day(...ways.map((way, i) => ({ id: `n${i}`, title: way })), { id: "z", title: "fine" }),
  );
  c.doc("nav/wide.md", Buffer.from("for quill feather", "utf16le"));
  sent(c);
  assert.deepEqual(
    c.files("state").filter((file) => /notes/.test(file)),
    ["hq/notes/deep/plan.txt", "hq/notes/fine.md"],
  );
  assert.deepEqual(
    [...lastOf(c, `activity/${DAY}.jsonl`).matchAll(/"id":"(\w+)"/g)].map(([, id]) => id),
    ["z"],
  );
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  fs.writeFileSync(c.state("work-words"), Buffer.from("quill feather\r\n", "utf16le"));
  assert.match(c.run("send").out, /the list of work words isn't plain text, so nothing was sent/);
});
