#!/usr/bin/env node
// Every icon our panels draw, in one list: our name for it, which the code uses and which never changes, beside the drawing it is in the
// icon set. `node herdr-app/icons.mjs` fetches those from the set's own release and writes them into the mods' folders, so another set is
// swapped in by changing SET and the names at the right. icons.test.mjs fails while a file and this list differ.
//
// The set is Phosphor (MIT, herdr-app/LICENSE-Phosphor), in its bold weight for every icon, the page's you're on too.
//
// Not here, and not the set's: the agents' and tools' logos, the characters and what they hold, the confetti, and
// the marks that are a state and no icon, like the ring that turns.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 2.1.1, by its commit, since the project tags no release past 2.0.8.
const AT = "https://raw.githubusercontent.com/phosphor-icons/core/2b75f3ad12b420c9504ef05df8d2564a28f8500e/assets";
const SET = {
  file: (name, weight) => `${AT}/${weight}/${name}-${weight}.svg`,
  grid: 256,
  line: 24,
  // How much of the grid is shown. A little is cut off all around, so an icon is as large beside the words as they need.
  shows: 240,
  // A bare mark fills its grid more than a shape does, so with as much cut off it would be the loudest thing in a row.
  bare: 280,
  bares: /^(caret-[a-z-]+|arrow-(down|up|left|right|up-right)|x|plus)$/,
  // These reach past what's shown.
  whole: /^(folder.*|brackets-curly|code-simple|git-commit|graphics-card|hammer)$/,
};

// What the set doesn't have, drawn in its line: its grid, its round ends and its joins.
// A fold arrow in the middle of its frame, since the set's stands off it and sits low beside a heading.
const CARET = [
  [93, 58],
  [163, 128],
  [93, 198],
];
const line = (...points) => `M${points.map((at) => at.map((n) => +n.toFixed(2)).join(" ")).join("L")}`;
// A closed section's arrow on its way to an open one, `part` of a quarter turn.
const turned = (part) => {
  const [sin, cos] = [Math.sin((part * Math.PI) / 2), Math.cos((part * Math.PI) / 2)];
  return line(
    ...CARET.map(([x, y]) => [128 + (x - 128) * cos - (y - 128) * sin, 128 + (x - 128) * sin + (y - 128) * cos]),
  );
};
// Two arrows that point apart, on their way to pointing at each other.
const flipped = (part) => {
  const [out, by] = [48 * part, 48 - 48 * part];
  return (
    line([80, 80 - out], [128, 80 - by], [176, 80 - out]) + line([80, 176 + out], [128, 176 + by], [176, 176 + out])
  );
};
// A folder on its way open: its front tips toward you, and its back comes into sight over it.
const tipped = (part) => {
  const to = (from, end) => +(from + (end - from) * part).toFixed(2),
    [top, left, right, foot] = [to(80, 116), to(32, 62.18), to(224, 240), to(224, 211.09)],
    tab = to(44, 56);
  return (
    `M32 208V${tab + 8}a8 8 0 0 1 8-8H92.4a8 8 0 0 1 5.6 2.2L128 80H${to(216, 200)}a8 8 0 0 1 8 8V${top}` +
    `M32 208L${left} ${top + 5.47}Q${left + 2} ${top} ${left + 8} ${top}H${right - 8}Q${right} ${top} ${to(224, 237.6)} ${top + 8}L${foot} 208Z`
  );
};
// A comment on a picture: the corners of the area you'd mark there, with a bubble in the one that's missing.
const NOTE = "M124 124H212a12 12 0 0 1 12 12V188a12 12 0 0 1-12 12H160L124 228Z",
  MARKS = `M36 84V44a8 8 0 0 1 8-8H84M172 36H212a8 8 0 0 1 8 8V84M36 172V212a8 8 0 0 0 8 8H84${NOTE}`;
const steps = (name, many, draw) =>
  Object.fromEntries(
    Array.from({ length: many }, (_, i) => [`${name}-${i + 1}`, { draws: draw((i + 1) / (many + 1)), like: name }]),
  );
