// Gives each filled or lined box a color of its own while `shapes.on`, so one photo says where each is (../corners.mjs), and keeps the corners it was given.
// `element` is what Herdr's elements inherit from, `shapes` is { on, all }, and `told()` is what else is kept with each. For the Kitchen sink
// (shapes.js) and for a private window's real pages (../live-boxes.js), never for a window someone uses. With `points` what fills only under the
// pointer is filled all the time, so every button has its box without a hand on it.

// As in ../corners.mjs: far apart, so a mix of two at an edge is none of them.
const colorOf = (n) => `#${(((n + 1) * 0x9e3779b1) >>> 8).toString(16).padStart(6, "0")}`;

export function numberBoxes(element, shapes, told = () => ({}), points = false) {
  const { bg, border_color, opacity } = element;
  const clear = (color) => typeof color === "string" && /^#[\da-f]{6}00$/i.test(color);

  function numbered(el, line = null) {
    return shapes.all.push({ el, line, ...told() }) - 1;
  }
  function painted(el) {
    el.shape ??= numbered(el);
    return bg.call(el, colorOf(el.shape));
  }
  element.bg = function (color) {
    if (!shapes.on || this.bare || clear(color)) return bg.call(this, color);
    this.fill = color;
    return typeof color === "string" ? painted(this) : this; // A fade or a light has no edge.
  };
  element.border_color = function (color) {
    if (!shapes.on || this.bare || clear(color)) return border_color.call(this, color);
    if (!this.lined) {
      // A line over or under something parts it from the next, and one on more sides is no box (../room.mjs).
      if (this.sides?.size !== 1) return border_color.call(this, "#00000000");
      return border_color.call(this, colorOf(numbered(this, [...this.sides][0])));
    }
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
  for (const side of ["t", "b", "l", "r", "x", "y"])
    for (const name of [`border_${side}`, `border_${side}_1`, `border_${side}_2`]) {
      const own = element[name];
      if (own)
        element[name] = function (...given) {
          (this.sides ??= new Set()).add(side);
          return own.apply(this, given);
        };
    }
  for (const name of ["shadow", "shadow_sm", "shadow_md", "shadow_lg", "shadow_2xl", "hover", "active"]) {
    const own = element[name];
    if (own)
      element[name] = function (...given) {
        if (name === "shadow_2xl") this.raised = true; // As in ink.js.
        return shapes.on ? this : own.apply(this, given);
      };
  }
  if (points) {
    const quiet = element.hover;
    element.hover = function (style) {
      if (!shapes.on) return quiet.call(this, style);
      const its = new Proxy({}, { get: (_, name) => (color) => (name === "bg" && this.bg(color), its) });
      style(its);
      return this;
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

  // How high it was made, which is more than the photo shows of one that's cut.
  const high = element.h;
  element.h = function (...given) {
    if (typeof given[0] === "number") this.tall = given[0];
    return high.apply(this, given);
  };
}
