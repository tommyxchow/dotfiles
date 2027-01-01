import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { interrupt } from "./docs-backup-retry.fixture.mjs";

test("a copy stays local if its newly excluded original or parent is busy, or the list changes during staging", (t) => {
  const c = computer(t);
  sent(c);
  const last = fs.readFileSync(c.state("last.json"), "utf8"),
    heads = c.git("show-ref");
  c.doc("hidden/original.md", "only here");
  c.doc("twin.md", "only here");
  for (const fault of ["readFileSync", "readdirSync", "change"]) {
    fs.writeFileSync(c.state("left-out"), "docs/hidden\n");
    const result = interrupt(
      c,
      `
      const fs = require("node:fs"), path = require("node:path");
      const op = "${fault}" === "change" ? "writeFileSync" : "${fault}", original = fs[op];
      fs[op] = (file, ...rest) => {
        const name = typeof file === "string" && path.basename(file);
        if ((op === "readFileSync" && name === "original.md") || (op === "readdirSync" && name === "hidden"))
          throw Object.assign(new Error("held"), {code:"EBUSY"});
        if (op === "writeFileSync" && name === "attributes")
          original(${JSON.stringify(c.state("left-out"))}, "docs/nav\\n");
        return original(file, ...rest);
      };`,
    );
    assert.equal(result.code, 1, `${fault}: ${result.out}`);
    assert.equal(c.git("show-ref"), heads);
    assert.equal(fs.readFileSync(c.state("last.json"), "utf8"), last);
  }
  fs.writeFileSync(c.state("left-out"), "docs/hidden\n");
  sent(c);
  assert.doesNotMatch(c.everything(), /only here/);
});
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
test("status warns when the sender stopped without recording a failure", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("nav/plan.md", "unsaved");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), write = fs.writeFileSync;
    fs.writeFileSync = (file, ...rest) => {
      if (String(file).endsWith("attributes")) process.exit(99);
      return write(file,...rest);
    };`,
  );
  assert.equal(result.code, 99);
  assert.match(c.run("status").out, /The latest send hasn't confirmed which changes reached GitHub/);
  sent(c);
  assert.doesNotMatch(c.run("status").out, /hasn't confirmed/);
});
test("a skipped link is never opened and a junction cannot redirect a backup root", (t) => {
  const c = computer(t);
  const link = path.join(c.docs, "link");
  fs.symlinkSync(c.state("."), link, "junction");
  fs.writeFileSync(c.state("left-out"), "docs/link\n");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), read = fs.readFileSync;
    fs.readFileSync = (file, ...args) => {
      if (file === ${JSON.stringify(link)}) process.exit(88);
      return read(file, ...args);
    };`,
  );
  assert.equal(result.code, 0, result.out);
  const outside = path.join(c.docs, "..", "outside");
  fs.mkdirSync(path.join(outside, "notes"), { recursive: true });
  fs.writeFileSync(path.join(outside, "notes", "private.md"), "outside the tree");
  fs.symlinkSync(outside, c.state("../hq"), "junction");
  sent(c);
  assert.doesNotMatch(c.everything(), /outside the tree/);
  fs.renameSync(c.docs, `${c.docs}-moved`);
  fs.symlinkSync(`${c.docs}-moved`, c.docs, "junction");
  assert.equal(c.run("send").code, 1);
});
test("the phone folder is never opened and doesn't suppress an ordinary picture", (t) => {
  const c = computer(t);
  c.doc("Phone/render.pdf", "private");
  c.doc("Phone/images/tile.jpeg", "tiles");
  c.doc("kitchen/tile.jpeg", "tiles");
  const result = interrupt(
    c,
    `
    const fs = require("node:fs"), list = fs.readdirSync;
    fs.readdirSync = (file, ...args) => {
      if (file === ${JSON.stringify(path.join(c.docs, "Phone"))}) process.exit(88);
      return list(file, ...args);
    };`,
  );
  assert.equal(result.code, 0, result.out);
  assert.deepEqual(c.files("docs"), ["kitchen/tile.jpeg", "nav/plan.md"]);
  assert.match(c.run("status").out, /docs\/Phone /);
});
test("a failed push never becomes history after a private doc is listed", (t) => {
  const c = computer(t);
  sent(c);
  c.doc("private.markdown", "never to leave");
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
  fs.writeFileSync(c.state("left-out"), "docs/private.markdown\n");
  sent(c);
  assert.doesNotMatch(c.everything(), /never to leave/);
});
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
