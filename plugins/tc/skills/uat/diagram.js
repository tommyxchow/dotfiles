// Lays out and draws the diagrams picture.mjs puts in a panel: boxes with lines between them, a sequence, and a timeline.
// The top of picture.mjs says what a session gives it. It runs inside picture.mjs's page, where it can measure words, so it
// uses the same text sizes here and in the browser. A session places the boxes on a small grid, which it does well, and this routes the lines and finds each
// label a clear spot, which it does badly by hand.

import { typeSize } from "./appearance.mjs";
const NAME = typeSize.body,
  SAYS = typeSize.lead,
  LABEL = typeSize.lead; // Words, in px. Docs draws a picture at about its real size, so none is under 14.
const CARD = { padX: 14, padY: 12, icon: 18, iconGap: 9, least: 104, wrap: 172, line: 19 };
const GAP = { x: 60, y: 48, edge: 1 }; // The least between two columns and two rows, and the room around it all.
const GROUP = { pad: 18, top: 40 };
const SPREAD = 110; // The most a gap grows so a drawing alone on its line fills the page. Past that, lines get long for nothing.
const KEEP = 12; // How far a line stays from a box it doesn't belong to.
const PORT = 14; // How far apart lines leave one side of a box.
const PIN = 20; // A step's number.

// The same set as Herdr's panels (Phosphor's, MIT): `node herdr-app/icons.mjs` in the dotfiles repo writes each again from its list, by the
// name after it. And the mark Herdr puts beside a Claude session (LobeHub's, MIT).
const ICONS = {
  person:
    '<path d="M234.38,210a123.36,123.36,0,0,0-60.78-53.23,76,76,0,1,0-91.2,0A123.36,123.36,0,0,0,21.62,210a12,12,0,1,0,20.77,12c18.12-31.32,50.12-50,85.61-50s67.49,18.69,85.61,50a12,12,0,0,0,20.77-12ZM76,96a52,52,0,1,1,52,52A52.06,52.06,0,0,1,76,96Z"/>' /* icon user */,
  app: '<path d="M216,36H40A20,20,0,0,0,20,56V200a20,20,0,0,0,20,20H216a20,20,0,0,0,20-20V56A20,20,0,0,0,216,36Zm-4,160H44V60H212ZM60,92a16,16,0,1,1,16,16A16,16,0,0,1,60,92Zm48,0a16,16,0,1,1,16,16A16,16,0,0,1,108,92Z"/>' /* icon app-window */,
  agent:
    '<path d="M56 80H200a16 16 0 0 1 16 16V200a16 16 0 0 1-16 16H56a16 16 0 0 1-16-16V96a16 16 0 0 1 16-16ZM128 80V40M96 132V152M160 132V152" fill="none" stroke="currentColor" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>' /* icon bot */,
  file: '<path d="M216.49,79.52l-56-56A12,12,0,0,0,152,20H56A20,20,0,0,0,36,40V216a20,20,0,0,0,20,20H200a20,20,0,0,0,20-20V88A12,12,0,0,0,216.49,79.52ZM160,57l23,23H160ZM60,212V44h76V92a12,12,0,0,0,12,12h48V212Zm112-80a12,12,0,0,1-12,12H96a12,12,0,0,1,0-24h64A12,12,0,0,1,172,132Zm0,40a12,12,0,0,1-12,12H96a12,12,0,0,1,0-24h64A12,12,0,0,1,172,172Z"/>' /* icon file-text */,
  data: '<path d="M196,35.52C177.62,25.51,153.48,20,128,20S78.38,25.51,60,35.52C39.37,46.79,28,62.58,28,80v96c0,17.42,11.37,33.21,32,44.48,18.35,10,42.49,15.52,68,15.52s49.62-5.51,68-15.52c20.66-11.27,32-27.06,32-44.48V80C228,62.58,216.63,46.79,196,35.52ZM204,128c0,17-31.21,36-76,36s-76-19-76-36v-8.46a88.9,88.9,0,0,0,8,4.94c18.35,10,42.49,15.52,68,15.52s49.62-5.51,68-15.52a88.9,88.9,0,0,0,8-4.94ZM128,44c44.79,0,76,19,76,36s-31.21,36-76,36S52,97,52,80,83.21,44,128,44Zm0,168c-44.79,0-76-19-76-36v-8.46a88.9,88.9,0,0,0,8,4.94c18.35,10,42.49,15.52,68,15.52s49.62-5.51,68-15.52a88.9,88.9,0,0,0,8-4.94V176C204,193,172.79,212,128,212Z"/>' /* icon database */,
  terminal:
    '<path d="M120,137,48,201A12,12,0,1,1,32,183l61.91-55L32,73A12,12,0,1,1,48,55l72,64A12,12,0,0,1,120,137Zm96,43H120a12,12,0,0,0,0,24h96a12,12,0,0,0,0-24Z"/>' /* icon terminal */,
  web: '<path d="M128,20A108,108,0,1,0,236,128,108.12,108.12,0,0,0,128,20Zm83.13,96H179.56a144.3,144.3,0,0,0-21.35-66.36A84.22,84.22,0,0,1,211.13,116ZM128,207c-9.36-10.81-24.46-33.13-27.45-67h54.94a119.74,119.74,0,0,1-17.11,52.77A108.61,108.61,0,0,1,128,207Zm-27.45-91a119.74,119.74,0,0,1,17.11-52.77A108.61,108.61,0,0,1,128,49c9.36,10.81,24.46,33.13,27.45,67ZM97.79,49.64A144.3,144.3,0,0,0,76.44,116H44.87A84.22,84.22,0,0,1,97.79,49.64ZM44.87,140H76.44a144.3,144.3,0,0,0,21.35,66.36A84.22,84.22,0,0,1,44.87,140Zm113.34,66.36A144.3,144.3,0,0,0,179.56,140h31.57A84.22,84.22,0,0,1,158.21,206.36Z"/>' /* icon globe */,
  git: '<path d="M236,64a36,36,0,1,0-48,33.94V112a4,4,0,0,1-4,4H96a27.8,27.8,0,0,0-4,.29V97.94a36,36,0,1,0-24,0v60.12a36,36,0,1,0,24,0V144a4,4,0,0,1,4-4h88a28,28,0,0,0,28-28V97.94A36.07,36.07,0,0,0,236,64ZM80,52A12,12,0,1,1,68,64,12,12,0,0,1,80,52Zm0,152a12,12,0,1,1,12-12A12,12,0,0,1,80,204ZM200,76a12,12,0,1,1,12-12A12,12,0,0,1,200,76Z"/>' /* icon git-branch */,
  lock: '<path d="M56 112H200a8 8 0 0 1 8 8V208a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8V120a8 8 0 0 1 8-8ZM84 112V72a44 44 0 0 1 88 0V112" fill="none" stroke="currentColor" stroke-width="24" stroke-linecap="round" stroke-linejoin="round"/>' /* icon lock */,
  clock:
    '<path d="M128,20A108,108,0,1,0,236,128,108.12,108.12,0,0,0,128,20Zm0,192a84,84,0,1,1,84-84A84.09,84.09,0,0,1,128,212Zm68-84a12,12,0,0,1-12,12H128a12,12,0,0,1-12-12V72a12,12,0,0,1,24,0v44h44A12,12,0,0,1,196,128Z"/>' /* icon clock */,
  claude:
    '<path style="fill:#d97757" transform="scale(10.667)" fill-rule="evenodd" d="M20.998 10.949H24v3.102h-3v3.028h-1.487V20H18v-2.921h-1.487V20H15v-2.921H9V20H7.488v-2.921H6V20H4.487v-2.921H3V14.05H0V10.95h3V5h17.998v5.949zM6 10.949h1.488V8.102H6v2.847zm10.51 0H18V8.102h-1.49v2.847z"/>',
};
export const ICON_NAMES = Object.keys(ICONS);
const LOOKS = ["main", "back", "new", "gone"];

