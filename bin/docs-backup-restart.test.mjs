// Starting again after an interrupted send.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { interrupt } from "./docs-backup-retry.fixture.mjs";

test("repeated offline sends don't pile up local recovery branches", (t) => {
  const c = computer(t);
  sent(c);
  for (const version of ["two", "three", "four"]) {
    c.doc("nav/plan.md", version);
    const failed = interrupt(
      c,
      `
      const cp = require("node:child_process"), run = cp.execFileSync;
      cp.execFileSync = (cmd,args,...rest) => {
        if (args.includes("push")) throw new Error("offline");
        return run(cmd,args,...rest);
      };`,
    );
    assert.equal(failed.code, 1);
  }
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "four");
  assert.equal(c.git("rev-list", "--count", "docs"), "2");
  assert.equal(
    execFileSync("git", ["--git-dir", c.state("docs.git"), "for-each-ref", "refs/recovery"], {
      env: c.env,
      encoding: "utf8",
    }),
    "",
  );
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
