// A send that failed or was stopped part way: exclusions, damage and locks.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, unreadable } from "./docs-backup.fixture.mjs";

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
