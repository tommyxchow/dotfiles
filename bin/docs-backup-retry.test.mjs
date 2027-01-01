import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KEY, computer, sent, startedOver, unreadable } from "./docs-backup.fixture.mjs";

test("an exclusion added during the last GitHub check still stops the push", (t) => {
  const c = computer(t);
  c.doc("late.md", "private at push time");
  fs.appendFileSync(
    path.join(c.remote, "../../gh.cjs"),
    `
    let calls = 0;
    module.exports = () => {
      if (++calls === 2) require("node:fs").writeFileSync(${JSON.stringify(c.state("left-out"))},"docs/late.md\\n");
      return "true";
    };`,
  );
  const result = c.run("send");
  assert.equal(result.code, 1, result.out);
  assert.deepEqual(c.heads(), []);
  sent(c);
  assert.doesNotMatch(c.everything(), /private at push time/);
});

test("status names each picture waiting for packing and each unused picture", (t) => {
  const c = computer(t);
  c.doc("nav/unused.png", "unused");
  c.doc("nav/plan.md", "![picture](new.png)");
  c.doc("nav/new.png", Buffer.alloc(1024 * 1024));
  sent(c);
  const status = c.run("status").out;
  assert.match(status, /docs\/nav\/unused.png \(no doc or log names it, or it can be drawn again\)/);
  assert.match(status, /docs\/nav\/new.png \(not packed yet\)/);
});

test("a moved note edited in place still belongs to the exclusion that knew it", (t) => {
  const c = computer(t);
  c.doc("private.markdown", "# P\nwords");
  fs.writeFileSync(c.state("left-out"), "docs/private.markdown\n");
  sent(c);
  fs.renameSync(path.join(c.docs, "private.markdown"), path.join(c.docs, "gone.md"));
  c.doc("gone.md", "# P\nwords changed");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.match(c.run("status").out, /docs\/gone.md/);
});

test("an unreadable note keeps its last version and lets unrelated files through", (t) => {
  const c = computer(t);
  c.doc("local.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/local.md\n");
  sent(c);
  c.doc("nav/plan.md", "two");
  c.doc("public.txt", "ordinary");
  const held = path.join(c.docs, "nav/plan.md");
  unreadable(held);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:public.txt"), "ordinary");
  assert.match(c.run("status").out, /docs\/nav\/plan.md \(can't be read/);
  unreadable(held, false);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
});

test("a deliberate empty list takes the exact line in the error", (t) => {
  const c = computer(t);
  c.doc("x.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/x.md\n");
  sent(c);
  fs.writeFileSync(c.state("left-out"), "# empty\n");
  const failed = c.run("send");
  assert.equal(failed.code, 1);
  assert.match(failed.out, /\/\/ intentionally empty/);
  fs.writeFileSync(c.state("left-out"), "// intentionally empty\n");
  assert.match(sent(c), /held until the next send/);
  assert.ok(!c.files("docs").includes("x.md"));
  sent(c);
  assert.equal(c.git("show", "docs:x.md"), "private");
});

test("a zero-filled branch recovers only from a verified remote, and other damage stays untouched", (t) => {
  const c = computer(t);
  sent(c);
  const tip = c.state("docs.git/refs/heads/main"),
    head = c.git("rev-parse", "docs");
  c.doc("nav/plan.md", "two");
  const damaged = Buffer.alloc(41);
  damaged[40] = 1;
  fs.writeFileSync(tip, damaged);
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(fs.readFileSync(tip), damaged);
  fs.writeFileSync(tip, Buffer.alloc(41));
  c.github("false");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(fs.readFileSync(tip), Buffer.alloc(41));
  c.github("true");
  sent(c);
  assert.equal(c.git("rev-parse", "docs~1"), head);
});

test("a broken turn file reports the failure once and announces recovery", (t) => {
  const c = computer(t);
  fs.rmSync(c.state("backup.turn"), { force: true });
  fs.mkdirSync(c.state("backup.turn"));
  for (let i = 0; i < 2; i++) assert.equal(c.run("send").code, 1);
  assert.equal(c.log().length, 1);
  assert.match(c.run("status").out, /Failing since /);
  fs.rmdirSync(c.state("backup.turn"));
  sent(c);
  assert.match(c.log().at(-1).title, /reached GitHub again/);
});

test("an expired legacy lock lets the next sender through", (t) => {
  const c = computer(t);
  fs.writeFileSync(c.state("lock"), "old sender");
  fs.utimesSync(c.state("lock"), 1, 1);
  sent(c);
  assert.ok(!fs.existsSync(c.state("lock")));
});

test("starting over keeps the version GitHub had of a file that holds a key now", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "keys/a.md": "clean\n", "work.md": "theirs\n" } });
  sent(c);
  c.doc("keys/a.md", `${KEY}\n`);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  startedOver(c, "docs");
  assert.deepEqual(
    [c.git("show", "docs:keys/a.md"), c.files("docs"), c.git("rev-list", "--count", "docs")],
    ["clean", ["keys/a.md", "nav/plan.md"], "1"],
  );
});

