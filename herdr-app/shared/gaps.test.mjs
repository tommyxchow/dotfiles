import { test } from "node:test";
import assert from "node:assert/strict";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { findAll, host, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { sideLine } = await import("./gaps.js");

test("a line of the sidebar's runs from side to side with no gaps, and starts and ends where its words do beside a card", () => {
  const t = dress(theme());
  for (const [pane_gaps, inset] of [
    [undefined, 0],
    [false, 0],
    [true, 16],
    ["4", 16], // A layout from before it was a switch, there until an install has written the new one.
    ["off", 0],
  ]) {
    host.state.layoutOptions = { pane_gaps };
    for (const [side, border] of [
      ["top", "border_t"],
      ["bottom", "border_b"],
    ]) {
      const part = div().map(sideLine(t, side)),
        [line] = findAll(part, (n) => style(n, "absolute"));
      assert.deepEqual([style(line, "left"), style(line, "right"), style(line, side)], [inset, inset, -1]);
      assert.equal(style(part, border), 1, "it takes the same room in both");
    }
  }
});
