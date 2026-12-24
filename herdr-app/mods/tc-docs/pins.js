// A comment on one spot of a picture. A click on the enlarged picture puts a pin there and opens the comment's box beside
// it, and what's sent says where the spot is, what's marked near it, and has a close-up of it (close-up.mjs).
// A pin is a comment like any other (comments.js), whose part also has `spot`: { x, y, of, src, file }, in the picture's
// own pixels, with the size it had, its address in the doc, and Herdr's copy of it that was on screen.

import { appHome, exec } from "herdr";
import { div, svg } from "gpui-kit";
import { isDark, raised } from "./shared/look.js";
import { resolvePath } from "./shared/markdown.js";
import { placeOf } from "./comment-store.js";

// The pin on the enlarged picture, as big as the least a hand hits, and the one on the page, where the picture is smaller.
export const PIN = 24,
  SMALL_PIN = 18;
export const PIN_BOX = 320; // How wide a pin's comment is: two or three short lines, so it covers little of what it's about.
const LIMIT_MS = 20_000; // For all the close-ups of one send, which take about a second.

// A drop whose sharp corner is on the spot, up and to the right of it, so it never covers what it's about. A mark in a mock-up is
// a violet ring with a number: this has neither. The picture under it doesn't change with the theme, so a pin doesn't either: light
// while it waits, dark with a check once it's sent, and each with a line of the other around it, so it shows on any picture.
export function pinAt(t, id, { x, y, open = false, sent = false }, size = PIN) {
  const [light, dark] = isDark(t) ? [t.foreground, t.background] : [t.background, t.foreground],
    went = sent && !open;
  return div()
    .id(id)
    .absolute()
    .left(x + 1)
    .top(y - size - 1)
    .size(size)
    .flex()
    .items_center()
    .justify_center()
    .cursor_pointer()
    .rounded(size / 2)
    .rounded_bl(2)
    .border(2)
    .border_color(open || went ? light : dark)
    .bg(open ? t.focus : went ? dark : light)
    .map(raised.tip)
    .when(went, (e) =>
      e.child(
        svg("mods/tc-docs/check.svg")
          .size(size - (size < PIN ? 5 : 10))
          .text_color(light),
      ),
    );
}

// Where a pin's box goes, `wide` by `tall`, in a pane whose room for it is { left, top, right, bottom }: at the pin's right, and with no
// room there over it, or else under the spot. What was pinned is around the pin's corner, down and to the left of it, so a box at
// its left would cover that. It slides along to stay whole.
export function besidePin({ x, y }, { wide, tall }, { left, top, right, bottom }) {
  const GAP = 8,
    CLEAR = 28,
    within = (at, least, most) => Math.max(least, Math.min(most, at)),
    after = x + 1 + PIN + GAP; // CLEAR is about a button's height.
  if (after + wide <= right) return { x: after, y: within(y - PIN - 1, top, bottom - tall) };
  const over = y - PIN - 1 - GAP - tall;
  return {
    x: within(x + 1 + PIN - wide, left, right - wide),
    y: over >= top ? over : within(y + CLEAR, top, bottom - tall),
  };
}

// Where a spot is on a picture of `size`, which can have been drawn again at another one.
export const spotOn = ({ x, y, of }, size) => ({ x: (x / of[0]) * size.width, y: (y / of[1]) * size.height });

// What each pin's close-up is, by the comment's id. Nothing here stops a send: a pin with none still says its spot.
export async function lookClose(doc, comments, copy) {
  const home = appHome().replace(/\\/g, "/"),
    pins = comments
      .filter(({ on }) => on.spot)
      .map((comment) => {
        const { spot } = comment.on,
          { index, changed } = placeOf(doc, comment.on),
          src = changed ? spot.src : (doc.blocks[index]?.src ?? spot.src);
        return {
          id: comment.id,
          files: [`${home}/docs-images/${spot.file}`, resolvePath(src, doc.path)],
          x: spot.x,
          y: spot.y,
          of: spot.of,
        };
      });
  if (!pins.length) return {};
  // A copy is named by what's in it, so another name now is another picture.
  const copies = new Map(
    await Promise.all(
      [...new Set(pins.map((pin) => pin.files[1]))].map(async (file) => [
        file,
        (await copy(file).catch(() => null))?.path.split("/").at(-1),
      ]),
    ),
  );
  const files = Object.fromEntries(
    pins.map(({ id, files: [seen, file] }) => [id, { file, changed: copies.get(file) !== seen.split("/").at(-1) }]),
  );
  try {
    const { code, stdout, stderr } = await exec(
      "node",
      [`${home}/mods/tc-docs/close-up.mjs`, JSON.stringify({ folder: `${home}/close-ups`, pins })],
      { timeout: LIMIT_MS },
    );
    if (stderr?.trim()) console.log(`tc-docs: ${stderr.trim()}`);
    if (code !== 0) return files;
    const found = JSON.parse(stdout);
    return Object.fromEntries(pins.map(({ id }) => [id, { ...files[id], ...found[id] }]));
  } catch (e) {
    console.log(`tc-docs: no close-ups: ${e?.message ?? e}`);
    return files;
  }
}
