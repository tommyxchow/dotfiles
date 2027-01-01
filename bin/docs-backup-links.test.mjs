import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";

const list = (c, ...lines) => fs.writeFileSync(c.state("left-out"), `${lines.join("\n")}\n`);
const link = (c, name, target) => fs.symlinkSync(target, path.join(c.docs, name), "junction");

test("the phone folder is protected even with no exclusion list", (t) => {
  const c = computer(t);
  c.doc("renders/file.pdf", "private export");
  link(c, "phone", path.join(c.docs, "renders"));
  const result = c.run("send");
  assert.deepEqual(c.heads(), []);
  assert.match(result.out, /real path/);
  list(c, "docs/renders");
  sent(c);
  assert.doesNotMatch(c.everything(), /private export/);
});

test("a listed folder that links above a backup root cannot expose its descendants", (t) => {
  const c = computer(t);
  c.note("x.md", "private note");
  link(c, "all", path.join(path.dirname(c.docs), ".claude"));
  list(c, "docs/all");
  const result = c.run("send");
  assert.deepEqual(c.heads(), []);
  assert.match(result.out, /whole backup folder/);
  list(c, "docs/all/projects");
  assert.match(c.run("send").out, /whole backup folder/);
  assert.deepEqual(c.heads(), []);
});

test("a second spelling of a backup root cannot hide a listed link into it", (t) => {
  const c = computer(t);
  c.doc("new/file.md", "private text");
  const alias = `${c.docs}-alias`;
  fs.symlinkSync(c.docs, alias, "junction");
  link(c, "priv", path.join(c.docs, "new"));
  list(c, "docs/priv");
  // Emulate a share that preserves its own spelling after realpath.
  const hook = c.state("alias.cjs");
  fs.writeFileSync(
    hook,
    `
    const fs = require("node:fs"), real = fs.realpathSync.native;
    fs.realpathSync.native = (file, ...args) => file === ${JSON.stringify(path.join(c.docs, "priv"))}
      ? ${JSON.stringify(path.join(alias, "new"))} : real(file, ...args);`,
  );
  c.env.NODE_OPTIONS = `--require "${hook.replaceAll("\\", "/")}"`;
  const result = c.run("send");
  assert.deepEqual(c.heads(), []);
  assert.match(result.out, /real path/);
});

test("an inner junction is safe only while the real target is covered", (t) => {
  const c = computer(t);
  c.doc("priv/2026/a.md", "private text");
  list(c, "docs/priv");
  link(c, "priv/latest", path.join(c.docs, "priv/2026"));
  sent(c);
  list(c, "docs/priv", "docs/priv/2026");
  sent(c);
  fs.unlinkSync(path.join(c.docs, "priv/latest"));
  c.doc("other/b.md", "another private text");
  link(c, "priv/latest", path.join(c.docs, "other"));
  assert.match(c.run("send").out, /real path/);
  list(c, "docs/priv", "docs/other");
  sent(c);
  assert.doesNotMatch(c.everything(), /private text/);
});
