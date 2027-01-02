// Finds what's wrong in the kitchen sink without eyes, from the five photos in which each piece of text and each icon is lit in a
// number of its own (tc-parts/ink.js): words over other words, words that are cut with no way to read the rest, an icon off the
// middle of the words beside it, a line a little further from the next than the others, one that nearly starts where the next does, a word
// alone on the last line, Markdown that shows its signs, an icon on a picture, one thing with two icons, and what a page has to have in sight
// and hasn't. It says nothing of color or of what moves, and room.mjs beside it says what's uneven in the empty room.

// These match ink.js.
export const PHOTOS = 5,
  LIT = 7,
  PICTURE = 96;
export const CODES = Array.from({ length: 1 << (3 * PHOTOS) }, (_, n) => n).filter((n) => bits(n) === LIT);
export function bits(n) {
  let on = 0;
  for (let left = n; left; left &= left - 1) on++;
  return on;
}
// The parts with something on a number that something else has too, since there are only so many. Neither can be told from the other, and both seemed
// not to be there: a row of the sidebar was missed that way, and the line under it called uneven.
export function sharing(leaves) {
  const of = Map.groupBy(leaves, ({ n }) => n % CODES.length);
  return [...new Set(leaves.filter(({ n }) => of.get(n % CODES.length).length > 1).map(({ part }) => part))];
}
// A light counts as on from here, of 255. Fainter is the outermost edge of a letter.
const ON = 70;
export const CAPITAL = 0.7; // Of the text's size, how tall one is.
// So few pixels are two letters that only touch.
const OVER_PX = 8;

// `photos` are five { width, height, data } and `leaves` what the window said of each number. Gives each leaf its `ink`, the box it covers as
// { left, top, right, bottom } in parts of a pixel, and every two that lie over each other, as { a, b, px, x, y }.
export function read(photos, leaves) {
  const [{ width, height }] = photos,
    byCode = new Map(leaves.map((leaf) => [CODES[leaf.n % CODES.length], leaf])),
    at = new Int32Array(width * height).fill(-1),
    out = new Float32Array(width * height), // How much of a pixel is empty: an edge is as far out as its strongest pixel reaches.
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
    out[p] = 1 - most / 255;
    grow(leaf, p);
  }
  function grow(leaf, p) {
    const x = p % width,
      y = (p - x) / width,
      part = out[p],
      box = (leaf.ink ??= {
        left: x + part,
        top: y + part,
        right: x + 1 - part,
        bottom: y + 1 - part,
        firsts: new Map(),
      });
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
  // Where two things mix, a pixel can come out as the number of a third, far from it. An icon that seems this large is one with such pixels, so
  // it's measured again with only those near its middle.
  for (const leaf of leaves) {
    if (leaf.kind !== "icon" || !leaf.ink) continue;
    const { left, right, top, bottom } = leaf.ink;
    if (Math.max(bottom - top, right - left) <= PICTURE) continue;
    const its = [];
    for (let y = Math.floor(top); y < bottom; y++)
      for (let x = Math.floor(left); x < right; x++) if (at[y * width + x] === leaf.n) its.push(y * width + x);
    const [mx, my] = [median(its.map((p) => p % width)), median(its.map((p) => Math.floor(p / width)))];
    delete leaf.ink;
    for (const p of its)
      if (Math.max(Math.abs((p % width) - mx), Math.abs(Math.floor(p / width) - my)) <= PICTURE / 2) grow(leaf, p);
  }
  for (const leaf of leaves) if (leaf.kind === "words" && leaf.ink) leaf.lines = linesOf(leaf, at, width);
  const pairs = new Map(),
    byNumber = new Map(leaves.map((leaf) => [leaf.n, leaf])),
    isIn = ({ left, right, top, bottom }, x, y) => x >= left - 2 && x <= right + 2 && y >= top - 2 && y <= bottom + 2,
    coded = leaves.filter((leaf) => isCode(leaf) && leaf.lines).flatMap(({ lines }) => lines),
    // Neither of two that only seem to mix has anything of its own there.
    isThere = (n, x, y) => {
      const { lines, ink } = byNumber.get(n);
      return (lines ?? (ink ? [ink] : [])).some((box) => isIn(box, x, y));
    };
  for (const [p, code] of mixed) {
    const near = new Set();
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const n = at[p + dy * width + dx];
        if (n >= 0) near.add(n);
      }
    const both = [...near].filter((n) => (CODES[n % CODES.length] & ~code) === 0);
    if (both.length !== 2 || (CODES[both[0] % CODES.length] | CODES[both[1] % CODES.length]) !== code) continue;
    const [x, y] = [p % width, Math.floor(p / width)];
    if (!both.every((n) => isThere(n, x, y)) || coded.some((line) => isIn(line, x, y))) continue;
    const key = both.sort((a, b) => a - b).join(),
      pair = pairs.get(key) ?? {
        a: byNumber.get(both[0]),
        b: byNumber.get(both[1]),
        px: 0,
        x,
        y,
      };
    pair.px++;
    pairs.set(key, pair);
  }
  return [...pairs.values()];
}

