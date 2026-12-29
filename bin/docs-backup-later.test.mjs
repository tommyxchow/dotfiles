// Tests for docs-backup: what changes after it was sent.
// docs-backup.fixture.mjs has what they share. Run: node --test bin/docs-backup-later.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  DAY,
  KEY,
  LAST_DAY,
  NEXT_DAY,
  at,
  computer,
  day,
  history,
  lastOf,
  line,
  sent,
  startedOver,
  stillThere,
  unreadable,
} from "./docs-backup.fixture.mjs";
import { withNote } from "../plugins/tc/skills/uat/picture.mjs";
import { photo, shades } from "./docs-pictures.fixture.mjs";
import { blobId, packPng, shrinkPictures } from "./docs-pictures.mjs";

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

test("a send that failed right after its commit is looked through again by the next", (t) => {
  const c = computer(t);
  history(c);
  c.words("quill feather");
  c.put("hq/notes/later.md", "for quill feather\n");
  sent(c);
  c.words("");
  fs.rmSync(c.state("seen-state.json"));
  fs.mkdirSync(c.state("seen-state.json"));
  assert.equal(c.run("send").code, 1);
  fs.rmdirSync(c.state("seen-state.json"));
  c.words("quill feather");
  sent(c);
  assert.deepEqual(stillThere(c), ["state/hq/notes/later.md"]);
  startedOver(c, "state");
  assert.equal(c.git("log", "-p", "state").includes("for quill feather"), false);
});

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

test("an entry that went while its file was off the list is known to be in the older days, even after a send that failed", (t) => {
  const c = computer(t);
  history(c);
  c.doc("client/plan.md", "x\n");
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "see docs/client/plan.md" }));
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  fs.writeFileSync(c.state("left-out"), "");
  fs.rmSync(c.state("seen-state.json"));
  fs.mkdirSync(c.state("seen-state.json"));
  assert.equal(c.run("send").code, 1);
  fs.rmdirSync(c.state("seen-state.json"));
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  assert.deepEqual(stillThere(c), ["docs/client/plan.md", `state/activity/${DAY}.jsonl`]);
  assert.equal(lastOf(c, `activity/${DAY}.jsonl`).includes("see docs/client"), false);
});

test("a change to what looks for work words has everything looked through again", (t) => {
  const c = computer(t),
    dir = path.join(path.dirname(c.docs), "bin");
  history(c);
  // With what they load.
  const others = [
    "docs-pictures.mjs",
    "replace-file.mjs",
    "../herdr-app/mods/tc-side/replace-file.mjs",
    "../herdr-app/fresh-engine.mjs",
    "../herdr-app/shared/markdown.js",
    "../herdr-app/mods/tc-docs/png.mjs",
  ];
  for (const name of ["docs-backup.mjs", "leak-check.mjs", "when-away.mjs", ...others]) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.copyFileSync(at(`./${name}`), path.join(dir, name));
  }
  const rules = () => {
    const r = spawnSync(process.execPath, [path.join(dir, "docs-backup.mjs"), "send"], {
      encoding: "utf8",
      env: c.env,
    });
    assert.match(r.stdout + r.stderr, /^Sent to /);
    return JSON.parse(fs.readFileSync(c.state("checked.json"), "utf8")).state;
  };
  const seen = [rules()];
  for (const name of ["docs-backup.mjs", "leak-check.mjs"]) {
    fs.appendFileSync(path.join(dir, name), "// changed\n");
    seen.push(rules());
  }
  assert.equal(new Set(seen).size, 3);
});

test("a working picture stays here until a doc names it, and goes from the copy once none does", (t) => {
  const c = computer(t, {
      docs: {
        "nav/plan.md": "![a sheet](sheet.png)\n",
        "nav/sheet.png": "a sheet",
        "nav/sheet-light.png": withNote(photo(4, 4, shades), { theme: "light" }),
        "nav/other-light.png": "a photo of the light theme",
        "nav/spec.mjs": 'export default { rows: [[{ img: "source.png" }]] };\n',
        "nav/source.png": "a source",
        "nav/spare.png": "a spare",
        "nav/photo.jpg": "a photo",
        "nav/card/dark-big.png": "a card",
      },
    }),
    pictures = () => c.files("docs").filter((file) => /\.(?:png|jpg)$/.test(file));
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "see nav/other-light.png" }));
  sent(c);
  assert.deepEqual(pictures(), ["nav/card/dark-big.png", "nav/other-light.png", "nav/photo.jpg", "nav/sheet.png"]);
  assert.match(c.run("status").out, /Only here: 3 pictures no doc or log names, or that can be drawn again\./);
  c.doc("nav/plan.md", "![a sheet](spare.png)\n");
  sent(c);
  assert.deepEqual(pictures(), ["nav/card/dark-big.png", "nav/other-light.png", "nav/photo.jpg", "nav/spare.png"]);
  assert.ok(fs.existsSync(path.join(c.docs, "nav/sheet.png")));
});

