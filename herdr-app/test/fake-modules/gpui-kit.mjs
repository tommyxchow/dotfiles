// Fake "gpui-kit": elements that record what a render asks of them.
//
// An element is { kind, arg, elementId, calls, children, hoverStyle, tip, handlers }. Every builder
// method returns the element, as the real kit's do; style methods are recorded in
// `calls` as [name, args], in order.

// The recorded data behind an element, for the test helpers: `children` and `id`
// read through the element itself are the builder methods.
import { existsSync } from "node:fs";
import { hand } from "../hands.mjs";
import { lit } from "../lit-rows.mjs";
import { pressable } from "../named-parts.mjs";
import { presses, tipped } from "../needless-tips.mjs";

export const RAW = Symbol.for("fake-host.raw");

// Real Herdr refuses a null or undefined child with "child(value) expects an
// element...", so a render that passes one here would pass its tests and still
// fail Herdr's load. `false`, from a `cond && el()` child, it draws as the word "false"
// (seen in 0.1.21's window), so it is kept here as that text for a test to catch.
// It refuses one that's already somewhere too, in these words, and the panel shows its error bar until a draw that doesn't.
function addChild(node, c, method) {
  if (c == null) throw new TypeError(`${method}(value) expects an element, got ${c}`);
  const own = c[RAW];
  if (own?.kind) {
    if (own.placed)
      throw new TypeError(`element "${own.kind}" was already added to a parent; elements are single-use values`);
    own.placed = true;
  }
  node.children.push(typeof c === "boolean" ? String(c) : c);
  if (String(own?.elementId ?? "").endsWith("-lit")) lit(node);
}

// Real Herdr throws at a handler on a row of a virtual list, which then draws no rows at all and says so
// nowhere. The list takes the clicks for them, and a row lights up by its hover style alone.
export const rowsOf = { list: false };

// Herdr's elements share one. The reader guards moves there, and the use-count test adds the methods for presses.
const PROTOTYPE = {};
const moves = new Set(["on_hover", "on_mouse_move", "on_window_mouse_move"]);
for (const name of moves)
  PROTOTYPE[name] = function (handler) {
    this[RAW].handlers[name] = handler;
    return this;
  };

