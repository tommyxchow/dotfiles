// Goes round one panel of a private window (win.mjs, `corners`), as its main.js beside the panel's own, own.js. Herdr's elements are one kind
// for every panel, so from here each box of all of them can take a color of its own for a photo. On a word in `boxes.json` it starts and
// ends that, and it writes what each box is to `boxes-out-<n>.json`.

import { View, div } from "gpui-kit";
import { appHome, checking, readTextFile, writeTextFile } from "herdr";
import Own from "./own.js";
import { numberBoxes } from "./box-colors.js";

const LOOKS_MS = 60;
const all = (globalThis.liveBoxes ??= { shapes: { on: false, all: [] }, n: 0 });

if (!all.was) {
  const element = Object.getPrototypeOf(div()),
    names = Object.entries(Object.getOwnPropertyDescriptors(element)).filter(
      ([, one]) => typeof one.value === "function" && one.writable,
    );
  all.was = names.length;
  // Before the colors go on, so a box's parts are known by what they were given.
  const { child, children, id, absolute } = element;
  const adopt = (parent, it) => {
    if (!all.shapes.on) return;
    if (typeof it === "string" || typeof it === "number") parent.said = `${parent.said ?? ""}${it}`;
    else if (it && typeof it === "object" && !(it instanceof View)) it.within = parent;
  };
  element.child = function (it) {
    adopt(this, it);
    return child.call(this, it);
  };
  element.children = function (its) {
    const kids = [...its];
    for (const it of kids) adopt(this, it);
    return children.call(this, kids);
  };
  element.id = function (name) {
    if (all.shapes.on) this.named = name;
    return id.call(this, name);
  };
  element.absolute = function () {
    if (all.shapes.on) this.loose = true;
    return absolute.call(this);
  };
  numberBoxes(element, all.shapes, undefined, true);
}

const called = (el) => {
  for (let one = el; one; one = one.within) if (one.said || one.named) return String(one.said ?? one.named);
  return "";
};
const told = () =>
  all.shapes.all.map(({ el, line }, n) => ({
    n,
    line,
    corners: line ? [0, 0, 0, 0] : (el.corners ?? [0, 0, 0, 0]),
    tall: (!line && el.tall) || 0,
    says: called(el).slice(0, 60),
    loose: Boolean(el.loose),
  }));

export default class Boxed extends Own {
  init(props, cx) {
    super.init?.(props, cx);
    if (!checking()) cx.timer.every(LOOKS_MS, (cx) => cx.spawn(() => this.lookForBoxes()));
  }
  async lookForBoxes() {
    let next;
    try {
      next = JSON.parse(await readTextFile(`${appHome()}/boxes.json`));
    } catch {
      return; // None yet, or half written.
    }
    if (next.n === all.n) return;
    all.n = next.n;
    const boxes = next.tell ? { shapes: told(), viewport: globalThis.window?.viewport_size?.() } : [];
    if (next.on !== undefined) Object.assign(all.shapes, { on: next.on, all: [] });
    await writeTextFile(`${appHome()}/boxes-out-${next.n}.json`, JSON.stringify(boxes));
  }
}
