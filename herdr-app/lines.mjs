#!/usr/bin/env node
// Whether every first and last thing in the window's top stands on its sheet's line, measured by what's drawn: the sidebar's icons on one line
// and its words on another, and in the page the tabs, the bars under them and a terminal's words, on one line at each side (shared/ink.js has the two numbers).
//
//   node herdr-app/lines.mjs [folder]     and with a folder its photos stay there
//
// It opens a private window (win.mjs) with made-up data and looks at it dark and light, in both of Tommy's sizes, with the sidebar open and
// folded, and with one tab, several, a page and a split. Each thing off its line is said with where it is and where it should be, and then it fails. It
// takes about a minute and a half, so it's run after a change to the top, and on GitHub by .github/workflows/empty-room.yml when it's started by hand.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inkOf } from "./icons.mjs";
import { decodePng } from "./settle.mjs";
import { DEFAULT_SIDEBAR_WIDTH as OPEN, FRAME, LINE, PANE_STRIP, TOP_ROW, WORDS, railFor } from "./shared/folded.js";
import { loadMod, style } from "./test/fake-host.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const RAIL = railFor(false);
const SIZES = [
  [1920, 1080],
  [1920, 2160],
];

// What differs that much from the color beside it is drawn on it. Less is the soft edge of a curve, or a button's own fill.
const DRAWN = 60,
  FILLED = 10;

const colorAt = ({ width, data }, x, y) => data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3);
const apart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));

// What's drawn between two places across, as rows of it: { y: [first, last], x: [first, last] }. `ground` is where across nothing is ever drawn.
export function rowsIn(photo, [left, right], [top, bottom], { ground = left, least = DRAWN } = {}) {
  const rows = [];
  let row = null;
  for (let y = top; y < bottom; y++) {
    const plain = colorAt(photo, ground, y);
    let first = -1,
      last = -1;
    for (let x = left; x < right; x++)
      if (apart(colorAt(photo, x, y), plain) > least) {
        if (first < 0) first = x;
        last = x;
      }
    if (first < 0) row = null;
    else if (!row) rows.push((row = { y: [y, y], x: [first, last] }));
    else {
      row.y[1] = y;
      row.x = [Math.min(row.x[0], first), Math.max(row.x[1], last)];
    }
  }
  return rows;
}

// A drawing's or a letter's first px is often half lit, and some letters begin a little in, so what's on a line may start up to that far past it.
const SLIGHT = 1,
  LETTER = 3,
  RIM = 1; // Around an animal on light.
const on = (at, line, slack, past = 0) => at >= line - past && at <= line + slack;
const ends = (at, line) => Math.abs(at - line) <= SLIGHT;

