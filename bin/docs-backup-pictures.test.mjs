import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent } from "./docs-backup.fixture.mjs";
import { photo, shades } from "./docs-pictures.fixture.mjs";
import { blobId, packPng, shrinkPictures } from "./docs-pictures.mjs";

test("a picture that must stay here is known once it's packed, and one taken off the list goes", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![a](a.png) ![b](b.png) ![c](c.png)\n" } }),
    held = photo(300, 200, shades),
    free = photo(200, 300, shades),
    settled = (file) => fs.utimesSync(path.join(c.docs, file), new Date(0), new Date(0)),
    pictures = () => c.files("docs").filter((file) => file.endsWith(".png"));
  c.doc("held/a.png", held);
  c.doc("held/c.png", free);
  c.put("docs-backup/left-out", "docs/held\n");
  sent(c);
  assert.deepEqual(pictures(), []);
  // Another copy of it is packed only after the first is gone.
  fs.rmSync(path.join(c.docs, "held/a.png"));
  c.doc("nav/b.png", held);
  settled("nav/b.png");
  settled("held/c.png");
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  assert.ok(fs.statSync(path.join(c.docs, "nav/b.png")).size < held.length / 2);
  assert.deepEqual(pictures(), []);
  c.doc("held/plan.md", "a plan\n");
  c.put("docs-backup/left-out", "docs/held/plan.md\n");
  assert.match(sent(c), /held until the next send/);
  assert.deepEqual(pictures(), []);
  sent(c);
  assert.deepEqual(pictures(), ["held/c.png"]);
});

test("a picture that must stay here is known when it's packed in the middle of a send", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![x](x.png)\n" } }),
    held = photo(300, 200, shades),
    packed = await packPng(held);
  c.doc("held/a.png", held);
  c.doc("nav/x.png", held);
  fs.utimesSync(path.join(c.docs, "nav/x.png"), new Date(0), new Date(0));
  c.put("docs-backup/left-out", "docs/held\n");
  // What answers for `gh` runs in the send itself, so it can pack the picture right after the list was gone through.
  fs.appendFileSync(
    path.join(c.remote, "../../gh.cjs"),
    `const fs = require("node:fs"), rename = fs.renameSync;
fs.renameSync = (from, to) => {
  rename(from, to);
  if (!to.endsWith("left-out-ids.json")) return;
  fs.mkdirSync(${JSON.stringify(c.state("../docs-pictures"))}, { recursive: true });
  fs.writeFileSync(${JSON.stringify(c.state("../docs-pictures/was.json"))}, ${JSON.stringify(JSON.stringify({ [blobId(packed)]: [blobId(held)] }))});
  fs.writeFileSync(${JSON.stringify(path.join(c.docs, "nav/x.png"))}, Buffer.from("${packed.toString("base64")}", "base64"));
};\n`,
  );
  sent(c);
  assert.deepEqual(fs.readFileSync(path.join(c.docs, "nav/x.png")), packed);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test("a new picture goes once it's packed, and a send doesn't wait for that", async (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "![a](a.png)\n" } }),
    settle = () => fs.utimesSync(path.join(c.docs, "nav/a.png"), new Date(), new Date(Date.now() - 3600_000)),
    size = () => Number(c.git("cat-file", "-s", "docs:nav/a.png"));
  c.doc("nav/a.png", photo(300, 200, shades));
  settle();
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
  assert.match(c.run("status").out, /Not sent yet: 1 new picture until packed, three days at most\./);
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  const first = size();
  assert.equal(first, fs.statSync(path.join(c.docs, "nav/a.png")).size);
  // Drawn again, GitHub keeps the one it had until the new one is packed.
  c.doc("nav/a.png", photo(400, 200, shades));
  settle();
  sent(c);
  assert.equal(size(), first);
  // Neither does a look at what would go, while it's left out.
  fs.writeFileSync(c.state("left-out"), "docs/nav/a.png\n");
  assert.equal(c.run("preview").code, 0);
  fs.rmSync(c.state("left-out"));
  sent(c);
  assert.equal(size(), first);
  // One that's been through goes at once under its folder's new name.
  await shrinkPictures({ docs: c.docs, state: c.state("../docs-pictures") });
  sent(c);
  fs.renameSync(path.join(c.docs, "nav"), path.join(c.docs, "nav2"));
  sent(c);
  assert.deepEqual(c.files("docs"), ["nav2/a.png", "nav2/plan.md"]);
});

test("a repo that gets big is told of once", (t) => {
  const c = computer(t),
    told = () => c.log().filter(({ title }) => /is at 4\.5 GB/.test(title)).length;
  c.github(`true ${4.5 * 1024 * 1024}`);
  sent(c);
  sent(c);
  assert.equal(told(), 1);
  assert.match(c.run("status").out, /GitHub had 4\.5 GB of it/);
});
