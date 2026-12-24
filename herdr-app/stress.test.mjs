import { test } from "node:test";
import assert from "node:assert/strict";
import { counted, doc, tableOf } from "./stress.mjs";

test("the made-up docs are the size of real ones, heavy ones too", () => {
  const kb = (parts, more) => doc("A doc", parts, more).length / 1024;
  assert.ok(kb(1, { lines: 8 }) < 5);
  assert.ok(kb(90) > 200 && kb(90) < 300, `${kb(90)} KB`);
  assert.match(doc("A doc", 1, { asks: true }), /Verdict: needs you/);
});

test("what a mod starts is counted wherever it takes it from, and nothing else in the file changes", () => {
  const file = 'import { exec, home } from "herdr";\nimport { div } from "gpui-kit";\nconst says = "from herdr";\n';
  assert.equal(counted(file, ".."), file.replace('from "herdr"', 'from "../stress-herdr.js"'));
});

test("the table has a row for each step and a dash for one that never showed", () => {
  const took = { name: "Open it", shown: 12, still: 34, freeze: 5, drawing: 6 };
  const [head, , row, late] = tableOf([1, 5], [[took, { ...took, name: "Late", shown: null }], [took]]).split("\n");
  assert.match(head, /1x.*5x/);
  assert.match(row, /^Open it +\| +12 +34 +5 +6 +- +- +\| +12 +34 +5 +6/);
  assert.match(late, /^Late +\| +- +34/);
});
