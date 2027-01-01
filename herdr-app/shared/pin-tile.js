// What stands for a page you can be on, on its tab and wherever there's no room for its name (page-bar.js, tab.js): on a quiet ground the picture of a session or of
// Today, or the first letter of a doc, since those all have the same icon. One with a photo of its own has a bit of that.

import { div, image } from "gpui-kit";
import { h_flex } from "gpui-base";
import { PIN_TILE, ROW, SMALL_TALL, lookOf, nested, textStyle, typeSize } from "./look.js";

const lettersIn = (word) => word?.match(/[\p{L}\p{N}]/gu) ?? [];

// One letter for each of `names`, and two where another has the same one: its first two words' if those tell them apart, and else its first
// with the one where the two names part.
export function pinLetters(names) {
  const all = names.map((name) => {
    const words = name
      .split(/\s+/)
      .map(lettersIn)
      .filter(({ length }) => length);
    return { firsts: words.map(([first]) => first.toUpperCase()), rest: words.flat().map((one) => one.toLowerCase()) };
  });
  const same = (says, i) => all.some((_one, other) => other !== i && says(all[other]) === says(all[i])),
    one = ({ firsts }) => firsts[0] ?? "",
    two = ({ firsts }) => `${firsts[0]}${firsts[1]?.toLowerCase() ?? ""}`;
  return all.map((its, i) => {
    if (!same(one, i)) return one(its);
    if (its.firsts.length > 1 && !same(two, i)) return two(its);
    const parts = its.rest.findIndex(
      (letter, at) => at && all.some((other) => other !== its && one(other) === one(its) && other.rest[at] !== letter),
    );
    return one(its) + (its.rest[parts] ?? "");
  });
}

// `photo` is { path, width, height }, and `picture` an icon as it's drawn. `grounds` are the colors under it, the lowest first: Herdr cuts a picture off along straight lines, so
// they're drawn again over its corners.
export function pinTile(
  t,
  { photo = null, letters = "", picture = null },
  { grounds = [t.background], ink = t.muted } = {},
) {
  const corner = nested(lookOf(t).corner, (ROW - PIN_TILE) / 2);
  const box = () => h_flex().relative().size(PIN_TILE).flex_none().items_center().justify_center();
  if (!photo)
    return box()
      .rounded(corner)
      .bg(lookOf(t).key)
      .text_color(ink)
      .text_size([...letters].length > 1 ? typeSize.smallChoice : typeSize.small) // Two at the larger size touch its edges.
      .line_height(SMALL_TALL)
      .map(textStyle.label)
      .child(picture ?? letters);
  const scale = PIN_TILE / Math.min(photo.width, photo.height),
    [wide, high] = [photo.width * scale, photo.height * scale];
  return box()
    .overflow_hidden()
    .child(
      image(photo.path)
        .absolute()
        .left((PIN_TILE - wide) / 2)
        .top((PIN_TILE - high) / 2)
        .w(wide)
        .h(high),
    )
    .children(
      grounds.map((color) =>
        div()
          .absolute()
          .left(-corner)
          .top(-corner)
          .size(PIN_TILE + 2 * corner)
          .rounded(2 * corner)
          .border(corner)
          .border_color(color),
      ),
    );
}
