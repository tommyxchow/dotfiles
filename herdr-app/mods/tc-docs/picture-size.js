// How large the copies of a doc's pictures are, for the page (doc-pictures.js) and for what makes them (doc-pictures.mjs).

// A copy as wide as it's drawn, in steps, so a pane that's dragged a little wider still has the right one. `fine` is how many pixels the screen
// has for each of Herdr's. Herdr hands a picture to the graphics card in one go, which stops the window for 50 to 70 ms with a 4K one.
const STEP = 320;
export const copyWidth = (px, fine = 1) => Math.max(STEP, Math.ceil((px * fine) / STEP) * STEP);
// One that's there already does too, unless it's much larger than what's asked for.
export const doesFor = (its, wide) => its >= wide && its <= 2 * wide;
// One that's hardly larger than its copy would be is drawn as it is.
const SPARES = 1.25;
export const needsCopy = (size, wide) => size.width > wide * SPARES;

// The small pictures under a group: how tall each is, and how wide at least and at most.
export const SMALL = 36,
  LEAST = 24,
  MOST = 96;
export const smallSize = (size) => {
  if (!size) return { wide: 64, high: SMALL };
  const wide = Math.min(MOST, Math.max(LEAST, Math.round((SMALL * size.width) / size.height)));
  return { wide, high: Math.min(SMALL, Math.max(8, Math.round((wide * size.height) / size.width))) };
};
// Its file, beside the copy it's of. For a screen with twice the pixels it's twice as large.
export const smallName = (name) => name.replace(/\.\w+$/, "-small.png");
// How wide a copy is by its name, or as wide as its picture.
export const widthOf = (name, size) => Math.min(size.width, Number(/-(\d+)\.\w+$/.exec(name)?.[1] ?? Infinity));
