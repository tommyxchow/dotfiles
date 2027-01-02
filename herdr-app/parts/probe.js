// Lets photos.sh find and press what our panels draw, in its private window only: `photos.sh parts` puts this into
// that window's copy of each mod, and it's never installed. It does what probe.json in the app's folder says:
//   { n, mark: { "<id>": "#rrggbb" }, act: [["<id>", "<handler>", <its event>]], call: [["<method>", <argument>]], ids }
// `mark` fills each named element with a color no theme has, so a second photo says exactly where it is. Two mods can
// give the same name to different things, so "tc-side/<id>" is only that mod's. `act` calls
// what a pointer would have called.
// `call` runs a method on each view that has it, for what has no id.
// With `film` in place of all those it only presses, for film.mjs, and nothing is drawn again but what the press draws: [["<id>", "<handler>",
// <its event>, <ms from now>]], where the handler "run" is a window command. When each was pressed goes to probe-said-<n>.json.
// An id that ends in @over or @down is drawn as if it were, for the page of parts (tc-parts).
// `ids` writes down everything that has an id, for picking what to photograph.

import { div } from "gpui-kit";
import { Popover } from "gpui-base";
import { appHome, checking, readTextFile, run, writeTextFile } from "herdr";

// What's looked at and pressed is a class around the panel's own, which an empty one that becomes the panel at a start would lose (pieces.mjs).
const pieces = (globalThis.tcPieces ??= { made: new Map(), of: {} });
for (const mod of ["tc-side", "tc-docs"]) (pieces.ran ??= new Set()).add(mod);

// Every mod draws with the same elements, so they're changed once, by whichever loads first.
const state = (globalThis.partsProbe ??= { asked: { n: 0 }, drawn: new Map() });
// What to fill an element with. A name that has a * stands for any that starts and ends as it does.
function colorFor(id) {
  const { mark } = state.asked;
  if (!mark || typeof id !== "string") return null;
  return (
    mark[`${state.mod}/${id}`] ??
    mark[id] ??
    Object.entries(mark).find(([name]) => {
      const [start, end] = name.split("*");
      return end !== undefined && id.startsWith(start) && id.endsWith(end);
    })?.[1]
  );
}
if (!state.on) {
  state.on = true;
  const element = Object.getPrototypeOf(div()),
    name = element.id;
  element.id = function (id) {
    const el = name.call(this, id),
      color = colorFor(id);
    el.probed = id;
    const its = { mod: state.mod, view: state.view };
    state.drawn.set(id, its);
    (state.byMod ??= new Map()).set(`${state.mod}/${id}`, its);
    for (const [wear, ends] of el.worn ?? []) if (ends.test(id)) wear(el);
    // The first child, so what's inside it, which can be marked too, shows over it.
    return color ? el.relative().child(div().absolute().inset_0().bg(color)) : el;
  };
  for (const event of ["on_click", "on_hover", "on_mouse_move", "on_open_change", "on_key_down"]) {
    const on = element[event];
    element[event] = function (handler) {
      const its = state.drawn.get(this.probed);
      if (its) its[event] = handler;
      return on.call(this, handler);
    };
  }
  const down = element.on_mouse_down;
  element.on_mouse_down = function (button, handler) {
    const its = state.drawn.get(this.probed);
    if (its && button === "right") its.on_right = handler;
    return down.call(this, button, handler);
  };
  // An id that ends in @over or @down wears what it would under the pointer. What fades in is motion.js's to hold.
  for (const [style, ends] of [
    ["hover", /@(over|down)(-lit)?$/],
    ["active", /@down(-lit)?$/],
  ]) {
    const set = element[style];
    element[style] = function (wear) {
      const el = set.call(this, wear);
      if (ends.test(el.probed ?? "")) wear(el);
      else if (!el.probed) (el.worn ??= []).push([wear, ends]);
      return el;
    };
  }
}

// What was drawn with that name, or as "tc-side/<name>" by that mod, or for one with a * the first that starts and ends as it does.
function drawnAs(name) {
  if (state.byMod?.has(name)) return state.byMod.get(name);
  if (state.drawn.has(name) || !name.includes("*")) return state.drawn.get(name);
  const [start, end] = name.split("*");
  return [...state.drawn].find(([id]) => id.startsWith(start) && id.endsWith(end))?.[1];
}

// Every load of every panel's copy comes by here, so it goes around Herdr's own and never around an earlier one: each of those is a call
// deeper, and at about 95 the window ends without a word (12/21, two photo runs).
const menu = (globalThis.partsMenu ??= Popover.new);
Popover.new = (id) => {
  const el = menu.call(Popover, id),
    on = el.on_open_change;
  el.on_open_change = function (handler) {
    state.drawn.set(id, { mod: state.mod, view: state.view, on_open_change: handler });
    return on.call(this, handler);
  };
  return el;
};

