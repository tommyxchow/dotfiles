// While something slides in the window, what can wait does: a shared write or a renamed tab draws every mod again, about 50ms
// each time, and one of those in the middle of a slide is what makes it stutter (docs/mods.md, "What a drawing costs").
// Each mod keeps its own.

// How long the slide of the fill between the pages' buttons takes with the draw before it, and a little more (page-buttons.js).
export const SLIDES = 360;
let until = 0;
const MOST = 1000;
export function hush(ms) {
  until = ms ? Math.max(until, Date.now() + ms) : 0;
} // None ends it.
// How long is left of it, or 0. A clock set back in the middle doesn't make it longer.
export const hushed = () => {
  const left = until - Date.now();
  return left > 0 && left <= MOST ? left : 0;
};
