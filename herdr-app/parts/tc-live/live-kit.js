// What the live parts get as "gpui-kit" and, from live-base.js, as "gpui-base": Herdr's own. Only an element whose id ends in @over or @down
// wears what it would under the pointer, so each of a part's states stays there to be looked at beside the others. What fades in under the
// pointer is the part's own to hold (main.js). The Kitchen sink does it for every element of its window (../probe.js), which would slow the
// real panels of this one.

import * as kit from "gpui-kit";
export * from "gpui-kit";

// With the layer a highlight is drawn on (shared/motion.js).
const OVER = /@(?:over|down)(?:-lit)?$/,
  DOWN = /@down(?:-lit)?$/;
export const drawn = new Set(); // The ids of that kind since the part began to draw.
export function wearing(el) {
  const worn = [],
    { id, hover, active } = el;
  let named = "";
  el.id = function (name) {
    named = String(name);
    if (OVER.test(named) && !named.endsWith("-lit")) drawn.add(named);
    const it = id.call(this, name);
    for (const [when, wear] of worn.splice(0)) if (when.test(named)) wear(it);
    return it;
  };
  for (const [name, own, when] of [
    ["hover", hover, OVER],
    ["active", active, DOWN],
  ])
    el[name] = function (wear) {
      const it = own.call(this, wear);
      if (when.test(named)) wear(it);
      else if (!named) worn.push([when, wear]);
      return it;
    };
  return el;
}
export const div = () => wearing(kit.div());
