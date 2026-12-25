// Finds what's wrong in the kitchen sink without eyes, from the five photos in which each piece of text and each icon is lit in a
// number of its own (tc-parts/ink.js): words over other words, words that are cut with no way to read the rest, and an icon off the
// middle of the words beside it.

// These match ink.js.
export const PHOTOS = 5,
  LIT = 7;
export const CODES = Array.from({ length: 1 << (3 * PHOTOS) }, (_, n) => n).filter((n) => bits(n) === LIT);
export function bits(n) {
  let on = 0;
  for (let left = n; left; left &= left - 1) on++;
  return on;
}
// A light counts as on from here, of 255. Fainter is the outermost edge of a letter.
const ON = 70;
// So few pixels are two letters that only touch.
const OVER_PX = 8;

// `photos` are five { width, height, data } and `leaves` what the window said of each number. Gives each leaf its `ink`, the box it covers as
// { left, top, right, bottom } in parts of a pixel, and every two that lie over each other, as { a, b, px, x, y }.
export function read(photos, leaves) {
  const [{ width, height }] = photos,
    byCode = new Map(leaves.map((leaf) => [CODES[leaf.n % CODES.length], leaf])),
    at = new Int32Array(width * height).fill(-1),
    mixed = [];
  const datas = photos.map(({ data }) => data);
  for (let i = 0, p = 0; p < width * height; p++, i += 4) {
    let code = 0,
      most = 0;
    for (let photo = 0; photo < PHOTOS; photo++) {
      const data = datas[photo];
      for (let light = 0; light < 3; light++) {
        const value = data[i + light];
        if (value > most) most = value;
        if (value >= ON) code |= 1 << (3 * photo + light);
      }
    }
    if (!code) continue;
    const leaf = byCode.get(code);
    if (!leaf) {
      if (bits(code) > LIT) mixed.push([p, code]);
      continue;
    }
    at[p] = leaf.n;
    const x = p % width,
      y = (p - x) / width,
      part = 1 - most / 255,
      box = (leaf.ink ??= {
        left: x + part,
        top: y + part,
        right: x + 1 - part,
        bottom: y + 1 - part,
        firsts: new Map(),
      });
    // An edge is as far out as its strongest pixel reaches.
    box.left = Math.min(box.left, x + part);
    box.right = Math.max(box.right, x + 1 - part);
    box.top = Math.min(box.top, y + part);
    box.bottom = Math.max(box.bottom, y + 1 - part);
    const column = box.firsts.get(x);
    if (!column) box.firsts.set(x, [y + part, y + 1 - part]);
    else {
      column[0] = Math.min(column[0], y + part);
      column[1] = Math.max(column[1], y + 1 - part);
    }
  }
  const pairs = new Map(),
    byNumber = new Map(leaves.map((leaf) => [leaf.n, leaf]));
  for (const [p, code] of mixed) {
    const near = new Set();
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const n = at[p + dy * width + dx];
        if (n >= 0) near.add(n);
      }
    const both = [...near].filter((n) => (CODES[n % CODES.length] & ~code) === 0);
    if (both.length !== 2 || (CODES[both[0] % CODES.length] | CODES[both[1] % CODES.length]) !== code) continue;
    const key = both.sort((a, b) => a - b).join(),
      pair = pairs.get(key) ?? {
        a: byNumber.get(both[0]),
        b: byNumber.get(both[1]),
        px: 0,
        x: p % width,
        y: Math.floor(p / width),
      };
    pair.px++;
    pairs.set(key, pair);
  }
  return [...pairs.values()];
}

