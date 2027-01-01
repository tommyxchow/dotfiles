import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, startedOver } from "./docs-backup.fixture.mjs";
import { list, local } from "./docs-backup-guards.fixture.mjs";

test("Finder metadata stays out even when it names private files", (t) => {
  const c = computer(t);
  c.doc("nav/.DS_Store", "private Finder metadata");
  c.note(".DS_Store", "private Finder metadata");
  c.put("hq/notes/.DS_Store", "private Finder metadata");
  sent(c);
  assert.doesNotMatch(c.everything(), /private Finder metadata|\.DS_Store/);
});
for (const damage of ["empty", "zero-filled"])
  test(`a damaged unsent blob (${damage}) recovers from the matching file`, (t) => {
    const c = computer(t);
    sent(c);
    const hook = path.join(c.remote, "hooks", "update");
    fs.mkdirSync(path.dirname(hook), { recursive: true });
    fs.writeFileSync(hook, "#!/bin/sh\nexit 1\n", { mode: 0o755 });
    c.doc("new.md", "words of a new doc");
    assert.equal(c.run("send").code, 1);
    fs.unlinkSync(hook);
    const id = local(c, "docs", "rev-parse", "main:new.md"),
      file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
    fs.chmodSync(file, 0o644);
    fs.writeFileSync(file, Buffer.alloc(damage === "empty" ? 0 : fs.statSync(file).size));
    sent(c);
    assert.equal(c.git("show", "docs:new.md"), "words of a new doc");
    assert.equal(c.git("rev-list", "--count", "docs"), "2");
  });
test("a damaged confirmed blob recovers from the identical local file", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs:nav/plan.md"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(0));
  c.doc("next.md", "next");
  sent(c);
  assert.equal(local(c, "docs", "show", "main:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:next.md"), "next");
});
test("starting over a missing confirmed branch can intentionally publish an empty tree", (t) => {
  const c = computer(t);
  sent(c);
  c.git("update-ref", "-d", "refs/heads/docs");
  fs.unlinkSync(path.join(c.docs, "nav/plan.md"));
  startedOver(c, "docs");
  assert.deepEqual(c.files("docs"), []);
  sent(c);
});
test("an older damaged object can't be replaced by different bytes", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs:nav/plan.md"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(12));
  c.doc("nav/plan.md", "different");
  c.words("new rule");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, new RegExp(`docs\\.git.*${id}.*--refetch`));
  assert.equal(c.git("show", "docs:nav/plan.md"), "one");
  fs.renameSync(file, c.state("damaged-object"));
  local(c, "docs", "fetch", "--quiet", "--refetch", "--no-tags", c.remote, "refs/heads/docs");
  local(c, "docs", "fsck", "--full");
  sent(c);
  assert.equal(c.git("show", "docs~1:nav/plan.md"), "one");
  assert.equal(c.git("show", "docs:nav/plan.md"), "different");
});
test("a damaged Git tree identifies the exact object to restore", (t) => {
  const c = computer(t);
  sent(c);
  const id = c.git("rev-parse", "docs^{tree}"),
    file = c.state(`docs.git/objects/${id.slice(0, 2)}/${id.slice(2)}`);
  fs.chmodSync(file, 0o644);
  fs.writeFileSync(file, Buffer.alloc(0));
  const result = c.run("send");
  assert.equal(result.code, 1);
  assert.match(result.out, new RegExp(`docs\\.git.*${id}.*--refetch`));
});
test("missing and previously sent exclusions don't put private names in Activity", (t) => {
  const c = computer(t);
  c.doc("private.md", "only here");
  sent(c);
  list(c, "# exclusions", "docs/typo.md");
  assert.equal(c.run("send").code, 1);
  list(c, "docs/private.md");
  sent(c);
  assert.doesNotMatch(JSON.stringify(c.log()), /typo\.md|private\.md/);
});
test("a listed memory project replaced by a junction can't expose new notes", (t) => {
  const c = computer(t);
  const project = path.dirname(path.dirname(c.noteFile("file.md")));
  list(c, `memory/${path.basename(project)}/memory`);
  sent(c);
  fs.renameSync(project, `${project}-new`);
  fs.symlinkSync(`${project}-new`, project, "junction");
  c.note("new.md", "new private note");
  assert.match(c.run("send").out, /real path/);
  assert.doesNotMatch(c.everything(), /new private note/);
});
test("a listed phone folder replaced by a junction can't expose generated files", (t) => {
  const c = computer(t);
  c.doc("phone/a.pdf", "private export");
  list(c, "docs/phone");
  sent(c);
  const phone = path.join(c.docs, "phone");
  fs.renameSync(phone, `${phone}-new`);
  fs.symlinkSync(`${phone}-new`, phone, "junction");
  assert.match(c.run("send").out, /real path/);
  assert.doesNotMatch(c.everything(), /private export/);
});
test("a previously used list must still be present after a deliberate reset", (t) => {
  const c = computer(t);
  list(c, "docs/nav");
  sent(c);
  list(c, "// intentionally empty");
  sent(c);
  sent(c);
  fs.unlinkSync(c.state("left-out"));
  assert.match(c.run("send").out, /missing or empty/);
});
