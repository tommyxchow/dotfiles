// Tests for docs-backup: the activity log, HQ's notes and the retro's trend.
// docs-backup.fixture.mjs has what they share. Run: node --test bin/docs-backup-state.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  DAY,
  HISTORY_FILES,
  KEY,
  LAST_DAY,
  NEXT_DAY,
  at,
  computer,
  day,
  history,
  historyOf,
  isOwnLog,
  lastOf,
  line,
  sent,
  startedOver,
  stillThere,
  unreadable,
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

test("a new work word never erases an older day on GitHub, which only starting over does, and only for that branch", (t) => {
  const c = computer(t);
  history(c);
  c.put("hq/notes/later.md", "quill feather\n");
  sent(c);
  c.put("hq/notes/later.md", "gone from it now\n");
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", title: "quill feather" }) + line({ id: "b", title: "two" }));
  c.put("hq/board.md", "quill feather\n");
  sent(c);
  c.doc("nav/plan.md", "two\n");
  c.words("quill feather");
  const seen = c.run("preview").out;
  assert.match(seen, /^ {2}still in the older days: state\/hq\/board\.md$/m);
  assert.match(seen, /^docs: 1 files on GitHub after the next send, 1 of them new, changed or deleted$/m);
  sent(c);
  const days = () => ["state", "docs"].map((branch) => c.git("rev-list", "--count", branch)),
    old = [`state/activity/${DAY}.jsonl`, "state/hq/board.md", "state/hq/notes/later.md"],
    told = () => c.log().filter(({ by, more }) => by === "docs-backup" && /start-over state/.test(more));
  assert.deepEqual([days(), stillThere(c)], [["3", "2"], old]);
  c.doc("nav/plan.md", "three\n");
  sent(c);
  // The line that told of it is in the log, so that's one more.
  assert.deepEqual(
    [days(), stillThere(c), told().length],
    [["4", "3"], old, 1],
    "it's told once and stays in the status",
  );
  startedOver(c, "state");
  assert.deepEqual([days(), stillThere(c)], [["1", "3"], []]);
  assert.equal(/quill feather/.test(c.git("log", "-p", "state")), false);
  assert.ok(!c.files("state").includes("hq/board.md"));
  // The list going missing would let all of it out, and so would a line that matches nothing or everything.
  const heads = c.git("for-each-ref");
  c.put("hq/board.md", "x\n");
  fs.rmSync(c.state("work-words"));
  assert.match(c.run("send").out, /the list of work words is gone/);
  for (const bad of ["/(/", "/x*/"]) {
    c.words("quill feather", bad);
    assert.match(c.run("send").out, /line 2 of the list of work words isn't a pattern that works/);
  }
  assert.equal(c.git("for-each-ref"), heads);
});

test("a preview names what would go and what stays, and changes nothing on GitHub or in the Activity log", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "work.md": "theirs\n", "key.md": KEY } });
  history(c);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\nstate/hq/closes-archive\n");
  const r = c.run("preview");
  assert.equal(r.code, 0, r.out);
  for (const said of [
    "docs: 1 files on GitHub after the next send, 1 of them new, changed or deleted",
    "  goes: docs/nav/plan.md",
    "  stays: docs/work.md (on the left-out list)",
    "  stays: docs/key.md (GitHub token, line 1)",
    "  goes: state/hq/board.md",
    "  stays: state/hq/closes-archive/nav.md (on the left-out list)",
  ])
    assert.ok(r.out.split("\n").includes(said), `${said} in ${r.out}`);
  assert.equal(r.out.includes(KEY), false);
  assert.deepEqual([c.heads(), c.log().filter(({ by }) => by === "docs-backup")], [[], []]);
  sent(c);
  assert.deepEqual([c.files("docs"), historyOf(c).length], [["nav/plan.md"], HISTORY_FILES.length - 1]);
});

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
  // A word taken off the list lets it all go.
  c.words("another word");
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
  fs.writeFileSync(c.state("left-out"), "");
  sent(c);
  assert.ok(
    ["hq/board.md", "hq/notes/twin.md", "activity/reports/r.md"].every((file) => c.files("state").includes(file)),
  );
  assert.match(lastOf(c, `activity/${NEXT_DAY}.jsonl`), /later line[^]+calm words/);
});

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
