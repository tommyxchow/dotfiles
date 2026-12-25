// Tests for once-drawn.mjs. Run: node --test herdr-app/test/once-drawn.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { onceDrawn } from "./once-drawn.mjs";

test("a part is looked at once it's whole, each once, and few are kept however many are drawn without a wait", async () => {
  const seen = [],
    drawn = onceDrawn((part) => seen.push(part.words)),
    one = {};
  drawn(one);
  assert.deepEqual(seen, []);
  one.words = "Save";
  await null;
  assert.deepEqual(seen, ["Save"]);
  for (let i = 0; i < 9000; i++) drawn({ words: i });
  assert.ok(seen.length > 7900, `${seen.length} looked at`);
  await null;
  assert.deepEqual(seen, ["Save", ...Array(9000).keys()]);
});
