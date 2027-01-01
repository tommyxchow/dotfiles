import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PROJECT, computer, sent } from "./docs-backup.fixture.mjs";

test("a computer it wasn't switched on for sends nothing, by a turn's end or by hand", (t) => {
  const c = computer(t, { on: false });
  c.doc("nav/plan.md", "two\n");
  c.turn();
  assert.equal(c.run("send").out, "docs-backup is off on this computer, so nothing was sent.\n");
  assert.equal(fs.existsSync(c.state("")), false, "a send would have left its folder");
  assert.equal(c.asked(), false);
  assert.deepEqual(c.heads(), []);
});

test("a home folder copied from a computer it's on for sends nothing, and puts nothing in Herdr", (t) => {
  const c = computer(t),
    on = JSON.parse(fs.readFileSync(c.state("on.json"), "utf8"));
  fs.writeFileSync(c.state("on.json"), JSON.stringify({ ...on, machine: "another computer's" }));
  fs.rmSync(path.join(path.dirname(path.dirname(c.remote)), "asked"));
  for (let i = 0; i < 2; i++)
    assert.deepEqual(c.run("send"), {
      code: 1,
      out: "docs-backup: it was switched on for another computer, so nothing was sent from this one\n",
    });
  assert.equal(c.asked(), false);
  assert.deepEqual(c.heads(), []);
  assert.match(c.run("status").out, /^Off on this computer: it isn't the one it was switched on for/);
  assert.deepEqual([c.log(), fs.existsSync(c.state("trouble.json"))], [[], false]);
});

test("what a copied home folder brings along can't write over the first computer's copy", (t) => {
  const c = computer(t);
  sent(c);
  const heads = c.git("for-each-ref"),
    refused = /holds is another computer's, so nothing was sent/;
  // The folder came along and knows every commit on GitHub, so only what it was made on tells the two apart.
  for (const part of ["docs.git", "memory.git"])
    fs.writeFileSync(path.join(c.state(part), "made-on"), "another computer's");
  c.doc("nav/plan.md", "work's\n");
  assert.match(c.run("send").out, refused);
  assert.equal(c.run("off").code, 0);
  assert.match(c.run("on", "me/copy").out, refused);
  assert.equal(fs.existsSync(c.state("on.json")), false);
  // One that says nothing is from before folders did, and is this computer's only while it's switched on here.
  fs.rmSync(path.join(c.state("docs.git"), "made-on"));
  fs.rmSync(path.join(c.state("memory.git"), "made-on"));
  assert.match(c.run("on", "me/copy").out, refused);
  // Started fresh, it's refused by what is on GitHub, even in a branch this computer has nothing for.
  fs.rmSync(c.state(""), { recursive: true });
  assert.match(c.run("on", "me/copy").out, /the docs branch on GitHub isn't from this computer/);
  c.git("update-ref", "-d", "refs/heads/docs");
  assert.match(c.run("on", "me/copy").out, /the memory branch on GitHub isn't from this computer/);
  assert.equal(fs.existsSync(c.state("on.json")), false);
  assert.equal(
    c.git("for-each-ref"),
    heads
      .split("\n")
      .filter((line) => !line.endsWith("/docs"))
      .join("\n"),
  );
});

test("one branch from another computer stops all of them, before any is sent", (t) => {
  const c = computer(t);
  c.put("hq/board.md", "mine\n");
  const tree = execFileSync("git", ["--git-dir", c.remote, "mktree"], { input: "", encoding: "utf8" }).trim();
  c.git(
    "update-ref",
    "refs/heads/state",
    c.git("-c", "user.name=x", "-c", "user.email=x@localhost", "commit-tree", "-m", "x", tree),
  );
  assert.match(c.run("send").out, /the state branch on GitHub isn't from this computer/);
  assert.deepEqual(c.heads(), ["state"]);
});

test("a repo that isn't private gets nothing, when it's switched on and later", (t) => {
  const c = computer(t, { on: false });
  for (const says of ["false", "", "null"]) {
    c.github(says);
    assert.match(c.run("on", "me/copy").out, /^docs-backup: GitHub doesn't say me\/copy is private/);
    assert.equal(fs.existsSync(c.state("on.json")), false);
  }
  c.github("true");
  assert.equal(c.run("on", "me/copy").code, 0);
  c.github("false");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.heads(), []);
});

test("every doc and note comes back from a clone as the header says, and nothing else from Claude Code's folder", (t) => {
  const picture = Buffer.from([137, 80, 0, 13, 10, 255]);
  const c = computer(t, {
    docs: {
      "nav/plan.md": "one\r\ntwo\r\n",
      "nav/unix.md": "one\ntwo\n",
      "nav/pictures.md": "![a shot](shot.png)\n",
      "nav/shot.png": picture,
      "é x.md": "y",
      "nav/clip.mp4": "video",
      "phone/copy.pdf": "p",
      ".gitignore": "*.md\n",
      ".gitattributes": "* text eol=crlf\n",
      "node_modules/x.js": "x",
      ".github/workflows/x.yml": "on: push\n",
    },
  });
  const before = fs.statSync(c.noteFile("MEMORY.md"));
  assert.equal(
    sent(c),
    "Sent to me/copy: 8 docs files, 1 memory notes, and 0 files of the activity log and HQ's notes.\n",
  );
  assert.ok(!c.files("docs").includes("phone/copy.pdf"));
  const clone = (branch) => {
    const to = path.join(path.dirname(c.remote), branch);
    c.clone(branch, to);
    return (file) => fs.readFileSync(path.join(to, file));
  };
  const docs = clone("docs"),
    memory = clone("memory");
  assert.equal(c.git("show", "docs:nav/unix.md"), "one\ntwo");
  assert.deepEqual(docs("nav/shot.png"), picture);
  assert.equal(docs("é x.md").toString(), "y");
  assert.equal(memory(`${PROJECT}/memory/MEMORY.md`).toString(), "- a note\n");
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.deepEqual(
    [fs.statSync(c.noteFile("MEMORY.md")).ino, fs.lstatSync(path.dirname(c.noteFile("x"))).isSymbolicLink()],
    [before.ino, false],
  );
  // The .gitattributes among these docs changes line ends in any clone, so the stored bytes are what counts for them.
  assert.equal(
    execFileSync("git", ["--git-dir", c.remote, "cat-file", "blob", "docs:nav/plan.md"]).toString(),
    "one\r\ntwo\r\n",
  );
});

test("a clone made as the header says keeps every line end, with Git for Windows' own setting on", (t) => {
  const c = computer(t, { docs: { "a.md": "one\ntwo\n", "b.md": "one\r\ntwo\r\n" } }),
    to = path.join(path.dirname(c.remote), "back");
  sent(c);
  c.clone("docs", to);
  assert.deepEqual(
    ["a.md", "b.md"].map((file) => fs.readFileSync(path.join(to, file), "utf8")),
    ["one\ntwo\n", "one\r\ntwo\r\n"],
  );
});

test("each send adds one commit that names no file, and a deleted note stays in the older one", (t) => {
  const c = computer(t, { notes: { "MEMORY.md": "- a note\n", "old.md": "old\n" } });
  sent(c);
  c.doc("nav/plan.md", "two\n");
  fs.rmSync(c.noteFile("old.md"));
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "one");
  assert.deepEqual(c.files("memory"), [`${PROJECT}/memory/MEMORY.md`]);
  assert.equal(c.git("show", `memory~1:${PROJECT}/memory/old.md`), "old");
  assert.equal(
    sent(c),
    "Sent to me/copy: 1 docs files, 1 memory notes, and 0 files of the activity log and HQ's notes.\n",
  );
  assert.deepEqual(c.git("log", "--format=%an %B", "docs").split(/\n+/), [
    "docs-backup 1 file changed",
    "docs-backup 1 file changed",
  ]);
});
