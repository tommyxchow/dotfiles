// For a list whose rows are views of their own (shared/row-views.js) and say by a `look` when they have to be drawn again. As in
// Herdr, a row keeps what it last drew until it's told, where `nested` draws it afresh each time a test looks.

import { nested } from "./fake-host.mjs";

const RAW = Object.getOwnPropertySymbols(nested(class {}, null, null))[0];
const raw = (node) => node?.[RAW] ?? node;

// Everything an element says, but for what it does and how it moves, which goes by the draw before.
const called = (el, name) => el.calls?.findLast(([one]) => one === name)?.[1][0];
// The icon of one that turns (`turning` in shared/motion.js), which at rest is one drawing and after a turn still a stack of them.
const iconOf = (el) => {
  const layers = (el.children ?? []).map(raw);
  if (!el.calls?.some(([name]) => name === "size") || !layers.length) return null;
  if (layers.length === 1 && layers[0].kind === "svg") return layers[0];
  if (!layers.every((one) => /-\d+$/.test(one.elementId ?? "") && called(one, "opacity") !== undefined)) return null;
  const shows = layers.filter((one) => called(one, "opacity") === 1).map((one) => raw(one.children[0]));
  return shows.find((one) => one.kind === "svg" || called(one, "opacity") === 1) ?? null;
};
const plain = (value) => {
  if (Array.isArray(value)) return value.map(plain);
  const el = value?.[RAW];
  if (el) {
    let icon = iconOf(el);
    if (icon && icon.kind !== "svg") icon = raw(icon.children[0]);
    if (icon) return { icon: icon.arg, size: called(el, "size"), calls: plain(icon.calls ?? []) };
    return {
      kind: el.kind,
      arg: plain(el.arg),
      id: el.elementId,
      calls: (el.calls ?? []).filter(([name]) => name !== "transition").map(plain),
      tip: el.tip,
      children: plain(el.children),
    };
  }
  return typeof value === "function" ? "does" : value;
};
const shape = (node) => JSON.stringify(plain(node));

// Has the views made with `cx` from here on keep their draws. The function it gives settles the list, as `draw` and what its
// draw put off do together, and names the rows that then don't show what they would if they were drawn now.
export function keepRows(cx, views, settle) {
  views.views.clear(); // Those made ahead, with another `cx`.
  const kept = new Map(),
    own = new Map(),
    { notify } = cx;
  cx.new = (View, props) => {
    // A row's own handle, and that of a timer it started, is about that row alone.
    const its = Object.create(cx);
    its.notify = (one = entity) => cx.notify(one);
    its.timer = { ...cx.timer, after: (ms, then) => cx.timer.after(ms, () => then(its)) };
    const entity = nested(View, props, its);
    own.set(entity, its);
    Object.defineProperty(raw(entity), "children", {
      get() {
        if (!kept.has(entity)) kept.set(entity, [entity.view.render(its)]);
        return kept.get(entity);
      },
    });
    return entity;
  };
  cx.notify = (one) => {
    kept.delete(one);
    return notify?.call(cx, one);
  };
  const stale = () => {
    for (let i = 0; i < 4; i++) {
      settle();
      for (const { entity } of views.views.values()) void raw(entity).children; // One that's told draws then, not when a test looks.
    }
    return [...views.draws.keys()].filter((id) => {
      const { entity } = views.views.get(id) ?? {};
      return entity && shape(raw(entity).children[0]) !== shape(entity.view.render(own.get(entity)));
    });
  };
  // What Herdr gives a handler in the row called `id`.
  stale.cxOf = (id) => own.get(views.views.get(id).entity);
  return stale;
}