// Where a row's animal starts and ends from the line, each in each of its poses, by the row's own rule and its drawing. Which one a run gets is by chance,
// and a wide one's tail is past the line, so the photos can't say by themselves whether it stands right: until 2027-01-02 a run failed or passed by who came.
export async function animalEdges() {
  const [{ rowFirst }, { poseOf }, { liveAs }, { ANIMALS }, { div }] = await Promise.all([
      ...["plays", "figure", "animal-loop", "animals"].map((name) => loadMod(`../shared/${name}.js`)),
      import("gpui-kit"),
    ]),
    { POSES } = await loadMod("../shared/animals.js"),
    now = Date.now(),
    edges = [];
  for (const animal of Object.keys(ANIMALS))
    for (const [state, sleeps] of [
      ["idle", true],
      ["idle", false],
      ["working", false],
      ["waiting", false],
      ["blocked", false],
      ["wrong", false],
      ["shipped", false],
    ]) {
      const agent = { state, sleeps, since: now },
        pose = poseOf(agent),
        by = style(rowFirst({ animal }, agent)(div()), "left"),
        as = liveAs(animal, pose) ?? pose,
        svg = readFileSync(join(here, `mods/tc-docs/animal-${animal}-${POSES[as] ?? as}.svg`), "utf8"),
        wide = Number(svg.match(/viewBox="\S+ \S+ (\S+)/)[1]) / 2,
        [left, right] = inkOf(svg).map((part) => part * wide);
      edges.push({ animal, as, first: left - GRID + by, last: wide - right - GRID + by - 1 });
    }
  return edges;
}
const GRID = 3; // How far its drawing starts before its place, as in icons.mjs.
// What moves of one at work (animal-loop.js) can reach further right than its drawing, or leave out its last pixel.
const MOVES = 3;
const isAnimal = (edges, [first, last], rim) =>
  edges.some(
    (one) => first <= one.first && first >= one.first - rim && last >= one.last - SLIGHT && last <= one.last + MOVES,
  );

// What's off its line in one photo, as words. `edges` is what `animalEdges` says. `side` is how wide the sidebar is, `strips` where each bar under the tabs starts, from the top,
// and `animal` whether the first tab is a pinned one with its animal.
export function offLines(photo, { side, strips = [], terminals = [], light = false, animal = false, edges = [] }) {
  const off = [],
    { width } = photo,
    say = (what, at, line) => off.push(`${what} is at ${at}, and its line at ${line}`);
  if (side > RAIL) {
    const icons = FRAME + LINE,
      words = FRAME + WORDS,
      last = side - FRAME - LINE - 1,
      right = [last - 60, last + 5],
      middle = FRAME + TOP_ROW / 2,
      // Its lists end over the hills, which have lines of their own.
      lists = [FRAME + TOP_ROW, Math.round(photo.height * 0.7)],
      [inbox] = rowsIn(photo, [FRAME + 2, words - 3], lists),
      high = inbox ? [inbox.y[0], inbox.y[1] + 1] : [0, 0],
      // The page you're on has a button that reaches past the line, so what's drawn on it is told from its own fill.
      pages = [middle - 7, middle + 7],
      least = (rows) => Math.min(...rows.map(({ x }) => x[0])),
      most = (rows) => Math.max(...rows.map(({ x }) => x[1]));
    for (const [what, at, line] of [
      ["Home's icon", least(rowsIn(photo, [icons - 6, words - 3], pages)), icons],
      ["Home's name", least(rowsIn(photo, [words - 3, words + 14], pages)), words],
      ["the Inbox's icon", least(rowsIn(photo, [FRAME + 2, words - 3], high)), icons],
      ["the Inbox's name", least(rowsIn(photo, [words - 3, words + 14], high)), words],
    ])
      if (!on(at, line, SLIGHT)) say(what, at, line);
    for (const [what, at] of [
      ["the button that folds the sidebar", most(rowsIn(photo, right, pages, { ground: last + 5 }))],
      ["the Inbox's button", most(rowsIn(photo, right, high, { ground: last + 5, least: FILLED }))],
    ])
      if (!ends(at, last)) say(what, at, last);
    // What the end of the lists cuts through is only half there: a giraffe's head stands right of its feet, which are what's on the line.
    const isWhole = ({ y }) => y[1] < lists[1] - 1;
    const rows = rowsIn(photo, [FRAME + 2, words + 14], lists);
    const isMark = ({ x, y }) => x[0] > icons && x[1] < words && y[1] - y[0] < 4;
    for (const [i, row] of rows.entries()) {
      if (!isWhole(row)) continue;
      // The dots, z, spray or top of a hat can stand up to four empty lines above the row, in more than one piece. Include them in the animal's width.
      const { x, y } = row;
      let under = i;
      while (isMark(rows[under]) && rows[under + 1]?.y[0] - rows[under].y[1] <= 5) under++;
      const below = rows[under];
      if (under > i && below.x[0] <= icons + SLIGHT) {
        below.y[0] = Math.min(below.y[0], y[0]);
        continue;
      }
      if (on(x[0], icons, SLIGHT + 1, light ? RIM : 0) || on(x[0], words, LETTER, light ? RIM : 0)) continue;
      const its = rowsIn(photo, [FRAME + 2, words - 3], [y[0], y[1] + 1]).map(({ x }) => x),
        ends = [Math.min(...its.map(([first]) => first)), Math.max(...its.map(([, last]) => last))];
      if (!isAnimal(edges, [ends[0] - icons, ends[1] - icons], light ? RIM : 0))
        say(`the sidebar's row at y ${y[0]} to ${y[1]}`, x[0], `${icons} or ${words}`);
    }
    // At the right a row may end in a mark, which has the middle of an icon's place.
    for (const { y, x } of rowsIn(photo, right, lists, { ground: last + 5 }).filter(isWhole))
      if (x[1] > last + SLIGHT) say(`the end of the sidebar's row at y ${y[0]} to ${y[1]}`, x[1], last);
  } else {
    // The first ones are the tools and the five pages, each in the middle.
    const icons = rowsIn(photo, [5, RAIL - 5], [FRAME, 250]).slice(0, 5);
    for (const { y, x } of icons)
      if (Math.abs((x[0] + x[1] + 1) / 2 - RAIL / 2) > 1.5 && x[1] < RAIL / 2 + 8)
        say(`the folded sidebar's icon at y ${y[0]}`, (x[0] + x[1] + 1) / 2, RAIL / 2);
  }
  const first = side + LINE,
    last = width - FRAME - LINE - 1;
  // The open tab's button reaches past the line, so what's drawn on it is told from its own fill.
  const tabs = [FRAME + TOP_ROW / 2 - 7, FRAME + TOP_ROW / 2 + 7];
  const bars = strips.map((y) => [y + 4, y + PANE_STRIP - 4]);
  for (const [what, [top, bottom], past] of [
    ["the first tab", tabs, light && animal ? RIM : 0],
    ...bars.map((bar) => [`the bar at y ${bar[0]}`, bar, 0]),
  ]) {
    const starts = rowsIn(photo, [first - 7, first + 14], [top, bottom]).map(({ x }) => x[0]);
    if (!starts.length || !on(Math.min(...starts), first, SLIGHT, past)) say(what, Math.min(...starts), first);
    const stops = rowsIn(photo, [last - 40, last + 7], [top, bottom], { ground: last + 7 }).map(({ x }) => x[1]);
    if (stops.length && !ends(Math.max(...stops), last))
      say(`the end of ${what.replace("first tab", "tabs")}`, Math.max(...stops), last);
  }
  // The end of a terminal's row goes by how long its words are, and its columns end where another doesn't fit.
  for (const y of terminals) {
    const starts = rowsIn(photo, [side + 2, first + 14], [y, y + PROMPT]).map(({ x }) => x[0]);
    if (!starts.length || !on(Math.min(...starts), first, LETTER))
      say(`the terminal at y ${y}`, Math.min(...starts), first);
  }
  return off;
}

// How far down in a terminal its first row is sure to end.
const PROMPT = 50;
const UNDER = FRAME + TOP_ROW;
// How to get to each, and where its bars are: two panes over one another share what's under the tabs, with a gap between them.
const SCENES = {
  // The space that opens by itself has several tabs, and HQ's is pinned before them.
  split: {
    animal: true,
    goes: ["do space.select --index 1", "do tab.select --index 1"],
    bars: (height) => [UNDER, Math.round(UNDER + (height - UNDER) / 2)],
    terminals: (height) => [UNDER, Math.round(UNDER + (height - UNDER) / 2)].map((y) => y + PANE_STRIP + FRAME),
  },
  page: { animal: true, goes: ["do tc-docs.page=home"], bars: () => [UNDER] },
  one: { goes: ["do space.select --index 2"], bars: () => [], terminals: () => [UNDER + 4] },
};

async function main([keep]) {
  const edges = await animalEdges();
  const folder = keep ? resolve(keep) : tempFolder("lines-");
  mkdirSync(folder, { recursive: true });
  const looks = [],
    steps = [
      "zoom 1",
      `do layout.resize --id sidebar --px ${OPEN}`,
      "do tab.select --index 1",
      "do pane.split --direction down",
      "do space.new",
    ];
  let now = OPEN;
  for (const theme of ["dark", "light"]) {
    steps.push(`theme ${theme}`);
    for (const [width, height] of SIZES) {
      steps.push(`size ${width}x${height}`);
      for (const [scene, { goes }] of Object.entries(SCENES)) {
        steps.push(...goes);
        // The next one starts as the last one ended, so it's folded and opened half as often.
        for (const side of now === OPEN ? [OPEN, RAIL] : [RAIL, OPEN]) {
          const file = join(
            folder,
            `${scene}-${side === RAIL ? "folded" : "open"}-${width}x${height}-${theme}.png`,
          ).replaceAll("\\", "/");
          if (side !== now) steps.push(`do layout.resize --id sidebar --px ${side}`);
          steps.push(`shot ${file}`);
          now = side;
          const { bars, terminals, animal } = SCENES[scene];
          looks.push({
            file,
            side,
            animal,
            edges,
            light: theme === "light",
            strips: bars(height),
            terminals: terminals?.(height),
          });
        }
      }
    }
  }
  const ran = spawnSync(process.execPath, [join(here, "win.mjs"), "--demo", ...steps, "close"], { encoding: "utf8" });
  if (ran.status) {
    console.error(`${ran.stdout}\n${ran.stderr}\nlines.mjs: the window couldn't be photographed`);
    return 1;
  }
  let wrong = 0;
  for (const { file, ...look } of looks) {
    const off = offLines(decodePng(readFileSync(file)), look);
    wrong += off.length;
    for (const one of off) console.log(`${basename(file, ".png")}: ${one}`);
  }
  console.log(`${looks.length} photos, ${wrong ? `${wrong} things off their line` : "everything on its line"}`);
  if (!keep) rmSync(folder, { recursive: true, force: true });
  return wrong ? 1 : 0;
}

if (process.argv[1] && basename(process.argv[1]) === "lines.mjs") process.exitCode = await main(process.argv.slice(2));