test("a failed send is told once, and says when one goes through again", (t) => {
  const c = computer(t),
    away = `${c.remote}.away`;
  fs.renameSync(c.remote, away);
  for (let i = 0; i < 2; i++) assert.equal(c.run("send").code, 1);
  assert.deepEqual(
    c.log().map((line) => line.title),
    ["The daily copy of your docs didn't reach GitHub"],
  );
  assert.match(c.run("status").out, / Failing since /);
  fs.renameSync(away, c.remote);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  assert.deepEqual(
    [c.log().length, new Set(c.log().map((line) => line.id)).size, c.log().at(-1).title],
    [2, 1, "The daily copy of your docs reached GitHub again"],
  );
});

test("a send that was killed at any point is made up for by the next, but another computer's branch is left alone", (t) => {
  const c = computer(t);
  sent(c);
  // Killed in the middle of a git command, or after a commit and before its push.
  for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock"])
    fs.writeFileSync(path.join(c.state("docs.git"), name), "");
  c.doc("nav/plan.md", "two\n");
  assert.equal(c.run("send").code, 1);
  for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock"])
    fs.unlinkSync(path.join(c.state("docs.git"), name));
  sent(c);
  const confirmed = c.git("rev-parse", "docs");
  c.git("update-ref", "refs/heads/docs", "docs~1");
  c.doc("nav/plan.md", "three\n");
  assert.match(c.run("send").out, /start-over docs/);
  c.git("update-ref", "refs/heads/docs", confirmed);
  sent(c);
  assert.deepEqual([c.git("show", "docs:nav/plan.md"), c.git("rev-list", "--count", "docs")], ["three", "3"]);
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "two");
  const theirs = c.git(
    "-c",
    "user.name=x",
    "-c",
    "user.email=x@localhost",
    "commit-tree",
    "-m",
    "another computer's",
    "docs^{tree}",
  );
  c.git("update-ref", "refs/heads/docs", theirs);
  assert.match(c.run("send").out, /isn't from this computer/);
  assert.equal(c.git("rev-parse", "docs"), theirs);
});

test("a copy that lost its own branch goes on from GitHub's, and one without the older days never writes over them", (t) => {
  const c = computer(t),
    here = (...args) =>
      execFileSync("git", ["--git-dir", c.state("docs.git"), ...args], { encoding: "utf8", env: c.env });
  sent(c);
  c.doc("nav/plan.md", "two\n");
  sent(c);
  here("update-ref", "-d", "refs/heads/main");
  c.doc("nav/plan.md", "three\n");
  sent(c);
  assert.deepEqual([c.git("rev-list", "--count", "docs"), c.git("show", "docs~2:nav/plan.md")], ["3", "one"]);
  // Half written, as a power cut can leave it.
  fs.writeFileSync(c.state("docs.git/refs/heads/main"), "");
  c.doc("nav/plan.md", "four\n");
  sent(c);
  assert.deepEqual([c.git("rev-list", "--count", "docs"), c.git("show", "docs~3:nav/plan.md")], ["4", "one"]);
  // As one that was stopped halfway through starting over.
  const alone = here(
      "-c",
      "user.name=x",
      "-c",
      "user.email=x@localhost",
      "commit-tree",
      "-m",
      "x",
      "main^{tree}",
    ).trim(),
    head = c.git("rev-parse", "docs");
  here("update-ref", "refs/heads/main", alone);
  c.doc("nav/plan.md", "five\n");
  sent(c);
  assert.equal(c.git("rev-parse", "docs~1"), head);
  startedOver(c, "docs");
});
