import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, unreadable } from "./docs-backup.fixture.mjs";
import { interrupt } from "./docs-backup-retry.fixture.mjs";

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
test("a zero-filled first branch can start over after the remote confirms it has no branch", (t) => {
  const c = computer(t);
  const result = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd, args, ...rest) => {
      if (args.includes("push")) throw new Error("offline");
      return run(cmd, args, ...rest);
    };`,
  );
  assert.equal(result.code, 1);
  assert.deepEqual(c.heads(), []);
  fs.writeFileSync(c.state("docs.git/refs/heads/main"), Buffer.alloc(41));
  sent(c);
  assert.equal(c.git("rev-list", "--count", "docs"), "1");
});
test("a moved note is remembered if matched.json was interrupted", (t) => {
  const c = computer(t);
  c.doc("private.md", "private");
  fs.writeFileSync(c.state("left-out"), "docs/private.md\n");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), write = fs.writeFileSync;
    fs.writeFileSync = (file,...args) => {
      if (String(file).endsWith("matched.json.new")) process.exit(99);
      return write(file,...args);
    };`,
  );
  assert.equal(result.code, 99);
  fs.renameSync(path.join(c.docs, "private.md"), path.join(c.docs, "gone.md"));
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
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
test("a future lock and a Git without show-ref --exists still allow the next backup", (t) => {
  const c = computer(t);
  sent(c);
  const file = c.state("docs.git/index.lock"),
    then = new Date(Date.now() + 10 * 86400000);
  fs.writeFileSync(file, "");
  fs.utimesSync(file, then, then);
  const r = interrupt(
    c,
    `
    const cp = require("node:child_process"), run = cp.execFileSync;
    cp.execFileSync = (cmd,args,...rest) => {
      if (args.includes("--exists")) process.exit(88);
      return run(cmd,args,...rest);
    };`,
  );
  assert.equal(r.code, 0, r.out);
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
test("a huge listed file is never opened", (t) => {
  const c = computer(t);
  c.doc("movie.mp4", "placeholder");
  fs.writeFileSync(c.state("left-out"), "docs/movie.mp4\n");
  const r = interrupt(
    c,
    `
    const fs = require("node:fs"), read = fs.readFileSync, stat = fs.statSync;
    const movie = ${JSON.stringify(path.join(c.docs, "movie.mp4"))};
    fs.statSync = (file,...args) => file === movie ? {size:2**31+10} : stat(file,...args);
    fs.readFileSync = (file,...args) => {
      if (file === movie) process.exit(88);
      return read(file,...args);
    };`,
  );
  assert.equal(r.code, 0, r.out);
});
