// Finds corners that don't fit inside each other, from a photo in which each box has a color of its own (tc-parts/shapes.js). A box that lies
// as far in from two sides of a round one has that one's corner less the room between them, or the room is wider at the corner than beside it.

const OFF = 1.5, // Less than this is half a pixel or can't be seen.
  SMALL = 10, // A dot, a bar or a line has no corner to speak of.
  LEAST = 5; // Further in, where less than this would fit, nobody sees the two curves as a pair, and a thing keeps its own.

const colorOf = (n) => ((n + 1) * 0x9e3779b1) >>> 8;

// Each shape's box as { left, top, right, bottom } in the photo, for those that can be seen. Where two others meet at a soft edge, their mix can
// be a box's very color, so a pixel counts only beside another of its color. One such pixel made a box 319px taller (12/31).
export function boxesIn({ width, height, data }, shapes, scale = 1) {
  const byColor = new Map(shapes.map((shape) => [colorOf(shape.n), shape])),
    colorAt = (p) => (data[p * 4] << 16) | (data[p * 4 + 1] << 8) | data[p * 4 + 2];
  for (let p = 0; p < width * height; p++) {
    const color = colorAt(p),
      shape = byColor.get(color);
    if (!shape) continue;
    const x = p % width,
      y = (p - x) / width,
      isAlone = !(
        (x > 0 && colorAt(p - 1) === color) ||
        (x < width - 1 && colorAt(p + 1) === color) ||
        (y > 0 && colorAt(p - width) === color) ||
        (y < height - 1 && colorAt(p + width) === color)
      );
    if (isAlone) continue;
    const box = (shape.box ??= { left: x, top: y, right: x + 1, bottom: y + 1 });
    if (x < box.left) box.left = x;
    if (x >= box.right) box.right = x + 1;
    box.bottom = y + 1;
  }
  const isAt = ({ n }, x, y) => {
    const i = (y * width + x) * 4;
    return ((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) === colorOf(n);
  };
  return shapes
    .filter(({ box }) => box)
    .map((shape) => {
      const { left, top, right, bottom } = shape.box,
        half = Math.min((right - left) / scale, Math.max((bottom - top) / scale, shape.tall ?? 0)) / 2;
      // One that ends square though it's round is cut there, by what it scrolls in or by the photo.
      const cut = [
        [left, top],
        [right - 1, top],
        [right - 1, bottom - 1],
        [left, bottom - 1],
      ].map(([x, y], i) => shape.corners[i] > 3 && isAt(shape, x, y));
      // A floating bar's arrows and words are visible here even if the separate text photos missed them.
      // Keep the runs across its middle, clear of its top and bottom borders.
      const marks = [];
      if (shape.floats && !shape.line && right - left > bottom - top) {
        const inset = Math.floor((bottom - top) / 4);
        for (let x = left; x < right; x++) {
          for (let y = top + inset; y < bottom - inset; y++) {
            if (isAt(shape, x, y)) continue;
            if (marks.at(-1)?.right === x) marks.at(-1).right++;
            else marks.push({ left: x, right: x + 1 });
            break;
          }
        }
      }
      return { ...shape, half, cut, marks, corners: shape.corners.map((corner) => Math.min(corner, half)) };
    });
}

// Herdr rounds a pane by itself, by `round`, and what fills one says nothing of it: the photo does. So a large box that was given no corner but is
// without its tip has that one. Its first row can be under the pane's line, where less of the curve is missing. A square thing standing in the
// corner hides the diagonal too.
const LEAST_CUT = 4,
  PANE = 200;
export function roundInPhoto({ width, data }, shapes, round, scale = 1) {
  return shapes.map((shape) => {
    const { left, top, right, bottom } = shape.box,
      own = colorOf(shape.n),
      isOwn = (x, y) => {
        const i = (y * width + x) * 4;
        return ((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) === own;
      };
    if (right - left < PANE * scale) return shape;
    const most = Math.min((round + 1) * scale, bottom - top);
    const corners = [
      [left, top, 1, 1],
      [right - 1, top, -1, 1],
      [right - 1, bottom - 1, -1, -1],
      [left, bottom - 1, 1, -1],
    ].map(([x, y, dx, dy], i) => {
      if (shape.corners[i] || isOwn(x, y)) return shape.corners[i];
      const missing = (at) => {
        let far = 0;
        while (far <= most && !at(far)) far++;
        return far;
      };
      const [across, down, slant] = [
        [dx, 0],
        [0, dy],
        [dx, dy],
      ].map(([a, b]) => missing((far) => isOwn(x + far * a, y + far * b)));
      return across >= LEAST_CUT * scale &&
        across <= most &&
        Math.abs(across - down) <= Math.max(1, scale) &&
        slant <= across / 2
        ? round
        : 0;
    });
    return { ...shape, corners };
  });
}

// Every box in the smallest one that holds it, with each corner of the two: how far in it is from both sides, and what corner each has.
function pairsIn(shapes) {
  const area = ({ box }) => (box.right - box.left) * (box.bottom - box.top);
  return shapes.flatMap((inner) => {
    if (inner.half * 2 < SMALL || !inner.corners.some(Boolean)) return [];
    const at = inner.box;
    const outer = shapes
      .filter(
        (one) =>
          one !== inner &&
          one.box.left <= at.left &&
          one.box.top <= at.top &&
          one.box.right >= at.right &&
          one.box.bottom >= at.bottom &&
          area(one) > area(inner),
      )
      .sort((a, b) => area(a) - area(b))[0];
    if (!outer) return [];
    const left = at.left - outer.box.left,
      right = outer.box.right - at.right,
      top = at.top - outer.box.top,
      bottom = outer.box.bottom - at.bottom;
    const corners = [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ].map(([x, y], i) => ({ x, y, i, gap: (x + y) / 2, has: inner.corners[i], round: outer.corners[i] }));
    return [{ inner, outer, corners }];
  });
}
// Every box that lies in a round one's corner, with what corner it has and what would fit.
export function nested(shapes) {
  return pairsIn(shapes).flatMap(({ inner, outer, corners }) => {
    const [worst] = corners
      .filter(
        ({ x, y, i, gap, round }) => Math.abs(x - y) <= 1 && round - gap >= LEAST && !inner.cut[i] && !outer.cut[i],
      )
      .map((one) => ({ ...one, fits: Math.min(one.round - one.gap, inner.half) }))
      .map((one) => ({ ...one, by: Math.abs(one.has - one.fits) }))
      .sort((a, b) => b.by - a.by);
    return worst ? [{ inner, outer, ...worst }] : [];
  });
}
// The least room between the two curves where one box is `x` and `y` in from the sides of a corner of `round`, with one of `has` itself.
const roomAt = ({ x, y, has, round }) => {
  const [across, down] = [round - x - has, round - y - has];
  return across < 0 || down < 0 ? Infinity : round - has - Math.hypot(across, down);
};
// One further in from one side than from the other has no corner that fits all round, but it's never nearer to the curve than to the nearest side.
export function tight(shapes) {
  return pairsIn(shapes).flatMap(({ inner, outer, corners }) => {
    const [worst] = corners
      .filter(({ x, y, i }) => Math.abs(x - y) > 1 && !inner.cut[i] && !outer.cut[i])
      .map((one) => ({ ...one, room: roomAt(one), side: Math.min(one.x, one.y) }))
      .filter(({ room, side }) => side - room > OFF)
      .sort((a, b) => b.side - b.room - (a.side - a.room));
    return worst ? [{ inner, outer, ...worst }] : [];
  });
}
export const tightSays = ({ inner, outer, side, room }) =>
  `“${inner.says}” is ${px(side)}px from the side of ${outer.says ? `“${outer.says}”` : "the box around it"} and ${px(room)}px from its curve`;
export const misfits = (shapes) => nested(shapes).filter(({ by }) => by >= OFF);

const px = (n) => String(Math.round(n * 10) / 10);
export const cornerSays = ({ inner, outer, gap, has, fits }) =>
  `“${inner.says}” has a corner of ${px(has)}px, ${px(gap)}px inside one of ${px(Math.max(...outer.corners))}px (${outer.says ? `“${outer.says}”` : "the box around it"}), so ${px(fits)}px would fit`;

// What's as large as a panel has one corner all round, and what stands beside it with an edge at the same height has that corner too, or one of
// them is the odd one out (Tommy, 12/28: "you really have to be aware of the surrounding area too", when the sidebar's bottom corners were 27
// beside a page's 13). A button or a bar goes by its height, so none is looked at.
const LARGE = { wide: 100, tall: 40 },
  BESIDE = 16; // How far apart two of them stand at most.
// A picture in a doc has the smaller corner that every picture in Docs has, since a rounder one cuts off more of what it shows. A comment is a box, and
// has every box's. They're meant to differ where one stands right under the other.
const isPicture = ({ says }) => /^frame-/.test(says),
  isComment = ({ says }) => /^comment/.test(says);
const areMeant = (a, b) => (isPicture(a) && isComment(b)) || (isComment(a) && isPicture(b));
export function unlike(shapes) {
  const large = shapes.filter(
      ({ box, tall, cut }) =>
        box.right - box.left >= LARGE.wide &&
        Math.max(box.bottom - box.top, tall ?? 0) >= LARGE.tall &&
        !cut.some(Boolean),
    ),
    differ = (a, b) => a && b && Math.abs(a - b) > OFF;
  const own = large
    .filter(({ corners }) => corners.every(Boolean) && differ(Math.min(...corners), Math.max(...corners)))
    .map(({ box, says, corners }) => ({
      box,
      says: `“${says}” has corners of ${px(Math.min(...corners))} and ${px(Math.max(...corners))}px, and a panel has one all round`,
    }));
  // Each edge two can share, with the corner each has at the end where they meet: from the top left round, the first's and then the other's.
  const EDGES = [
    ["top", "right", "left", 1, 0],
    ["bottom", "right", "left", 2, 3],
    ["left", "bottom", "top", 3, 0],
    ["right", "bottom", "top", 2, 1],
  ];
  const pairs = large.flatMap((a) =>
    large.flatMap((b) => {
      if (areMeant(a, b)) return [];
      const met = EDGES.find(([edge, end, start, mine, theirs]) => {
        const gap = b.box[start] - a.box[end];
        return (
          Math.abs(a.box[edge] - b.box[edge]) <= 1 &&
          gap >= 0 &&
          gap <= BESIDE &&
          differ(a.corners[mine], b.corners[theirs])
        );
      });
      return met
        ? [
            {
              box: a.box,
              says: `“${a.says}” has a corner of ${px(a.corners[met[3]])}px, and “${b.says}” beside it one of ${px(b.corners[met[4]])}px`,
            },
          ]
        : [];
    }),
  );
  return [...own, ...pairs];
}

// A round box whose corner is filled with a color that's neither its own nor what it stands on. Herdr cuts only along straight lines, so what's
// square in a round box has its corners painted over in the ground's color, and that shows once it's the wrong one (Tommy, 12/28: "that same
// border issue on light mode"). `photo` is of the same view in its real colors.
const ROUND = 6, // Less leaves no room for a color of its own.
  OUT = [1, 2, 3], // How far outside the box its ground is read: right beside it, since the box around it can end soon after, or past its line.
  WRONG = 8, // Of 255. A shadow under the box is up to 7 darker there, and the ones Tommy saw were 12 and more.
  SEEN = 3; // Of 255: a light behind it changes by less from one pixel to the next few.
export function notches(shapes, { width, height, data }) {
  const at = (x, y) =>
      x >= 0 && y >= 0 && x < width && y < height
        ? [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)]
        : null,
    apart = (a, b) => Math.max(...a.map((part, i) => Math.abs(part - b[i])));
  return shapes.flatMap((shape) => {
    const { left, top, right, bottom } = shape.box;
    const worst = [
      [left, top, 1, 1],
      [right - 1, top, -1, 1],
      [right - 1, bottom - 1, -1, -1],
      [left, bottom - 1, 1, -1],
    ]
      .map(([x, y, dx, dy], i) => {
        if (shape.corners[i] < ROUND || shape.cut[i]) return 0;
        const tip = at(x, y);
        let least = Infinity;
        for (const out of OUT) {
          // The ground on both sides of the corner. Where they differ something else is there, like a neighbor.
          const grounds = [at(x - out * dx, y), at(x, y - out * dy), at(x - out * dx, y - out * dy)];
          if (grounds.some((one) => !one || apart(one, grounds[0]) > SEEN)) break;
          least = Math.min(least, ...grounds.map((one) => apart(tip, one)));
        }
        return least === Infinity ? 0 : least;
      })
      .reduce((a, b) => Math.max(a, b));
    return worst > WRONG
      ? [{ box: shape.box, by: worst, says: `“${shape.says}” has a corner in another color than what it's on` }]
      : [];
  });
}

// Dots with words after them, like the ones on new requests before their time, where the words end in one line and the dots don't stand in a
// column. `leaves` are the words of the same photo (ink.mjs).
const DOTS = { from: 5, to: 10 }, // Less is the end of a meter or a chart's bar.
  FROM_DOT = 60; // How far after it its words can start, since they may have more room than they need.
export function zigzags(shapes, leaves) {
  const words = leaves.filter(({ kind, ink }) => kind === "words" && ink),
    columns = [];
  for (const { box, half, corners } of shapes) {
    const [wide, tall] = [box.right - box.left, box.bottom - box.top];
    if (wide < DOTS.from || wide > DOTS.to || Math.abs(wide - tall) > 1 || !corners.every((corner) => corner >= half))
      continue;
    const after = words
      .filter(({ ink }) => ink.top <= box.top && ink.bottom >= box.bottom && ink.left >= box.right)
      .sort((a, b) => a.ink.left - b.ink.left)[0];
    if (!after || after.ink.left - box.right > FROM_DOT) continue;
    const one = { box, after },
      column = columns.find(
        ([{ after: first }]) => first.part === after.part && Math.abs(first.ink.right - after.ink.right) <= OFF,
      );
    if (column) column.push(one);
    else columns.push([one]);
  }
  return columns.flatMap((column) => {
    const across = column.toSorted((a, b) => a.box.left - b.box.left),
      [first, last] = [across[0], across.at(-1)],
      by = last.box.left - first.box.left;
    return by > OFF
      ? [
          {
            box: first.box,
            says: `the dot before “${first.after.says}” is ${by}px left of the one before “${last.after.says}”, and their words end in one line`,
          },
        ]
      : [];
  });
}
