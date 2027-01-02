// Finds out what each piece of text and each icon in the kitchen sink covers, by photo, since Herdr tells a mod no element's place. On
// asking, everything but words and icons goes away, and each of those is drawn in a color that is its number: fifteen
// lights, three to a photo, of which every number has seven on. So where a pixel has more than seven, two things are over
// each other, however faint their edges are. ../ink.mjs reads the photos. For its own window only.

import { div, image, svg } from "gpui-kit";
import { Scrollbar, TextView } from "gpui-base";
import { HoverCards } from "./shared/hover-card.js";
import { quiet, viewOf, within, world } from "./sink-world.js";
import { STAMP } from "./stamp.js";

export const PHOTOS = 5,
  LIT = 7;
const codes = [];
for (let n = 0; n < 1 << (3 * PHOTOS); n++) {
  let on = 0;
  for (let left = n; left; left &= left - 1) on++;
  if (on === LIT) codes.push(n);
}
export const codeOf = (number) => codes[number % codes.length];
const hex = (code, photo) => `#${[0, 1, 2].map((light) => ((code >> (3 * photo + light)) & 1 ? "ff" : "00")).join("")}`;

// `photo` is which of the five, or null while nothing is being asked. `leaves` is what the part now drawing has so far.
export const ink = (globalThis.sinkInk ??= { photo: null, first: 0, leaves: null, views: new Map(), next: 0 });
// Numbers left free after a part's or a view's, for one that draws a few more the next time.
export const SPARE = 8;
const PICTURE = 96;

// A view of a whole page draws by itself, after the page round it, so it has numbers of its own from the first photo on. `next` is the first free
// one, and `views` says what each view of this turn drew: { page, first, leaves }.
export function inkOf(page, view, draw) {
  if (ink.photo === null) return draw();
  const { first, leaves, boxes } = ink;
  let own = ink.views.get(view);
  // A cut in the first photo can leave too few numbers. Later, a retry before the shot can reuse the first photo's
  // numbers if it draws the same things in the same order. Check that outside the draw, in cutOff.
  if (own?.isCut && ink.photo > 0 && own.original && own.photo === ink.photo) own.retried = true;
  else if (!own || own.isCut) ink.views.set(view, (own = { page, first: ink.next, isLate: Boolean(own && ink.photo) }));
  ink.next = Math.max(ink.next, own.first + SPARE); // Also for one that has nothing yet.
  Object.assign(own, { leaves: [], isCut: true, photo: ink.photo });
  Object.assign(ink, { first: own.first, leaves: own.leaves, boxes: null });
  try {
    return draw();
  } finally {
    own.isCut = false;
    Object.assign(ink, { first, leaves, boxes });
  }
}
// The pages with a view that isn't whole in every photo, whose numbers say nothing.
export function cutOff() {
  const cut = new Set();
  for (const own of ink.views.values()) {
    const { leaves, original } = own;
    if (ink.photo === 0 && !own.isCut) own.original = leaves.map(({ kind, says }) => ({ kind, says }));
    else if (original && !own.isCut)
      own.changed ||=
        leaves.length !== original.length ||
        leaves.some(({ kind, says }, i) => kind !== original[i].kind || says !== original[i].says);
    if (own.isCut || own.isLate || (own.retried && own.changed)) cut.add(own.page);
  }
  return [...cut];
}

// Herdr keeps a fade by the name of what fades, so two examples of one part each have names of their own.
const own = (name) => `${ink.at ?? ""}${name} ${STAMP}`;

// What it's in, also past the edge of a view, whose own first element is in nothing.
const standsIn = new WeakMap(); // Of each view.
export const upOf = (one) => one.within ?? standsIn.get(one.view);

// Whether it's over the page and not in it, as a menu is.
export function isFloating(el) {
  for (let one = el; one; one = upOf(one)) if (one.raised || (one.loose && one.filled)) return true;
  return false;
}
// Each thing it's in that scrolls, from the inside out. `stretches` is one as tall as the room it has, whatever is in it.
export function scrollsOf(el) {
  const all = [];
  for (let one = el; one; one = upOf(one))
    if (one.scrolls) all.push({ id: String(one.named ?? ""), stretches: Boolean(one.stretches) });
  return all;
}