test("a picture that must stay here is known once it's packed, and one taken off the list goes", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![a](a.png) ![b](b.png) ![c](c.png)\n" } }),
    held = photo(300, 200, shades),
    free = photo(200, 300, shades),
    settled = (file) => fs.utimesSync(path.join(c.docs, file), new Date(0), new Date(0)),
    pictures = () => c.files("docs").filter((file) => file.endsWith(".png"));
  c.doc("held/a.png", held);
  c.doc("held/c.png", free);
  c.put("docs-backup/left-out", "docs/held\n");
  sent(c);
  assert.deepEqual(pictures(), []);
  // Another copy of it is packed only after the first is gone.
  fs.rmSync(path.join(c.docs, "held/a.png"));
  c.doc("nav/b.png", held);
  settled("nav/b.png");
  settled("held/c.png");
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  assert.ok(fs.statSync(path.join(c.docs, "nav/b.png")).size < held.length / 2);
  assert.deepEqual(pictures(), []);
  c.doc("held/plan.md", "a plan\n");
  c.put("docs-backup/left-out", "docs/held/plan.md\n");
  sent(c);
  assert.deepEqual(pictures(), ["held/c.png"]);
});

test("a picture that must stay here is known when it's packed in the middle of a send", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![x](x.png)\n" } }),
    held = photo(300, 200, shades),
    packed = await packPng(held);
  c.doc("held/a.png", held);
  c.doc("nav/x.png", held);
  fs.utimesSync(path.join(c.docs, "nav/x.png"), new Date(0), new Date(0));
  c.put("docs-backup/left-out", "docs/held\n");
  // What answers for `gh` runs in the send itself, so it can pack the picture right after the list was gone through.
  fs.appendFileSync(
    path.join(c.remote, "../../gh.cjs"),
    `const fs = require("node:fs"), rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  if (!to.endsWith("left-out-ids.json")) return;
  fs.mkdirSync(${JSON.stringify(c.state("../docs-pictures"))}, { recursive: true });
  fs.writeFileSync(${JSON.stringify(c.state("../docs-pictures/was.json"))}, ${JSON.stringify(JSON.stringify({ [blobId(packed)]: [blobId(held)] }))});
  fs.writeFileSync(${JSON.stringify(path.join(c.docs, "nav/x.png"))}, Buffer.from("${packed.toString("base64")}", "base64"));
};\n`,
  );
  sent(c);
  assert.deepEqual(fs.readFileSync(path.join(c.docs, "nav/x.png")), packed);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test("a new picture goes once it's packed, and a send doesn't wait for that", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![a](a.png)\n" } }),
    settle = () => fs.utimesSync(path.join(c.docs, "nav/a.png"), new Date(), new Date(Date.now() - 3600_000)),
    size = () => Number(c.git("cat-file", "-s", "docs:nav/a.png"));
  c.doc("nav/a.png", photo(300, 200, shades));
  settle();
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.match(c.run("status").out, /Not sent yet: 1 new picture until packed, three days at most\./);
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  const first = size();
  assert.equal(first, fs.statSync(path.join(c.docs, "nav/a.png")).size);
  // Drawn again, GitHub keeps the one it had until the new one is packed.
  c.doc("nav/a.png", photo(400, 200, shades));
  settle();
  sent(c);
  assert.equal(size(), first);
  // Neither does a look at what would go, while it's left out.
  fs.writeFileSync(c.state("left-out"), "docs/nav/a.png\n");
  assert.equal(c.run("preview").code, 0);
  fs.rmSync(c.state("left-out"));
  sent(c);
  assert.equal(size(), first);
  // One that's been through goes at once under its folder's new name.
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  fs.renameSync(path.join(c.docs, "nav"), path.join(c.docs, "nav2"));
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav2/a.png", "nav2/plan.md"]);
});

test("a repo that gets big is told of once", (t) => {
  const c = computer(t),
    told = () => c.log().filter(({ title }) => /is at 4\.5 GB/.test(title)).length;
  c.github(`true ${4.5 * 1024 * 1024}`);
  sent(c);
  sent(c);
  assert.equal(told(), 1);
  assert.match(c.run("status").out, /GitHub had 4\.5 GB of it/);
});
