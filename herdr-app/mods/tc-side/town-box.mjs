// The box of little blocks the shipped card's town is built in (town-blocks.mjs), the ones the characters are made of. Everything is a block
// of one color: `x` to the right, `y` up from the ground and `z` away from you.

import { GROUND } from "./town.js";

// The box, with room at the left and right for what's looked at from the side. Its depth goes by how deep the water and the quay are.
export const BOX = { wide: 250, tall: 136, left: 26, under: GROUND + 1, behind: 62 };

// What a block is, which says how light meets it (town-light.mjs).
export const KIND = { air: 0, solid: 1, window: 2, flame: 3, water: 4, lamp: 5, smoke: 6, glows: 7, fresh: 8, far: 9 };

export const shade = (color, by) =>
  `#${[1, 3, 5]
    .map((at) =>
      Math.max(0, Math.min(255, Math.round(parseInt(color.slice(at, at + 2), 16) * by)))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

// A window's light, a little different in each.
export const warm = (luck) => [1, 0.55 - luck * 0.14, 0.2 - luck * 0.09];

export const times = (color, by) => color.map((one) => one * by);

export class Blocks {
  constructor(deep, isDay, front = 0) {
    this.front = front;
    this.deep = deep;
    this.isDay = isDay;
    this.all = new Uint8Array(BOX.wide * BOX.tall * deep * 4);
    this.lights = [];
  }
  // Where a block is in `all`, or -1 outside the box.
  index(x, y, z) {
    const [i, j, k] = [Math.round(x) + BOX.left, Math.round(y) + BOX.under, Math.round(z)];
    return i < 0 || j < 0 || k < 0 || i >= BOX.wide || j >= BOX.tall || k >= this.deep
      ? -1
      : ((k * BOX.tall + j) * BOX.wide + i) * 4;
  }
  kindAt(x, y, z) {
    const i = this.index(x, y, z);
    return i < 0 ? KIND.air : this.all[i + 3];
  }
  put(x, y, z, color, kind = KIND.solid) {
    const i = this.index(x, y, z);
    if (i < 0) return;
    if (kind !== KIND.air)
      for (let c = 0; c < 3; c++) this.all[i + c] = parseInt(color.slice(1 + 2 * c, 3 + 2 * c), 16);
    this.all[i + 3] = kind;
  }
  // Leaves only go where nothing is, and never before a house.
  leaf(x, y, z, color) {
    if (Math.round(z) > this.front && !this.kindAt(x, y, z)) this.put(x, y, z, color);
  }
  // `color` can be a function of where in the box a block is.
  box([x, y, z], [wide, tall, deep], color, kind) {
    for (let k = 0; k < deep; k++)
      for (let j = 0; j < tall; j++)
        for (let i = 0; i < wide; i++)
          this.put(x + i, y + j, z + k, typeof color === "function" ? color(i, j, k) : color, kind);
  }
  // A light as big as a window, that shines toward you. `isFresh` is one that wasn't lit yet the last time you looked.
  light([x, y, z], [wide, tall], color, isFresh = false) {
    this.lights.push([
      ...[x + BOX.left + wide / 2, y + BOX.under + tall / 2, z, wide / 2, tall / 2],
      ...color,
      isFresh ? 1 : 0,
    ]);
  }
  topAt(x, z) {
    for (let y = 70; y >= -BOX.under; y--) if (this.kindAt(x, y, z)) return y;
    return -BOX.under;
  }
  // What's there so far is the land. Trees stand on that, and not on each other.
  settle() {
    this.land = Array.from({ length: this.deep }, (_, z) =>
      Int8Array.from({ length: BOX.wide }, (_, x) => this.topAt(x - BOX.left, z)),
    );
  }
  landAt(x, z) {
    return this.land[Math.round(z)]?.[Math.round(x) + BOX.left] ?? -1;
  }
}