// A column right before words that has a width of its own, as the one for a row's icon does, and what's drawn in it. Null when it's filled, so there's
// something to see, or when there is none.
const COLUMN = { from: 8, to: 48 };
export function columnBefore(el) {
  for (let one = el; one?.within; one = one.within) {
    const kids = one.within.kids?.filter((kid) => !kid.loose) ?? [],
      before = kids[kids.indexOf(one) - 1];
    if (!before) continue;
    const { wide } = before;
    if (!(wide >= COLUMN.from && wide <= COLUMN.to)) return null;
    const leaves = [];
    // Whether there's something to see in it besides words and icons. A view of its own has its own draw, so what's in one isn't known here.
    const hasMore = (it) => {
      if (it.leaf) leaves.push(it);
      return Boolean(it.filled || it.lined || it.render) || (it.kids ?? []).some(hasMore);
    };
    return hasMore(before) ? null : { wide, leaves };
  }
  return null;
}

const words = (it) => typeof it === "string" || typeof it === "number";
// Leaves are kept in the order they're drawn, which is the same in every photo.
function leaf(el, kind, says) {
  if (!ink.leaves) return;
  const number = ink.first + ink.leaves.length;
  const at = ink.leaves.length,
    { boxes } = ink;
  ink.leaves.push({ el, kind, says: String(says) });
  // How wide the words' box came out, which with room for all of them is as wide as they are.
  if (ink.photo === null && kind === "words" && ink.sizes) {
    // Herdr only says a size that's new to an id, so other words are another id. One with an id of its own can move to another place
    // without a word, so its width is also kept by what it says.
    if (el.named === undefined) ink.names?.(el, `leaf-${number} ${says}`);
    ink.sizes.call(el, ({ width: px }) =>
      boxes.set(at, { says: String(says), px }).set(String(says), { says: String(says), px }),
    );
  }
  if (ink.photo !== null) ink.next = Math.max(ink.next, number + 1 + SPARE);
  if (ink.photo !== null) ink.color.call(el, (el.lit = hex(codeOf(number), ink.photo)));
  el.leaf = ink.leaves[at];
}

// For the photos nothing fills, lights or has a color of its own. A border keeps its width, or everything would move. What floats over a page is
// there to cover it (`floats` in main.js): what has the shadow of a menu (shared/look.js), or its own place and fill. So that's noted, in the photos too.
export function unlights(element) {
  for (const name of [
    "bg",
    "shadow",
    "shadow_sm",
    "shadow_md",
    "shadow_lg",
    "shadow_2xl",
    "text_color",
    "hover",
    "active",
  ]) {
    const own = element[name];
    if (own)
      element[name] = function (...given) {
        if (name === "bg") this.filled = true;
        if (name === "shadow_2xl") this.raised = true;
        return ink.photo === null || !ink.leaves ? own.apply(this, given) : this;
      };
  }
  const { absolute } = element;
  element.absolute = function () {
    this.loose = true;
    return absolute.call(this);
  };
}

