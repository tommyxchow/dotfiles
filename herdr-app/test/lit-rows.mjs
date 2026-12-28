// Every row that lights up under the pointer keeps room at both its sides, so its highlight never touches what's in it. The fake kit hands
// each part with a `lights` layer (shared/motion.js) here (fake-modules/gpui-kit.mjs), in every panel's own tests, so a row with a highlight of its own is found
// by itself and no test asks for this.

import assert from "node:assert/strict";
import { after } from "node:test";
import { onceDrawn } from "./once-drawn.mjs";

const panel = /[\\/]mods[\\/](tc-[a-z]+)[\\/][^\\/]+\.test\.mjs$/.exec(process.argv[1] ?? "")?.[1];
const LEAST = 2; // What a few words in a row have, to stay clear of what is beside them. A whole row has 8.

const said = (el, name) => el?.calls?.findLast(([call]) => call === name)?.[1];
const px = (el, ...names) => {
  for (const name of names) if (said(el, name)) return Number(said(el, name)[0]) || 0;
  return 0;
};
const isApart = (el) => said(el, "absolute") || /-lit$/.test(String(el?.elementId ?? ""));
const RAW = Symbol.for("fake-host.raw");
// The room at one side before anything shows, through every box that only holds others.
function roomAt(drawn, side, isInside = false) {
  const el = drawn?.[RAW] ?? drawn;
  if (!el || typeof el !== "object" || !el.calls) return 0;
  const [pad, margin] = side === "left" ? ["pl", "ml"] : ["pr", "mr"],
    own = px(el, pad, "px", "p") + px(el, margin, "mx");
  if (own >= LEAST || !["div", "h_flex", "v_flex"].includes(el.kind)) return own;
  // Centered, as an icon in its button is, or in a box as wide as it was worked out to be.
  if (said(el, "justify_center") || (el.kind === "v_flex" && said(el, "items_center")) || (isInside && said(el, "w")))
    return LEAST;
  const inside = (el.children ?? []).filter((one) => !isApart(one?.[RAW] ?? one));
  if (!inside.length) return own + (typeof el.children?.[0] === "string" ? 0 : LEAST);
  const ends = el.kind === "h_flex" || said(el, "flex_row") ? [inside.at(side === "left" ? 0 : -1)] : inside;
  return own + Math.min(...ends.map((one) => roomAt(one, side, true)));
}

const tight = new Set();
const look = onceDrawn((node) => {
  const id = String(node.elementId ?? "");
  // Its own margin is where the row stands, not room in it.
  const bare = { ...node, calls: node.calls.filter(([name]) => !/^m[lrx]$/.test(name)) },
    [left, right] = [roomAt(bare, "left"), roomAt(bare, "right")];
  if (left < LEAST || right < LEAST) tight.add(id);
});
export function lit(node) {
  if (panel) look(node);
}
after(() => assert.deepEqual([...tight], [], "a row that lights up needs room at both sides (test/lit-rows.mjs)"));