const xml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
const px = (n) => Math.round(n * 100) / 100;
const range = (n) => Array.from({ length: n }, (_, i) => i);
const total = (list) => list.reduce((a, b) => a + b, 0);
const hits = (a, b, air = 0) =>
  a.x < b.x + b.w + air && b.x < a.x + a.w + air && a.y < b.y + b.h + air && b.y < a.y + a.h + air;

function text(words, x, y, { size = LABEL, weight = 400, look = "dim", anchor = "start" } = {}) {
  return `<text x="${px(x)}" y="${px(y)}" font-size="${size}" font-weight="${weight}" class="${look}" text-anchor="${anchor}">${xml(words)}</text>`;
}
const icon = (name, x, y, look) =>
  `<svg x="${px(x)}" y="${px(y)}" width="${CARD.icon}" height="${CARD.icon}" viewBox="0 0 256 256" class="icon ${look}">${ICONS[name]}</svg>`;

// Breaks words into as few lines as fit in `most`, then evens them out, so none ends on a lone word. One word wider than that
// keeps its own line.
export function wrap(words, most, width) {
  const fill = (room) => {
    const lines = [];
    for (const word of String(words).split(/\s+/).filter(Boolean)) {
      const longer = lines.length ? `${lines.at(-1)} ${word}` : word;
      if (lines.length && width(longer) <= room) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    return lines;
  };
  let lines = fill(most);
  for (let room = most - 6; room > most / 3; room -= 6) {
    const tighter = fill(room);
    if (tighter.length > lines.length || tighter.some((line) => width(line) > room)) break;
    lines = tighter;
  }
  return lines;
}

// ---- A card: an icon, a name, and a line or two on what it does ----

function cardOf(id, box, measure) {
  if (box.icon && !ICONS[box.icon])
    throw new Error(`Box ${id} has an icon this doesn't have: ${box.icon}. It has ${ICON_NAMES.join(", ")}`);
  if (box.look && !LOOKS.includes(box.look))
    throw new Error(`Box ${id} has a look this doesn't have: ${box.look}. It has ${LOOKS.join(", ")}`);
  const name = box.name ?? id,
    lines = box.says ? wrap(box.says, CARD.wrap, (words) => measure(words, SAYS, 400)) : [];
  const top = measure(name, NAME, 600) + (box.icon ? CARD.icon + CARD.iconGap : 0);
  const w = Math.max(
    CARD.least,
    Math.ceil(Math.max(top, ...lines.map((line) => measure(line, SAYS, 400))) + 2 * CARD.padX),
  );
  return {
    id,
    name,
    lines,
    icon: box.icon,
    look: box.look,
    group: box.in,
    at: box.at,
    w,
    h: 2 * CARD.padY + 20 + (lines.length ? 3 + lines.length * CARD.line : 0),
  };
}

function drawCard({ name, lines, icon: mark, look = "", x, y, w, h }) {
  const left = x + CARD.padX,
    high = 20 + (lines.length ? 3 + lines.length * CARD.line : 0),
    top = y + (h - high) / 2;
  const said = lines.map((line, i) => text(line, left, top + 20 + 3 + 14 + i * CARD.line, { size: SAYS }));
  return `<g data-part="${xml(name)}"><rect x="${px(x)}" y="${px(y)}" width="${px(w)}" height="${px(h)}" rx="var(--corner)" class="card ${look}"/>
${mark ? icon(mark, left, top + 1, look) : ""}${text(name, left + (mark ? CARD.icon + CARD.iconGap : 0), top + 15.5, { size: NAME, weight: 600, look: `ink ${look}` })}${said.join("")}</g>`;
}

// ---- A line: its path with round corners, and an arrowhead ----

function roundPath(points, radius = 8) {
  let d = `M${px(points[0][0])} ${px(points[0][1])}`;
  for (let i = 1; i < points.length; i += 1) {
    const [x, y] = points[i],
      next = points[i + 1];
    if (!next) {
      d += `L${px(x)} ${px(y)}`;
      continue;
    }
    const before = points[i - 1],
      back = Math.hypot(x - before[0], y - before[1]),
      on = Math.hypot(next[0] - x, next[1] - y);
    const r = Math.min(radius, back / 2, on / 2),
      from = (p, long) => [x + ((p[0] - x) / long) * r, y + ((p[1] - y) / long) * r];
    const [a, b] = [from(before, back), from(next, on)];
    d += `L${px(a[0])} ${px(a[1])}Q${px(x)} ${px(y)} ${px(b[0])} ${px(b[1])}`;
  }
  return d;
}

// The line stops inside the arrowhead, so its square end never shows past the point.
function drawArrow(points, look) {
  const [x, y] = points.at(-1),
    [a, b] = points.at(-2),
    long = Math.hypot(x - a, y - b) || 1,
    [ux, uy] = [(x - a) / long, (y - b) / long];
  const at = (back, side) => `${px(x - ux * back - uy * side)},${px(y - uy * back + ux * side)}`;
  return `<path d="${roundPath([...points.slice(0, -1), [x - ux * 6, y - uy * 6]])}" class="line ${look}"/><polygon points="${at(0, 0)} ${at(9, 4.5)} ${at(9, -4.5)}" class="head ${look}"/>`;
}

const labelSize = (label, step, measure) => {
  const words = label ? Math.ceil(measure(label, LABEL, 400)) : 0;
  return { w: words + (step ? PIN + (label ? 6 : 0) : 0), h: PIN };
};
function drawLabel({ label, step, look }, { x, y, w, h, on }, frames = []) {
  const behind = on
    ? `<rect x="${px(x - 6)}" y="${px(y)}" width="${px(w + 12)}" height="${h}" class="${frames.some((f) => hits(f, { x, y, w, h })) ? "inside" : "page"}"/>`
    : "";
  const pin = step
    ? `<circle cx="${px(x + PIN / 2)}" cy="${px(y + PIN / 2)}" r="${PIN / 2}" class="pin ${look}"/>${text(step, x + PIN / 2, y + PIN / 2 + 4.5, { size: typeSize.ui, weight: 600, look: `count ${look}`, anchor: "middle" })}`
    : "";
  return behind + pin + (label ? text(label, x + (step ? PIN + 6 : 0), y + 15, { look: `said ${look}` }) : "");
}

// ---- Boxes and lines ----

function readLines(lines, known, steps) {
  return lines.map((line, i) => {
    if (!Array.isArray(line)) throw new Error(`A line is a list, ["from", "to", "words"]: ${JSON.stringify(line)}`);
    const [from, to, label = "", look = ""] = line;
    for (const id of [from, to]) if (!known(id)) throw new Error(`A line goes to a box that isn't there: ${id}`);
    if (look && !LOOKS.includes(look))
      throw new Error(
        `The line from ${from} to ${to} has a look this doesn't have: ${look}. It has ${LOOKS.join(", ")}`,
      );
    return { from, to, label, look, step: steps ? i + 1 : 0 };
  });
}

// Where every box and group goes, with `more` px added to each gap when the labels didn't fit, spread out to `fill` px across.
function place(cards, lines, more, fill, measure) {
  const cols = Math.max(...cards.map((c) => c.at[0])) + 1,
    rows = Math.max(...cards.map((c) => c.at[1])) + 1;
  const wide = range(cols).map((c) => Math.max(0, ...cards.filter((it) => it.at[0] === c).map((it) => it.w)));
  const tall = range(rows).map((r) => Math.max(0, ...cards.filter((it) => it.at[1] === r).map((it) => it.h)));
  const names = [...new Set(cards.map((c) => c.group).filter(Boolean))];
  const groups = names.map((name) => {
    const own = cards.filter((c) => c.group === name),
      span = (i) => [Math.min(...own.map((c) => c.at[i])), Math.max(...own.map((c) => c.at[i]))];
    return { name, x: span(0), y: span(1) };
  });
  const inside = (at, g) => at[0] >= g.x[0] && at[0] <= g.x[1] && at[1] >= g.y[0] && at[1] <= g.y[1];
  for (const g of groups) {
    const other = cards.find((c) => c.group !== g.name && inside(c.at, g));
    if (other) throw new Error(`"${other.name}" sits inside "${g.name}" but isn't in it. Move it to another cell`);
  }
  // A group is as wide as its name, with room beside it for a line coming in from above.
  for (const g of groups) wide[g.x[0]] = Math.max(wide[g.x[0]], Math.ceil(measure(g.name, SAYS, 500)) + 30);
  // The gap before each column and row, and after the last. A straight line's label has to fit in the one it crosses.
  const gapX = range(cols + 1).map((i) => (i && i < cols ? GAP.x + more : GAP.edge)),
    gapY = range(rows + 1).map((i) => (i && i < rows ? GAP.y + more / 2 : GAP.edge));
  const spot = (id) => cards.find((c) => c.id === id);
  for (const line of lines) {
    const [a, b] = [spot(line.from), spot(line.to)],
      [dx, dy] = [b.at[0] - a.at[0], b.at[1] - a.at[1]];
    if (dy === 0 && Math.abs(dx) === 1) {
      const i = Math.max(a.at[0], b.at[0]);
      gapX[i] = Math.max(gapX[i], line.size.w + 40 + more);
    }
    if (dx === 0 && Math.abs(dy) === 1) {
      const i = Math.max(a.at[1], b.at[1]);
      gapY[i] = Math.max(gapY[i], line.size.h + 36 + more / 2);
    }
  }
  for (const i of range(cols + 1))
    gapX[i] += GROUP.pad * (groups.some((g) => g.x[0] === i) + groups.some((g) => g.x[1] === i - 1));
  for (const i of range(rows + 1))
    gapY[i] += GROUP.top * groups.some((g) => g.y[0] === i) + GROUP.pad * groups.some((g) => g.y[1] === i - 1);
  const spare = Math.min(SPREAD, Math.max(0, fill - total(gapX) - total(wide)) / Math.max(1, cols - 1));
  for (let i = 1; i < cols; i += 1) gapX[i] += Math.floor(spare);
  const left = range(cols).map((c) => total(gapX.slice(0, c + 1)) + total(wide.slice(0, c))),
    top = range(rows).map((r) => total(gapY.slice(0, r + 1)) + total(tall.slice(0, r)));
  const boxes = cards.map((c) => ({ ...c, x: left[c.at[0]], w: wide[c.at[0]], y: top[c.at[1]], h: tall[c.at[1]] }));
  const frames = groups.map(({ name, x, y }) => {
    const [l, t] = [left[x[0]] - GROUP.pad, top[y[0]] - GROUP.top];
    return { name, x: l, y: t, w: left[x[1]] + wide[x[1]] + GROUP.pad - l, h: top[y[1]] + tall[y[1]] + GROUP.pad - t };
  });
  return { boxes, frames, left, top, wide, tall, w: total(gapX) + total(wide), h: total(gapY) + total(tall) };
}

// Every x, or every y, a line can turn at: a box's own ports, and lanes in the gaps between boxes.
function lanes(boxes, at, size, all) {
  const found = new Set();
  for (const b of boxes) {
    for (const o of ports(b[size])) found.add(px(b[at] + b[size] / 2 + o));
    for (const edge of [b[at] - KEEP, b[at] + b[size] + KEEP]) found.add(px(edge));
  }
  const spans = boxes.map((b) => [b[at] - KEEP, b[at] + b[size] + KEEP]).sort((a, b) => a[0] - b[0]);
  let end = -3 * PORT;
  for (const [from, to] of [...spans, [all + 3 * PORT, Infinity]]) {
    const mid = (end + from) / 2;
    for (let d = 0; mid + d <= from; d += PORT) for (const lane of [mid - d, mid + d]) found.add(px(lane));
    end = Math.max(end, to);
  }
  return [...found].sort((a, b) => a - b);
}
const ports = (size) => {
  const most = Math.floor(Math.max(0, size / 2 - 14) / (PORT / 2));
  return range(2 * most + 1).map((i) => ((i - most) * PORT) / 2);
};

// Which stretches between neighboring lanes are clear of every box, across and then down for each spot.
function openings(boxes, xs, ys) {
  const X = xs.length,
    open = new Uint8Array(X * ys.length * 2),
    zones = boxes.map((b) => [b.x - KEEP, b.x + b.w + KEEP, b.y - KEEP, b.y + b.h + KEEP]);
  const clear = (x, y, x2, y2) => !zones.some(([l, r, t, b]) => x2 > l && x < r && y2 > t && y < b);
  for (const [j, y] of ys.entries())
    for (const [i, x] of xs.entries()) {
      if (i + 1 < X) open[(j * X + i) * 2] = clear(x, y, xs[i + 1], y);
      if (j + 1 < ys.length) open[(j * X + i) * 2 + 1] = clear(x, y, x, ys[j + 1]);
    }
  return open;
}

// The cheapest way from one box to another: short, with few turns, off other lines, and out of the middle of a side.
function route(from, to, want, { frames, xs, ys, open, used, held }) {
  const X = xs.length,
    Y = ys.length,
    segments = used.flatMap((l) => l.parts),
    xAt = new Map(xs.map((x, i) => [x, i])),
    yAt = new Map(ys.map((y, i) => [y, i]));
  const taken = (box, side, at) =>
    used.some((l) => l.ends.some((e) => e.id === box.id && e.side === side && Math.abs(e.at - at) < PORT));
  // Each spot just off a side of a box a line can leave from or come in at. `way` is 0 across and 1 down.
  const doors = (box) =>
    ["left", "right", "top", "bottom"].flatMap((side) => {
      const flat = side === "left" || side === "right",
        mid = flat ? box.y + box.h / 2 : box.x + box.w / 2;
      return ports(flat ? box.h : box.w)
        .filter((o) => !taken(box, side, mid + o))
        .map((o) => {
          const out =
              side === "left" ? box.x : side === "right" ? box.x + box.w : side === "top" ? box.y : box.y + box.h,
            off = side === "left" || side === "top" ? -KEEP : KEEP;
          const [x, y] = flat
            ? [xAt.get(px(out + off)), yAt.get(px(mid + o))]
            : [xAt.get(px(mid + o)), yAt.get(px(out + off))];
          return {
            x,
            y,
            way: flat ? 0 : 1,
            sign: Math.sign(off),
            side,
            at: mid + o,
            edge: flat ? [out, mid + o] : [mid + o, out],
            cost: Math.abs(o - want) * 1.5,
          };
        });
    });
  const key = (x, y, dir) => (y * X + x) * 4 + dir,
    STEP = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];
  const cost = new Float64Array(X * Y * 4).fill(Infinity),
    back = new Int32Array(X * Y * 4).fill(-1),
    done = new Uint8Array(X * Y * 4),
    queue = [];
  const push = (k, c, via) => {
    if (c >= cost[k]) return;
    cost[k] = c;
    back[k] = via;
    let i = queue.length;
    queue.push([c, k]);
    while (i && queue[(i - 1) >> 1][0] > c) {
      queue[i] = queue[(i - 1) >> 1];
      i = (i - 1) >> 1;
    }
    queue[i] = [c, k];
  };
  const pop = () => {
    const first = queue[0],
      last = queue.pop();
    if (queue.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= queue.length) break;
        if (c + 1 < queue.length && queue[c + 1][0] < queue[c][0]) c += 1;
        if (queue[c][0] >= last[0]) break;
        queue[i] = queue[c];
        i = c;
      }
      queue[i] = last;
    }
    return first;
  };
  // What a stretch costs past its length: run along another line, across one, along a group's edge, or through its name.
  const extra = (x, y, x2, y2) => {
    const flat = y === y2,
      [a, b] = flat ? [Math.min(x, x2), Math.max(x, x2)] : [Math.min(y, y2), Math.max(y, y2)],
      c = flat ? y : x;
    let sum = 0;
    for (const s of segments) {
      if (s.flat === flat) {
        if (Math.abs(s.c - c) < PORT - 1 && s.a < b && a < s.b) sum += 400;
      } else if (s.c > a - 1 && s.c <= b - 1 && s.a < c && c < s.b) sum += 90;
    }
    const strip = { x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x), h: Math.abs(y2 - y) };
    for (const spot of held) if (hits(spot, strip, 3)) sum += 150;
    for (const f of frames) {
      const sides = flat ? [f.y, f.y + f.h] : [f.x, f.x + f.w],
        [s, e] = flat ? [f.x, f.x + f.w] : [f.y, f.y + f.h];
      if (sides.some((side) => Math.abs(side - c) < 8) && s < b && a < e) sum += 200;
      if (hits(f.title, strip, 3)) sum += 300;
    }
    return sum;
  };
  // Each stretch is asked about from several turns, so what it costs is worked out once.
  const dues = new Float64Array(X * Y * 2).fill(-1);
  const due = (x, y, down) => {
    const i = (y * X + x) * 2 + down;
    return dues[i] < 0 ? (dues[i] = extra(xs[x], ys[y], xs[x + 1 - down], ys[y + down])) : dues[i];
  };
  const starts = new Map(),
    goals = new Map();
  for (const d of doors(from)) {
    const k = key(d.x, d.y, d.way * 2 + (d.sign < 0 ? 1 : 0));
    starts.set(k, d);
    push(k, d.cost, -1);
  }
  for (const d of doors(to)) goals.set(key(d.x, d.y, d.way * 2 + (d.sign > 0 ? 1 : 0)), d);
  let best = null;
  while (queue.length) {
    const [c, k] = pop();
    if (best && c >= best.cost) break;
    if (done[k]) continue;
    done[k] = 1;
    const goal = goals.get(k);
    if (goal && (!best || c + goal.cost < best.cost)) best = { cost: c + goal.cost, k };
    const dir = k % 4,
      spot = (k - dir) / 4,
      x = spot % X,
      y = (spot - x) / X;
    for (let next = 0; next < 4; next += 1) {
      if (next === (dir ^ 1)) continue;
      const nx = x + STEP[next][0],
        ny = y + STEP[next][1];
      const down = next > 1 ? 1 : 0,
        lowX = Math.min(x, nx),
        lowY = Math.min(y, ny);
      if (nx < 0 || ny < 0 || nx >= X || ny >= Y || !open[(lowY * X + lowX) * 2 + down]) continue;
      const long = Math.abs(xs[nx] - xs[x]) + Math.abs(ys[ny] - ys[y]);
      if (!done[key(nx, ny, next)])
        push(key(nx, ny, next), c + long + (next === dir ? 0 : 55) + due(lowX, lowY, down), k);
    }
  }
  if (!best) return null;
  const spots = [];
  let k = best.k,
    first = k;
  for (; k >= 0; k = back[k]) {
    const spot = Math.floor(k / 4);
    spots.unshift([xs[spot % X], ys[Math.floor(spot / X)]]);
    first = k;
  }
  const [out, into] = [starts.get(first), goals.get(best.k)],
    all = [out.edge, ...spots, into.edge];
  const points = all.filter(
    (p, i) =>
      !i ||
      i === all.length - 1 ||
      !((all[i - 1][0] === p[0] && p[0] === all[i + 1][0]) || (all[i - 1][1] === p[1] && p[1] === all[i + 1][1])),
  );
  return {
    points,
    parts: partsOf(points),
    ends: [
      { id: from.id, side: out.side, at: out.at },
      { id: to.id, side: into.side, at: into.at },
    ],
  };
}
const partsOf = (points) =>
  points.slice(1).map(([x, y], i) => {
    const [a, b] = points[i],
      flat = b === y;
    return flat
      ? { flat, c: y, a: Math.min(a, x), b: Math.max(a, x) }
      : { flat, c: x, a: Math.min(b, y), b: Math.max(b, y) };
  });