// Draws a view, saying whose it is while it does. A list draws its rows inside its own draw until they have views.
export function drawnBy(mod, draw) {
  const before = state.mod;
  state.mod = mod;
  try {
    return draw();
  } finally {
    state.mod = before;
  }
}

// The same for the view, since the sidebar is several of one mod, and Herdr lets none of them redraw another's rows.
function drawnIn(view, draw) {
  const before = state.view;
  state.view = view;
  try {
    return draw();
  } finally {
    state.view = before;
  }
}

// A row that's a view of its own (row-views.js) draws after its list has, so it says whose it is itself. One that looks the
// same isn't drawn again, so what's asked is part of its look.
const { RowViews } = await import("./row-views.js").catch(() => ({}));
function rowsBy(mod) {
  if (!RowViews || RowViews.probed) return;
  RowViews.probed = true;
  const { row, part } = RowViews.prototype,
    own = (draw) => {
      const { view } = state;
      return (t) => drawnBy(mod, () => drawnIn(view, () => draw(t)));
    };
  const asked = (as) => as && `${state.asked.n} ${as}`;
  RowViews.prototype.row = function (t, id, draw, { look = null, news = null, ...more } = {}) {
    return row.call(this, t, id, own(draw), { ...more, look: asked(look), news: asked(news) });
  };
  RowViews.prototype.part = function (t, id, draw, box, { look = null, ...more } = {}) {
    return part.call(this, t, id, own(draw), box, { ...more, look: asked(look) });
  };
}

const belongs = (id, view, mod) => {
  const its = drawnAs(id);
  return its?.view ? its.view === view : (its?.mod ?? mod) === mod;
};
// Each press at its own moment. What a press drew is looked up only then, since the one before it can have drawn it anew.
function films({ n, film }, view, mod, cx) {
  if (state.film?.n !== n) state.film = { n, taken: new Set(), said: [] };
  const { taken, said } = state.film;
  film.forEach(([id, handler, event, after = 0], i) => {
    if (taken.has(i) || !(handler === "run" || belongs(id, view, mod))) return;
    taken.add(i);
    cx.timer.after(after, (cx) => {
      const press = handler === "run" ? (event) => run(id, event ?? {}) : drawnAs(id)?.[handler];
      said[i] = press ? Date.now() : null;
      try {
        press?.(event, cx);
      } catch (error) {
        said[i] = String(error?.message ?? error);
      }
      if (Object.keys(said).length === film.length)
        cx.spawn(() => writeTextFile(`${appHome()}/probe-said-${n}.json`, JSON.stringify({ n, said })));
    });
  });
}

// Called by each view as it's made, with the name of its mod.
export function probe(view, cx, mod) {
  if (checking()) return;
  rowsBy(mod);
  const { render } = view;
  view.render = (cx) => drawnIn(view, () => render.call(view, cx));
  let n = 0;
  cx.timer.every(100, (cx) =>
    cx.spawn(async (cx) => {
      let next;
      try {
        next = JSON.parse(await readTextFile(`${appHome()}/probe.json`));
      } catch {
        return;
      } // Half written.
      if (!next || next.n === n) return;
      n = next.n;
      if (next.film) return films(next, view, mod, cx);
      // Every view draws again, and the one that drew a thing presses it, since what opens on a timer draws only that view.
      if (state.asked.n !== n) {
        state.asked = next;
        state.left = [...(next.act ?? [])];
        for (const [id, handler] of state.left)
          if (!drawnAs(id)?.[handler]) console.log(`PROBE nothing to ${handler} on ${id}`);
        if (next.ids) {
          state.drawn.clear();
          cx.timer.after(600, (cx) => {
            // With what each hears, which is how it can be pressed.
            const all = [...state.drawn].map(([id, { mod, view: _, ...hears }]) => [id, mod, ...Object.keys(hears)]);
            console.log(`PROBE ids ${JSON.stringify(all.map(([id]) => id))}`);
            cx.spawn(() => writeTextFile(`${appHome()}/probe-ids-${next.n}.json`, JSON.stringify(all)));
          });
        }
      }
      const mine = ([id]) => belongs(id, view, mod),
        now = state.left.filter(mine);
      state.left = state.left.filter((one) => !mine(one));
      for (const [id, handler, event] of now) drawnAs(id)?.[handler]?.(event, cx);
      for (const [path, ...args] of next.call ?? []) {
        const steps = path.split("."),
          method = steps.pop(),
          on = steps.reduce((at, step) => at?.[step], view);
        if (typeof on?.[method] === "function") on[method](...args, cx);
      }
      // The sidebar skips its nested Inbox and Spaces when only a probe mark changed, even when clearing it.
      if (mod === "tc-side") for (const list of view.over ?? []) cx.notify(list);
      cx.notify();
    }),
  );
}
