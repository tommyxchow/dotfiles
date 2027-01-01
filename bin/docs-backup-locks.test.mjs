import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { hold } from "./replace-file.mjs";
import { interrupt } from "./docs-backup-retry.fixture.mjs";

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
test("an expired Git lock is cleared only after taking the system lock", (t) => {
  const c = computer(t);
  sent(c);
  const lock = c.state("docs.git/index.lock");
  fs.writeFileSync(lock, "");
  fs.utimesSync(lock, 1, 1);
  const release = hold(c.state("backup.turn"));
  try {
    assert.equal(c.run("send").code, 1);
    assert.ok(fs.existsSync(lock));
    assert.deepEqual(c.log(), []);
  } finally {
    release();
  }
  c.doc("nav/plan.md", "two");
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
  assert.ok(!fs.existsSync(lock));
});
test("an interrupted write to either exclusion file can be retried after space is freed", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("private.md", "private");
  c.doc("duplicate.md", "private");
  for (const [file, line] of [
    ["left-out-ids", "docs/private.md"],
    ["matched", "docs/private"],
  ]) {
    if (file === "matched") c.doc("private/other.md", "private");
    fs.writeFileSync(c.state("left-out"), `${line}\n`);
    const result = interrupt(
      c,
      `
      const fs = require("node:fs"), write = fs.writeFileSync;
      fs.writeFileSync = (name, ...args) => {
        if (name.endsWith("${file}.json.new")) throw new Error("disk full");
        return write(name, ...args);
      };`,
    );
    assert.equal(result.code, 1);
    assert.match(result.out, /disk full/);
    sent(c);
    assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  }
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
test("a failed lock lookup is reported, while another owner and a fresh legacy lock stop the backup", (t) => {
  const c = computer(t);
  const release = hold(c.state("backup.turn"));
  try {
    assert.equal(c.run("send").code, 1);
    assert.equal(c.run("off").code, 0);
  } finally {
    release();
  }
  assert.equal(c.run("on", "me/copy").code, 0);
  fs.writeFileSync(c.state("lock"), "old sender");
  assert.equal(c.run("send").code, 1);
  assert.equal(c.run("off").code, 0);
  assert.equal(fs.readFileSync(c.state("lock"), "utf8"), "old sender");
  fs.unlinkSync(c.state("lock"));
  assert.equal(c.run("on", "me/copy").code, 0);
  assert.deepEqual(c.heads(), []);
  sent(c);
  hold(c.state("backup.turn"))();
  const busy = interrupt(
    c,
    `
    const fs = require("node:fs"), stat = fs.lstatSync;
    fs.lstatSync = (file, ...args) => {
      if (file === ${JSON.stringify(c.state("lock"))}) throw Object.assign(new Error("busy"), {code:"EBUSY"});
      return stat(file, ...args);
    };`,
  );
  assert.equal(busy.code, 1, busy.out);
  assert.match(c.run("status").out, /Failing since .+: a file is busy or can.t be opened \(EBUSY\)/);
  fs.writeFileSync(c.state("docs.git/refs/heads/main.lock"), "another writer");
  assert.equal(c.run("preview").code, 1);
  assert.equal(fs.readFileSync(c.state("docs.git/refs/heads/main.lock"), "utf8"), "another writer");
});
