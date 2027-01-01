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
  /^(name|now|under|where|says|doc|read|wrong|session|decided|line|file|finished|tab|page|band|doing)(-|$)|^needs-.*-(ask|told)$|^answer-told$/;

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

// The fake host doesn't lay out flex rows. Check an explicit width or a whole row
// with just one icon. A picture has its own placement test against the drawn sign.
const width = (node) => node.calls?.find(([key]) => key === "size" || key === "w")?.[1][0];
export function tooWide(node) {
  const wide = width(node) ?? (node.calls.some(([key]) => key === "w_full") ? Infinity : 0);
  // Allow three square buttons' worth of room for a centered glyph. The row
  // of five steps and the thumbnails with comment badges name the entire group.
  const height = node.calls.find(([key]) => key === "h")?.[1][0] ?? 28;
  if (!node.tip || wide <= 3 * Math.max(28, height) || bare(said(node))) return false;
  let icon = null;
  const visit = (part) => {
    const it = part?.[RAW] ?? part;
    if (it?.kind === "image" || it?.elementId === `${node.elementId}-mark`) return false;
    if (it?.kind === "svg") {
      if (icon) return false;
      icon = it;
    }
    return (it?.children ?? []).every(visit);
  };
  return visit(node) && Boolean(icon) && wide > 3 * (width(icon) ?? 16);
}

const found = new Map(),
  distant = new Set();
// A control gets its tooltip before its words, so it's read once the draw is over.
export const tipped = onceDrawn((one) => {
  if (repeats(one)) found.set(one.elementId, one.tip);
  if (tooWide(one)) distant.add(one.elementId);
});
after(() => assert.deepEqual([...distant], [], "put the tooltip on the icon button instead of its wide container"));

// The other way round: a button that shows only an icon says nowhere what a press does, so it needs a tooltip. One that
// holds a button of its own, like the frame around a picture, is that button's to name, and a box to type in has its hint.
const own = (it) => it?.handlers?.on_click || it?.tip;
const drawsIcon = (node, top = true) => {
  const it = node?.[RAW] ?? node;
  return it?.kind === "svg" || ((top || !own(it)) && (it?.children ?? []).some((one) => drawsIcon(one, false)));
};
// Its words are elsewhere: the sidebar's usage, and the folded one's sections and Inbox, open their card as the pointer rests on them, and so
// does a pin on a picture, whose card has what you wrote there. A small picture of a group is the picture itself, and its name is under the large one.
const NAMED_ELSEWHERE = /^(ring-|rail-|group-to-|(small-)?pin-|answer-clear$)/;
export const unnamed = (one) =>
  !one.tip &&
  !bare(said(one)) &&
  !NAMED_ELSEWHERE.test(one.elementId ?? "") &&
  !one.calls.some(([call]) => call === "cursor_text") &&
  drawsIcon(one);
const nameless = new Set(),
  named = new Set();
export const presses = onceDrawn((one) => {
  const id = one.elementId;
  if (one.tip) named.add(id);
  else if (
    id === "turn-on" ||
    id === "turn-back" ||
    (id === "page-activity" && width(one) === 40) || // In the folded strip, where its list has the name at its top.
    id === "agents-counts"
  ) {
    // Hover opens a card instead of a tooltip. Its button still needs a name.
    if (!one.calls.some(([call, [label]]) => call === "accessibility_label" && label?.trim())) nameless.add(id);
  } else if (unnamed(one)) nameless.add(id);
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