// The lines of a piece of text, each { left, right, top, bottom, foot } in whole pixels. `foot` is what its letters stand on: where most of
// its columns end, which only the tail of a g or a comma goes past.
function linesOf({ n, ink, size }, at, width) {
  const [from, to] = [Math.floor(ink.left), Math.ceil(ink.right)],
    lines = [];
  let line = null;
  for (let y = Math.floor(ink.top); y < Math.ceil(ink.bottom); y++) {
    let isOn = false;
    for (let x = from; x < to; x++) {
      if (at[y * width + x] !== n) continue;
      // The bar in the middle of a small digit can be too faint to see, and the rest of it is no second line: that starts further down.
      if (!line && y - lines.at(-1)?.top < size * CAPITAL) line = lines.at(-1);
      if (!line) lines.push((line = { left: x, right: x, top: y, bottom: y, ends: new Map() }));
      isOn = true;
      line.left = Math.min(line.left, x);
      line.right = Math.max(line.right, x);
      line.bottom = y;
      line.ends.set(x, y);
    }
    if (!isOn) line = null;
  }
  // One or two pixels under each other are no letter, but where two other things mix.
  return lines.filter(({ ends }) => ends.size > 2).map((line) => ({ ...line, foot: footOf([...line.ends.values()]) }));
}
const footOf = (ends) =>
  Number(
    Object.entries(Object.groupBy(ends, (y) => y)).reduce((most, one) =>
      one[1].length > most[1].length ? one : most,
    )[0],
  );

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
  // It ran on into a letter with a tail, with no empty column between them, as in "Agents". A capital has both its ends in half
  // the text's size, before the next letter starts.
  if (bottom - top > size * 0.8) {
    [top, bottom] = [Infinity, -Infinity];
    for (let x = Math.floor(ink.left); x < ink.left + size / 2; x++) {
      const column = ink.firsts.get(x);
      if (!column) continue;
      top = Math.min(top, column[0]);
      bottom = Math.max(bottom, column[1]);
    }
    if (bottom - top > size * 0.8) return null;
  }
  return (top + bottom) / 2;
}

const short = (says) => (says.length > 44 ? `${says.slice(0, 43)}…` : says);
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

// Light, which is meant to be behind words, and one on its way round, whose ink is wherever it has got to.
const isGlow = ({ kind, says }) => kind === "icon" && /\/(light-\w+-\w+|bead)\.svg$/.test(says),
  isTurning = ({ says }) => /\/(spinner|ring)\.svg$/.test(says),
  // An animal bigger than the words' own stands on a line of its own, as the hills behind the steps do.
  isScene = ({ says }) => /\/(animal-[a-z]+-[a-z]+|steps-[a-z-]+)\.svg$/.test(says);

// The hills behind the steps, in front of which a step has its name.
const isFar = ({ says }) => /\/land-[a-z]+-[a-z]+\.png$/.test(says);

// A doc's code, and its colors: the same words laid over it, each line set in by spaces. So much of that mixes that there it can come out as
// anything, and nothing over it is told.
const isCode = ({ prose, says }) => (prose && says.startsWith("```")) || /^\s\s/.test(says);

