// Which pictures of a doc are photos, and the one that stands for it where there's no room for its name (shared/pin-tile.js).

import { readyPicture, smallReady } from "./doc-pictures.js";
import { resolvePath } from "./shared/markdown.js";

const JPEG = /\.jpe?g$/i;
const readyIn = (doc, src) => {
  const its = readyPicture(resolvePath(src, doc.path));
  return its && "path" in its ? its : null;
};
// By its name before anyone has looked at it, and a screenshot is none.
export const isPhoto = (doc, src) => JPEG.test(src) || JPEG.test(readyIn(doc, src)?.path ?? "");

// The one it names for its cover, or else its first, as { path, width, height } of its small copy. Null for a doc with none, and until its copy
// is there. `shown(src)` is what the page has of one, for a computer that makes no copies.
export function photoOf(doc, shown) {
  const src = doc.cover ?? doc.blocks.find((block) => block.kind === "image" && isPhoto(doc, block.src))?.src,
    its = src ? (readyIn(doc, src) ?? shown(src)) : null;
  if (!its?.path || !its.size?.width || !its.size.height) return null;
  return { path: smallReady(its.path) ?? its.path, width: its.size.width, height: its.size.height };
}
