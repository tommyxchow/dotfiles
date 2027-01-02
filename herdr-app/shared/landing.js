// What shows where something you drag will land, one look for all of them: a tab over a pane (beside.js), and a tab in its row or a doc's
// in the page's (`landingSlot`). It's in the theme's accent, as what you picked is, and it's lit along its top as the window is.
//
// Over a pane it's the pane you'd get, in its place and with its corners, and the open one seems to draw in to make room. That one is only
// covered: a terminal gets no new size until you let go. All of it is one box whose sides move, with what's in it going along.

import { PathBuilder, div } from "gpui-kit";
import { v_flex } from "gpui-base";
import { hasMark, programMark } from "./program-mark.js";
import { FRAME, ROUND } from "./folded.js";
import { TEXT, isDark, lookOf, mix, textStyle } from "./look.js";
import { GLIDE, LIT, UNLIT, fadedIn, isStill, sprung } from "./motion.js";
import { across, at as part, down } from "./shapes.js";

// The empty slot in the row has the same fill as the foot of the preview.
const FOOT = 0.08,
  EDGE = 0.34;

const WHOLE = PathBuilder.fill()
  .move_to(0, 0)
  .line_to("100%", 0)
  .line_to("100%", "100%")
  .line_to(0, "100%")
  .close()
  .build();
const filled = (fill) => globalThis.window.paint_path(WHOLE, fill).absolute().inset_0().size_full();
// What a round corner leaves of its square, for each of the four, since Herdr rounds no gradient and cuts no terminal.
const K = 0.4477; // How far a curve's handle is from the corner, of a quarter circle.
const cutOf = (x, y) => {
  const X = (n) => (x ? ROUND - n : n),
    Y = (n) => (y ? ROUND - n : n),
    r = ROUND;
  return PathBuilder.fill()
    .move_to(X(0), Y(0))
    .line_to(X(r), Y(0))
    .cubic_bezier_to(X(0), Y(r), X(r * K), Y(0), X(0), Y(r * K))
    .close()
    .build();
};
const CUTS = [0, 1].flatMap((x) => [0, 1].map((y) => ({ x, y, path: cutOf(x, y) })));
const cut = (x, y, color) =>
  globalThis.window
    .paint_path(CUTS.find((one) => one.x === x && one.y === y).path, color)
    .size(ROUND)
    .absolute();

const accent = (t) => (isDark(t) ? mix(t.picked, "#ffffff", 0.18) : t.picked);
// Along the top, brightest in the middle and gone at both ends.
const lit = (color) =>
  [0, 1].map((end) =>
    div()
      .absolute()
      .top(0)
      .h(1)
      .w("50%")
      .map((el) => (end ? el.right(0) : el.left(0)))
      .child(filled(end ? across(color, part(color, 0)) : across(part(color, 0), color))),
  );

// The gap that opens on one side of it, and the corners the open pane gets there.
const OPPOSITE = { left: "right", right: "left", top: "bottom", bottom: "top" };
const seam = (t, side, on, gap) => {
  const color = t.canvas,
    upright = side === "left" || side === "right",
    [from, to] = upright ? ["top", "bottom"] : ["left", "right"];
  return div()
    .id(`seam-${side}`)
    .absolute()
    [side](-gap)
    [from](0)
    [to](0)
    .map((el) => (upright ? el.w(gap) : el.h(gap)))
    .opacity(on ? 1 : 0)
    .when(!isStill(), (el) => el.transition("opacity", on ? LIT : UNLIT))
    .bg(color)
    .children(
      [0, 1].map((end) =>
        // The open pane's corner is the far one of the two, seen from here.
        (upright ? cut(side === "left" ? 1 : 0, end, color) : cut(end, side === "top" ? 1 : 0, color))
          [side](-ROUND)
          [end ? to : from](0),
      ),
    );
};

// Where it is over `half` of a pane, in px of the window as `px` counts them, with the gap that comes between the two, and as it starts and
// ends: with nothing of it left, at the window's side of that half.
export function landingBox({ side, half }, open, zoom, px) {
  const gap = FRAME / 2,
    inner = OPPOSITE[side],
    box = {
      left: px(half.left) + (inner === "left" ? gap : 0),
      right: px(half.right) - (inner === "right" ? gap : 0),
      top: px(half.top) + (inner === "top" ? gap : 0),
      bottom: px(half.bottom) - (inner === "bottom" ? gap : 0),
    };
  // On whole px, or half of an odd width ends one short of the window's side.
  for (const side of Object.keys(box)) box[side] = Math.round(box[side]);
  if (!open) box[inner] = box[side];
  return { left: box.left, top: box.top, width: box.right - box.left, height: box.bottom - box.top };
}

// `id` is this one's own, since two are on screen while you go from one pane to another. `open` is false at its start and as it goes.
export function landing(t, { id, to, open, face, zoom, px }) {
  const color = accent(t),
    at = landingBox(to, open, zoom, px),
    ink = t.muted;
  return sprung(
    div().id(id).absolute().left(at.left).top(at.top).w(at.width).h(at.height),
    GLIDE,
    "left",
    "top",
    "width",
    "height",
  )
    .children(Object.keys(OPPOSITE).map((side) => seam(t, side, open && OPPOSITE[to.side] === side, FRAME)))
    .child(
      div()
        .absolute()
        .inset_0()
        .overflow_hidden()
        .bg(part(t.background, 1))
        .child(filled(down(part(color, 0.22), part(color, FOOT))))
        .children(lit(part(isDark(t) ? color : "#ffffff", 1)))
        .children(CUTS.map(({ x, y }) => cut(x, y, t.canvas)[x ? "right" : "left"](0)[y ? "bottom" : "top"](0)))
        .child(div().absolute().inset_0().rounded(ROUND).border_1().border_color(part(color, EDGE)))
        .when(Boolean(face), (el) =>
          el.child(
            fadedIn(
              v_flex()
                .absolute()
                .inset_0()
                .items_center()
                .justify_center()
                .gap(10)
                .text_size(TEXT)
                .map(textStyle.label)
                .text_color(ink)
                .whitespace_nowrap()
                .when(hasMark(face), (el) => el.child(programMark(face, 42, ink)))
                .child(
                  div()
                    .max_w("80%")
                    .truncate()
                    .child(face?.name ?? ""),
                ),
              `${id}-name`,
              open,
            ),
          ),
        ),
    );
}

// The empty place in a row, where the one you drag would go. Fainter than a pane's, so it doesn't look like the open tab.
export const landingSlot = (t, round = lookOf(t).corner) => {
  const color = accent(t);
  return div().absolute().rounded(round).bg(part(color, FOOT)).border_1().border_color(part(color, EDGE));
};
