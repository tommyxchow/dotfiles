// The picture an entry's agent saved for its card on Home (spot.js), for the entry itself: where to find it, and how it's drawn. On the card
// that opens on the entry it's a thumbnail (thumbs.js).

import { div, image, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { showFile } from "./ask-picture.js";
import { iconButton } from "./buttons.js";
import { lengthOn } from "./clip-mark.js";
import { pictureKind } from "./doc-images.js";
import { ICON, ROW, inCorner, isDark, lookOf, raised } from "./look.js";
import { shy } from "./motion.js";
import { drawnFrom, inTheme, savedIn } from "./spot.js";
import { tipOn } from "./tip.js";

// Pictures a report names by where they are, in the order it does. The first is the one it says to look at. One on another machine is
// left out, since only looking for `//host/share` signs in to that host.
const PICTURE =
  /!\[[^\]]{0,300}\]\(<?([^)>]{1,300})>?\)|(?<![\w:/])(?:[A-Za-z]:|~)?[\\/][^\s`()<>"*|]{0,300}?(?: [^\s`()<>"*|]{1,100}?){0,6}?\.(?:png|jpe?g|gif|webp)\b/gi;
export const picturesOf = (report) =>
  [...new Set([...report.matchAll(PICTURE)].map(([whole, linked]) => linked ?? whole))].filter(
    (path) => pictureKind(path) && !/^(?:[\\/]{2}|[a-z][a-z+.-]+:)/i.test(path),
  );

// A picture belongs to what its agent finished within this long of saving it. One saved later is of other work.
const BEFORE = 24 * 3600_000,
  AFTER = 10 * 60_000;
// Whether one may still come for an entry with none.
export const mayCome = (entry) => Date.now() < entry.at + AFTER;
const folderOf = (path) => path.replace(/\\/g, "/").replace(/\/[^/]*$/, "");

// Finds an entry's, beside the first picture its report names or in its agent's folder, or null. `copy` puts it in the folder in Herdr's own
// that the view's mod has, one for all its views since each copier starts by emptying that (doc-images.js), and `home` is where the agents' folders are.
export const finder = (copy, home) => async (entry, report, sleep) => {
  const named = picturesOf(report ?? "")[0]?.replace(/^~(?=[\\/])/, home),
    folders = [
      ...new Set(
        [named && folderOf(named), /^[\w.-]+$/.test(entry.by) && `${home.replace(/\\/g, "/")}/docs/${entry.by}`].filter(
          Boolean,
        ),
      ),
    ];
  const [it] = (await Promise.all(folders.map(savedIn)))
    .filter((one) => one && one.at >= entry.at - BEFORE && one.at <= entry.at + AFTER)
    .sort((a, b) => b.at - a.at);
  return it ? drawnFrom(it, copy, sleep) : null;
};

// One as wide as `wide` at most, as { image, width, high }, or null with none.
export function fitted(t, saved, wide) {
  const it = inTheme(saved, "big", isDark(t));
  if (!it) return null;
  const width = Math.min(wide, it.width);
  return { image: it.image, width, high: Math.round((it.height * width) / it.width) };
}
// As an element, anew in each draw, since Herdr takes one only once.
export const drawn = (it) => image(it.image).w(it.width).h(it.high).flex_none();

// `el`, which has one in it, made something to press: that opens the whole picture it's of, big, where it zooms and Escape closes it. Under the
// pointer the button that says so comes up in its corner, as on a picture in Docs. `before` is what goes first, like closing the card it's in.
export function opens(t, id, saved, el, before = (_cx) => {}, look = {}) {
  const size = ({ big }) => ({ width: 2 * big.width, height: 2 * big.height });
  return enlarges(
    t,
    id,
    el,
    (cx) => {
      before(cx);
      showFile({
        file: saved.full ?? null,
        drawn: {
          path: saved.dark.big.image,
          light: saved.light?.big.image ?? null,
          size: size(saved.dark),
          clip: look.clip ?? null,
        },
        alt: look.alt ?? "",
      });
    },
    look,
  );
}
// A video's first frame, `wide` across, where nothing plays it in place: with its length, and a press that opens it big and plays it.
export const playsBig = (t, id, el, { path, size, clip, alt = "", wide }) =>
  enlarges(
    t,
    `video-${id}`,
    el.relative().children(lengthOn({ clip }, wide, lookOf(t).corner)),
    (_cx) => showFile({ file: clip.file, drawn: { path, size, clip }, alt }),
    { clip },
  );
const PLAY = "mods/tc-docs/play.svg";
// Where that sign is on a picture whose own corner is `round`, a look's usual one unless it's told.
const markIn = (t, small, round = lookOf(t).corner) => {
  const { gap, corner } = inCorner(round);
  return { inset: gap, size: small ? ICON + 8 : ROW + 2, corner };
};
// The picture and the part of its label over it take the same press.
// With `clip` it's a video, which plays there, so its sign says that. `round` is the corner `el` has.
export function enlarges(t, id, el, press, { small = false, clip = null, round = undefined } = {}) {
  const mark = markIn(t, small, round);
  const open = (_e, cx) => {
    cx.stop_propagation();
    press(cx);
  };
  return div()
    .id(id)
    .relative()
    .flex_none()
    .cursor_pointer()
    .on_hover(t.motion?.hovering?.(id) ?? (() => {}))
    .on_click(open)
    .child(el)
    .accessibility_label(clip ? "Play" : "Enlarge")
    .map(tipOn(t, id, clip ? "Play" : "Enlarge", { topRight: { ...mark, open }, below: true }))
    .child(shy(t, id, enlargeMark(t, id, mark, null, clip ? PLAY : undefined)));
}
// That sign alone, over what has it in a `relative` box that says it's pointed at by `id`. `press(cx)` is for one that does something by itself.
export const enlargeSign = (t, id, small = false, press = null) =>
  shy(t, id, enlargeMark(t, id, markIn(t, small), press));
// The same where it's always there, on a page whose pictures don't look like something to press, with what a press does as the picture's tooltip.
// The tooltip takes the presses on the sign it stands by, so it opens the picture too.
export const signed = (t, id, open, clip, round) => {
  const mark = markIn(t, true, round);
  return (el) =>
    el
      .accessibility_label(clip ? "Play" : "Enlarge")
      .map(tipOn(t, id, clip ? "Play" : "Enlarge", { topRight: { ...mark, open }, below: true }))
      .child(enlargeMark(t, id, mark, null, clip ? PLAY : undefined));
};
function enlargeMark(t, id, { inset, size, corner }, press = null, sign = "mods/tc-docs/maximize-2.svg") {
  return h_flex()
    .id(`${id}-mark`)
    .absolute()
    .top(inset)
    .right(inset)
    .size(size)
    .justify_center()
    .rounded(corner)
    .border_1()
    .border_color(lookOf(t).rim)
    .bg(t.popover)
    .map(raised.tip)
    .child(
      press
        ? iconButton(`enlarge-${id}`, sign, true, t, press, "Enlarge", corner - 1)
        : svg(sign).size(ICON).text_color(t.foreground),
    );
}
