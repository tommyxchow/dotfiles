import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod, theme } from "../test/fake-host.mjs";

const { MANY, manyRow } = await loadMod("../shared/pick-rows.js");

test("a line of picks whose list can never turn a ring, like the folded sidebar's, has a mark that doesn't look stuck", () => {
  const t = { working: "#fc0", foreground: "#fff", muted: "#aaa", dim: "#888", hover: "#222" },
    many = { key: MANY, says: "3 picks being worked on", turns: true },
    drawn = (still) =>
      findAll(
        manyRow(t, many, false, { lead: 14, high: 18, still }, () => {}),
        () => true,
      )
        .map((el) => JSON.stringify(el))
        .join();
  assert.match(drawn(true), /circle-half/);
  assert.doesNotMatch(drawn(false), /circle-half/);
});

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
