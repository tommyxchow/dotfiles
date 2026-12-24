import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadMod, style } from "../test/fake-host.mjs";

const { stateMark } = await loadMod("../shared/work-states.js");
const STEP = 100; // How often Herdr turns an icon, in ms.

test("each step of the working mark's turn puts a spoke where the next one was, and one held still doesn't turn", () => {
  const spokes = readFileSync(new URL("../mods/tc-side/spinner.svg", import.meta.url), "utf8").match(/<path/g).length;
  assert.equal(style(stateMark({ working: "#fff" }, "working"), "spin"), spokes * STEP);
  assert.equal(style(stateMark({ working: "#fff" }, "working", true), "spin"), undefined);
});
