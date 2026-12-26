// The pictures your requests came back with, read once their row is unfolded: { path, size, light } as `imageCopier` gives one, null for one
// that isn't there or has no size to draw it at, like an SVG, and undefined while it's read.

import { fileOf } from "./shared/activity-view.js";
import { forTheme, imageCopier } from "./shared/doc-images.js";
import { lookOf } from "./shared/look.js";
import { PlainPairs, fitsOver } from "./shared/pairs.js";
import { drawn, opens } from "./shared/saved-picture.js";
import { div } from "gpui-kit";

// Shared by every Home, since each copier starts by emptying its folder: each link's { picture, waits }, the Homes to tell once it's read.
const known = new Map(),
  copy = imageCopier("asked-images", () =>
    [...known.values()].flatMap(({ picture }) => [picture?.path, picture?.light].filter(Boolean)),
  );

// Wide enough to tell one picture from another, and no taller than the words beside it.
export const PEEK = 176;
const PEEK_HIGH = 76;

export function pictureOf(link, cx) {
  const was = known.get(link);
  if (was) {
    if (was.picture === undefined) was.waits.add(cx);
    return was.picture;
  }
  const one = { picture: undefined, waits: new Set([cx]) },
    file = fileOf(link);
  known.set(link, one);
  cx.spawn(async (cx) => {
    const found = await copy(file, "", (ms) => cx.sleep(ms)).catch(() => null);
    one.picture = found?.size ? found : null;
    for (const home of one.waits) home.notify();
  });
}
// Forgotten as its row unfolds, so each look has it as it is by then, and one that folds away keeps it till it's gone.
export const forget = (link) => known.delete(link);

// A before and an after that came with a request, over each other with a line to drag. `found` are both as `pictureOf` gives them.
export const PAIR = { wide: 420, high: 240 };
const pairs = new PlainPairs();
export const isPair = (found) =>
  fitsOver({ sides: true, all: [0, 1] }, (i) => (found[i] === undefined ? { loading: true } : (found[i] ?? {})));
export const pairOf = (t, id, links, found, wide) =>
  pairs.one(
    t,
    id,
    found.map((picture, i) => picture && { ...picture, file: fileOf(links[i]) }),
    { ...PAIR, wide: Math.min(wide, PAIR.wide) },
  );

// The top of one, which has what it's of, with a press that opens all of it big. Its room is there while it's read and stays the same for a
// flat one, which stands in its middle, so nothing moves.
export function peek(t, id, link, picture) {
  const { corner, line } = lookOf(t),
    frame = div()
      .flex_none()
      .w(PEEK)
      .h(PEEK_HIGH)
      .overflow_hidden()
      .rounded(corner - 2)
      .border_1()
      .border_color(line)
      .bg(t.background);
  if (!picture) return frame;
  const { width, height } = picture.size,
    wide = PEEK - 2,
    high = Math.round((height * wide) / width),
    whole = (image) => ({ big: { image, width: width / 2, height: height / 2 } });
  return opens(
    t,
    id,
    { full: fileOf(link), dark: whole(picture.path), light: picture.light ? whole(picture.light) : null },
    frame
      .pt(Math.max(0, (PEEK_HIGH - 2 - high) / 2))
      .child(drawn({ image: forTheme(picture, t).path, width: wide, high })),
  );
}
