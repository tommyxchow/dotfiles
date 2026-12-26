// While something slides in the window, what can wait does: a shared write or a renamed tab draws every mod again, about 50ms
// each time, and one of those in the middle of a slide is what makes it stutter (docs/mods.md, "What a drawing costs").
// Each mod keeps its own.

// How long a page takes to come in after a press on its button, with the draw before it, and a little more.
export const SLIDES = 360;
let until = 0;
const all = (globalThis.tcSlides ??= { until: 0 }); // The last one in any mod, for what has several panels draw (lists.js).
const MOST = 1000;
export function hush(ms) {
  all.until = until = ms ? Math.max(until, Date.now() + ms) : 0;
} // None ends it.
// How long is left of it, or 0. A clock set back in the middle doesn't make it longer.
const leftOf = (end) => {
  const left = end - Date.now();
  return left > 0 && left <= MOST ? left : 0;
};
export const hushed = () => leftOf(until);
export const sliding = () => leftOf(all.until) > 0;
