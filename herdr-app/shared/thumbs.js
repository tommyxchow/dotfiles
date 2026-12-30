// The picture an entry's agent saved (saved-picture.js) as a thumbnail, beside the title of the card that opens on the entry: one size on
// every card, whatever the picture's own shape, and a press opens it big. What's in it is a small copy cut outside a draw
// (tc-side/small-picture.mjs): the busiest part of a tall or a wide one, or the whole of one too small to fill it.

import { appHome, exec } from "herdr";
import * as fs from "fs/promises";
import { image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { isDark, lookOf } from "./look.js";
import { opens } from "./saved-picture.js";
import { inTheme } from "./spot.js";
import { unlessCut } from "./unless-cut.js";

// With `THUMB_DOWN` it ends with a title of two lines and who it's by, which is most of them, so it adds no height to those, and it's nearly twice
// as wide as that, as a screen is. `THUMB_DOWN` puts it as far under the card's top as it is from its side, and `THUMB_GAP` is the room to the words.
export const THUMB = { wide: 96, high: 52 },
  THUMB_DOWN = 4,
  THUMB_GAP = 12;
const INSIDE = { wide: THUMB.wide - 2, high: THUMB.high - 2 }; // Of its edge.
// Around one that's whole, so it reads as a small thing in a frame and never touches the round corners.
const AIR = 6;
const LIMIT_MS = 20_000, // For a few of them, which take a fraction of a second.
  CUT_MS = LIMIT_MS + 5000; // When Herdr has ended it on the way.

// How it's shown, in the pixels it's drawn at: `part` of it, filling the frame, or whole and never larger than it is.
export function thumbSize({ width, height }) {
  if (width >= INSIDE.wide && height >= INSIDE.high) return { part: true, width: INSIDE.wide, height: INSIDE.high };
  return whole({ width, height });
}
function whole({ width, height }) {
  const by = Math.min(1, (INSIDE.wide - 2 * AIR) / width, (INSIDE.high - 2 * AIR) / height);
  return { part: false, width: Math.max(1, Math.round(width * by)), height: Math.max(1, Math.round(height * by)) };
}

const nameOf = (path) => path.replace(/\.\w+$/, "-thumb.png");

// Cuts them, those asked for together in one go. Until its own is there, and where it can't be made, a picture is drawn from the small copy its
// agent saved, whole.
export class Thumbs {
  constructor() {
    this.waiting = [];
    this.making = false;
  }

  // `saved` as saved-picture.js finds it, which gets a `thumb` in each theme. Call it from a task of its own, whose `cx` this is.
  async cut(saved, cx) {
    this.waiting.push(...[saved.dark, saved.light].filter((one) => one && !one.thumb));
    if (this.making) return;
    this.making = true;
    const tried = new Set();
    while (this.waiting.length) {
      const some = this.waiting.splice(0);
      try {
        if (await unlessCut(cx, this.make(some), CUT_MS)) cx.notify();
      } catch (e) {
        console.log(`no thumbnails: ${e?.message ?? e}`);
        // One that was cut off gets one more try.
        if (e?.isCut) this.waiting.push(...some.filter((one) => !tried.has(one)));
        for (const one of some) tried.add(one);
      }
    }
    this.making = false;
  }
  // True when there's a new one to draw.
  async make(all) {
    const home = appHome().replace(/\\/g, "/"),
      names = async () => new Set(await fs.readdir(`${home}/${all[0].big.image.split("/")[0]}`)),
      isIn = (list, { big }) => list.has(nameOf(big.image).split("/").at(-1));
    const jobs = [],
      before = await names();
    for (const one of all) {
      const { big } = one,
        { part, width, height } = thumbSize(big),
        to = nameOf(big.image);
      // Twice what's drawn, for a screen with twice the pixels. A picture's name says what's in it, so one that's there already is of the same,
      // and entries of one agent often share one.
      if (!isIn(before, one) && !jobs.some((job) => job.to === `${home}/${to}`))
        jobs.push({ from: `${home}/${big.image}`, to: `${home}/${to}`, width: 2 * width, height: 2 * height, part });
    }
    if (jobs.length)
      await exec("node", [`${home}/mods/tc-side/small-picture.mjs`, JSON.stringify(jobs)], {
        timeout: LIMIT_MS,
      }).catch((e) => console.log(`no thumbnails: ${e?.message ?? e}`));
    const now = await names(),
      made = all.filter((one) => isIn(now, one));
    for (const one of made) one.thumb = { image: nameOf(one.big.image), ...thumbSize(one.big) };
    return made.length > 0;
  }
}

// `saved` as it is now, for a card that's up, or its picture would change from the whole of it to a part while you look.
export const asItIs = (saved) =>
  saved && { ...saved, dark: { ...saved.dark }, light: saved.light && { ...saved.light } };

// It, or null with no picture. `before` is what a press does first, like closing the card it's in.
export function thumbnail(t, id, saved, before) {
  const dark = isDark(t),
    small = inTheme(saved, "small", dark);
  if (!small) return null;
  const { corner, line } = lookOf(t),
    { image: path, part, width, height } = inTheme(saved, "thumb", dark) ?? { image: small.image, ...whole(small) };
  const frame = h_flex()
    .w(THUMB.wide)
    .h(THUMB.high)
    .flex_none()
    .items_center()
    .justify_center()
    .overflow_hidden()
    .rounded(corner)
    .border_1()
    .border_color(t.motion?.has?.(id) ? t.muted : line) // Its edge lights up, since a fill over it would gray the picture.
    .bg(inTheme(saved, "big", dark).ground ?? t.background)
    .child(
      image(path)
        .w(width)
        .h(height)
        .flex_none()
        .when(part, (el) => el.rounded(corner - 1)),
    );
  return opens(t, id, saved, frame, before, { small: true }).w(THUMB.wide).mt(THUMB_DOWN).ml(THUMB_GAP);
}
