import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempFolder } from "./test/temp-folder.mjs";
import { coreOf, setOf, written } from "./stand-ins.mjs";

test("a week's sessions hold each kind that comes about, and the small set one with no HQ", () => {
  const week = setOf("after"),
    states = new Set(week.map(({ says }) => says.join()));
  for (const kind of ["idle", "working", "working,done", "working,idle", "working,blocked", "working,error"])
    assert.ok(states.has(kind), kind);
  assert.ok(week.some((one) => !one.name) && week.some((one) => one.under === "hq") && week.some((one) => one.app));
  assert.ok(
    week.some((one) => !one.labels?.["tc.step"] && one.where === "footer-year"),
    "a small fix with no steps",
  );
  assert.deepEqual([setOf("few").length, setOf("few").some(({ name }) => name === "hq")], [1, false]);
  const named = setOf("heavy").flatMap(({ name }) => name ?? []);
  assert.equal(new Set(named).size, named.length);
  assert.ok(
    named.every((name) => name.length <= 32),
    "as long as Herdr takes",
  );
});

test("one says its states one after another, and its last word only with the last", () => {
  const [screen, first, last] = written({ name: "x", says: ["working", "done"], line: "Live", runs: "Wait" });
  assert.match(screen, /● Live/);
  assert.match(screen, /id=b1:state=working/);
  assert.deepEqual(
    [first, last],
    [
      "\x1b]7501;state=working:app=claude-code\x1b\\",
      `\x1b]7501;state=done:app=claude-code:msg=${Buffer.from("Live").toString("base64")}\x1b\\`,
    ],
  );
});

test("they never start among your own sessions", () => {
  const dir = tempFolder("stand-ins-");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "core"), "default\n");
  assert.throws(() => coreOf(dir), /no core of its own/);
});
