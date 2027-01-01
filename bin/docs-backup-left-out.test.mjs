// A left-out file stays on this computer under any name.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { PROJECT, computer, sent } from "./docs-backup.fixture.mjs";
import { linkTo, list, outside, sendWith } from "./docs-backup-left-out.fixture.mjs";
import { blobId } from "./docs-pictures.mjs";

test("a left-out file's copy stays here, whatever reason the backup has to pass over the file itself", (t) => {
  const c = computer(t);
  c.put("hq/notes/sample.bak.md", "private old copy");
  c.put("hq/notes/memory-backup-1/deep/note.md", "private old folder");
  c.doc(".github/note.md", "private github note");
  c.doc("app/node_modules/own/note.md", "private package note");
  c.doc("phone/sub/page.pdf", "private export");
  outside(c, "far/deep/note.md", "private linked note");
  outside(c, "further/note.md", "private note two links away");
  linkTo(c, "far", path.join(c.docs, "far"));
  linkTo(c, "further", path.join(c.docs, "..", "outside", "far", "further"));
  linkTo(c, "far", path.join(c.docs, "..", "outside", "far", "round"));
  // The same kinds of place, on no line.
  c.put("hq/notes/other.bak.md", "ordinary old copy");
  outside(c, "open/note.md", "ordinary linked note");
  linkTo(c, "open", path.join(c.docs, "open"));
  const texts = [
    "private old copy",
    "private old folder",
    "private github note",
    "private package note",
    "private export",
    "private linked note",
    "private note two links away",
    "ordinary old copy",
    "ordinary linked note",
  ];
  for (const text of texts) c.doc(`${text}.md`, text);
  list(
    c,
    "state/hq/notes/sample.bak.md",
    "state/hq/notes/memory-backup-1",
    "docs/.github",
    "docs/app",
    "docs/phone",
    "docs/far",
  );
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md", "ordinary linked note.md", "ordinary old copy.md"]);
  assert.doesNotMatch(c.everything(), /private/);
  assert.doesNotMatch(c.run("status").out, /needs a new path/);
});

test("a folder's line can be narrowed to one file, also inside a place the backup passes over", (t) => {
  const c = computer(t);
  const places = [
    ["hq/notes/memory-backup-1", "state/hq/notes/memory-backup-1", (file, text) => c.put(file, text)],
    ["app/node_modules/own", "docs/app/node_modules/own", (file, text) => c.doc(file, text)],
    ["phone/sub", "docs/phone/sub", (file, text) => c.doc(file, text)],
    ["far/deep", "docs/far/deep", (file, text) => outside(c, file, text)],
  ];
  for (const [i, [folder, , put]] of places.entries())
    for (const name of ["one", "two"]) {
      put(`${folder}/${name}.md`, `${name} in ${i}`);
      c.doc(`${name}-${i}.md`, `${name} in ${i}`);
    }
  linkTo(c, "far", path.join(c.docs, "far"));
  list(c, ...places.map(([, line]) => line));
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  // One file of each instead. The other stays for one more send.
  list(c, ...places.map(([, line]) => `${line}/one.md`));
  for (let i = 0; i < 2; i++) sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md", ...places.map((_, i) => `two-${i}.md`)]);
  assert.doesNotMatch(c.everything(), /one in/);
  assert.doesNotMatch(c.run("status").out, /needs a new path/);
});

test("a left-out file that changes during the send still keeps its copy here, and a busy log stops nothing", (t) => {
  const c = computer(t);
  const during = (file, text) => `
    const run = cp.execFileSync;
    cp.execFileSync = (command, args, ...rest) => {
      if (args.includes("write-tree")) fs.writeFileSync(${JSON.stringify(file)}, ${text});
      return run(command, args, ...rest);
    };`;
  const old = c.state("../hq/notes/priv/sample.bak.txt"),
    logs = [c.state("../hq/notes/priv/run.log"), path.join(c.docs, "priv", "run.jsonl")];
  c.put("hq/notes/priv/sample.bak.txt", "private first");
  c.put("hq/notes/priv/run.log", "line");
  c.doc("priv/run.jsonl", "line");
  list(c, "state/hq/notes/priv", "docs/priv");
  for (const [i, log] of logs.entries()) {
    c.doc("nav/plan.md", `busy ${i}`);
    const r = sendWith(c, during(log, "String(Math.random())"));
    assert.equal(r.code, 0, r.out);
  }
  c.doc("twin.md", "private second");
  const late = sendWith(c, during(old, '"private second"'));
  assert.equal(late.code, 1, late.out);
  assert.match(late.out, /left out is still in the copy/);
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.doesNotMatch(c.everything(), /private/);
});