// The middle of the capitals, by the first letter, or null for one that has none to go by.
const LEVEL = /^[A-PR-Zbdfhkl0-9]/;
export function middleOf({ says, size, ink }) {
  if (!ink || !LEVEL.test(says.trim()) || ink.bottom - ink.top > size * 1.6) return null; // Over two lines it has no one middle.
  let top = Infinity,
    bottom = -Infinity;
  for (let x = Math.floor(ink.left), gap = 0; gap < 1 && x < ink.right; x++) {
    const column = ink.firsts.get(x);
    if (!column) {
      if (top < Infinity) gap++;
      continue;
    }
    top = Math.min(top, column[0]);
    bottom = Math.max(bottom, column[1]);
  }
  return (top + bottom) / 2;
}

const short = (says) => (says.length > 44 ? `${says.slice(0, 43)}…` : says);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// Light, which is meant to be behind words, and one on its way round, whose ink is wherever it has got to.
const isGlow = ({ kind, says }) => kind === "icon" && /\/(light-\w+-\w+|bead)\.svg$/.test(says),
  isTurning = ({ says }) => /\/(spinner|ring)\.svg$/.test(says);

export function overlaps(pairs) {
  return pairs
    .filter(({ a, b, px }) => px >= OVER_PX && [a, b].some(({ kind }) => kind === "words") && ![a, b].some(isGlow))
    .map(({ a, b }) => ({ part: a.part, says: `“${short(a.says)}” and “${short(b.says)}” are over each other` }));
}

// `whole` is how wide all of the words are and `box` the room they got, both as the window laid them out: null for one that never
// was, and 0 for one pushed out altogether.
export function cuts(leaves) {
  return leaves
    .filter(({ kind, cuts, read, whole, box }) => kind === "words" && cuts && !read && box !== null && whole > box + 1)
    .map(({ part, says }) => ({ part, says: `“${short(says)}” is cut, and nothing shows the rest` }));
}

// An icon with words right beside it, on one line. Icons differ in where their ink is in their box, so each is held to how it stands
// beside words elsewhere in the kitchen sink, and only then to the middle itself.
const BESIDE = 14,
  ENOUGH = 3, // Fewer than this say nothing of what's usual.
  OFF = 0.8,
  FAR = 1.6;
export function offLine(leaves) {
  const seen = [];
  for (const icon of leaves) {
    if (icon.kind !== "icon" || !icon.ink || isGlow(icon) || isTurning(icon)) continue;
    const near = leaves
      .filter(
        (one) =>
          one.kind === "words" && one.ink && one.part === icon.part && one.row.some((row) => icon.row.includes(row)),
      )
      .map((one) => ({ one, gap: Math.max(one.ink.left - icon.ink.right, icon.ink.left - one.ink.right) }))
      .filter(
        ({ one, gap }) => gap >= 0 && gap <= BESIDE && one.ink.top < icon.ink.bottom && one.ink.bottom > icon.ink.top,
      )
      .sort((a, b) => a.gap - b.gap)[0]?.one;
    const middle = near && middleOf(near);
    if (middle == null) continue;
    seen.push({ icon, near, by: (icon.ink.top + icon.ink.bottom) / 2 - middle, tall: icon.ink.bottom - icon.ink.top });
  }
  const usual = new Map(
    Object.entries(Object.groupBy(seen, ({ icon, tall }) => `${icon.says} ${Math.round(tall)}`))
      .filter(([, all]) => all.length >= ENOUGH)
      .map(([key, all]) => [key, median(all.map(({ by }) => by))]),
  );
  return seen
    .map((one) => ({ ...one, from: one.by - (usual.get(`${one.icon.says} ${Math.round(one.tall)}`) ?? one.by) }))
    .filter(({ by, from }) => Math.abs(from) >= OFF || Math.abs(by) >= FAR)
    .map(({ icon, near, by, from }) => {
      const px = Math.abs(from) >= OFF ? from : by;
      return {
        part: icon.part,
        says: `${icon.says.split("/").pop()} is ${Math.abs(px).toFixed(1)}px ${px < 0 ? "higher" : "lower"} beside “${short(near.says)}” than ${px === from ? "it is elsewhere" : "their middle"}`,
      };
    });
}
