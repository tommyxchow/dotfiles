import { test } from "node:test";
import assert from "node:assert/strict";
import { findAll, loadMod } from "../test/fake-host.mjs";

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