// A box and the part of it that's meant. The set's own is so narrow that at 14px it looks like a second edge.
const PANEL = "M48 56H208a8 8 0 0 1 8 8V192a8 8 0 0 1-8 8H48a8 8 0 0 1-8-8V64a8 8 0 0 1 8-8Z",
  dot = (x, y) => `M${x} ${y}h.1`;
// Its mouth fills in at 14px, so this one has its eyes alone.
const FACE = "M56 80H200a16 16 0 0 1 16 16V200a16 16 0 0 1-16 16H56a16 16 0 0 1-16-16V96a16 16 0 0 1 16-16Z";

const CHECK = line([40, 136], [96, 192], [224, 64]);

export const ICONS = {
  activity: "pulse",
  // Not `browser`, which is panel-top over again, and the two stand in one menu.
  "app-window": "app-window",
  "arrow-down": "arrow-down",
  "arrow-down-to-line": "arrow-line-down",
  "arrow-down-wide-narrow": "sort-ascending",
  "arrow-left": "arrow-left",
  "arrow-left-right": "arrows-left-right",
  "arrow-right": "arrow-right",
  "arrow-up": "arrow-up",
  "arrow-up-down": "arrows-down-up",
  "arrow-up-right": "arrow-up-right",
  "arrow-up-to-line": "arrow-line-up",
  "book-open": "book-open",
  bot: { draws: `${FACE}M128 80V40M96 132V152M160 132V152` },
  box: "cube",
  braces: "brackets-curly",
  broom: "broom",
  // The set's own and the bold one, up into the middle of their frame. A check has its weight at its foot, so the 0.4px they
  // stand low reads as sunk beside a word.
  calendar: "calendar-blank",
  "today-morning": "sun-horizon",
  "today-day": "sun",
  "today-night": "moon",
  check: { draws: CHECK, room: SET.bare },
  // On a small disc, where the set's own line is too thin to read.
  "check-bold": { draws: CHECK, line: 36 },
  "chevron-down": { draws: turned(1) },
  "chevron-left": { draws: turned(2) },
  "chevron-right": { draws: turned(0) },
  "chevron-up": { draws: turned(-1) },
  ...steps("chevron-turn", 11, turned),
  "chevrons-down": "caret-double-down",
  "chevrons-down-up": { draws: flipped(1) },
  ...steps("chevrons-flip", 5, flipped),
  "chevrons-up": "caret-double-up",
  "chevrons-up-down": "caret-up-down",
  // The sidebar's rings show the next one and `memory` at 12px, where Phosphor's blur, so these two are drawn on that grid, a pixel to a line.
  chip: {
    draws:
      "M58 58H198V198H58ZM118 118H138V138H118ZM118 128H138" +
      "M98 18V38M158 18V38M98 218V238M158 218V238M18 98H38M18 158H38M218 98H238M218 158H238",
    line: 20,
  },
  circle: "circle",
  "circle-arrow-up": "arrow-circle-up",
  "circle-check": "check-circle",
  // What waits. The set's has dashes, which run together at 12px and pass for the ring that turns.
  "circle-dots": {
    draws: [30, 90, 150, 210, 270, 330]
      .map((angle) => (angle * Math.PI) / 180)
      .map((angle) => dot(+(128 + 94 * Math.sin(angle)).toFixed(2), +(128 - 94 * Math.cos(angle)).toFixed(2)))
      .join(""),
    line: 52,
  },
  "circle-dot": "radio-button",
  // Phosphor's has stripes in its half, which run together at 12px.
  "circle-pause": "pause-circle",
  "circle-slash": "prohibit",
  "circle-x": "x-circle",
  clipboard: "clipboard",
  clock: "clock",
  cloud: "cloud",
  code: "code-simple",
  command: "command",
  copy: "copy",
  database: "database",
  diff: "plus-minus",
  disk: "hard-drive",
  download: "download-simple",
  ellipsis: { draws: dot(60, 128) + dot(128, 128) + dot(196, 128), line: 34 },
  eraser: "eraser",
  expand: "arrows-out-simple",
  file: "file",
  "file-text": "file-text",
  eye: "eye",
  "eye-off": "eye-slash",
  flask: "flask",
  folder: "folder",
  "folder-open": "folder-open",
  ...steps("folder-tip", 4, tipped),
  gift: "gift",
  "git-branch": "git-branch",
  "git-commit": "git-commit",
  "git-pull-request": "git-pull-request",
  // The same with its line broken, for one that isn't ready.
  "git-pull-request-draft": {
    draws:
      "M96 192a24 24 0 1 1-48 0a24 24 0 1 1 48 0M96 64a24 24 0 1 1-48 0a24 24 0 1 1 48 0M72 88V168" +
      "M224 192a24 24 0 1 1-48 0a24 24 0 1 1 48 0M200 116v2M200 60v2",
  },
  globe: "globe-simple",
  gpu: "graphics-card",
  hammer: "hammer",
  history: "clock-counter-clockwise",
  heart: "heart",
  "heart-fill": { icon: "heart", weight: "fill" },
  house: "house",
  "chart-bar": "chart-bar",
  image: "image",
  info: "info",
  keyboard: { draws: `${PANEL}${dot(80, 104)}${dot(112, 104)}${dot(144, 104)}${dot(176, 104)}M92 152H164` },
  layers: "stack",
  list: "list-bullets",
  lock: {
    draws:
      "M56 112H200a8 8 0 0 1 8 8V208a8 8 0 0 1-8 8H56a8 8 0 0 1-8-8V120a8 8 0 0 1 8-8ZM84 112V72a44 44 0 0 1 88 0V112",
  },
  "log-out": "sign-out",
  "maximize-2": "arrows-out-simple",
  memory: {
    draws: "M18 58H238V178H18ZM58 98V138M98 98V138M158 98V138M198 98V138M58 198V210M98 198V210M158 198V210M198 198V210",
    line: 20,
  },
  "message-area": { draws: MARKS },
  "message-area-fill": { draws: MARKS, fills: NOTE },
  "message-square": "chat",
  "message-square-fill": { icon: "chat", weight: "fill" },
  "minimize-2": "arrows-in-simple",
  // On whole pixels, so it is a line and not a gray smear.
  minus: { draws: line([58, 137], [198, 137]), room: SET.bare },
  "minus-bold": { draws: line([40, 128], [216, 128]), line: 40 },
  monitor: {
    draws:
      "M44 44H212a12 12 0 0 1 12 12V164a12 12 0 0 1-12 12H44a12 12 0 0 1-12-12V56a12 12 0 0 1 12-12ZM128 176V212M88 216H168",
  },
  highlighter: "highlighter",
  mountains: "mountains",
  "move-horizontal": "arrows-horizontal",
  palette: "palette",
  "panel-bottom": { draws: `${PANEL}M40 148H216` },
  "panel-left": { draws: `${PANEL}M104 56V200` },
  "panel-right": { draws: `${PANEL}M152 56V200` },
  "panel-top": { draws: `${PANEL}M40 108H216` },
  parentheses: "brackets-round",
  pause: "pause",
  "paper-plane": "paper-plane-tilt",
  pencil: "pencil-simple",
  pin: "push-pin",
  "pin-fill": { icon: "push-pin", weight: "fill" },
  "pin-off": "push-pin-slash",
  plus: "plus",
  // How much a ticket matters: bars as on a phone's signal, faint where one isn't lit, and for the most a block with a mark in it. The
  // set's own bars say nothing of how many there could be.
  "priority-high": { draws: "M56 200V160M128 200V108M200 200V56", line: 40 },
  "priority-low": { draws: "M56 200V160", faint: "M128 200V108M200 200V56", line: 40 },
  "priority-medium": { draws: "M56 200V160M128 200V108", faint: "M200 200V56", line: 40 },
  "priority-other": "flag",
  "priority-urgent": {
    draws: "M56 40H200a16 16 0 0 1 16 16V200a16 16 0 0 1-16 16H56a16 16 0 0 1-16-16V56a16 16 0 0 1 16-16Z",
    fills: "M40 40V216H216V40ZM114 76H142V144H114ZM114 164H142V188H114Z",
    line: 16,
  },
  pointer: { icon: "cursor", weight: "fill" },
  play: "play",
  power: "power",
  "refresh-cw": "arrows-clockwise",
  rocket: "rocket-launch",
  question: "question",
  "rotate-ccw": "arrow-counter-clockwise",
  search: "magnifying-glass",
  server: "hard-drives",
  settings: "gear-six",
  sidebar: { draws: `${PANEL}M104 56V200` },
  square: "square",
  "square-arrow-down": "arrow-square-down",
  "square-arrow-left": "arrow-square-left",
  "square-arrow-right": "arrow-square-right",
  "square-arrow-up": "arrow-square-up",
  "square-pen": "note-pencil",
  terminal: "terminal",
  "square-terminal": "terminal-window",
  star: "star",
  "text-cursor": "cursor-text",
  "text-select": "selection",
  tray: "tray",
  "thumbs-down": "thumbs-down",
  "triangle-alert": "warning",
  undo: "arrow-u-up-left",
  user: "user",
  "user-round-check": {
    draws: "M156 88a48 48 0 1 1-96 0a48 48 0 1 1 96 0M28 212a84 84 0 0 1 128-44M168 200L188 220L228 172",
  },
  "window-restore": "copy",
  // Phosphor has none for wrapped lines, and its arrow that turns back is Undo's mirrored.
  wrench: "wrench",
  "wrap-text": { draws: "M40 64H216M40 128H184a32 32 0 0 1 0 64H136M160 168L136 192L160 216M40 192H88" },
  x: "x",
  "x-bold": { draws: line([56, 56], [200, 200]) + line([200, 56], [56, 200]), line: 36 },
  "zoom-in": "magnifying-glass-plus",
  "zoom-out": "magnifying-glass-minus",
};
// The set draws these off the middle, up to a pixel in a row of icons one under another, so what's shown moves as far.
const ACROSS = { "git-branch": 12, "git-pull-request": 8, "git-pull-request-draft": 8, "paper-plane": -8 };
const open = (shows, across = 0) => {
  const from = (SET.grid - shows) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${from + across} ${from} ${shows} ${shows}" fill="currentColor">`;
};
const roomOf = (name) => (SET.whole.test(name) ? SET.grid : SET.bares.test(name) ? SET.bare : SET.shows);
export const inside = (svg) => svg.replace(/^[\s\S]*?<svg[^>]*>|<\/svg>\s*$/g, "");

