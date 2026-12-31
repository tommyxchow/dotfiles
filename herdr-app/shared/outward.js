// What leaves the app for a browser or another program, and the arrow that says so: ↗ at the end of a row, a button or a menu's item.
// A link in the middle of a sentence has none, and neither does anything that opens in Herdr.
// A row of the sidebar's Cloud has it only with the pointer or the keyboard on it (sections.js): its heading says where all of them are.
// Every address is opened from here, and a test fails on one that isn't (outward.test.mjs), so a new way out can't be without its arrow.

import { blankRight } from "./ink.js";
import { svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { openPull, staysHere } from "./open-pull.js";
import { changesPull } from "./pull-address.js";

export const OUT_ARROW = "mods/tc-docs/arrow-up-right.svg";
export const OUT_PX = 12;
export const OUT_GAP = 5; // From the words it ends.
export const isWeb = (link) => /^https?:/i.test(link ?? "");
// The kinds of file Herdr can't show and hands to their usual program. No kind that runs is among them, nor one that can carry a macro by its name.
const FOR_PROGRAMS =
  /\.(?:pdf|epub|docx?|xlsx?|pptx?|rtf|od[tsp]|pages|numbers|key|mp3|m4a|wav|flac|ogg|mp4|m4v|mov|mkv|webm|avi|heic|tiff?|psd|fig|sketch)$/i;
export const usesProgram = (path) => FOR_PROGRAMS.test(path);
// A folder opens in the system's own window, and a link to one is known by the slash it ends in. A path that isn't whole is only copied.
const isWhole = (link) => /^(?:[a-z]:|file:|~?[\\/])/i.test(link);
export const isOut = (link) =>
  isWeb(link)
    ? !staysHere(changesPull(link)?.url)
    : isWhole(link ?? "") && (usesProgram(link.replace(/#[^/]*$/, "")) || /[\\/]$/.test(link));
export const openOut = (url, cx) => {
  const pull = changesPull(url);
  if (!pull) cx.open_url(url);
  else if (!openPull(pull.url)) cx.open_url(`${pull.url}/files`);
};
// Its page itself, from where it's shown here already.
export const openPage = (url, cx) => cx.open_url(url);

// A row of things to press, given those that stay in Herdr and those that leave it. What leaves stands at the row's far end, the way its
// arrow points. With only one of the two kinds they stay where they are, since nothing is there to tell them from. Those that don't fit on
// a line go on under it, still at the end, `under` px apart.
export const outAtEnd = (stays, leaves, gap, under = 0) =>
  stays.length && leaves.length
    ? [...stays, h_flex().min_w(0).ml_auto().flex_wrap().justify_end().gap_x(gap).gap_y(under).children(leaves)]
    : [...stays, ...leaves];

// Small and quiet: it's there to be seen when you look for it, and the words come first.
export const outArrow = (t, color = t.dim) => svg(OUT_ARROW).size(OUT_PX).flex_none().text_color(color);
// At the end of a list's row, where a word there would end (ink.js), with `beside` between it and the end of the box it's in.
export const outLast = (el, beside = 0) => el.relative().left(beside + blankRight(OUT_ARROW, OUT_PX));
