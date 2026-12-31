// Whatever lights up under the pointer and takes a press shows the hand there, as every other button does. The fake kit hands each part with
// a press here (fake-modules/gpui-kit.mjs), so a new one is found by itself. One that's switched off neither lights up nor has the hand.

import assert from "node:assert/strict";
import { after } from "node:test";
import { onceDrawn } from "./once-drawn.mjs";

const RAW = Symbol.for("fake-host.raw");
const without = new Set();
export const hand = onceDrawn((one) => {
  // A notice with nothing to open lights up for nobody, and hears the press so it doesn't move the window.
  if (one.calls.some(([call, [is]]) => call === "role" && is === "status")) return;
  const lights =
    one.hoverStyle || one.children.some((child) => /-lit$/.test(String((child?.[RAW] ?? child)?.elementId ?? "")));
  if (lights && !one.calls.some(([call]) => call.startsWith("cursor_"))) without.add(String(one.elementId ?? one.kind));
});
after(() =>
  assert.deepEqual([...without], [], "what lights up and can be pressed needs cursor_pointer() (test/hands.mjs)"),
);