// The clearest spot beside a line for its words: the middle of its longest stretch when that's free.
function labelSpot(line, others, walls, placed) {
  const { size } = line,
    tries = [],
    longest = Math.max(...line.parts.map((s) => s.b - s.a));
  for (const s of line.parts)
    for (const part of [0.5, 0.35, 0.65, 0.2, 0.8])
      for (const side of [-1, 1]) {
        const mid = s.a + (s.b - s.a) * part,
          far = Math.abs(part - 0.5) * 60 + (longest - (s.b - s.a)) * 0.4 + (side > 0) * 4 + !s.flat * 12;
        // Words can hang past the end of a short stretch, as a last choice.
        const past = Math.max(0, s.flat ? size.w + 14 - (s.b - s.a) : size.h + 8 - (s.b - s.a));
        if (s.b - s.a >= 16)
          tries.push({
            far: far + past * 2,
            x: s.flat ? mid - size.w / 2 : side > 0 ? s.c + 9 : s.c - 9 - size.w,
            y: s.flat ? (side < 0 ? s.c - size.h - 4 : s.c + 5) : mid - size.h / 2,
            ...size,
          });
      }
  const strip = (s) =>
      s.flat ? { x: s.a, y: s.c - 1, w: s.b - s.a, h: 2 } : { x: s.c - 1, y: s.a, w: 2, h: s.b - s.a },
    lines = [...others, line].flatMap((l) => l.parts.map(strip));
  const free = (it, over) =>
    it.x >= 0 &&
    !walls.some((w) => hits(it, w, 4)) &&
    !placed.some((p) => hits(it, p, 6)) &&
    !over.some((l) => hits(it, l, 2));
  const beside = tries.sort((a, b) => a.far - b.far).find((it) => free(it, lines));
  if (beside) return beside;
  // With none beside it, they go on the line itself, which stops for them, where enough of it still shows on both sides.
  const past = others.filter((l) => l !== line).flatMap((l) => l.parts.map(strip)),
    on = [];
  for (const s of line.parts)
    for (const part of [0.5, 0.35, 0.65]) {
      const mid = s.a + (s.b - s.a) * part,
        half = (s.flat ? size.w : size.h) / 2 + 14;
      if (mid - s.a >= half && s.b - mid >= half)
        on.push({
          on: true,
          far: Math.abs(part - 0.5),
          x: (s.flat ? mid : s.c) - size.w / 2,
          y: (s.flat ? s.c : mid) - size.h / 2,
          ...size,
        });
    }
  return on.sort((a, b) => a.far - b.far).find((it) => free(it, past)) ?? null;
}

