// tc's own helpers for the spaces and agents lists: the PR badge's colors and words,
// and the lists' scroll-edge fades. Not part of Herdr's sheet-side.

import { div, Background, PathBuilder } from "gpui-kit";
import { appHome } from "herdr";

// The dotfiles badge script, linked into this folder by the dotfiles installer, so
// both lists compute the same badge and line counts.
export const badgeScript = () => `${appHome()}/mods/tc-side/badge.mjs`;

// A badge's colors: red for a failed check or requested changes, orange while
// checks run, green once approved.
export function badgeColor(t, text) {
  if (/✗|changes/.test(text)) return t.ansi1;
  if (text.includes("◌")) return t.ansi3;
  if (text.includes("approved")) return t.ansi2;
  // Merged and closed are history, so they fade; an open PR or a CI result reads
  // a step brighter.
  if (/merged|closed/.test(text)) return t.dim;
  return t.muted;
}

// The badge in words for its tooltip: "#12 approved ✓" reads "Pull request #12:
// approved, CI passed", and "CI ✗" reads "Default branch: CI failed".
export function badgeTip(text) {
  const ci = { "✓": "CI passed", "✗": "CI failed", "◌": "CI running" }[text.match(/[✓✗◌]/u)?.[0]];
  if (text.startsWith("CI")) return `Default branch: ${ci ?? "no CI"}`;
  const [, number, state] = text.match(/^#(\d+) (\w+)/) ?? [];
  if (!number) return text;
  const words = state === "changes" ? "changes requested" : state;
  return `Pull request #${number}: ${[words, ci].filter(Boolean).join(", ")}`;
}

// A list's scroll edges fade into the sidebar while more of it sits past them. The
// fade is an overlay, so it takes no room and moves nothing. `window` from "herdr"
// shadows the global one that paints.
const FADE_PX = 16;
const FADE_RECT = PathBuilder.fill().move_to(0, 0).line_to("100%", 0).line_to("100%", "100%").line_to(0, "100%").close().build();
// A stop's position is a fraction from 0 to 1, though the kit's types call it a percentage.
function fade(t, edge) {
  const toward = Background.linear_gradient(edge === "top" ? 180 : 0, Background.stop(t.chrome, 0), Background.stop(`${t.chrome}00`, 1));
  return div().absolute().left(0).right(0).h(FADE_PX).when(edge === "top", (el) => el.top(0)).when(edge === "bottom", (el) => el.bottom(0))
    .child(globalThis.window.paint_path(FADE_RECT, toward).size_full());
}

// Which edges have more past them, like "top bottom". The sizes are the last
// layout's, so a render after rows or height change reads them a frame late; a
// 250 ms check compares this against what was drawn and redraws on a change.
export function fadeEdges(scroll) {
  const y = scroll.offset().y;
  const atEnd = y + scroll.viewport_size().height >= scroll.content_size().height - 1;
  return [y > 0 && "top", !atEnd && "bottom"].filter(Boolean).join(" ");
}

// The fades for the edges `fadeEdges` named when the list was drawn.
export const fades = (t, edges) => edges.split(" ").filter(Boolean).map((edge) => fade(t, edge));

// Each distinct problem is logged once, not on every refresh.
const warned = new Set();
export function warn(what, err) {
  const line = `tc-side: ${what}: ${err}`;
  if (!warned.has(line)) console.log(line);
  warned.add(line);
  return null;
}