test("a picture too big to send keeps its packed copy here", (t) => {
  const c = computer(t),
    huge = Buffer.alloc(50 * 1024 * 1024 + 1),
    small = Buffer.from("the same picture, packed");
  c.doc("nav/plan.md", "![](twin.png) ![](other.png)\n");
  c.put("hq/notes/huge.png", huge);
  c.doc("nav/twin.png", small);
  c.doc("nav/other.png", "another picture");
  c.put("docs-pictures/was.json", JSON.stringify({ [blobId(small)]: [blobId(huge)] }));
  list(c, "state/hq/notes/huge.png");
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/other.png", "nav/plan.md"]);
});

test("a line over more than the backup looks in covers all of it", (t) => {
  const c = computer(t);
  c.put("hq/notes/a.md", "private note");
  c.put("hq/beside.md", "private beside the notes");
  fs.writeFileSync(path.join(c.noteFile("x"), "../../beside.md"), "private beside the memory");
  c.doc("one.md", "private beside the notes");
  c.doc("two.md", "private beside the memory");
  c.put("gh/beside.md", "ordinary");
  c.doc("three.md", "ordinary");
  list(c, "state/hq", `memory/${PROJECT}`);
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md", "three.md"]);
  assert.doesNotMatch(c.everything(), /private/);
  fs.rmSync(c.state("../hq/notes"), { recursive: true });
  assert.doesNotMatch(c.run("status").out, /needs a new path/);
});

test("a package's link to another project, a link to itself and a great many files don't stop the send", (t) => {
  const c = computer(t);
  c.doc("mono/shared/note.md", "ordinary");
  c.doc("mono/web/node_modules/own/note.md", "private");
  c.doc("twin.md", "private");
  const modules = path.join(c.docs, "mono", "web", "node_modules");
  fs.symlinkSync(path.join(c.docs, "mono", "shared"), path.join(modules, "shared"), "junction");
  outside(c, "far/note.md", "private far");
  // As `bun link` does. That one is private too.
  outside(c, "client/note.md", "private client");
  linkTo(c, "client", path.join(modules, "client"));
  c.doc("twin-client.md", "private client");
  // And one in the folder all projects share.
  c.doc("mono/node_modules/.bun/common/note.md", "private common");
  fs.symlinkSync(path.join(c.docs, "mono/node_modules/.bun/common"), path.join(modules, "common"), "junction");
  c.doc("twin-common.md", "private common");
  for (const folder of [path.join(c.docs, "..", "outside", "far"), path.join(c.docs, "mono", "web")])
    fs.symlinkSync(path.join(folder, "self"), path.join(folder, "self"), "junction");
  linkTo(c, "far", path.join(c.docs, "far"));
  c.doc("mono/web/node_modules/many/one.txt", "x");
  list(c, "docs/mono/web", "docs/far");
  // As many names as a folder of packages can have, each too big to be read.
  const r = sendWith(
    c,
    `const list = fs.readdirSync, stat = fs.lstatSync;
    fs.readdirSync = (file, ...rest) => (String(file).endsWith("many") ? Array(130000).fill("one.txt") : list(file, ...rest));
    fs.lstatSync = (file, ...rest) => {
      const is = stat(file, ...rest);
      if (String(file).endsWith("one.txt")) is.size = 2 ** 31;
      return is;
    };`,
  );
  assert.equal(r.code, 0, r.out);
  assert.deepEqual(c.files("docs"), ["mono/shared/note.md", "nav/plan.md"]);
});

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
