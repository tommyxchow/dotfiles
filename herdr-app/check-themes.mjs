// Checks our themes against the panel colors the installed Herdr reads.
//
//   node herdr-app/check-themes.mjs                         full table for this computer
//   node herdr-app/check-themes.mjs <app home> <app version> [--summary] <theme.json>...
//
// Our themes set every panel color themselves, so a color Herdr adds or renames
// would otherwise fall back to Herdr's derived one without a sound. The list comes
// from theme()'s comment in <app home>/herdr.d.ts, which the app rewrites on every
// start. They also set a color for each role our mods ask for, which are the names
// in shared/look.js's ROLES. Prints one installer line per gap; install.sh shows them as they are.

import { readFileSync, existsSync, realpathSync } from "node:fs";
import { basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { homedir } from "node:os";
import { OUR_THEMES } from "./shared/bearded.js";
import { hue } from "./shared/chart-math.js";
import {
  OPTIONAL,
  ROLES,
  buttonFace,
  codeColors,
  contrast,
  dress,
  inboxCountFill,
  inboxGlow,
  isDark,
  lightOn,
  mix,
  onLane,
  onSelected,
  pickedLight,
  seenOver,
  stepsBack,
} from "./shared/look.js";
import { decodePng } from "./settle.mjs";
import { LAND_PICTURES } from "./shared/sky.js";

const OURS = Object.keys(ROLES);

// background and selection are the terminal's and live at the top of a theme
// file, like ansi. foreground is both: the top one is terminal text, colors'
// one is panel text.
const TOP_LEVEL = new Set(["background", "selection"]);

export function documentedColors(dts) {
  const comment = dts.match(/\/\*\*\s*Every theme color by name:([\s\S]*?)\*\/\s*export function theme\(/);
  if (!comment) return null;
  const list = comment[1]
    .replace(/^\s*\*/gm, " ")
    .replace(/\([^)]*\)/g, "")
    .split(/\.(?:\s|$)/)[0];
  const names = list
    .split(/,|\band\b/)
    .map((name) => name.trim())
    .filter((name) => /^[a-z][a-z0-9_]*$/.test(name));
  return names.length ? names : null;
}

export function themeGaps(documented, extraKnown, theme, ours = OURS) {
  const set = Object.keys(theme.colors ?? {});
  const known = new Set([...documented, ...extraKnown, ...ours, ...OPTIONAL]);
  return {
    missing: documented.filter((name) => !TOP_LEVEL.has(name) && !set.includes(name)),
    unknown: set.filter((name) => !known.has(name)),
    unset: ours.filter((name) => !set.includes(name)),
  };
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

// Herdr uses colors.foreground for the panels, not the terminal's foreground.
export function panelPairs({ background, ansi, colors }) {
  const t = dress({ background, ...Object.fromEntries(ansi.map((color, i) => [`ansi${i}`, color])), ...colors });
  const pairs = [];
  function pair(place, role, color, ground, least = 4.5) {
    const ink = seenOver(ground, color);
    pairs.push({ place, role, ink, ground, least, ratio: contrast(ink, ground) });
  }
  const { look } = t,
    quiet = stepsBack(t),
    selected = onSelected(t),
    dark = isDark(t);
  const plain = "foreground muted dim";
  function roles(place, ground, ink, words, marks = "") {
    for (const role of words.split(" ")) pair(place, role, ink[role], ground);
    if (marks) for (const role of marks.split(" ")) pair(place, role, ink[role], ground, 3);
  }
  for (const [place, ground] of Object.entries({ page: t.background, sidebar: t.chrome, popover: t.popover })) {
    roles(
      place,
      ground,
      t,
      `${plain} link needs_words needs_count working_words waiting_words finished_words wrong unread_words added_words removed error_words nearly_full_words`,
      "needs working waiting finished decided changed focus nearly_full",
    );
    pair(place, "faint", look.faint, ground);
    if (place !== "popover") pair(place, "done_words", look.done_words, ground);
  }
  roles("card", look.card, t, plain);
  roles("quiet card", look.card, quiet, plain);
  roles("board", look.lane.fill, onLane(t), "dim needs_words working_words waiting_words");
  roles("board card", look.lane.loud, onLane(t), plain);
  // A pointed-at selection replaces the ordinary selection fill (row.js). File counts
  // keep their colors even when the file's status letter gets onSelected's ink.
  for (const [place, fill] of Object.entries({
    row: null,
    "row under pointer": t.hover,
    "selected row": t.selected,
    "selected row under pointer": look.onOver,
  })) {
    const ground = fill ? seenOver(t.background, fill) : t.background;
    const picked = fill === t.selected || fill === look.onOver;
    roles(place, ground, picked ? selected : t, plain, "added_words removed changed renamed");
    roles(place, ground, t, "added_words removed");
    roles(`quiet ${place}`, ground, quiet, `${plain} added_words removed`, "changed renamed");
    // Agents add the highlight from picked() in motion.js over the selection.
    const side =
      fill === look.onOver
        ? seenOver(seenOver(t.chrome, t.selected), pickedLight(t))
        : fill
          ? seenOver(t.chrome, fill)
          : t.chrome;
    roles(
      `sidebar ${place}`,
      side,
      t,
      "foreground muted needs_count added_words removed",
      "working waiting finished needs_words",
    );
    pair(`sidebar ${place}`, "done", look.steps.done, side, 3);
    pair(`sidebar ${place}`, "faint", look.faint, side);
  }
  pair("Inbox count", "needs_count", t.needs_count, seenOver(t.chrome, inboxCountFill(t)));
  roles("Inbox choice", seenOver(t.popover, t.selected), t, "foreground muted", "finished");
  pair("Inbox choice", "faint", look.faint, seenOver(t.popover, t.selected));
  // Both ends of the soft red background behind the question on Home (glow.js).
  for (const [where, fill] of Object.entries(inboxGlow(t))) {
    const ground = seenOver(t.background, fill);
    roles(`Inbox card ${where}`, ground, t, plain, "needs");
  }
  // The label crosses the middle of the face, never its rim. Include the brightest
  // part of the moving reflection, which passes right behind the letters.
  for (const [place, role, fill, lift] of [
    ["primary button", "solid_foreground", t.solid],
    ["end button", "background", t.ends, 0.2],
  ]) {
    const { face, sunk, shine } = buttonFace(dark, fill, lift);
    for (const [state, [top, bottom]] of [
      ["", face],
      [" pressed", sunk],
    ]) {
      const center = mix(top, bottom, 0.5);
      pair(place + state, role, t[role], center);
      pair(`${place}${state} under pointer`, role, t[role], mix(center, "#ffffff", shine));
    }
  }
  pair("secondary button", "foreground", t.foreground, seenOver(t.background, look.key));
  for (const step of [0, 1, 2, 3, 4]) pair("Analytics", `usage ${step + 1}`, hue(t, "usage", step), t.background, 3);
  for (const [name, step] of [
    ["shipped", 1],
    ["you", 1],
    ["work", 2],
  ])
    pair("Analytics", name === "work" ? "wait" : name, hue(t, name, step), t.background, 3);
  const code = (place, ground, tinted) => {
    for (const [role, color] of Object.entries(codeColors(t, tinted))) pair(place, role, color, ground);
  };
  code("code", t.background, false);
  for (const [kind, line] of Object.entries(look.marks.lines)) {
    for (const [state, color] of [
      ["", line.fill],
      [" under pointer", line.over],
    ]) {
      if (state && color === line.fill) continue;
      const place = `${kind} line${state}`,
        ground = seenOver(t.background, color);
      code(place, ground, true);
      if (kind !== "picked") roles(place, ground, t, "dim picked", kind === "+" ? "added_words" : "removed");
      else for (const sign of ["added_words", "removed"]) pair(place, sign, t[sign], ground, 3);
      // Changed words lose their syntax color on the extra layer (row-text.js).
      if (line.word) pair(`${place}, changed word`, "foreground", t.foreground, seenOver(ground, line.word));
    }
  }
  for (const hour of dark ? ["night", "dawn", "day", "dusk"] : ["light"]) {
    const ground = landUnderNames(hour);
    roles(`land at ${hour}`, ground, t, "foreground muted needs_count");
    roles(`land at ${hour} under pointer`, seenOver(ground, lightOn(t)), t, "foreground muted needs_count");
  }
  return pairs;
}

// The meadow the names on Home's land stand on, where it's hardest to read on: its brightest shade on a dark window, its darkest on a light one. Its last
// part is there again and again, so all its shades are in it.
const grass = new Map();
function landUnderNames(hour) {
  if (!grass.has(hour)) {
    const { data, width, height } = decodePng(
        readFileSync(new URL(`./mods/tc-docs/land-meadow-${hour}.png`, import.meta.url)),
      ),
      shades = new Set();
    for (let at = 4 * width * (height - 2 * LAND_PICTURES.meadow.again); at < data.length; at += 4 * 2)
      shades.add(data.subarray(at, at + 3).toString("hex"));
    const by = [...shades].map((hex) => `#${hex}`).sort((a, b) => contrast(a, "#000000") - contrast(b, "#000000"));
    grass.set(hour, hour === "light" ? by[0] : by.at(-1));
  }
  return grass.get(hour);
}

function badColor({ background, ansi, colors }) {
  const solid = (value) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
  if (!solid(background)) return "background";
  if (!Array.isArray(ansi) || ansi.length !== 16 || !ansi.every(solid)) return "ansi";
  for (const [role, value] of Object.entries(colors))
    if (typeof value !== "string" || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return `colors.${role}`;
}

function main([appHome = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app"), version, ...themeFiles]) {
  const herdr = version ? `Herdr ${version}` : "Herdr";
  const summary = themeFiles[0] === "--summary";
  if (summary) themeFiles.shift();
  const dtsPath = join(appHome, "herdr.d.ts");
  const documented = existsSync(dtsPath) ? documentedColors(readFileSync(dtsPath, "utf8")) : null;
  if (!documented) {
    console.log(`  WARN  herdr-app themes not checked: no color list in theme()'s comment in ${dtsPath}`);
    return;
  }
  // Herdr reads ring but leaves it out of herdr.d.ts.
  const extraKnown = ["ring"];
  const files = new Map();
  for (const name of OUR_THEMES) {
    const source = themeFiles.find((file) => basename(file) === `${name}.json`);
    const file = source ?? join(appHome, "themes", `${name}.json`);
    if (source || !summary || existsSync(file)) files.set(name, file);
  }
  let gaps = 0;
  const under = [];
  for (const [id, file] of files) {
    const name = basename(file);
    const theme = readJson(file);
    if (!theme) {
      console.log(`  WARN  herdr-app theme ${name} ${existsSync(file) ? "is not valid JSON" : "is missing"}`);
      gaps++;
      continue;
    }
    const { missing, unknown, unset } = themeGaps(documented, extraKnown, theme);
    for (const color of missing)
      console.log(
        `  WARN  herdr-app theme ${name} has no colors.${color}, which ${herdr} reads; it falls back to Herdr's derived color`,
      );
    for (const color of unknown)
      console.log(
        `  WARN  herdr-app theme ${name} sets colors.${color}, which ${herdr} doesn't list in herdr.d.ts and our mods don't ask for; it was renamed or dropped`,
      );
    for (const role of unset)
      console.log(
        `  WARN  herdr-app theme ${name} has no colors.${role}, which our mods ask for; they use the nearest color Herdr has`,
      );
    gaps += missing.length + unknown.length + unset.length;
    if (missing.length || unset.length) continue;
    const bad = badColor(theme);
    if (bad) {
      console.log(`  WARN  herdr-app theme ${name} has invalid ${bad}; contrast not checked`);
      gaps++;
      continue;
    }
    if (summary) continue;
    for (const pair of panelPairs(theme)) if (pair.ratio < pair.least) under.push({ ...pair, id });
  }
  if (!gaps) console.log(`  OK    herdr-app themes set each panel color ${herdr} lists and each one our mods ask for`);
  if (under.length) {
    const note = `${under.length} pairs below the contrast targets in ${new Set(under.map(({ id }) => id)).size} themes`;
    console.log(`  NOTE  ${note}, worst first`);
    console.log("        Ratio   Need  Theme              Ink      Ground   Role on background");
    for (const { ratio, least, id, ink, ground, role, place } of under.sort((a, b) => a.ratio - b.ratio)) {
      // A miss like 4.498 must not look like a pass at 4.50.
      const shown = (Math.floor(ratio * 100) / 100).toFixed(2);
      console.log(`        ${shown}:1  ${least.toFixed(1)}   ${id.padEnd(18)} ${ink}  ${ground}  ${role} on ${place}`);
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  main(process.argv.slice(2));
