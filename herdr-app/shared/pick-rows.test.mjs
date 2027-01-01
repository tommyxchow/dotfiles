import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { MANY, besideOf, manyRow } = await loadMod("../shared/pick-rows.js");

test("a line of picks lights up and is held down as every other row is", async () => {
  const { Motion } = await import("./motion.js"),
    { dress } = await import("./look.js"),
    cx = { notify() {}, spawn() {}, timer: { after() {}, every() {} } },
    motion = new Motion(),
    t = dress(motion.on(theme(), cx)),
    lit = findAll(
      manyRow(t, { key: MANY, says: "3 picks" }, false, { lead: 14, high: 18 }, () => {}),
      (el) => el.elementId === `${MANY}-lit`,
    );
  assert.equal(lit.length, 1);
});

test("the column of the picks is as wide as the longest of them, and two fifths of the room at most", () => {
  const short = besideOf([{ words: "Yes" }, { words: "No" }], 800),
    longer = besideOf([{ words: "Yes" }, { came: "The reader, live since noon", words: "Yes" }], 800);
  assert.ok(short < 100, `${short} for a Yes`);
  assert.ok(longer > short);
  assert.equal(besideOf([{ words: "A pick in many words ".repeat(20) }], 800), 320);
  assert.ok(besideOf([], 800) > 0);
});