function drawBoxes(spec, measure, { room, down, fill }) {
  const { boxes, lines = [], steps } = spec;
  const cards = Object.entries(boxes).map(([id, box]) => cardOf(id, box, measure));
  const unplaced = cards.find(
    ({ at }) => !(Array.isArray(at) && at.length === 2 && at.every((n) => Number.isInteger(n) && n >= 0)),
  );
  if (unplaced) throw new Error(`Box ${unplaced.id} needs at: [column, row], counted from 0`);
  if (down) for (const c of cards) c.at = [c.at[1], c.at[0]];
  for (const [i, c] of cards.entries()) {
    const same = cards.slice(0, i).find((o) => o.at.join() === c.at.join());
    if (same) throw new Error(`"${same.name}" and "${c.name}" are both at ${c.at.join(", ")}`);
  }
  const links = readLines(lines, (id) => Object.hasOwn(boxes, id), steps).map((line) => ({
    ...line,
    size: labelSize(line.label, line.step, measure),
  }));
  const self = links.find((l) => l.from === l.to);
  if (self) throw new Error(`A line goes from ${self.from} to itself. Put that in its says, or draw a sequence`);
  // Two lines between the same boxes run side by side, each as far from the middle.
  for (const line of links) {
    const same = links.filter((l) => [l.from, l.to].sort().join() === [line.from, line.to].sort().join());
    line.want = (same.indexOf(line) - (same.length - 1) / 2) * 2 * PORT;
  }
  let laid,
    warnings,
    best = null;
  // When a label has no clear spot, everything moves apart a little and is tried again.
  for (let more = 0; more <= 80; more += 40) {
    laid = place(cards, links, more, fill, measure);
    warnings = [];
    for (const f of laid.frames) f.title = { x: f.x + GROUP.pad, y: f.y + 11, w: measure(f.name, SAYS, 500), h: 18 };
    const xs = lanes(laid.boxes, "x", "w", laid.w),
      ys = lanes(laid.boxes, "y", "h", laid.h),
      ways = { frames: laid.frames, xs, ys, open: openings(laid.boxes, xs, ys) },
      at = (id) => laid.boxes.find((b) => b.id === id);
    const far = (l) => {
      const [a, b] = [at(l.from), at(l.to)];
      return Math.abs(a.at[0] - b.at[0]) + Math.abs(a.at[1] - b.at[1]);
    };
    const order = [...links].sort((a, b) => far(a) - far(b)),
      went = new Map(),
      held = new Map();
    const frames = laid.frames.flatMap((f) => [
        f.title,
        { x: f.x, y: f.y, w: f.w, h: 1 },
        { x: f.x, y: f.y + f.h, w: f.w, h: 1 },
        { x: f.x, y: f.y, w: 1, h: f.h },
        { x: f.x + f.w, y: f.y, w: 1, h: f.h },
      ]),
      walls = [...laid.boxes, ...frames];
    let drawn, lost, tight;
    // The first ones drawn also get out of the way of the last. Then words with no clear spot get one held for them, and the
    // other lines go round it.
    for (const turn of range(5)) {
      for (const line of order) {
        went.delete(line);
        const way = route(at(line.from), at(line.to), line.want, {
          ...ways,
          used: [...went.values()],
          held: [...held].filter(([l]) => l !== line).map(([, spot]) => spot),
        });
        if (way) went.set(line, { ...line, ...way });
      }
      if (!turn) continue;
      drawn = links.filter((l) => went.has(l)).map((l) => went.get(l));
      lost = links.filter((l) => !went.has(l));
      tight = [];
      const placed = [],
        wordy = links.filter((l) => went.has(l) && l.size.w).sort((a, b) => held.has(b) - held.has(a));
      for (const link of wordy) {
        const line = went.get(link),
          spot = labelSpot(line, drawn, walls, placed);
        if (spot) {
          line.spot = spot;
          placed.push(spot);
        } else tight.push(link);
      }
      if (!tight.length) break;
      for (const link of tight) {
        const spot = labelSpot(went.get(link), [], walls, placed);
        if (spot) held.set(link, spot);
      }
    }
    laid.drawn = drawn;
    const name = (l) => `"${l.label || `${l.from} to ${l.to}`}"`;
    if (lost.length)
      warnings.push(
        `No way through for the line${lost.length > 1 ? "s" : ""} ${lost.map(name).join(", ")}. Move a box to another cell.`,
      );
    if (tight.length)
      warnings.push(
        `No room for the words ${tight.map(name).join(", ")}, so ${tight.length > 1 ? "they aren't" : "it isn't"} drawn. Shorten them, or move a box to another cell.`,
      );
    if (!best || lost.length + tight.length < best.missing)
      best = { laid, warnings, missing: lost.length + tight.length };
    if (!best.missing) break;
  }
  ({ laid, warnings } = best);
  const crossed = laid.drawn.flatMap((l, i) =>
    laid.drawn
      .slice(i + 1)
      .filter((o) =>
        l.parts.some((s) => o.parts.some((t) => s.flat !== t.flat && s.c > t.a && s.c < t.b && t.c > s.a && t.c < s.b)),
      ),
  );
  if (crossed.length)
    warnings.push(
      `${crossed.length} line${crossed.length > 1 ? "s cross" : " crosses"} another. Try a box in another cell.`,
    );
  if (cards.length > 9)
    warnings.push(
      `It has ${cards.length} boxes, more than can be read at a glance. Leave out what the point doesn't rest on, or draw two.`,
    );
  const parts = [
    ...laid.frames.map(
      (f) =>
        `<rect x="${px(f.x)}" y="${px(f.y)}" width="${px(f.w)}" height="${px(f.h)}" rx="var(--box)" class="group"/>${text(f.name, f.title.x, f.title.y + 14, { size: SAYS, weight: 500 })}`,
    ),
    // The one line that matters goes on top.
    ...[...laid.drawn]
      .sort((a, b) => (a.look === "main") - (b.look === "main"))
      .map((l) => drawArrow(l.points, l.look)),
    ...laid.boxes.map(drawCard),
    ...laid.drawn.filter((l) => l.spot).map((l) => drawLabel(l, l.spot, laid.frames)),
  ];
  // A line can run outside the last box, so the drawing is as big as all of it.
  const xs = [
      0,
      laid.w,
      ...laid.drawn.flatMap((l) => [...l.points.map((p) => p[0]), ...(l.spot ? [l.spot.x, l.spot.x + l.spot.w] : [])]),
    ],
    ys = [
      0,
      laid.h,
      ...laid.drawn.flatMap((l) => [...l.points.map((p) => p[1]), ...(l.spot ? [l.spot.y, l.spot.y + l.spot.h] : [])]),
    ];
  const [l, t, r, b] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n, i) =>
    i < 2 ? Math.floor(n) - (n < 0 ? 4 : 0) : Math.ceil(n) + 2,
  );
  // A line round the outside needs room of its own, so the boxes spread that much less.
  if (fill && laid.w <= fill && r - l > room && fill === room)
    return drawBoxes(spec, measure, { room, down, fill: room - (r - l - laid.w) });
  return { x: l, y: t, w: r - l, h: b - t, parts, warnings, laid };
}

