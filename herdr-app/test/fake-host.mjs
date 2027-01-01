// A stand-in for the Herdr app, so Node tests can load a mod's files unchanged.
//
// Herdr tests its own mods the same way (scripts/*.test.ts in herdr-app): the
// mod's code runs against hand-made host functions. Here the mod's imports of
// "gpui-kit", "gpui-base" and "herdr" resolve to the fakes below, and every
// element a render builds records its style calls and children, so a test can
// read sizes, colors and tooltips off the tree. A mod's "./shared/..." resolves
// to herdr-app/shared/, which the installer copies into each mod's folder.
//
//   import { host, loadMod, find, style } from "../../test/fake-host.mjs";
//   host.reset({ agents: [...], terminals: [...] });
//   const { AgentList } = await loadMod("tc-side/agents.js");

import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { room } from "./room.mjs";

await room(); // Before a test loads anything, since its memory is nearly all copies of the panels.

const fakes = new URL("./fake-modules/", import.meta.url).href;
const modsDir = new URL("../mods/", import.meta.url).href,
  partsDir = new URL("../parts/", import.meta.url).href;
const sharedDir = new URL("../shared/", import.meta.url).href;
const map = {
  "gpui-kit": `${fakes}gpui-kit.mjs`,
  "gpui-base": `${fakes}gpui-base.mjs`,
  herdr: `${fakes}herdr.mjs`,
};
// In this thread, since a test loads a panel hundreds of times and each of its imports would wait on another one.
const app = new URL("../", import.meta.url).href,
  sources = new Map();
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in map) return { url: map[specifier], shortCircuit: true };
    if (
      specifier === "fs/promises" &&
      /\/tc-docs\/(saved-docs|clip|old-texts|doc-pictures)\.js|\/tc-files\/drafts\.js/.test(context.parentURL)
    ) {
      return { url: `${fakes}fs-at-once.mjs`, shortCircuit: true };
    }
    if (specifier === "process" && /\/where\.js/.test(context.parentURL)) {
      return { url: `${fakes}process.mjs`, shortCircuit: true };
    }
    if (specifier.startsWith("./shared/") && [modsDir, partsDir].some((dir) => context.parentURL?.startsWith(dir))) {
      return { url: new URL(specifier.slice("./shared/".length), sharedDir).href, shortCircuit: true };
    }
    // The kitchen sink has its own copy of each panel beside it (parts/tc-parts, ../kitchen-sink.mjs).
    const beside = /^\.\/([a-z]+)\/(.+)$/.exec(specifier);
    if (beside && context.parentURL?.startsWith(partsDir)) {
      return { url: new URL(`tc-${beside[1]}/${beside[2]}`, modsDir).href, shortCircuit: true };
    }
    return next(specifier, context);
  },
  // Each file of ours is read once, however many copies a test has of it, and as text: from bytes Node makes a text of its own for each copy,
  // which it never lets go, and 21 copies of the panels took 313 MB in place of 148.
  load(url, context, next) {
    if (!url.startsWith(app) || !/\.js(?:\?|$)/.test(url)) return next(url, context);
    const [file] = url.split("?");
    if (!sources.has(file)) sources.set(file, readFileSync(new URL(file), "utf8"));
    return { format: "module", source: sources.get(file), shortCircuit: true };
  },
});

const { host } = await import(`${fakes}herdr.mjs`);
const { RAW } = await import(`${fakes}gpui-kit.mjs`);
export { host };
// A slow draw leaves rows and parts for the next one, which a test on a busy computer would miss. So there's always time left, unless
// the test says how much has gone, with `host.slow` for the clock or a `spent` of its own.
const { Motion } = await import(`${sharedDir}motion.js`);
const { get: spent } = Object.getOwnPropertyDescriptor(Motion.prototype, "spent");
Object.defineProperty(Motion.prototype, "spent", {
  configurable: true,
  get() {
    return host.slow ? spent.call(this) : 0;
  },
});
const raw = (node) => node?.[RAW] ?? node;

