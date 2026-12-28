// Every tooltip a test draws has to add something: one that only says again what its control already shows fails the
// test file it was drawn in. The fake kit hands each one here (fake-modules/gpui-kit.mjs), so no test asks for this.
//
// Words drawn in the control already are given with `{ cut: TEXT }` (shared/tip.js), which opens them only where they
// don't fit, and isn't checked here.

import assert from "node:assert/strict";
import { after } from "node:test";
import { onceDrawn } from "./once-drawn.mjs";

const RAW = Symbol.for("fake-host.raw");
// These measure their own words and have a tooltip only where they're cut, and a page's button has its name for a moment
// more as it fades to an icon.
const MEASURED =
  /^(name|now|under|where|says|doc|read|wrong|session|decided|line|file|finished|tab|page|band|doing)(-|$)|^needs-.*-card$/;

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
// A control gets its tooltip before its words, so it's read once the draw is over.
export const tipped = onceDrawn((one) => {
  if (repeats(one)) found.set(one.elementId, one.tip);
});

// The other way round: a button that shows only an icon says nowhere what a press does, so it needs a tooltip. One that
// holds a button of its own, like the frame around a picture, is that button's to name, and a box to type in has its hint.
const own = (it) => it?.handlers?.on_click || it?.tip;
const drawsIcon = (node, top = true) => {
  const it = node?.[RAW] ?? node;
  return it?.kind === "svg" || ((top || !own(it)) && (it?.children ?? []).some((one) => drawsIcon(one, false)));
};
// Its words are elsewhere: the sidebar's usage, and the folded one's sections and Inbox, open their card as the pointer rests on them.
const NAMED_ELSEWHERE = /^(ring-|rail-|answer-clear$)/;
const nameless = new Set(),
  named = new Set();
export const presses = onceDrawn((one) => {
  const id = one.elementId;
  if (one.tip) named.add(id);
  else if (
    id === "turn-on" ||
    id === "turn-back" ||
    (id === "agents-counts" && one.children.some((child) => child.elementId === "agents-face"))
  ) {
    // Hover opens a card instead of a tooltip. Its button still needs a name.
    if (!one.calls.some(([call, [label]]) => call === "accessibility_label" && label?.trim())) nameless.add(id);
  } else if (!bare(said(one)) && !NAMED_ELSEWHERE.test(id ?? "") && !one.calls.some(([call]) => call === "cursor_text"))
    if (drawsIcon(one)) nameless.add(id);
});
// One without it for a moment, like a tab's × while the tab is dragged, has it in another draw.
after(() =>
  assert.deepEqual(
    [...nameless].filter((id) => !named.has(id)),
    [],
    "a button that shows only an icon needs a tooltip that says what a press does",
  ),
);
after(() =>
  assert.deepEqual(
    [...found],
    [],
    "a tooltip says only what its control already shows: leave it out, or give it `{ cut: TEXT }`",
  ),
);