// ---- A sequence: who says what to whom, in order from the top ----

function drawSequence({ who, lines = [], steps }, measure, { fill }) {
  const cards = Object.entries(who).map(([id, box]) => cardOf(id, box, measure)),
    at = new Map(cards.map((c, i) => [c.id, i])),
    tall = Math.max(...cards.map((c) => c.h));
  const across = Math.max(...cards.map((c) => c.w));
  for (const c of cards) c.w = across;
  let count = 0;
  const rows = lines.map((row) => {
    if (!Array.isArray(row)) {
      if (row.over !== undefined && !at.has(row.over))
        throw new Error(`A note is over someone who isn't there: ${row.over}`);
      if (row.gap === undefined && !(row.over !== undefined && row.says))
        throw new Error(`A row is a line, { over: "who", says: "words" }, or { gap: "words" }: ${JSON.stringify(row)}`);
      return row;
    }
    const [line] = readLines([row], (id) => at.has(id), false),
      step = steps ? (count += 1) : 0;
    return { ...line, step, size: labelSize(line.label, step, measure) };
  });
  // How far apart two people stand: their cards, and the words between them. Words over a longer way are shared out.
  const gaps = range(cards.length - 1).map((i) => Math.max(150, (cards[i].w + cards[i + 1].w) / 2 + 24)),
    ends = cards.length - 1;
  // How far the drawing reaches past the first and the last of them.
  let before = across / 2,
    after = across / 2;
  const noted = (row) => ({ ...row, lines: wrap(row.says, 200, (words) => measure(words, SAYS, 400)) });
  for (const row of rows) {
    if (row.over !== undefined) {
      const i = at.get(row.over),
        wide = Math.max(...noted(row).lines.map((l) => measure(l, SAYS, 400))) / 2 + 28;
      if (i === 0) before = Math.max(before, wide - 16);
      if (i === ends) after = Math.max(after, wide - 16);
      for (const g of [i - 1, i]) if (g >= 0 && g < gaps.length) gaps[g] = Math.max(gaps[g], wide);
    } else if (row.from !== undefined) {
      const [a, b] = [at.get(row.from), at.get(row.to)].sort((x, y) => x - y),
        need = row.size.w + 32;
      if (a === b) {
        if (a < ends) gaps[a] = Math.max(gaps[a], need + 40);
        else after = Math.max(after, 12 + row.size.w, 34);
      } else {
        const short = need - total(gaps.slice(a, b));
        if (short > 0) for (const g of range(b - a)) gaps[a + g] += short / (b - a);
      }
    }
  }
  if (fill) {
    const spare = Math.min(
      SPREAD,
      Math.max(0, fill - total(gaps) - before - after - 2 * GAP.edge) / Math.max(1, gaps.length),
    );
    for (const g of range(gaps.length)) gaps[g] += spare;
  }
  const first = before + GAP.edge,
    x = cards.map((_, i) => first + total(gaps.slice(0, i))),
    parts = [],
    notes = [],
    w = x.at(-1) + after + GAP.edge;
  let y = tall + 22;
  for (const row of rows) {
    if (row.gap !== undefined) {
      const words = measure(row.gap, SAYS, 500),
        mid = (x[0] + x.at(-1)) / 2;
      y += 14;
      notes.push(
        `<line x1="0" x2="${px(w)}" y1="${y}" y2="${y}" class="rule"/><rect x="${px(mid - words / 2 - 10)}" y="${y - 11}" width="${px(words + 20)}" height="22" class="page"/>${text(row.gap, mid, y + 5, { size: SAYS, weight: 500, anchor: "middle" })}`,
      );
      y += 22;
    } else if (row.over !== undefined) {
      const { lines: said } = noted(row),
        c = x[at.get(row.over)],
        wide = Math.max(...said.map((l) => measure(l, SAYS, 400))) + 24,
        high = said.length * CARD.line + 14;
      notes.push(
        `<g data-part="${xml(row.says)}"><rect x="${px(c - wide / 2)}" y="${y}" width="${px(wide)}" height="${high}" rx="var(--inset)" class="note-box"/>${said.map((l, i) => text(l, c, y + 21 + i * CARD.line, { size: SAYS, look: "said", anchor: "middle" })).join("")}</g>`,
      );
      y += high + 14;
    } else {
      const [a, b] = [x[at.get(row.from)], x[at.get(row.to)]],
        own = a === b,
        left = own ? a + 12 : Math.min(a, b) + (Math.abs(b - a) - row.size.w) / 2;
      // A long message passes someone's line, which stops for its words.
      if (Math.abs(at.get(row.from) - at.get(row.to)) > 1 && row.size.w)
        parts.push(
          `<rect x="${px(left - 6)}" y="${y - 1}" width="${px(row.size.w + 12)}" height="${PIN + 1}" class="page"/>`,
        );
      parts.push(drawLabel(row, { x: left, y }));
      y += PIN + 5;
      parts.push(
        drawArrow(
          own
            ? [
                [a, y],
                [a + 34, y],
                [a + 34, y + 18],
                [a + 1, y + 18],
              ]
            : [
                [a, y],
                [b - Math.sign(b - a), y],
              ],
          row.look,
        ),
      );
      y += (own ? 18 : 0) + 17;
    }
  }
  const laid = cards.map((c, i) => ({ ...c, x: x[i] - c.w / 2, y: 0, h: tall })),
    stems = x.map((c) => `<line x1="${px(c)}" x2="${px(c)}" y1="${tall}" y2="${y}" class="stem"/>`);
  const warnings =
    cards.length > 6
      ? [`It has ${cards.length} people across, so the words get small. Leave out one that only passes things on.`]
      : [];
  return {
    x: 0,
    y: 0,
    w: Math.ceil(w),
    h: Math.ceil(y + 2),
    parts: [...stems, ...notes, ...laid.map(drawCard), ...parts],
    warnings,
  };
}

