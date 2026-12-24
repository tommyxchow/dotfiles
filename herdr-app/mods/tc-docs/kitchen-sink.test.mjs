// The Kitchen sink page is looked at again as it's opened, and what's started for that is the installed repo's own script.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { host, loadMod } from "../../test/fake-host.mjs";

const { freshSink } = await loadMod("tc-docs/kitchen-sink.js");
const SINK = "~/docs/ui-board/plan.md",
  NOW = 1_800_000_000_000,
  MINUTE = 60_000;

test("it's looked at as someone comes to it, and every ten minutes while they stay", () => {
  let runs = 0;
  host.reset({ exec: async () => (runs++, { code: 0 }) });
  const view = {},
    on = (key, minutes) => (freshSink(view, key, NOW + minutes * MINUTE), runs);
  assert.equal(on("~/docs/shop/plan.md", 0), 0);
  assert.equal(on(SINK, 1), 1);
  assert.equal(on(SINK, 2), 1);
  assert.equal(on(SINK, 11), 2);
  assert.equal(on(null, 12), 2);
  assert.equal(on(SINK, 13), 3, "back from another page");
  assert.equal(on(null, 13.1), 3);
  assert.equal(on(SINK, 13.2), 3, "and not at each turn of someone going to and fro");
});

test("a second Docs on another page doesn't have it looked at each second", () => {
  let runs = 0;
  host.reset({ exec: async () => (runs++, { code: 0 }) });
  const [one, other] = [{}, {}];
  for (let second = 0; second < 300; second++) {
    freshSink(one, SINK, NOW + 60 * MINUTE + second * 1000);
    freshSink(other, null, NOW + 60 * MINUTE + second * 1000);
  }
  assert.equal(runs, 1);
});

test("the script it starts is the one in the repo the panels came from", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "kitchen-launch-"));
  t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const repo = join(dir, "repo/herdr-app"),
    mods = join(dir, "app/mods"),
    ran = join(dir, "ran");
  mkdirSync(repo, { recursive: true });
  mkdirSync(join(mods, "tc-docs"), { recursive: true });
  writeFileSync(join(repo, "badge.mjs"), "");
  writeFileSync(
    join(repo, "kitchen-sink.mjs"),
    `import { writeFileSync } from "node:fs"; writeFileSync(${JSON.stringify(ran)}, process.argv.slice(2).join(" "));`,
  );
  symlinkSync(repo, join(mods, "tc-side"), "junction");
  const script = join(mods, "tc-docs/kitchen-sink.mjs");
  copyFileSync(join(import.meta.dirname, "kitchen-sink.mjs"), script);
  execFileSync(process.execPath, [script]);
  for (const until = Date.now() + 10_000; !existsSync(ran) || !readFileSync(ran, "utf8");)
    if (Date.now() > until) assert.fail("it never ran");
    else await new Promise((done) => setTimeout(done, 20));
  assert.equal(readFileSync(ran, "utf8"), "--page");
});
