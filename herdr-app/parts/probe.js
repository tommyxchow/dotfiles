// Lets photos.sh find and press what our panels draw, in its private window only: `photos.sh parts` puts this into
// that window's copy of each mod, and it's never installed. It does what probe.json in the app's folder says:
//   { n, mark: { "<id>": "#rrggbb" }, act: [["<id>", "<handler>", <its event>]], open: ["<id>"], call: [["<method>", <argument>]], ids }
// `mark` fills each named element with a color no theme has, so a second photo says exactly where it is. Two mods can
// give the same name to different things, so "tc-side/<id>" is only that mod's. `act` calls
// what a pointer would have called, and `open` holds a hover card up, since the kit opens one only for a real pointer.
// `call` runs a method on each view that has it, for what has no id.
// An id that ends in @over or @down is drawn as if it were, for the page of parts (tc-parts).
// `ids` writes down everything that has an id, for picking what to photograph.

import { div } from "gpui-kit";
import { HoverCard, Popover, Popup } from "gpui-base";
import { appHome, checking, readTextFile } from "herdr";

// Every mod draws with the same elements, so they're changed once, by whichever loads first.
const state = globalThis.partsProbe ??= { asked: { n: 0 }, drawn: new Map() };
// What to fill an element with. A name that has a * stands for any that starts and ends as it does.
function colorFor(id) {
  const { mark } = state.asked;
  if (!mark || typeof id !== "string") return null;
  return mark[`${state.mod}/${id}`] ?? mark[id] ?? Object.entries(mark).find(([name]) => { const [start, end] = name.split("*"); return end !== undefined && id.startsWith(start) && id.endsWith(end); })?.[1];
}
if (!state.on) {
  state.on = true;
  const element = Object.getPrototypeOf(div()), name = element.id;
  element.id = function (id) {
    const el = name.call(this, id), color = colorFor(id);
    el.probed = id;
    state.drawn.set(id, { mod: state.mod });
    for (const [wear, ends] of el.worn ?? []) if (ends.test(id)) wear(el);
    // The first child, so what's inside it, which can be marked too, shows over it.
    return color ? el.relative().child(div().absolute().inset_0().bg(color)) : el;
  };
  for (const event of ["on_click", "on_hover", "on_mouse_move", "on_open_change"]) {
    const on = element[event];
    element[event] = function (handler) { const its = state.drawn.get(this.probed); if (its) its[event] = handler; return on.call(this, handler); };
  }
  const down = element.on_mouse_down;
  element.on_mouse_down = function (button, handler) { const its = state.drawn.get(this.probed); if (its && button === "right") its.on_right = handler; return down.call(this, button, handler); };
  // An id that ends in @over or @down wears what it would under the pointer. What fades in is motion.js's to hold.
  for (const [style, ends] of [["hover", /@(over|down)(-lit)?$/], ["active", /@down(-lit)?$/]]) {
    const set = element[style];
    element[style] = function (wear) { const el = set.call(this, wear); if (ends.test(el.probed ?? "")) wear(el); else if (!el.probed) (el.worn ??= []).push([wear, ends]); return el; };
  }
}

// Each mod has a hover card of its own, though.
const card = HoverCard.new;
HoverCard.new = (id) => {
  if (!state.asked.open?.some((one) => id.startsWith(one))) return card.call(HoverCard, id);
  // The bare popup it is made of, which is up for as long as it's drawn. hover-card.js calls these in this order.
  let side, row;
  const held = { anchor: (at) => { side = at; return held; }, open_delay: () => held, close_delay: () => held, trigger: (el) => { row = el; return held; }, content: (el) => Popup.new(id, row).anchor(side).content(el) };
  return held;
};

const menu = Popover.new;
Popover.new = (id) => {
  const el = menu.call(Popover, id), on = el.on_open_change;
  el.on_open_change = function (handler) { state.drawn.set(id, { mod: state.mod, on_open_change: handler }); return on.call(this, handler); };
  return el;
};

// Draws a view, saying whose it is while it does.
export function drawnBy(mod, draw) {
  state.mod = mod;
  try { return draw(); } finally { state.mod = null; }
}

// Called by each view as it's made, with the name of its mod.
export function probe(view, cx, mod) {
  if (checking()) return;
  let n = 0;
  cx.timer.every(100, (cx) => cx.spawn(async (cx) => {
    let next;
    try { next = JSON.parse(await readTextFile(`${appHome()}/probe.json`)); } catch { return; } // Half written.
    if (!next || next.n === n) return;
    n = next.n;
    // Every view draws again, and the one that drew a thing presses it, since what opens on a timer draws only that view.
    if (state.asked.n !== n) {
      state.asked = next; state.left = [...next.act ?? []];
      for (const [id, handler] of state.left) if (!state.drawn.get(id)?.[handler]) console.log(`PROBE nothing to ${handler} on ${id}`);
      if (next.ids) { state.drawn.clear(); cx.timer.after(600, () => console.log(`PROBE ids ${JSON.stringify([...state.drawn.keys()])}`)); }
    }
    const mine = ([id]) => (state.drawn.get(id)?.mod ?? mod) === mod, now = state.left.filter(mine);
    state.left = state.left.filter((one) => !mine(one));
    for (const [id, handler, event] of now) state.drawn.get(id)?.[handler]?.(event, cx);
    for (const [path, ...args] of next.call ?? []) {
      const steps = path.split("."), method = steps.pop(), on = steps.reduce((at, step) => at?.[step], view);
      if (typeof on?.[method] === "function") on[method](...args, cx);
    }
    cx.notify();
  }));
}
