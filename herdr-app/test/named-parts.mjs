// Every part a test draws that can be pressed has to have a line in shared/part-names.js, or what you use of it isn't counted
// under a name (shared/use-count.js). The fake kit hands each one here (fake-modules/gpui-kit.mjs), so no test asks for this.
// A panel's own tests are what's looked at: the ids in the shared parts' tests are made up.

import assert from "node:assert/strict";
import { after } from "node:test";
import { DOWN, PARTS, partOf } from "../shared/part-names.js";

const panel = /[\\/]mods[\\/](tc-[a-z]+)[\\/][^\\/]+\.test\.mjs$/.exec(process.argv[1] ?? "")?.[1];
// A pages' row is drawn over them by tc-pane, and its tests are with the pages'.
const others = { "tc-docs": ["tc-pane"] };

const nameless = new Set();
let drawn = null;
export function pressable(node, prop, button) {
  if (!panel) return;
  const down = prop === "on_mouse_down" && button === "left";
  if (!["on_click", "on_item_click"].includes(prop) && !down) return;
  // Its id can come after its handler, so it's read once the draw is over.
  drawn ??=
    (queueMicrotask(() => {
      for (const [node, table] of drawn) {
        const id = node.elementId ?? node.arg?.id; // A list is made with its id.
        if (id !== undefined && (table === PARTS || /-button$/.test(id)))
          if (![panel, ...(others[panel] ?? [])].some((one) => partOf(one, String(id), table))) nameless.add(id);
      }
      drawn = null;
    }),
    []);
  drawn.push([node, down ? DOWN : PARTS]);
}
after(() =>
  assert.deepEqual(
    [...nameless],
    [],
    `a part you can press needs a line for ${panel} in herdr-app/shared/part-names.js, with \`*\` where its id has a path or a name`,
  ),
);
