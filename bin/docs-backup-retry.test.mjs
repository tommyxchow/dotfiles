import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { KEY, computer, sent, startedOver } from "./docs-backup.fixture.mjs";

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
  sent(c);
  c.git("update-ref", "refs/heads/docs", "docs~1");
  c.doc("nav/plan.md", "three\n");
  sent(c);
  assert.deepEqual([c.git("show", "docs:nav/plan.md"), c.git("rev-list", "--count", "docs")], ["three", "3"]);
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
