import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { MANY, manyRow } = await loadMod("../shared/pick-rows.js");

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
