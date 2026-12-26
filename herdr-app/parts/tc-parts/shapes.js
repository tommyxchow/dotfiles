// Finds out where each filled or lined box in the kitchen sink is and how round, by one photo, since Herdr tells a mod no element's place. On
// asking, each is filled with a color of its own, and ../corners.mjs reads the photo. For the kitchen sink's own window only. It goes on
// after ink.js, which takes off what an earlier load put on.

import { div } from "gpui-kit";

// `all` is what has been drawn since it was turned on, by number.
export const shapes = (globalThis.sinkShapes ??= { on: false, all: [] });
// As in ../corners.mjs: far apart, so a mix of two at an edge is none of them.
const colorOf = (n) => `#${(((n + 1) * 0x9e3779b1) >>> 8).toString(16).padStart(6, "0")}`;

const element = Object.getPrototypeOf(div()),
  { bg, border_color, opacity } = element;
const clear = (color) => typeof color === "string" && /^#[\da-f]{6}00$/i.test(color);

function painted(el) {
  if (el.shape === undefined) el.shape = shapes.all.push(el) - 1;
  return bg.call(el, colorOf(el.shape));
}
element.bg = function (color) {
  if (!shapes.on || this.bare || clear(color)) return bg.call(this, color);
  return typeof color === "string" ? painted(this) : this; // A fade or a light has no edge.
};
element.border_color = function (color) {
  if (!shapes.on || this.bare || clear(color)) return border_color.call(this, color);
  if (!this.lined) return border_color.call(this, "#00000000"); // A line on one side is no box.
  return border_color.call(painted(this), colorOf(this.shape));
};
element.opacity = function (much) {
  return opacity.call(this, shapes.on && much > 0 ? 1 : much);
};
for (const name of ["border", "border_1", "border_2"]) {
  const own = element[name];
  if (own)
    element[name] = function (...given) {
      this.lined = true;
      return own.apply(this, given);
    };
}
for (const name of ["shadow", "shadow_sm", "shadow_md", "shadow_lg", "shadow_2xl", "hover", "active"]) {
  const own = element[name];
  if (own)
    element[name] = function (...given) {
      return shapes.on ? this : own.apply(this, given);
    };
}
// Its corners from the top left round.
for (const [name, which] of Object.entries({
  rounded: [0, 1, 2, 3],
  rounded_full: [0, 1, 2, 3],
  rounded_t: [0, 1],
  rounded_r: [1, 2],
  rounded_b: [2, 3],
  rounded_l: [3, 0],
  rounded_tl: [0],
  rounded_tr: [1],
  rounded_br: [2],
  rounded_bl: [3],
})) {
  const own = element[name];
  element[name] = function (...given) {
    this.corners ??= [0, 0, 0, 0];
    for (const i of which) this.corners[i] = name === "rounded_full" ? 9999 : given[0];
    return own.apply(this, given);
  };
}

const called = (el) => {
  for (let one = el; one; one = one.within) if (one.said || one.named) return String(one.said ?? one.named);
  return "";
};
export const toldShapes = () =>
  shapes.all.map((el, n) => ({ n, corners: el.corners ?? [0, 0, 0, 0], says: called(el).slice(0, 60) }));
