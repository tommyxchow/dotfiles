// Every part a test draws that can be pressed has to have a line in shared/part-names.js, or what you use of it isn't counted
// under a name (shared/use-count.js). The fake kit hands each one here (fake-modules/gpui-kit.mjs), so no test asks for this.
// A panel's own tests are what's looked at: the ids in the shared parts' tests are made up.

import assert from "node:assert/strict";
import { after } from "node:test";
import { DOWN, PARTS, partOf } from "../shared/part-names.js";
import { onceDrawn } from "./once-drawn.mjs";

const panel = /[\\/]mods[\\/](tc-[a-z]+)[\\/][^\\/]+\.test\.mjs$/.exec(process.argv[1] ?? "")?.[1];
// A pages' row is drawn over them by tc-pane, and its tests are with the pages'.
// The sidebar's Home integration test renders the actual Requests switch even on an empty page.
const others = {
  "tc-docs": ["tc-pane"],
  "tc-side": /[\\/]home\.test\.mjs$/.test(process.argv[1] ?? "") ? ["tc-docs"] : [],
};

const nameless = new Set();
// Its id can come after its handler, so it's read once the draw is over.
const drawn = onceDrawn(([node, table, from]) => {
  const id = node.tcId ?? node.elementId ?? node.arg?.id; // One named for the counting, and a list is made with its id.
  if (id === undefined && table === PARTS) nameless.add(`one with no id, ${from()}`);
  if (id !== undefined && (table === PARTS || /-button$/.test(id)))
    if (![panel, ...(others[panel] ?? [])].some((one) => partOf(one, String(id), table))) nameless.add(id);
});
export function pressable(node, prop, button) {
  if (!panel) return;
  const down = prop === "on_mouse_down" && button === "left";
  if (!["on_click", "on_item_click"].includes(prop) && !down) return;
  const { stack } = new Error(); // Where it's made, for one with no id to say it by.
  drawn([
    node,
    down ? DOWN : PARTS,
    () => /[^\\/]+[\\/][^\\/]+\.js:\d+/.exec(stack.replace(/^.*fake-modules.*$/gm, ""))?.[0],
  ]);
}
after(() =>
  assert.deepEqual(
    [...nameless],
    [],
    `a part you can press needs a line for ${panel} in herdr-app/shared/part-names.js, with \`*\` where its id has a path or a name`,
  ),
);
