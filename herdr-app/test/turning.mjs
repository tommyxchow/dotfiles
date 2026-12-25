// What makes a turning ring dear in a panel as it's drawn. Herdr turns one over the finished panel, for 3ms a step, only where it's in the
// panel's own view, and nothing in that view can lie over it or changes its opacity (docs/mods.md, "What a drawing costs"). Otherwise it
// lays out the whole panel at each step, seven times a second for as long as an agent works.
import { RAW, element } from "./fake-modules/gpui-kit.mjs";

const raw = (node) => node?.[RAW] ?? node,
  OVER = new Set(["popup", "popover", "menu", "select", "combobox", "hover_card"]),
  FADES = new Set(["opacity", "invisible", "visible"]);
const nameOf = (node, path) => node.elementId ?? path.findLast(Boolean) ?? node.kind;

// { turns: [{ at, within }], covers: [{ at, why }] }: each ring, with the view in this one it's in or null, and what's in the panel's own view.
export function turning(root) {
  const turns = [],
    covers = [];
  const walk = (node, within, path) => {
    if (!node || typeof node !== "object") return;
    const own =
        raw(node).kind === undefined && node.view ? (within ?? String(path.findLast(Boolean) ?? "a view")) : within,
      { kind, calls = [], hoverStyle, children = [], elementId } = raw(node);
    if (calls.some(([name]) => name === "spin")) turns.push({ at: String(nameOf(node, path)), within: own });
    if (own === null) {
      const states = calls
        .filter(([name, args]) => ["active", "focus"].includes(name) && typeof args[0] === "function")
        .map(([, [change]]) => {
          const el = element("state");
          change(el);
          return el;
        });
      if (OVER.has(kind)) covers.push({ at: String(nameOf(node, path)), why: kind });
      if ([hoverStyle, ...states].some((it) => it && raw(it).calls.some(([name]) => FADES.has(name))))
        covers.push({ at: String(nameOf(node, path)), why: "opacity" });
    }
    for (const child of children) walk(child, own, elementId ? [...path, elementId] : path);
  };
  walk(root, null, []);
  return { turns, covers };
}

// Those that are dear, in words, for a test to have none of.
export function dear(root) {
  const { turns, covers } = turning(root),
    why = [...new Set(covers.map(({ at, why }) => `${at} (${why})`))].join(", ");
  return turns
    .filter(({ within }) => within || covers.length)
    .map(({ at, within }) => `${at}: ${within ? `inside ${within}, a view of its own` : `beside ${why}`}`);
}
