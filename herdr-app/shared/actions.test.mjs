import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

host.reset();
const { ACTIONS, ACTION_WIDTH } = await loadMod("../shared/actions.js"), { textPx } = await loadMod("../shared/lines.js");

test("every main button's words are short enough to read whole at the one width they share", () => {
  for (const [kind, label] of Object.entries(ACTIONS)) assert.ok(label.split(" ").length <= 3 && textPx(label, 13) + 26 <= ACTION_WIDTH && ACTION_WIDTH <= 150, kind);
});