const mods = new URL("../mods/", import.meta.url);
// A fresh copy of the module each call, so module-level state never leaks between tests.
let loads = 0;
export const loadMod = (path) => import(`${new URL(path, mods).href}?load=${++loads}`);

// The first element in the tree with this id, depth first.
export function find(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.elementId === id) return node;
  for (const child of raw(node).children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Every element the predicate accepts, depth first.
export function findAll(node, accept, out = []) {
  if (!node || typeof node !== "object") return out;
  if (accept(node)) out.push(node);
  for (const child of raw(node).children ?? []) findAll(child, accept, out);
  return out;
}

// A view for `hear` (shared/tell.js), which listens only as long as its view lives: one nobody holds goes at any clean-up of memory, and
// what's told after that is heard by no one.
const views = [];
export const heldView = () => views[views.push({}) - 1];

// The arguments of the last call to a style method, like style(row, "h") -> 30;
// true for one called with none, like border_1(), and undefined for one never called.
export function style(node, method) {
  const call = node?.calls?.findLast(([name]) => name === method);
  if (!call) return undefined;
  if (!call[1].length) return true;
  return call[1].length === 1 ? call[1][0] : call[1];
}

// A view in a view, as `cx.new(ViewClass, props)` makes one. It draws afresh each time a test looks in it.
export function nested(ViewClass, props, cx) {
  const view = new ViewClass(props);
  view.init?.(props, cx);
  const entity = {
    view,
    released: false,
    set_props: (next) => view.update?.(next),
    release() {
      entity.released = true;
      return true;
    },
  };
  Object.defineProperty(entity, RAW, {
    value: {
      get children() {
        if (entity.released) throw new Error("a released view was drawn");
        return [view.render(cx)];
      },
    },
  });
  return entity;
}

// The hover card (shared/hover-card.js) of the row with this id, once the pointer has rested there: null for a row that has none.
export function restOn(cards, id, draw, cx) {
  const row = find(draw(), `row-${id}`);
  if (!row) return null;
  if (cards.on !== id) row.handlers.on_hover(true, cx);
  cards.warm = true;
  return find(draw(), `${id}-inside`);
}

// What's to be seen of a view's popups, one draw after another. Herdr draws nothing of a popup in the draw that brings it, since
// it measures what the popup hangs on first, and tells what's in it its size only once it's there. Each call is one draw of
// `draw()`, and says the words of every popup that shows.
export function screen(draw, cx) {
  let had = new Set();
  const told = new Set(),
    inside = (node) => [...(raw(node).children ?? []), ...(node.tipLayer ? [node.tipLayer] : [])];
  const every = (node, accept, out = []) => {
    if (!node || typeof node !== "object") return out;
    if (accept(node)) out.push(node);
    for (const child of inside(node)) every(child, accept, out);
    return out;
  };
  const seen = (node) =>
    node && typeof node === "object"
      ? style(node, "opacity") === 0
        ? ""
        : (raw(node).children ?? []).map(seen).join("")
      : text(node);
  return () => {
    const up = every(draw(), (n) => n.kind === "popup"),
      there = up.filter((n) => had.has(n.elementId)),
      shows = there.map(seen).filter(Boolean);
    had = new Set(up.map((n) => n.elementId));
    for (const id of told) if (![...there].some((n) => every(n, (e) => e.elementId === id).length)) told.delete(id);
    for (const one of there.flatMap((n) => every(n, (e) => Boolean(e.handlers?.on_size_change))))
      if (!told.has(one.elementId)) {
        told.add(one.elementId);
        one.handlers.on_size_change({ width: 300, height: 200 }, cx);
      }
    return shows;
  };
}

// Whose window a session with no tab opened in, from what ran (shared/session-window.js).
export const windowOf = ([name, spec] = []) =>
  (name === "openOverlay" && spec.layout?.children.at(-1).content.terminal) || null;

// The words as they're read, where only the end of their line is held together (shared/pretty.js).
const { pretty } = await import(`${sharedDir}pretty.js`),
  { heldWords } = await import(`${sharedDir}quotes.js`);
function loosened(words, held) {
  const plain = words.replaceAll("\u00a0", " ");
  return held(plain) === words ? plain : words;
}
// All the text an element draws, its children's included, in order.
export function text(node) {
  if (node == null || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return loosened(String(node), pretty);
  if (raw(node).elementId?.endsWith?.("-lit-words")) return ""; // A switch's words again, for its chip to light up (`switcher`).
  // Markdown reads as its source, with what was escaped to show as it is unescaped.
  if (raw(node).kind === "text_view")
    return loosened(raw(node).arg.text, heldWords).replace(/\\([!-/:-@[-`{-~])/g, "$1");
  return (raw(node).children ?? []).map(text).join("");
}

// Where the font docs are read in is kept, as { font, serif } (reading-font.js).
export const FONT = "tc.docs.font";

// The font these words come out in, set on the element that draws them or on one around it. Null when nothing draws them.
export function fontOf(node, words, font) {
  if (node == null || typeof node === "string" || typeof node === "number" || raw(node).kind === "text_view")
    return (words instanceof RegExp ? words.test(text(node)) : text(node).includes(words)) ? font : null;
  for (const child of raw(node).children ?? []) {
    const found = fontOf(child, words, style(node, "font_family") ?? font);
    if (found) return found;
  }
  return null;
}

// What a panel said under a key, whether it's in shared state yet or only told so far (shared/tell.js).
export const saidOf = (key) =>
  globalThis.tcKept?.facts.get(key) ?? globalThis.tcTold?.by.get(key) ?? host.state.shared[key];
const unsaid = (key) => {
  globalThis.tcKept?.facts.delete(key);
  globalThis.tcTold?.by.delete(key);
};
// The same to write as well, as if another panel had said it: `saidNow["tc.docs.open"] = …`.
export const saidNow = new Proxy(
  {},
  {
    get: (_all, key) => saidOf(key),
    set: (_all, key, value) => {
      unsaid(key);
      host.state.shared[key] = value;
      return true;
    },
    deleteProperty: (_all, key) => {
      unsaid(key);
      return delete host.state.shared[key];
    },
  },
);

// What a press opened in Changes at the side (shared/open-changes.js), in the space that has one.
export const changeShown = () => Object.values(host.state.shared["tc-changes.shown"] ?? {}).at(-1) ?? null;

// An element's children as recorded.
export const kids = (node) => raw(node)?.children ?? [];

export { theme, storage } from "./fake-modules/herdr.mjs";

// The same without what's drawn unseen, as a title is again to find where its last word ends (page.js), and what tells
// it how tall each of those came out, so its button shows: one line, unless `lines` says. A card fading in is still read.
export const seen = (node) =>
  node == null || typeof node !== "object" || raw(node).kind === "text_view"
    ? text(node)
    : kids(node)
        .filter((el) => style(el, "opacity") !== 0)
        .map(seen)
        .join("");
// The icons that can be seen in it, by file name, which leaves out the ones an icon turns through, and what has no size until the keyboard
// is on it.
export const icons = (node) =>
  node == null ||
  typeof node !== "object" ||
  style(node, "opacity") === 0 ||
  style(node, "text_color") === "#00000000" ||
  style(node, "size") === 0
    ? []
    : raw(node).kind === "svg"
      ? [raw(node).arg.split("/").at(-1)]
      : kids(node).flatMap(icons);
export const layOut = (node, cx, lines = () => 1) =>
  findAll(node, (el) => style(el, "opacity") === 0 && el.handlers.on_size_change).forEach((el) =>
    el.handlers.on_size_change({ width: 300, height: 20 * lines(text(el)) }, cx),
  );

// A context's keyboard, for a view that has a menu or a card to open.
export const focus_handle = () => ({ focus() {}, is_focused: () => false });