// What a margin pulls out of the box Herdr gave what opens is drawn there all the same, but a press on it isn't heard, and shuts a popover. So the
// menu of pages went nowhere, and neither did the buttons of the folded Inbox (2026-12-31). Hang it from where it starts instead.
// `inside` is how far in from that box's edges it may start, by the padding of what holds it. It looks through what holds one thing only, as a menu
// over its button has, and no further.
const SIDES = { "": "tblr", x: "lr", y: "tb", t: "t", b: "b", l: "l", r: "r" };
function staysInBox(id, content, inside = { t: 0, b: 0, l: 0, r: 0 }) {
  const { calls = [], children = [] } = content?.[RAW] ?? {},
    along = (kind) => {
      const px = { t: 0, b: 0, l: 0, r: 0 };
      for (const [name, [by]] of calls)
        if (name[0] === kind && typeof by === "number") for (const side of SIDES[name.slice(1)] ?? "") px[side] = by;
      return px;
    };
  const margin = along("m"),
    padding = along("p"),
    out = Object.keys(inside).find((side) => inside[side] + margin[side] < 0);
  if (out)
    throw new Error(`${id}: m${out}(${margin[out]}) draws what opens outside its own box, where no press is heard`);
  const room = Object.fromEntries(
    Object.keys(inside).map((side) => [side, inside[side] + margin[side] + padding[side]]),
  );
  if (children.length === 1) staysInBox(id, children[0], room);
}
export function element(kind, arg) {
  const node = {
    kind,
    arg,
    elementId: undefined,
    calls: [],
    children: [],
    hoverStyle: null,
    tip: undefined,
    tipLayer: null,
    tipRoom: null,
    handlers: {},
    placed: false,
  };
  const proxy = new Proxy(node, {
    getPrototypeOf: () => PROTOTYPE,
    get(target, prop) {
      if (prop === RAW) return node;
      if (typeof prop === "symbol" || prop === "then") return undefined;
      switch (prop) {
        case "id":
          return (id) => {
            node.elementId = id;
            return proxy;
          };
        case "child":
          return (c) => {
            addChild(node, c, "child");
            // Our tooltip (shared/tip.js) is a layer that takes no room, so it's kept apart from what the control draws.
            const said = (name) => c?.calls?.find?.(([call]) => call === name)?.[1][0];
            if (said("role") === "tooltip") {
              node.tipLayer = node.children.pop();
              node.tip = said("accessibility_label");
              tipped(node);
            }
            if (String(said("id") ?? c?.elementId ?? "").endsWith("-tips")) node.tipRoom = node.children.pop(); // And so is the one that says where a bar or a box is.
            return proxy;
          };
        case "children":
          return (cs) => {
            if (cs == null) throw new TypeError(`children(value) expects an array of elements, got ${cs}`);
            for (const c of cs) addChild(node, c, "children");
            return proxy;
          };
        case "content":
        case "trigger":
          return (c) => {
            if (prop === "content") staysInBox(node.elementId, c);
            addChild(node, c, prop);
            return proxy;
          };
        case "when":
          return (cond, then) => (cond ? then(proxy) : proxy); // The kit takes no "otherwise".
        case "map":
          return (change) => change(proxy);
        case "when_some":
          return (value, then) => (value != null ? then(proxy, value) : proxy);
        case "hover":
          return (fn) => {
            node.hoverStyle = element("hover");
            fn(node.hoverStyle);
            return proxy;
          };
        case "tooltip":
          return (tip) => {
            node.tip = tip;
            tipped(node);
            return proxy;
          };
        default:
          if (prop in target) return target[prop];
          // As Herdr has it: a gradient is only for what's painted (shared/shapes.js), and the view stays as it was last drawn.
          if (prop === "bg")
            return (color) => {
              if (color !== null && typeof color === "object") throw new TypeError("bg: unsupported argument type");
              node.calls.push([prop, [color]]);
              return proxy;
            };
          if (prop.startsWith("on_") && rowsOf.list) throw new Error(`${prop} can't be set on a virtual list's row`);
          if (moves.has(prop)) return PROTOTYPE[prop];
          if (prop.startsWith("on_"))
            return (...args) => {
              node.handlers[prop] = args.at(-1);
              if (prop === "on_click") presses(node);
              pressable(node, prop, args[0]);
              if (prop === "on_click" || (prop === "on_mouse_down" && args[0] === "left")) hand(node);
              if (args.length > 1) node.handlers[`${prop} ${args[0]}`] = args[1];
              return proxy;
            };
          // Real Herdr stops the draw at a color that isn't there, "expected a string, got nil", as a misspelled name gives.
          if (/^(bg|text_color|border_color)$/.test(prop))
            return (...args) => {
              if (args[0] == null) throw new TypeError(`${prop} expected a string, got ${args[0]}`);
              node.calls.push([prop, args]);
              return proxy;
            };
          // Real Herdr stops the draw at any other.
          if (prop === "transition")
            return (...args) => {
              if (!["opacity", "width", "height", "left", "top"].includes(args[0]))
                throw new TypeError(`transition supports opacity, width, height, left or top; got "${args[0]}"`);
              node.calls.push([prop, args]);
              return proxy;
            };
          return (...args) => {
            node.calls.push([prop, args]);
            return proxy;
          };
      }
    },
  });
  return proxy;
}

export class View {}
export const div = () => element("div");
// Real Herdr draws nothing for a path with no file and says nothing, so a mistyped icon would be an empty spot that passes every test.
const there = new Map();
const isThere = (path) => {
  if (!there.has(path)) there.set(path, existsSync(new URL(`../../${path}`, import.meta.url)));
  return there.get(path);
};
export const svg = (path) => {
  if (/^mods\/tc-/.test(path) && !isThere(path))
    throw new Error(`no icon at ${path}: herdr-app/icons.mjs has the list`);
  return element("svg", path);
};
export const image = (path) => element("image", path);

// Stand-ins for the painting helpers the color washes use. A path is only chained; a
// gradient records its angle and stops, so a test can read a wash's colors.
const chain = () =>
  new Proxy(function () {}, { get: (_t, prop) => (prop === "then" ? undefined : () => chain()), apply: () => chain() });
// Keeps what was drawn on it in `calls`, for a test that reads the shape.
const drawnOn = (calls) =>
  new Proxy(
    {},
    {
      get: (_t, prop) =>
        prop === "then"
          ? undefined
          : prop === "calls"
            ? calls
            : (...args) => (calls.push([prop, args]), drawnOn(calls)),
    },
  );
export const PathBuilder = new Proxy({}, { get: () => () => drawnOn([]) });
export const Background = {
  stop: (color, position) => ({ color, position }),
  linear_gradient: (angle, ...stops) => ({ angle, stops }),
};
// The kit paints through the global window, which "herdr"'s window() shadows in a mod.
globalThis.window = { ...globalThis.window, paint_path: (_path, background) => element("paint_path", background) };