// ---- A timeline: what ran when, to scale ----

const clock = (at) => {
  if (typeof at === "number") return at;
  const [, h, m = "0", half] = /^(1[0-2]|[1-9])(?::([0-5]\d))?\s*([ap]m)$/i.exec(at) ?? [];
  if (!h) throw new Error(`A time is like 9:05pm, or a number: ${at}`);
  return ((Number(h) % 12) + (/p/i.test(half) ? 12 : 0)) * 60 + Number(m);
};
const clockSays = (at) => {
  const m = ((at % 1440) + 1440) % 1440,
    h = Math.floor(m / 60);
  return `${h % 12 || 12}${m % 60 ? `:${String(m % 60).padStart(2, "0")}` : ""}${h < 12 ? "am" : "pm"}`;
};

function drawTimeline({ lanes: given, unit = "" }, measure, { room }) {
  for (const [name, items] of Object.entries(given))
    if (!Array.isArray(items) || !items.length || !items.every(Array.isArray))
      throw new Error(`Lane ${name} needs a list of [start, end, "words"], with null for the end of a moment`);
  const spans = Object.values(given).flat(),
    plain = spans.every((it) => typeof it[0] === "number");
  // On a clock, times before the first one are after midnight. The first is the one that keeps every lane in the order given,
  // and of those the one that makes it all the shortest.
  const after = (early, t) => (t < early ? t + 1440 : t);
  const runs = (early, items) => {
    const at = items.map(([a, b]) => [after(early, clock(a)), after(early, clock(b ?? a))]);
    return at.every(([a, b], i) => a <= b && (!i || at[i - 1][0] <= a));
  };
  const long = (early) =>
    Math.max(...spans.flatMap(([a, b]) => [a, b ?? a]).map((t) => after(early, clock(t)))) - early;
  const firsts = plain ? [0] : spans.map((it) => clock(it[0])),
    good = plain ? firsts : firsts.filter((early) => Object.values(given).every((items) => runs(early, items)));
  if (!good.length) {
    const names = Object.keys(given),
      bad = names.find((name) => !firsts.some((early) => runs(early, given[name])));
    throw new Error(
      `The times in ${bad ?? names.join(" and ")} don't run forward. Give a lane's items in time order, each end after its start`,
    );
  }
  const early = good.reduce((a, b) => (long(b) < long(a) ? b : a));
  const read = (at) => (plain ? clock(at) : after(early, clock(at)));
  const rows = Object.entries(given).map(([name, items]) => ({
    name,
    items: items.map(([from, to, label, look = ""]) => {
      if (look && !LOOKS.includes(look))
        throw new Error(`"${label}" has a look this doesn't have: ${look}. It has ${LOOKS.join(", ")}`);
      const it = { from: read(from), to: to === null ? null : read(to), label: label ?? "", look };
      if (it.to !== null && it.to < it.from) throw new Error(`"${label}" in ${name} ends before it starts`);
      return it;
    }),
  }));
  const all = rows.flatMap((r) => r.items.flatMap((it) => [it.from, it.to ?? it.from])),
    [lo, hi] = [Math.min(...all), Math.max(...all)];
  const span = hi - lo || 1,
    sizes = plain
      ? [1, 2, 5].flatMap((n) => range(12).map((p) => n * 10 ** (p - 3))).sort((a, b) => a - b)
      : [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720];
  const says = (t) => (plain ? `${Number(t.toFixed(6))}${unit && ` ${unit}`}` : clockSays(t)),
    longest = rows.reduce((a, b) => (measure(b.name, NAME, 600) > measure(a.name, NAME, 600) ? b : a)).name,
    side = Math.ceil(measure(longest, NAME, 600)) + 24,
    wide = Math.max(room / 4, room - side - 30);
  // The hours along the top, as close as their words allow.
  const axis = (step) => {
    const from = Math.floor(lo / step + 1e-9) * step,
      to = Math.max(from + step, Math.ceil(hi / step - 1e-9) * step);
    return { from, to, ticks: range(Math.round((to - from) / step) + 1).map((i) => from + i * step) };
  };
  const fits = ({ ticks }) =>
    wide / (ticks.length - 1) >= Math.max(...ticks.map((t) => measure(says(t), SAYS, 400))) + 14;
  const { from, to, ticks } =
      sizes
        .filter((s) => span / s <= 8)
        .map(axis)
        .find(fits) ?? axis(sizes.at(-1)),
    xAt = (t) => side + ((t - from) / (to - from)) * wide;
  const BAR = 28,
    parts = [],
    marks = [],
    tight = [];
  let y = 34;
  for (const row of rows) {
    // Each goes on the first line where nothing is in its way, with its words inside its bar, or after it when they don't fit.
    const ends = [];
    const top = y;
    for (const it of [...row.items].sort((a, b) => a.from - b.from)) {
      const a = xAt(it.from),
        b = it.to === null ? a : Math.max(a + 4, xAt(it.to)),
        words = measure(it.label, LABEL, 500),
        inside = it.to !== null && b - a >= words + 20;
      const before = !inside && b + 8 + words > room,
        left = before ? a - 8 - words - (it.to === null ? 6 : 0) : a,
        right = inside || before ? b : b + 8 + words + (it.to === null ? 6 : 0);
      if (left < side) tight.push(it.label);
      // One bar can start where the last ended, but words need air.
      let line = ends.findIndex((e) => e <= left + 0.5);
      if (line < 0) line = ends.length;
      ends[line] = right + (inside ? 0 : 14);
      const at = top + 8 + line * (BAR + 8),
        mid = at + BAR / 2;
      marks.push(
        `<g data-part="${xml(it.label)}">${inside ? "" : `<rect x="${px((before ? left : b + 8 + (it.to === null ? 6 : 0)) - 4)}" y="${mid - 10}" width="${px(words + 8)}" height="20" class="page"/>`}${it.to === null ? `<circle cx="${px(a)}" cy="${mid}" r="7" class="dot ${it.look}"/>` : `<rect x="${px(a)}" y="${at}" width="${px(Math.max(4, b - a - 2))}" height="${BAR}" rx="var(--inset)" class="bar ${it.look}"/>`}${text(it.label, inside ? a + 10 : before ? left : b + 8 + (it.to === null ? 6 : 0), mid + 5, { weight: 500, look: inside ? `on ${it.look}` : "said" })}</g>`,
      );
    }
    parts.push(text(row.name, 0, top + 8 + BAR / 2 + 5.5, { size: NAME, weight: 600, look: "ink" }));
    y = top + 16 + ends.length * (BAR + 8) - 8;
    parts.push(`<line x1="0" x2="${room}" y1="${y}" y2="${y}" class="rule"/>`);
  }
  const hours = ticks.map(
    (t) =>
      `<line x1="${px(xAt(t))}" x2="${px(xAt(t))}" y1="28" y2="${y}" class="tick"/>${text(says(t), xAt(t), 17, { size: SAYS, anchor: "middle" })}`,
  );
  const last = measure(says(to), SAYS, 400) / 2,
    warnings = [];
  if (side > room / 2) warnings.push(`"${longest}" takes more than half the width. Give that lane a shorter name.`);
  if (tight.length)
    warnings.push(`No room for the words ${tight.map((t) => `"${t}"`).join(", ")} beside the names. Shorten them.`);
  return {
    x: 0,
    y: 0,
    w: Math.ceil(Math.max(room, xAt(to) + last)),
    h: Math.ceil(y + 2),
    parts: [...hours, ...parts, ...marks],
    warnings,
  };
}

// Draws one as an SVG. `measure(words, px, weight)` says how wide words are, `room` how wide the page is, and `down` turns boxes
// that go across into ones that go down, for a phone. With `fill` it spreads out to about that width.
export function drawDiagram(spec, measure, { room = 1040, down = false, fill = 0 } = {}) {
  const draw = spec.boxes ? drawBoxes : spec.who ? drawSequence : spec.lanes ? drawTimeline : null;
  if (!draw || !Object.keys(spec.boxes ?? spec.who ?? spec.lanes).length)
    throw new Error("A drawing needs boxes, who, or lanes, with something in it");
  const { x, y, w, h, parts, warnings, laid } = draw(spec, measure, { room, down, fill });
  return {
    svg: `<svg class="diagram" xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}">${parts.join("\n")}</svg>`,
    w,
    h,
    warnings,
    laid,
  };
}
