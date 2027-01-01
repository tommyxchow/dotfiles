// Which pictures of a doc are photos, and the one that stands for it on its tab (shared/pin-tile.js).

import { picturesAt, readyPicture, smallReady } from "./doc-pictures.js";
import { pictureSourcesOf } from "./docs.js";
import { resolvePath } from "./shared/markdown.js";

const JPEG = /\.jpe?g$/i;
const readyIn = (doc, src) => {
  const its = readyPicture(resolvePath(src, doc.path));
  return its && "path" in its ? its : null;
};
// By its name before anyone has looked at it, and a screenshot is none.
export const isPhoto = (doc, src) => JPEG.test(src) || JPEG.test(readyIn(doc, src)?.path ?? "");

// The first photo in a doc. Fifteen docs with 150 screenshots each took 14 ms to look through, after every draw.
const firsts = new WeakMap();
function firstPhoto(doc) {
  const at = picturesAt(),
    key = doc.pictureSources ?? doc.blocks,
    had = firsts.get(key);
  if (had?.at === at) return had.src;
  const src = pictureSourcesOf(doc).find((src) => isPhoto(doc, src));
  firsts.set(key, { at, src });
  return src;
}

// The one it names for its cover, or else its first, as { path, width, height } of its small copy. Null for a doc with none, and until that copy is
// there: up to fifteen of these are up at once, and a whole photo of 4K takes 33 MB to draw.
export function photoOf(doc) {
  const src = doc.cover ?? firstPhoto(doc),
    its = src ? readyIn(doc, src) : null,
    path = its && smallReady(its.path);
  return path && its.size?.width && its.size.height ? { path, width: its.size.width, height: its.size.height } : null;
}
