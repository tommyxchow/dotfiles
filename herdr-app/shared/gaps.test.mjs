import { test } from "node:test";
import assert from "node:assert/strict";
import { div } from "../test/fake-modules/gpui-kit.mjs";
import { findAll, host, style } from "../test/fake-host.mjs";

const { theme } = await import("herdr"),
  { dress } = await import("./look.js"),
  { sideLine } = await import("./gaps.js"),
  { lamp } = await import("./lamp.js");

test("a line of the sidebar's runs from side to side with no gaps, and starts and ends where its words do beside a card", () => {
  const t = dress(theme());
  for (const [pane_gaps, inset] of [
    [undefined, 0],
    ["off", 0],
    ["4", 16],
    ["12", 16],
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

test("the light under a line that ends early is gone by the sides too", () => {
  const t = dress(theme()),
    painted = (ends) =>
      findAll(lamp(t, "l", { hue: "needs", x: 40, reach: 210, ends }), (n) => n.kind === "paint_path").length;
  assert.equal(painted(16) - painted(0), 2);
  // On the line itself it ends with the line, however narrow the sidebar is.
  const past = findAll(lamp(t, "l", { hue: "needs", x: 40, reach: 210, ends: 16 }), (n) => style(n, "h") === 1);
  assert.deepEqual(
    past.map((n) => ["left", "right", "top", "w", "bg"].map((of) => style(n, of))),
    [
      [0, undefined, 0, 16, t.chrome],
      [undefined, 0, 0, 16, t.chrome],
    ],
  );
});
