import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  DAY,
  HISTORY_FILES,
  KEY,
  NEXT_DAY,
  at,
  computer,
  history,
  historyOf,
  isOwnLog,
  line,
  sent,
} from "./docs-backup.fixture.mjs";

test("the activity log, HQ's notes and the retro's trend come back whole, and nothing else of ~/.local/state goes", (t) => {
  const c = computer(t);
  history(c);
  sent(c);
  assert.deepEqual(historyOf(c), HISTORY_FILES);
  const home = path.join(path.dirname(c.remote), "new"),
    back = path.join(home, ".local", "state");
  c.clone("state", back);
  for (const file of HISTORY_FILES)
    assert.deepEqual(fs.readFileSync(path.join(back, file)), fs.readFileSync(c.state(`../${file}`)), file);
  const read = spawnSync(process.execPath, [at("./activity.mjs"), "--json", DAY], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "" },
  });
  assert.equal(read.status, 0, read.stderr);
  // Only what changed goes up next.
  c.put("hq/board.md", "# Board\n- new\n");
  sent(c);
  assert.deepEqual(c.git("log", "-1", "--format=", "--name-only", "state").split("\n"), ["hq/board.md"]);
});

test("an entry about work stays here with its later lines and its report, however it's written, and its day still goes", (t) => {
  const c = computer(t);
  history(c);
  c.words("# a comment", "Quill Feather", "/^SCROLL \\d+/");
  const day = [
    { id: "a", title: "fine", report: "a.md" },
    { id: "b", title: "about QUILL  feather", report: "b.md" },
    { id: "c", more: "first\nquill feather starts a line" },
    { id: "d", more: "first\nSCROLL 12 from there" },
    { id: "e", more: JSON.stringify({ nested: "x\nquill feather" }) },
    { id: "f", more: "Quillfeathers and a SCROLL 12 inside a line are other words" },
    { id: "g", more: "ticket QF" + "X-1234 is one" },
    { id: "h", more: "a login at someone@quill" + "feather-corp.com" },
  ];
  const text = `${day.map(line).join("")}{"id":"cut","title":"cut o`;
  c.put(`activity/${DAY}.jsonl`, text);
  c.put(
    `activity/${NEXT_DAY}.jsonl`,
    line({ id: "b", more: "its later line says no such word" }) + line({ id: "z", title: "fine too" }),
  );
  c.put("activity/reports/b.md", "nothing of note\n");
  c.put("hq/notes/quill feather.md", "only its name says it\n");
  c.put("hq/notes/brief.md", "one\nwith quill\nfeather over two lines\n");
  c.put("hq/notes/shot.png", "a picture");
  c.put("hq/notes/wide.txt", Buffer.from("quill feather", "utf16le"));
  c.doc("nav/theirs.md", "for Quill Feather\n");
  sent(c);
  const ids = (file) =>
    [...c.git("show", `state:activity/${file}.jsonl`).matchAll(/"id":"(\w+)"/g)].map(([, id]) => id);
  assert.deepEqual([ids(DAY), ids(NEXT_DAY)], [["a", "f"], ["z"]]);
  assert.deepEqual(historyOf(c), [`activity/${DAY}.jsonl`, `activity/${NEXT_DAY}.jsonl`, ...HISTORY_FILES.slice(1)]);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.equal(fs.readFileSync(c.state(`../activity/${DAY}.jsonl`), "utf8"), text, "the log itself is only read");
  assert.equal(/quill\s+feather|someone@|its later line/i.test(c.everything()), false);
  const status = c.run("status").out;
  for (const name of [
    `state/activity/${DAY}.jsonl (7 of its 9 lines: about work, email, ticket id)`,
    `state/activity/${NEXT_DAY}.jsonl (1 of its 2 lines)`,
    "state/activity/reports/b.md (the report of a line that stays here)",
    "state/hq/notes/brief.md (about work, line 2)",
    "state/hq/notes/shot.png (a picture, which can't be checked)",
    "state/hq/notes/wide.txt (not a text, so it can't be checked)",
  ])
    assert.ok(status.includes(name), `${name} in ${status}`);
  const told = fs
    .readdirSync(c.state("../activity"))
    .filter(isOwnLog)
    .flatMap((name) =>
      fs
        .readFileSync(c.state(`../activity/${name}`), "utf8")
        .trim()
        .split("\n"),
    );
  assert.equal(told.length, 1, "what stays here as it should is only in the status");
  assert.match(JSON.parse(told[0]).more, /^docs\/nav\/theirs\.md \(about work, line 1\)/);
  assert.match(
    c.run("allow", "docs/nav/theirs.md").out,
    /still stays here: about work on line 1\. A word on your list of work words can't be allowed/,
  );
});

test("a key in the log keeps its line here and is told of without it, once", (t) => {
  const c = computer(t);
  history(c);
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", more: `token ${KEY}` }) + line({ id: "b", title: "two" }));
  for (let i = 0; i < 2; i++) sent(c);
  assert.equal(c.everything().includes(KEY), false);
  assert.match(c.git("show", `state:activity/${DAY}.jsonl`), /"two"/);
  const told = c.log().filter(({ by }) => by === "docs-backup");
  assert.equal(told.length, 1);
  assert.match(told[0].more, /^state\/activity\/[\d-]+\.jsonl \(1 of its 2 lines: GitHub token\)/);
  assert.equal(c.run("allow", `state/activity/${DAY}.jsonl`).code, 0);
  sent(c);
  assert.ok(c.git("show", `state:activity/${DAY}.jsonl`).includes(KEY));
});

test("a file held back by name stays here after it's filed away under another", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/closes/seen/theirs.md", "a note from there\n");
  c.put("hq/closes/seen/empty.md", "");
  fs.writeFileSync(c.state("left-out"), "state/hq/closes/seen/theirs.md\nstate/hq/closes/seen/empty.md\n");
  sent(c);
  fs.renameSync(c.state("../hq/closes/seen/theirs.md"), c.state("../hq/closes-archive/theirs-2026_seen.md"));
  c.put("hq/closes/other.md", "");
  sent(c);
  assert.equal(c.everything().includes("a note from there"), false);
  assert.deepEqual(
    c.files("state").filter((file) => /theirs|other/.test(file)),
    ["hq/closes/other.md"],
  );
});
