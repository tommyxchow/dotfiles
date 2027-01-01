// A left-out file stays on this computer under any name.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { linkTo, list, outside } from "./docs-backup-left-out.fixture.mjs";

test("a left-out link that leads back around the backup stops the send until its line is gone", (t) => {
  for (const nested of [false, true]) {
    const c = computer(t);
    const home = path.join(c.docs, "..");
    outside(c, "far/note.md", "private");
    c.doc("twin.md", "private");
    linkTo(c, "far", path.join(c.docs, "far"));
    list(c, "docs/local.md", "docs/far");
    c.doc("local.md", "private too");
    sent(c);
    if (nested) fs.symlinkSync(path.join(c.docs, "nav"), path.join(home, "outside", "far", "back"), "junction");
    else {
      fs.unlinkSync(path.join(c.docs, "far"));
      fs.symlinkSync(home, path.join(c.docs, "far"), "junction");
    }
    const r = c.run("send");
    assert.equal(r.code, 1, r.out);
    assert.match(
      r.out,
      nested ? /left-out line 2 links into .* real path/ : /left-out line 2 links to .* remove the link/,
    );
    list(c, "docs/local.md");
    sent(c);
    assert.deepEqual(c.files("docs"), ["nav/plan.md"], "its last send still keeps the copy here");
    sent(c);
    assert.deepEqual(c.files("docs"), ["nav/plan.md", "twin.md"]);
  }
});
test("a left-out folder that is a link itself needn't have all the backup looks for", (t) => {
  const c = computer(t);
  outside(c, "hq/notes/a.md", "private");
  linkTo(c, "hq", c.state("../hq"));
  c.doc("twin.md", "private");
  list(c, "state/hq");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});
test("a folder let go of can become a link to one that's sent", (t) => {
  const c = computer(t);
  c.doc("old/note.md", "once private");
  c.doc("local.md", "private");
  list(c, "docs/old", "docs/local.md");
  sent(c);
  list(c, "docs/local.md");
  sent(c);
  fs.renameSync(path.join(c.docs, "old"), path.join(c.docs, "new"));
  fs.symlinkSync(path.join(c.docs, "new"), path.join(c.docs, "old"), "junction");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md", "new/note.md"]);
});
