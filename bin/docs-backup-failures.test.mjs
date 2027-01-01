// A send interrupted by a fault: what is never opened or sent.
import { test } from "node:test";
import assert from "node:assert/strict";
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
