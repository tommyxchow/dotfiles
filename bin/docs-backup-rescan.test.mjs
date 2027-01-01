import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DAY, at, computer, day, history, lastOf, sent, stillThere } from "./docs-backup.fixture.mjs";
import { withNote } from "../plugins/tc/skills/uat/picture.mjs";
import { photo, shades } from "./docs-pictures.fixture.mjs";

test("an entry that went while its file was off the list is known to be in the older days, even after a send that failed", (t) => {
  const c = computer(t);
  history(c);
  c.doc("client/plan.md", "x\n");
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "see docs/client/plan.md" }));
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  c.doc("other.md", "unrelated\n");
  fs.writeFileSync(c.state("left-out"), "docs/other.md\n");
  const tips = c.git("show-ref");
  fs.rmSync(c.state("seen-state.json"));
  fs.mkdirSync(c.state("seen-state.json"));
  assert.equal(c.run("send").code, 1);
  assert.equal(c.git("show-ref"), tips);
  for (const branch of ["docs", "state"])
    assert.equal(fs.readFileSync(c.state(`${branch}.git/refs/heads/main`), "utf8").trim(), c.git("rev-parse", branch));
  fs.rmdirSync(c.state("seen-state.json"));
  assert.match(sent(c), /held until the next send/);
  assert.ok(!c.files("docs").includes("client/plan.md"));
  // A failed scan can't publish even a local commit now. Fail just the
  // memory push so the doc and its activity really reach the other side.
  const hook = path.join(c.remote, "hooks", "update");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/memory ]\n', { mode: 0o755 });
  c.note("extra.md", "not sent\n");
  assert.equal(c.run("send").code, 1);
  assert.equal(c.git("show", "docs:client/plan.md"), "x");
  assert.match(lastOf(c, `activity/${DAY}.jsonl`), /see docs\/client/);
  fs.unlinkSync(hook);
  fs.writeFileSync(c.state("left-out"), "docs/client/plan.md\n");
  sent(c);
  assert.deepEqual(stillThere(c), ["docs/client/plan.md", `state/activity/${DAY}.jsonl`]);
  assert.equal(lastOf(c, `activity/${DAY}.jsonl`).includes("see docs/client"), false);
});

test("a change to what looks for work words has everything looked through again", (t) => {
  const c = computer(t),
    dir = path.join(path.dirname(c.docs), "bin");
  history(c);
  // With what they load.
  const others = [
    "docs-pictures.mjs",
    "replace-file.mjs",
    "../herdr-app/mods/tc-side/replace-file.mjs",
    "../herdr-app/fresh-engine.mjs",
    "../herdr-app/shared/markdown.js",
    "../herdr-app/mods/tc-docs/png.mjs",
  ];
  for (const name of ["docs-backup.mjs", "leak-check.mjs", "when-away.mjs", ...others]) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.copyFileSync(at(`./${name}`), path.join(dir, name));
  }
  const rules = () => {
    const r = spawnSync(process.execPath, [path.join(dir, "docs-backup.mjs"), "send"], {
      encoding: "utf8",
      env: c.env,
    });
    assert.match(r.stdout + r.stderr, /^Sent to /);
    return JSON.parse(fs.readFileSync(c.state("checked.json"), "utf8")).state;
  };
  const seen = [rules()];
  for (const name of ["docs-backup.mjs", "leak-check.mjs"]) {
    fs.appendFileSync(path.join(dir, name), "// changed\n");
    seen.push(rules());
  }
  assert.equal(new Set(seen).size, 3);
});

test("a working picture stays here until a doc names it, and goes from the copy once none does", (t) => {
  const c = computer(t, {
      docs: {
        "nav/plan.md": "![a sheet](sheet.png)\n",
        "nav/sheet.png": "a sheet",
        "nav/sheet-light.png": withNote(photo(4, 4, shades), { theme: "light" }),
        "nav/other-light.png": "a photo of the light theme",
        "nav/spec.mjs": 'export default { rows: [[{ img: "source.png" }]] };\n',
        "nav/source.png": "a source",
        "nav/spare.png": "a spare",
        "nav/photo.jpg": "a photo",
        "nav/card/dark-big.png": "a card",
      },
    }),
    pictures = () => c.files("docs").filter((file) => /\.(?:png|jpg)$/.test(file));
  c.put(`activity/${DAY}.jsonl`, day({ id: "a", title: "see nav/other-light.png" }));
  sent(c);
  assert.deepEqual(pictures(), ["nav/card/dark-big.png", "nav/other-light.png", "nav/photo.jpg", "nav/sheet.png"]);
  assert.match(c.run("status").out, /Only here: 3 pictures no doc or log names, or that can be drawn again\./);
  c.doc("nav/plan.md", "![a sheet](spare.png)\n");
  sent(c);
  assert.deepEqual(pictures(), ["nav/card/dark-big.png", "nav/other-light.png", "nav/photo.jpg", "nav/spare.png"]);
  assert.ok(fs.existsSync(path.join(c.docs, "nav/sheet.png")));
});