// On a page a menu or a bar floats over what's under it, which is as it should be.
export function overlaps(pairs) {
  return pairs
    .filter(
      ({ a, b, px }) =>
        px >= OVER_PX &&
        [a, b].some(({ kind }) => kind === "words") &&
        ![a, b].some((one) => isGlow(one) || isFar(one) || one.kind === "picture"),
    )
    .filter(({ a, b }) => !(a.page && a.floats !== b.floats))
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
// beside words of that size elsewhere in the kitchen sink, and only then to the middle itself.
const BESIDE = 14,
  ENOUGH = 3, // Fewer than this say nothing of what's usual.
  OFF = 0.85, // Nearer than this to the middle it's right, whatever it is elsewhere: that's how the letters and the icon fall on whole pixels.
  FAR = 1.6,
  FULL = 13, // One this tall fills its box, so no shape of its own puts its ink off the middle,
  PIXEL = 0.9; // and a whole pixel off is the words' line, wherever else it's as far off.
// The words on an icon's line, the nearest first, each { one, gap }.
const besideOf = (icon, leaves) =>
  leaves
    .filter(
      (one) =>
        one.kind === "words" && one.ink && one.part === icon.part && one.row.some((row) => icon.row.includes(row)),
    )
    .map((one) => ({ one, gap: Math.max(one.ink.left - icon.ink.right, icon.ink.left - one.ink.right) }))
    .filter(
      ({ one, gap }) => gap >= 0 && gap <= BESIDE && one.ink.top < icon.ink.bottom && one.ink.bottom > icon.ink.top,
    )
    .sort((a, b) => a.gap - b.gap);
export function offLine(leaves) {
  const seen = [];
  for (const icon of leaves) {
    if (icon.kind !== "icon" || !icon.ink || [isGlow, isTurning, isScene].some((is) => is(icon))) continue;
    const near = besideOf(icon, leaves)[0]?.one;
    const middle = near && middleOf(near);
    if (middle == null) continue;
    seen.push({ icon, near, by: (icon.ink.top + icon.ink.bottom) / 2 - middle, tall: icon.ink.bottom - icon.ink.top });
  }
  // One that's drawn often, like a card on five pages, counts once, or its own mistake would be what's usual.
  const byText = ({ icon, near, tall }) => `${icon.says} ${Math.round(tall)} ${near.size}`,
    byIcon = ({ icon, tall }) => `${icon.says} ${Math.round(tall)}`,
    once = [...new Map(seen.map((one) => [`${byText(one)} ${one.by.toFixed(1)} ${one.near.says}`, one])).values()],
    usualBy = (like) =>
      new Map(
        Object.entries(Object.groupBy(once, like))
          .filter(([, all]) => all.length >= ENOUGH)
          .map(([key, all]) => {
            const right = all.filter(({ by }) => Math.abs(by) < OFF); // What's right in a few places can be in the others.
            return [key, median((right.length >= ENOUGH ? right : all).map(({ by }) => by))];
          }),
      ),
    [inText, ofIcon] = [byText, byIcon].map(usualBy),
    usual = (one) => inText.get(byText(one)) ?? ofIcon.get(byIcon(one)) ?? one.by;
  const off = seen
    .map((one) => ({ ...one, from: one.by - usual(one) }))
    .filter(
      ({ by, from, tall }) =>
        (Math.abs(from) >= OFF && Math.abs(by) >= OFF) || Math.abs(by) >= (tall >= FULL ? PIXEL : FAR),
    )
    .map((one) => ({ ...one, px: Math.abs(one.from) >= OFF ? one.from : one.by }));
  // An icon that's as far off in many places is one mistake.
  return Object.values(
    Object.groupBy(off, ({ icon, px, from }) => `${icon.says} ${Math.round(px)} ${px === from}`),
  ).map(([{ icon, near, from, px }, ...more]) => ({
    part: icon.part,
    says: `${icon.says.split("/").pop()} is ${Math.abs(px).toFixed(1)}px ${px < 0 ? "higher" : "lower"} beside “${short(near.says)}” than ${px === from ? "it is elsewhere" : "their middle"}${more.length ? `, and in ${more.length} more places` : ""}`,
    ...(more.length && { places: [...new Set(more.map((one) => `${one.icon.part}: ${short(one.near.says)}`))] }),
  }));
}

// ---- what stands in a column

const PUSHED = 24; // Between two things in a line, this much is no gap but the room that was left.

// The lines of text in each thing that has its parts one under another, however deep they are in it: a list of columns, each a list of lines
// from the top down. Where two parts stand side by side and one of them has lines of its own, the column ends and another begins.
function columnsOf(leaves) {
  const root = { parts: new Map(), leaf: null };
  for (const leaf of leaves) {
    if (leaf.kind !== "words" || !leaf.lines?.length) continue;
    let at = root;
    for (const key of [leaf.part, ...leaf.within.toReversed()]) {
      if (!at.parts.has(key)) at.parts.set(key, { parts: new Map(), leaf: null });
      at = at.parts.get(key);
    }
    at.leaf = leaf;
  }
  const columns = [];
  const boxOf = (lines) => [Math.min(...lines.map(({ top }) => top)), Math.max(...lines.map(({ bottom }) => bottom))];
  // Gives the lines of what's in `it`, or null when it's more than one column.
  const read = (it) => {
    const own = it.leaf ? it.leaf.lines.map((line) => ({ ...line, last: line, leaf: it.leaf })) : null;
    const parts = [...it.parts.values()].map(read);
    if (own) parts.push(own);
    if (parts.length === 1) return parts[0];
    const known = parts.filter((lines) => lines?.length);
    // All on one line, like a name with its time.
    const all = known.flat();
    if (known.length === parts.length && known.every((lines) => lines.length === 1)) {
      const [top, bottom] = [Math.max(...all.map(({ top }) => top)), Math.min(...all.map(({ foot }) => foot))];
      if (top < bottom) {
        const inRow = all.toSorted((a, b) => a.left - b.left),
          [first] = inRow;
        return [
          {
            ...first,
            top: Math.min(...all.map(({ top }) => top)),
            bottom: Math.max(...all.map(({ bottom }) => bottom)),
            right: Math.max(...all.map(({ right }) => right)),
            foot: footOf(all.flatMap(({ ends }) => [...ends.values()])), // Of all its words, since a letter like an A stands on two feet.
            last: inRow.at(-1).last,
            isPushed: inRow.some((one, i) => one.isPushed || (i && one.left - inRow[i - 1].right >= PUSHED)),
          },
        ];
      }
    }
    const inOrder = known.map((lines) => ({ lines, box: boxOf(lines) })).sort((a, b) => a.box[0] - b.box[0]);
    if (inOrder.some(({ box }, i) => i && box[0] <= inOrder[i - 1].box[1])) {
      for (const lines of known) if (lines.length > 1) columns.push(lines);
      return null;
    }
    // One that couldn't be read is somewhere between the others.
    if (known.length < parts.length) {
      for (const lines of known) if (lines.length > 1) columns.push(lines);
      return null;
    }
    return inOrder.flatMap(({ lines }) => lines);
  };
  for (const part of root.parts.values()) {
    const lines = read(part);
    if (lines?.length > 1) columns.push(lines);
  }
  return columns;
}

// Lines of one size that stand close under each other, where one is a few pixels further from the next than the others are. A gap that's meant
// parts two groups, so it's `GROUP` or more over the others, and one of `UNEVEN` up to that only looks like a mistake. The first may be wider,
// under a title. How far a text's own lines are apart says nothing of the things under each other, since a list is right to have its items
// further from each other than an item's lines. Only sentence after sentence is one text, whose lines are all as far from each other.
const UNEVEN = 3,
  GROUP = 6,
  CLOSE = 2.4, // Times the size of the text, from one line to the next.
  GOES_ON = /^[a-z]\S* /, // A line that begins inside a sentence, which was broken by hand.
  ENDS = /[.!?]$/;
export function uneven(leaves) {
  // Code stands on lines of its own, and a page's foot cuts the last one through its letters.
  return columnsOf(leaves.filter(({ code }) => !code)).flatMap((lines) => {
    const steps = lines.slice(1).map((line, i) => {
      const over = lines[i],
        by = line.foot - over.foot,
        { says, part, size } = line.leaf;
      return line.leaf !== over.leaf && size === over.leaf.size && by <= size * CLOSE
        ? {
            by,
            says,
            part,
            wraps: GOES_ON.test(says),
            flows: [over.leaf.says, says].every((one) => ENDS.test(one.trim())) && /^[A-Z]/.test(says),
          }
        : null;
    });
    const parts = (one, i) => !one || [steps[i - 1], steps[i + 1]].some((next) => next && one.by - next.by >= GROUP),
      groups = [[]];
    for (const [i, one] of steps.entries())
      if (parts(one, i)) groups.push([]);
      else groups.at(-1).push(one);
    const oddOf = (all, others) => {
      const least = others.reduce((least, one) => (least && least.by <= one.by ? least : one), null),
        odd = least && all.find(({ by }) => by - least.by >= UNEVEN);
      return odd && { odd, least };
    };
    return groups.flatMap((all) => {
      const whole = all.filter(({ wraps }) => !wraps),
        found =
          oddOf(whole.slice(1), whole) ??
          oddOf(
            whole.filter(({ flows }) => flows),
            all.filter(({ wraps }) => wraps),
          );
      if (!found) return [];
      const { odd, least } = found;
      return [
        {
          part: odd.part,
          says: `“${short(odd.says)}” is ${odd.by}px under the line over it, and “${short(least.says)}” ${least.by}px`,
        },
      ];
    });
  });
}

// Closed lines that fold, one right under another, look alike, so they stand as far apart, which is too far for `uneven`. One further off than
// `FAR_OFF` is in another group.
const FAR_OFF = 3.5, // Times the size of the text.
  ARROWED = 24; // From the arrow to its words, at most.
export function folds(leaves) {
  const words = leaves.filter(({ kind, lines }) => kind === "words" && lines?.length),
    columns = [];
  for (const { part, ink } of leaves.filter(({ says, ink }) => ink && says.endsWith("/chevron-right.svg"))) {
    const name = words.find(
      (one) =>
        one.part === part &&
        one.ink.left >= ink.right &&
        one.ink.left - ink.right <= ARROWED &&
        one.lines[0].top < ink.bottom &&
        one.lines[0].bottom > ink.top,
    );
    if (!name) continue;
    const column = columns.find(([one]) => one.part === part && Math.abs(one.ink.left - name.ink.left) <= 2);
    if (column) column.push(name);
    else columns.push([name]);
  }
  return columns.flatMap((names) => {
    const all = names.toSorted((a, b) => a.ink.top - b.ink.top),
      steps = all
        .slice(1)
        .map((one, i) => ({ one, over: all[i], by: one.lines[0].foot - all[i].lines[0].foot }))
        .filter(
          ({ one, over, by }) =>
            by <= one.size * FAR_OFF &&
            !words.some(
              ({ part, ink }) => part === one.part && ink.top > over.lines[0].foot && ink.bottom < one.ink.top,
            ),
        )
        .sort((a, b) => a.by - b.by),
      [least, most] = [steps[0], steps.at(-1)];
    if (!most || most.by - least.by < UNEVEN) return [];
    return [
      {
        part: most.one.part,
        says: `“${short(most.one.says)}” is ${most.by}px under the line that folds over it, and “${short(least.one.says)}” ${least.by}px`,
      },
    ];
  });
}

// The signs of Markdown in words that are drawn as they are.
const SIGNS = /^\s*[-*] \S|\*\*\S/;
export function signs(leaves) {
  return leaves
    .filter(({ kind, says, prose, code, ink }) => kind === "words" && ink && !prose && !code && SIGNS.test(says))
    .map(({ part, says }) => ({ part, says: `“${short(says)}” shows the signs of its Markdown` }));
}

// What a made-up page has to have in sight (`shows` in pages.js), as the words' start, and which icon at its foot, by its file. `wants` are
// { part, tall, shows, foot }, `tall` how tall the page is.
const FOOT = 64;
export function unseen(leaves, wants) {
  return wants.flatMap(({ part, tall, shows, foot }) => {
    const seen = leaves.filter((leaf) => leaf.part === part && leaf.ink),
      end = Math.min(...seen.map(({ ink }) => ink.top)) + tall;
    return [
      shows &&
        !seen.some(({ kind, says }) => kind === "words" && says.startsWith(shows)) && {
          part,
          says: `“${shows}” isn't in sight`,
        },
      foot &&
        !seen.some(({ says, ink }) => says.endsWith(`/${foot}`) && ink.bottom > end - FOOT) && {
          part,
          says: `${foot} isn't at the foot`,
        },
    ].filter(Boolean);
  });
}

// Words that wrap and leave one of them alone on the last line. A longer text ends where it ends, and so does one with parts of its own (`prose`).
const FEW = 0.3, // Of its longest line.
  SHORT = 3, // Lines.
  BOARD = /^(colors|small): /; // Whose captions are the kitchen sink's own.
export function alone(leaves) {
  return leaves
    .filter(({ kind, lines, says, prose, part }) => {
      if (
        kind !== "words" ||
        prose ||
        isCode({ prose, says }) ||
        BOARD.test(part) ||
        !(lines?.length > 1) ||
        lines.length > SHORT
      )
        return false;
      const words = says.trim().split(/\s+/),
        wide = lines.map(({ left, right }) => right - left + 1),
        letter = wide.reduce((sum, px) => sum + px, 0) / says.length; // With its share of the spaces.
      return (
        words.length > 1 && wide.at(-1) < letter * (words.at(-1).length + 1.5) && wide.at(-1) < FEW * Math.max(...wide)
      );
    })
    .map(({ part, says }) => ({
      part,
      says: `“${says.trim().split(/\s+/).at(-1)}” is alone on the last line of “${short(says)}”`,
    }));
}

// Lines in one column that start or end a few pixels apart, too little to be meant. A letter's own edge is up to two pixels inside its box.
// An end counts only where both lines have something pushed to it, since words end where they end, and not for two numbers in the middle of
// one column.
const NEAR = 3,
  APART = 6;
const isListed = ({ leaf: { prose, says } }) => prose && /^\s*(?:[-*•]|\d+\.) /.test(says); // Its bullet has a place of its own beside the text's edge.
const isMiddle = (a, b) => Math.abs(a.left + a.right - b.left - b.right) <= 3; // Twice how far apart their middles are.
export function nearly(leaves) {
  const icons = leaves.filter(({ kind, ink }) => kind === "icon" && ink),
    isLed = ({ leaf: { part }, left, top, bottom }) =>
      icons.some(
        ({ part: its, ink }) =>
          its === part && ink.right <= left + 1 && left - ink.right <= BESIDE && ink.top < bottom && ink.bottom > top,
      );
  return columnsOf(leaves).flatMap((lines) =>
    lines.slice(1).flatMap((line, i) => {
      const over = lines[i];
      if (line.leaf === over.leaf) return [];
      return ["left", "right"].flatMap((side) => {
        const px = Math.abs(line[side] - over[side]);
        if (px < NEAR || px >= APART || isMiddle(line, over)) return [];
        if (side === "left" && isListed(line) !== isListed(over)) return [];
        // A line with an icon starts where that does, so one that starts between the two is a button's words or the like.
        const [first, last] = line.left < over.left ? [line, over] : [over, line];
        if (side === "left" && isLed(last) && !isLed(first)) return [];
        if (side === "right" && !([line, over].every(({ isPushed }) => isPushed) && !isMiddle(line.last, over.last)))
          return [];
        return [
          {
            part: line.leaf.part,
            says: `“${short(line.leaf.says)}” ${side === "left" ? "starts" : "ends"} ${px}px off the line over it, “${short(over.leaf.says)}”`,
          },
        ];
      });
    }),
  );
}

// A button on a picture covers what's looked at. These are there on purpose: what plays a video, what parts a before from its after, and a comment's mark.
const ON_PURPOSE = /\/(play|move-horizontal|message-square[\w-]*|check)\.svg$/;
export function onPictures(leaves) {
  const pictures = leaves.filter(({ kind, ink }) => kind === "picture" && ink);
  return leaves
    .filter(({ kind, says, ink }) => kind === "icon" && ink && !isGlow({ kind, says }) && !ON_PURPOSE.test(says))
    .filter((icon) =>
      pictures.some(
        ({ part, ink: { left, right, top, bottom } }) =>
          part === icon.part &&
          icon.ink.left >= left &&
          icon.ink.right <= right &&
          icon.ink.top >= top &&
          icon.ink.bottom <= bottom,
      ),
    )
    .map(({ part, says }) => ({ part, says: `${says.split("/").pop()} lies on a picture` }));
}

// One thing with one icon here and another there: how work stands, by its word, and on whole pages, which are all of one made-up week, a session.
const STANDS = /^(Went wrong|Working|Waiting|Shipped|Finished)$/,
  PROGRAM = /^(claude|codex|opencode)/,
  FOLDS = /^chevron-/;
export function twoLooks(leaves) {
  const seen = new Map();
  for (const icon of leaves) {
    if (icon.kind !== "icon" || !icon.ink || isGlow(icon)) continue;
    const name = icon.says
        .split("/")
        .pop()
        .replace(/(-\d+)?\.svg$/, ""),
      near = besideOf(icon, leaves).find(({ one }) => one.ink.left >= icon.ink.right)?.one,
      says = near?.says.trim();
    if (!says || FOLDS.test(name) || !(PROGRAM.test(name) ? icon.page && !STANDS.test(says) : STANDS.test(says)))
      continue;
    if (!seen.has(says)) seen.set(says, new Map());
    if (!seen.get(says).has(name)) seen.get(says).set(name, icon.part);
  }
  return [...seen]
    .filter(([, looks]) => looks.size > 1)
    .map(([says, looks]) => ({
      part: [...looks.values()].at(-1),
      says: `“${short(says)}” has ${[...looks].map(([name, part]) => `${name} in ${part}`).join(", and ")}`,
    }));
}
