// What leaves the app for a browser or another program, and the arrow that says so: ↗ at the end of a row, a button or a menu's item.
// A link in the middle of a sentence has none, since a page of them would be all arrows, and neither does anything that opens in Herdr.
// Every address is opened from here, and a test fails on one that isn't (outward.test.mjs), so a new way out can't be without its arrow.

import { svg } from "gpui-kit";

const ARROW = "mods/tc-docs/arrow-up-right.svg";
export const OUT_PX = 12;
export const OUT_GAP = 5; // From the words it ends.
export const isOut = (link) => /^https?:/i.test(link ?? "");
export const openOut = (url, cx) => cx.open_url(url);

// Small and quiet: it's there to be seen when you look for it, and the words come first.
export const outArrow = (t, color = t.dim) => svg(ARROW).size(OUT_PX).flex_none().text_color(color);