// Herdr keeps its elements past a reload of a mod, so what an earlier load put on them comes off first, and probe.js goes on again after this.
{
  const element = Object.getPrototypeOf(div()),
    kept = (globalThis.sinkOwn ??= [element, TextView, Scrollbar].map((it) => [
      it,
      Object.fromEntries(
        Object.entries(Object.getOwnPropertyDescriptors(it))
          .filter(([, one]) => typeof one.value === "function" && one.writable)
          .map(([name, { value }]) => [name, value]),
      ),
    ]));
  for (const [it, was] of kept) Object.assign(it, was);
  delete globalThis.partsProbe;
  ink.color = element.text_color;
  // A drawing this wide is a picture or the light behind the top of a page (shared/window-light.js), marked `loose` by `absolute` above. A picture is lit
  // as the whole box it's in, since a pale one would light too little.
  const { bg, w } = element;
  element.w = function (px) {
    this.wide = px;
    if (this.leaf?.kind === "icon" && px >= PICTURE && !this.loose) {
      this.leaf.kind = "picture";
      if (this.lit) bg.call(this, this.lit);
    }
    return w.call(this, px);
  };
  unlights(element);
  const { border_color, opacity, child, children, id, on_size_change } = element;
  for (const name of Object.keys(Object.getOwnPropertyDescriptors(element)).filter((name) =>
    /^border(_[tblrxy])?(_\d+)?$/.test(name),
  )) {
    const own = element[name];
    element[name] = function (...given) {
      const el = own.apply(this, given);
      return ink.photo === null || !ink.leaves ? el : border_color.call(el, "#00000000");
    };
  }
  element.border_color = function (color) {
    return border_color.call(this, ink.photo === null || !ink.leaves ? color : "#00000000");
  };
  // What can't be seen isn't there, and what's faint would be a number with fewer lights.
  element.opacity = function (much) {
    return opacity.call(this, ink.photo === null || !ink.leaves || much === 0 ? much : 1);
  };
  const adopt = (parent, it) => {
    if (ink.photo === 0 && ink.leaves && it && typeof it === "object") (parent.kids ??= []).push(it);
    if (words(it) && String(it).trim()) {
      parent.said = `${parent.said ?? ""}${it}`;
      if (parent.isLeaf) return;
      parent.isLeaf = true;
      leaf(parent, "words", it);
    } else if (it && typeof it === "object") {
      it.within = parent;
      const view = viewOf.get(it);
      if (view) standsIn.set(view, parent);
      if (/-tip$/.test(it.named)) parent.opens = true; // The layer of a tooltip (tip.js), which has all of what's cut.
    }
  };
  element.child = function (it) {
    adopt(this, it);
    return child.call(this, it);
  };
  element.children = function (its) {
    const all = [...its];
    for (const it of all) adopt(this, it);
    return children.call(this, all);
  };
  element.id = function (name) {
    this.named = name;
    return id.call(this, own(name)); // Herdr knows an element by its id past a reload, and says no size twice.
  };
  ink.names = (el, name) => id.call(el, own(name));
  // Nothing turns, so two photos of the same code are the same.
  element.spin = element.loop = function () {
    return this;
  };
  // Two may want to know a size: the part itself and the sheet. Each hears it in the world it was drawn in.
  element.on_size_change = function (hear) {
    const both = (this.hears ??= []),
      its = world.now;
    both.push(its.isPage ? (size, cx) => within(its, () => hear(size, quiet(cx, its))) : hear);
    return on_size_change.call(this, (size, cx) => both.forEach((one) => one(size, cx)));
  };
  ink.sizes = element.on_size_change;
  for (const name of ["truncate", "text_size", "font_semibold", "font_medium", "font_bold", "font_family"]) {
    const own = element[name];
    element[name] = function (...given) {
      this[`set_${name}`] = given.length ? given[0] : true;
      return own.apply(this, given);
    };
  }
  // What says how tall it is by something else than what's in it, what scrolls, and what you type in (../room.mjs).
  for (const [name, says] of Object.entries({
    flex_1: "stretches",
    h_full: "stretches",
    size_full: "stretches",
    overflow_y_scroll: "scrolls",
    overflow_scroll: "scrolls",
    cursor_text: "types",
  })) {
    const own = element[name];
    if (own)
      element[name] = function (...given) {
        this[says] = true;
        return own.apply(this, given);
      };
  }
  const { size } = element;
  element.size = function (px) {
    this.wide = px;
    return size.call(this, px);
  };
  // A bar finds what it scrolls by its id.
  for (const way of ["vertical", "horizontal"]) {
    const bar = Scrollbar[way];
    Scrollbar[way] = (name) => bar.call(Scrollbar, own(name));
  }
  const { card } = HoverCards.prototype;
  HoverCards.prototype.card = function (name, t, trigger, ...rest) {
    trigger.opens = true;
    return card.call(this, name, t, trigger, ...rest);
  };
  const { markdown } = TextView;
  TextView.markdown = (name, said) => {
    const el = markdown.call(TextView, name, said);
    leaf(el, "words", said);
    if (el.leaf) el.leaf.prose = true;
    return el;
  };
}

// The pieces that turn in the hills and the fireworks (`turns-` in hills-sky.js) are a picture's, and where one is says nothing of any room. They were
// four in ten of all there is on the sidebar's sheets, and there are only so many numbers.
const isTurning = (path) => /\/turns-[^/]+$/.test(path);
function lights(el, path) {
  if (!isTurning(path)) leaf(el, "icon", path);
  else if (ink.photo !== null && ink.leaves) ink.color.call(el, "#00000000");
  return el;
}
// An icon, for the parts to draw with in place of Herdr's own: a colored one keeps its colors, so for the photos it's a plain one.
export const drawsIcon = (path) => {
  const isPlain = ink.photo !== null && ink.leaves && path.endsWith(".svg");
  return lights(isPlain ? svg(path) : image(path), path);
};
export const drawsSvg = (path) => lights(svg(path), path);
