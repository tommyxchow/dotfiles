import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { list } from "./docs-backup-guards.fixture.mjs";

test("a listed junction into another backed-up folder asks for the real path", (t) => {
  const c = computer(t);
  c.doc("priv/a.md", "old");
  list(c, "docs/priv");
  sent(c);
  const old = path.join(c.docs, "priv"),
    real = path.join(c.docs, "new");
  fs.renameSync(old, real);
  fs.symlinkSync(real, old, "junction");
  c.doc("priv/b.md", "new private text");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /real path/);
  assert.doesNotMatch(c.everything(), /new private text/);
  list(c, "docs/new");
  sent(c);
  c.doc("priv/c.md", "another private note");
  sent(c);
  assert.doesNotMatch(c.everything(), /another private note/);
  assert.doesNotMatch(c.everything(), /new private text/);
});
test("a home reached through a junction still recognizes links back into the backup", (t) => {
  const c = computer(t);
  const home = path.dirname(c.docs),
    alias = `${home}-alias`;
  fs.symlinkSync(home, alias, "junction");
  c.env.HOME = c.env.USERPROFILE = alias;
  c.doc("priv/a.md", "old");
  list(c, "docs/priv");
  sent(c);
  const old = path.join(c.docs, "priv"),
    real = path.join(c.docs, "new");
  fs.renameSync(old, real);
  fs.symlinkSync(real, old, "junction");
  c.doc("priv/b.md", "new private text");
  const r = c.run("send");
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /real path/);
  assert.doesNotMatch(c.everything(), /new private text/);
});
test("a list cut off at a line end protects the omitted file through one successful send", (t) => {
  const c = computer(t);
  c.doc("a.md", "private a");
  c.doc("b.md", "private b");
  list(c, "docs/a.md", "docs/b.md");
  sent(c);
  fs.truncateSync(c.state("left-out"), 10);
  assert.equal(c.run("preview").code, 0);
  c.github("false");
  assert.equal(c.run("send").code, 1);
  c.github("true");
  const first = sent(c);
  assert.doesNotMatch(c.everything(), /private b/);
  assert.match(first, /docs\/b.md/);
  assert.match(c.run("status").out, /docs\/b.md.*next send/);
  sent(c);
  assert.equal(c.git("show", "docs:b.md"), "private b");
  assert.doesNotMatch(c.run("status").out, /docs\/b.md/);
});
test("status identifies missing paths by their original line numbers, even while off", (t) => {
  const c = computer(t);
  c.doc("private.md", "not for sending");
  list(c, "# private", "", "docs/private.md", "docs/nav");
  sent(c);
  fs.renameSync(path.join(c.docs, "private.md"), path.join(c.docs, "moved.md"));
  sent(c);
  assert.doesNotMatch(JSON.stringify(c.log()), /private\.md|moved\.md/);
  for (const mode of ["on", "off"]) {
    if (mode === "off") assert.equal(c.run("off").code, 0);
    const status = c.run("status").out;
    assert.match(status, /line 3 needs a new path/);
    assert.doesNotMatch(status, /private\.md|line 4 needs/);
  }
});
