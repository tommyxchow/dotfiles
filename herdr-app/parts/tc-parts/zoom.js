// Where each small thing and its copy four times as big go on their sheet. The page draws the small ones (small.js) and
// kitchen-sink.mjs copies their pixels up into the room beside them, so both read it from here.

export const TIMES = 4;
// How wide their sheet's room is, which main.js makes less in a smaller window.
export const ROOM = { wide: 1660 };
const CAPTION = 18,
  GAP = 14,
  DOWN = 20;

// `cells` are { w, h }, the box a small thing is drawn in. Each gets its place on a sheet `width` wide: { x, y, w, h } for the
// small one and { x, y } for the big one to its right, with the caption over both. `tall` is all of it.
export function placed(cells, width) {
  let x = 0,
    y = 0,
    row = 0;
  const at = cells.map(({ w, h }) => {
    const wide = w + GAP + w * TIMES,
      high = CAPTION + h * TIMES;
    if (x && x + wide > width) {
      x = 0;
      y += row + DOWN;
      row = 0;
    }
    const cell = {
      caption: { x, y },
      small: { x, y: y + CAPTION, w, h },
      big: { x: x + w + GAP, y: y + CAPTION },
    };
    x += wide + 2 * GAP;
    row = Math.max(row, high);
    return cell;
  });
  return { at, tall: y + row };
}
