import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { computer, sent, startedOver, stillThere } from "./docs-backup.fixture.mjs";
import { dailyFinished } from "./when-away.fixture.mjs";

test("starting over that doesn't reach GitHub changes nothing, and holds up no other part", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "work.md": "theirs\n" } });
  sent(c);
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  sent(c);
  assert.deepEqual(stillThere(c), ["docs/work.md"]);
  const head = c.git("rev-parse", "docs"),
    hook = path.join(c.remote, "hooks", "update");
  fs.mkdirSync(path.dirname(hook), { recursive: true });
  fs.writeFileSync(hook, '#!/bin/sh\n[ "$1" != refs/heads/docs ]\n', { mode: 0o755 });
  c.note("new.md", "x\n");
  assert.notEqual(c.run("start-over", "docs").code, 0);
  assert.equal(c.git("rev-parse", "docs"), head);
  assert.ok(
    c.files("memory").some((file) => file.endsWith("new.md")),
    "the notes went",
  );
  const status = c.run("status").out;
  assert.match(status, /Failing since .+: .*(?:rejected|hook declined|refused|failed)/);
  assert.deepEqual(stillThere(c), ["docs/work.md"]);
  fs.rmSync(hook);
  c.doc("nav/plan.md", "two\n");
  sent(c);
  assert.deepEqual([c.git("rev-parse", "docs~1"), stillThere(c)], [head, ["docs/work.md"]]);
  startedOver(c, "docs");
  assert.deepEqual(stillThere(c), []);
});

test("a ~/docs that is gone is a failure, and empties nothing on GitHub", (t) => {
  const c = computer(t);
  sent(c);
  fs.rmSync(c.docs, { recursive: true });
  assert.match(c.run("send").out, /there is no ~\/docs to send/);
  fs.writeFileSync(c.docs, "a file, so listing it fails");
  assert.equal(c.run("send").code, 1);
  assert.deepEqual(c.files("docs"), ["nav/plan.md"]);
});

test(
  "a turn's end sends in the background once a day, and again two hours after a failure",
  { timeout: 15 * 60_000 },
  async (t) => {
    const c = computer(t),
      history = c.state("../docs-history");
    c.put("hq/autopilot", "1"); // As if nobody was at the computer.
    c.turn();
    await dailyFinished(t, history);
    assert.ok(!fs.existsSync(c.state("lock")));
    assert.ok(fs.existsSync(c.state("last.json")), "the first turn sends");
    assert.deepEqual(c.heads(), ["docs", "memory"]);
    const last = fs.readFileSync(c.state("last.json"), "utf8"),
      ago = (hours) => {
        const then = new Date(Date.now() - hours * 3_600_000);
        fs.utimesSync(c.state("tried"), then, then);
        return fs.statSync(c.state("tried")).mtimeMs;
      };
    const tried = ago(23);
    c.turn();
    assert.equal(fs.statSync(c.state("tried")).mtimeMs, tried, "not within a day");
    fs.writeFileSync(
      c.state("trouble.json"),
      JSON.stringify({ since: new Date().toISOString(), why: "offline", id: "x" }),
    );
    c.turn();
    await dailyFinished(t, history);
    assert.ok(!fs.existsSync(c.state("lock")));
    assert.ok(!fs.existsSync(c.state("trouble.json")));
    assert.notEqual(fs.readFileSync(c.state("last.json"), "utf8"), last, "it tries again after a failure");
  },
);

test("switched off it sends nothing more, and what was sent stays", (t) => {
  const c = computer(t);
  sent(c);
  const heads = c.git("for-each-ref");
  assert.equal(c.run("off").code, 0);
  c.doc("nav/plan.md", "two\n");
  c.turn();
  assert.match(c.run("send").out, /is off/);
  assert.equal(c.git("for-each-ref"), heads);
  assert.equal(c.run("on", "me/copy").code, 0);
  sent(c);
  assert.equal(c.git("show", "docs:nav/plan.md"), "two");
});

test("status names what stays off GitHub, and a wrong command says how it's used", (t) => {
  const c = computer(t, { docs: { "nav/plan.md": "one\n", "work.md": "theirs\n" } });
  fs.writeFileSync(c.state("left-out"), "docs/work.md\n");
  c.doc("big.zip", "");
  fs.truncateSync(path.join(c.docs, "big.zip"), 51 * 1024 * 1024);
  sent(c);
  assert.match(
    c.run("status").out,
    /^On: sends to me\/copy once a day\. Last saved .+: 1 docs files, 1 memory notes, and 1 files of the activity log and HQ's notes\. 3 stay off GitHub:\n {2}docs\/work\.md\n {2}docs\/big\.zip \(over 50 MB\)\n {2}state\/activity\/[\d-]+\.jsonl \(1 of its 1 lines\)\n$/,
  );
  assert.match(c.log()[0].more, /docs\/big\.zip \(over 50 MB\)/);
  for (const args of [
    [],
    ["on"],
    ["on", "https://github.com/me/copy"],
    ["send", "x"],
    ["allow"],
    ["start-over"],
    ["start-over", "x"],
  ])
    assert.equal(c.run(...args).code, 64);
});
