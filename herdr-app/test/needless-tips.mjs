// Every tooltip a test draws has to add something: one that only says again what its control already shows fails the
// test file it was drawn in. The fake kit hands each one here (fake-modules/gpui-kit.mjs), so no test asks for this.
//
// Words drawn in the control already are given with `{ cut: TEXT }` (shared/tip.js), which opens them only where they
// don't fit, and isn't checked here.

import assert from "node:assert/strict";
import { after } from "node:test";

const RAW = Symbol.for("fake-host.raw");
// These measure their own words and have a tooltip only where they're cut, and a page's button has its name for a moment
// more as it fades to an icon.
const MEASURED = /^(name|now|under|where|says|doc|read|wrong|needs|session|decided|line|file|finished|tab|page)(-|$)/;

const said = (node) =>
  typeof node === "string" || typeof node === "number"
    ? String(node)
    : ((node?.[RAW] ?? node)?.children ?? []).map(said).join(" ");
const bare = (words) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
export const repeats = (node) =>
  typeof node.tip === "string" &&
  bare(node.tip) !== "" &&
  !MEASURED.test(node.elementId ?? "") &&
  bare(said(node)).includes(bare(node.tip));

const found = new Map();
let drawn = null;
// A control gets its tooltip before its words, so it's read once the draw is over.
export function tipped(node) {
  drawn ??=
    (queueMicrotask(() => {
      for (const one of drawn) if (repeats(one)) found.set(one.elementId, one.tip);
      drawn = null;
    }),
    []);
  drawn.push(node);
}
after(() =>
  assert.deepEqual(
    [...found],
    [],
    "a tooltip says only what its control already shows: leave it out, or give it `{ cut: TEXT }`",
  ),
);