// The drawing of one icon. `get` reads a file of the set's.
export async function drawn(name, get) {
  const one = ICONS[name],
    {
      icon = one,
      weight = "bold",
      draws,
      fills = null,
      faint = null,
      like = "",
      line = SET.line,
      room,
    } = typeof one === "string" ? {} : one;
  const across = ACROSS[name];
  if (draws) {
    const shows = room ?? (like === "folder-tip" ? SET.grid : /^chevron|-bold$/.test(name) ? SET.bare : SET.shows);
    const drawn = (d, more = "") =>
      `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${line}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
    return `${open(shows, across)}${fills ? `<path d="${fills}"/>` : ""}${faint ? drawn(faint, ' opacity="0.35"') : ""}${drawn(draws)}</svg>\n`;
  }
  return `${open(roomOf(icon), across)}${inside(await get(SET.file(icon, weight)))}</svg>\n`;
}

// Where a drawing's ink starts and ends across, and how much of its box is empty at each side, in parts of that box. An icon's box is square and what's
// drawn in it isn't, so two that start on one line have to be moved by this (shared/ink.js). A line has half its width more at either side, and a faint
// edge isn't counted.
const PARTS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
export function inkOf(svg) {
  const [from, , wide] = svg
      .match(/viewBox="([^"]+)"/)[1]
      .split(/\s+/)
      .map(Number),
    all = [];
  for (const [path] of svg.matchAll(/<path [^>]*>/g)) {
    if (/ opacity="/.test(path)) continue;
    const half = Number(path.match(/stroke-width="([\d.]+)"/)?.[1] ?? 0) / 2,
      xs = [];
    let [x, y, startX, startY] = [0, 0, 0, 0];
    for (const [, letter, rest] of path.match(/ d="([^"]+)"/)[1].matchAll(/([a-z])([^a-z]*)/gi)) {
      const kind = letter.toLowerCase(),
        by = letter === kind ? 1 : 0,
        // An arc's two flags may stand against what follows them, as in "0,0,1,8,8" and "0 01.5".
        numbers = [...rest.matchAll(/-?(?:\d+\.?\d*|\.\d+)/g)].map(([n]) => Number(n));
      if (kind === "z") [x, y] = [startX, startY];
      for (let i = 0; i < numbers.length; i += PARTS[kind]) {
        const its = numbers.slice(i, i + PARTS[kind]),
          [wasX, wasY] = [x, y];
        if (kind === "h") x = its[0] + by * x;
        else if (kind === "v") y = its[0] + by * y;
        else [x, y] = [its.at(-2) + by * x, its.at(-1) + by * y];
        if (kind === "m" && i === 0) [startX, startY] = [x, y];
        if (kind === "a") xs.push(...arcAcross(wasX, wasY, its, x, y));
        else if (kind === "c" || kind === "s" || kind === "q") {
          // On the curve and not at its handles, which stand off it.
          const handles = its
            .slice(0, -2)
            .filter((_, n) => n % 2 === 0)
            .map((n) => n + by * wasX);
          if (kind === "s") handles.unshift(wasX);
          for (let t = 0; t <= 1; t += 1 / 16) xs.push(along([wasX, ...handles, x], t));
        } else if (kind !== "m") xs.push(wasX, x);
      }
    }
    all.push(...xs.flatMap((at) => [at - half, at + half]));
  }
  const part = (px) => Math.round((px / wide) * 1000) / 1000;
  return [part(Math.min(...all) - from), part(from + wide - Math.max(...all))];
}
const along = (points, t) =>
  points.length === 1
    ? points[0]
    : along(
        points.slice(1).map((at, i) => points[i] + (at - points[i]) * t),
        t,
      );
// The leftmost and rightmost an arc reaches, by the circle it's part of. All of the set's are circles.
function arcAcross(x1, y1, [r, , , large, sweep], x2, y2) {
  const [dx, dy] = [x2 - x1, y2 - y1],
    apart = Math.hypot(dx, dy);
  if (!apart) return [x1];
  const radius = Math.max(r, apart / 2),
    off = Math.sqrt(Math.max(0, radius ** 2 - (apart / 2) ** 2)) * (large === sweep ? -1 : 1),
    [cx, cy] = [(x1 + x2) / 2 - (dy / apart) * off, (y1 + y2) / 2 + (dx / apart) * off],
    begins = Math.atan2(y1 - cy, x1 - cx),
    turn =
      ((((Math.atan2(y2 - cy, x2 - cx) - begins) * (sweep ? 1 : -1)) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  return Array.from({ length: 33 }, (_, i) => cx + radius * Math.cos(begins + ((sweep ? 1 : -1) * turn * i) / 32));
}

const MODS = fileURLToPath(new URL("mods/", import.meta.url));
const nameOf = (file) => path.basename(file, ".svg");
export const isListed = (name) => name in ICONS;
// Every icon file there is, as mod/file.svg. One name can be in more than one mod's folder, and is one drawing.
export const files = () =>
  readdirSync(MODS)
    .filter((mod) => existsSync(path.join(MODS, mod, "mod.json")))
    .flatMap((mod) =>
      readdirSync(path.join(MODS, mod))
        .filter((file) => file.endsWith(".svg"))
        .map((file) => `${mod}/${file}`),
    );

// Every drawing that stands beside words, with where its ink is, as shared/ink.js has it. Not the steps between two of them, which only show as one turns.
const BESIDE_WORDS = /^(animal-\w+-(14|stands|looks)|(claude|opencode)-14)$/,
  BETWEEN = /^(chevron-turn|chevrons-flip|folder-tip)-/;
export const inkTable = () =>
  Object.fromEntries(
    files()
      .map((file) => [nameOf(file), file])
      .filter(([name]) => BESIDE_WORDS.test(name) || (isListed(name) && !BETWEEN.test(name)))
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([name, file]) => {
        const svg = readFileSync(path.join(MODS, file), "utf8"),
          across = Number(svg.match(/viewBox="\S+ \S+ (\S+)/)[1]),
          // An animal is drawn on 14 pixels with one more around them for its edge (animals.js), and a list that moves has its large drawing at
          // half its size, from 2 before its place (`HALF` in plays.js).
          [wide, before] = /-(stands|looks)$/.test(name)
            ? [across / 2, 2]
            : name.startsWith("animal-")
              ? [16, 1]
              : [14, 0],
          [left, right] = inkOf(svg).map((part) => part * wide);
        return [name, [left - before, right - (wide - 14 - before)].map((part) => Math.round(part * 10) / 10 || 0)];
      }),
  );
const INK = fileURLToPath(new URL("shared/ink.js", import.meta.url));
function writeInk() {
  const rows = Object.entries(inkTable()).map(
    ([name, sides]) => `  ${/^\w+$/.test(name) ? name : `"${name}"`}: [${sides.join(", ")}],\n`,
  );
  writeFileSync(INK, readFileSync(INK, "utf8").replace(/(const DRAWN = \{\n)[\s\S]*?(\};)/, `$1${rows.join("")}$2`));
}

// Our own scripts that draw an icon hold its shapes inside, since they send a page that can load nothing. Its name stands beside it, as in
// `'<path …/>' /* icon check */` or `<!-- icon check --><path …/></svg>`, and all of them are shown on the set's whole grid.
export const SCRIPTS = ["plugins/tc/skills/uat/diagram.js", "bin/phone-picks.html"].map((file) =>
  fileURLToPath(new URL(`../${file}`, import.meta.url)),
);
export const INLINE = /'([^']*)'(?= \/\* icon ([\w-]+) )|(?<=<!-- icon ([\w-]+) -->)([\s\S]*?)(?=<\/svg>)/g;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const got = new Map();
  const get = (url) => {
    if (!got.has(url))
      got.set(
        url,
        fetch(url).then((answer) => {
          if (!answer.ok) throw new Error(`${answer.status} for ${url}`);
          return answer.text();
        }),
      );
    return got.get(url);
  };
  // A new icon is made by naming its file: `node herdr-app/icons.mjs tc-docs/gift.svg`.
  // `node herdr-app/icons.mjs ink` only works out where each one's ink is.
  if (process.argv[2] === "ink") {
    writeInk();
    process.exit();
  }
  const all = [...new Set([...files(), ...process.argv.slice(2)])].filter((file) => isListed(nameOf(file)));
  await Promise.all(all.map(async (file) => writeFileSync(path.join(MODS, file), await drawn(nameOf(file), get))));
  for (const file of SCRIPTS) {
    const text = readFileSync(file, "utf8"),
      names = [...new Set([...text.matchAll(INLINE)].map(([, , quoted, marked]) => quoted ?? marked))];
    const shapes = new Map(await Promise.all(names.map(async (name) => [name, inside(await drawn(name, get))])));
    writeFileSync(
      file,
      text.replace(INLINE, (_, _was, quoted, marked) => (quoted ? `'${shapes.get(quoted)}'` : shapes.get(marked))),
    );
  }
  writeInk();
  console.log(`${all.length} icon files drawn, and the icons in ${SCRIPTS.length} scripts`);
}
