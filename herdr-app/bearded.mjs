// Makes the Bearded themes in Herdr's theme picker, out of BeardedBear's VS Code themes.
//
//   node herdr-app/bearded.mjs <app home>/themes
//
// Their license is GPL-3.0 and this repo's isn't, so none of their colors are in here: each computer makes its own, from the
// extension where VS Code has it and otherwise from the project's own files on GitHub, at the commit 10.1.0 was made of. (Its
// v10.1.0 tag is an older one, with no OLED.) They're made once, and again when this file changes, so neither has to be
// there afterwards. Prints installer lines.
//
// Theirs is a page of an editor, and ours also has to say what needs you, what's at work and what's new. So a color that can't
// be read where our panels write in it is moved toward white, or toward black in a light one, just until it can. It keeps its hue.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BEARDED } from "./shared/bearded.js";
import { QUIET, dress, pickedLight } from "./shared/look.js";
import { jsonReader } from "./shared/retry-read.mjs";

const VERSION = "10.1.0",
  COMMIT = "c2a6deae8e55bfec738b423794f8a37a1bf7cd91";

// ---- Colors

const parts = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
const hex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (under, over, part) => hex(parts(under).map((a, i) => a + (parts(over)[i] - a) * part));
// A see-through color as it comes out on a solid one, and one that isn't as it is, all in small letters.
export const on = (under, color) =>
  mix(under, color, color.length > 7 ? parseInt(color.slice(7, 9), 16) / 255 : 1).toLowerCase();
const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  curved = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const light = (color) => parts(color).reduce((sum, v, i) => sum + linear(v / 255) * [0.2126, 0.7152, 0.0722][i], 0);
export const contrast = (a, b) => {
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
// OKLab, where equal steps look equal and a color can get lighter with the same hue.
const lab = (color) => {
  const [r, g, b] = parts(color).map((v) => linear(v / 255)),
    l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b),
    m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b),
    s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};
const rgbOf = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
};
// How far apart two colors look. Tidy's nearest two of what has to be told apart, at work and finished, are 0.11 from each other.
export const apart = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));
const APART = 0.12;
// The color itself where it's good as it is, or else the nearest lighter or darker one that is, in the same hue.
function nearest(color, isGood, lighter) {
  if (isGood(color)) return color;
  const [from, a, b] = lab(color);
  for (let L = from; L >= 0 && L <= 1; L += lighter ? 0.004 : -0.004)
    // Near white and black there's less room for a hue, so it's as strong as fits.
    for (let keeps = 1; keeps >= 0; keeps -= 0.05) {
      const rgb = rgbOf([L, a * keeps, b * keeps]);
      if (rgb.some((v) => v < -0.0005 || v > 1.0005)) continue;
      const one = hex(rgb.map((v) => 255 * curved(Math.min(1, Math.max(0, v)))));
      if (isGood(one)) return one;
      break;
    }
  return lighter ? "#ffffff" : "#000000";
}
// One that can be read on all of these: lighter in a dark theme, and darker in a light one.
export const readable = (color, grounds, least, dark) =>
  nearest(color, (one) => grounds.every((ground) => contrast(one, ground) >= least), dark);

// The panels say things with color, so in a dark theme what they stand on has only a hint of its own: a strong one makes a mud of the red light,
// and a light one takes the darkness you picked a dark theme for (Tommy on Arc Reversed, 12/25: "we still keep most of the darkish background").
const HINT = 0.009, // How colorful it is at most, in OKLab.
  DEEP = 0.17; // As light as Tidy's page. What's lighter comes most of the way down to it.
export const calmed = (color) => {
  const [L, a, b] = lab(color),
    strong = Math.hypot(a, b),
    keeps = strong > HINT ? HINT / strong : 1,
    rgb = rgbOf([L > DEEP ? DEEP + (L - DEEP) * 0.4 : L, a * keeps, b * keeps]);
  return hex(rgb.map((v) => 255 * curved(Math.min(1, Math.max(0, v)))));
};
// What the panes and the sidebar's panel stand in (frame.js). In dark it's darker than both. In light it's a step darker than the page, and the
// panel is halfway from it to white.
export function backdrop(page, side, dark) {
  if (dark) {
    const low = light(side) < light(page) ? side : page;
    return { chrome: low, canvas: mix(low, "#000000", 0.5) };
  }
  let canvas = side;
  while (lab(page)[0] - lab(canvas)[0] < 0.045) canvas = mix(canvas, "#000000", 0.01);
  return { chrome: mix(canvas, "#ffffff", 0.5), canvas };
}
// The red of what needs you, a theme's own unless that's an orange, which is brown over a dark page and too near its amber.
const ORANGE = [30, 90],
  RED = 23; // The hue of the light's own red (light-colors.js), in degrees.
export function trueRed(color) {
  const [L, a, b] = lab(color),
    hue = (Math.atan2(b, a) * 180) / Math.PI,
    strong = Math.hypot(a, b),
    at = (RED * Math.PI) / 180;
  if (hue < ORANGE[0] || hue > ORANGE[1]) return color;
  return hex(
    rgbOf([L, strong * Math.cos(at), strong * Math.sin(at)]).map((v) => 255 * curved(Math.min(1, Math.max(0, v)))),
  );
}

// ---- One of theirs as one of ours (themes/tidy-dark.json has every name Herdr and our panels ask for)

const WORDS = 4.5,
  MARKS = 3;
// In a dark one, what stands on the page is told from it by its shade alone, so each step up is about as clear as Tidy's: a color a share `part` of the
// way from the page is at least `least` from it, by contrast. Theirs come out half as clear on black, where a raised card was lost (2026-12-26).
const STEP = { part: 0.12, least: 1.26 }, // A card on a board's column.
  LEADS = 12.8, // The plain words in a panel, so the quieter ones step back from them.
  FLOATS = 1.18; // A menu.
const NAMES = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "White"];

export function convert({ colors: ui, tokenColors }) {
  const theirs = on("#000000", ui["editor.background"]),
    ink = on(theirs, ui["editor.foreground"]),
    dark = light(theirs) < light(ink),
    page = dark ? calmed(theirs) : theirs,
    { chrome: side, canvas } = backdrop(
      page,
      dark ? calmed(on(theirs, ui["sideBar.background"])) : on(theirs, ui["sideBar.background"]),
      dark,
    ),
    // A step past their own in dark, where a shadow hardly shows, so what floats stands clear of what lies flat.
    menu = dark ? calmed(on(page, ui["menu.background"])) : on(page, ui["menu.background"]),
    float = dark
      ? nearest(mix(menu, ink, 0.03), (one) => contrast(one, page) >= FLOATS, true) // Its own where that's clear enough.
      : menu,
    // What fills and lines lean to. Black itself makes a heavy gray of the row you're on in a light one.
    tint = dark
      ? nearest(ink, (one) => contrast(mix(page, one, STEP.part), page) >= STEP.least, true)
      : mix(ink, page, 0.25),
    // A panel has three levels of words, and a program's own only one, so these are brighter than theirs, as in Tidy.
    plainly = dark ? nearest(ink, (one) => contrast(one, page) >= LEADS, true) : ink,
    steps = dark ? tint : ink, // Herdr's own fills and lines, like a code box in a doc.
    raised = on(float, ui["list.activeSelectionBackground"]),
    grounds = [page, side, float];
  // Where two rules name the same thing the later one counts, as in VS Code.
  const inCode = (scope) =>
    on(
      page,
      tokenColors.findLast((rule) => [rule.scope].flat().join(",").split(",").includes(scope)).settings.foreground,
    );
  const word = (color, more = []) => readable(color, [...grounds, ...more], WORDS, dark),
    mark = (color) => readable(color, grounds, MARKS, dark),
    // One that says how something stands. Theirs outshone a name beside it, and the red of what needs you. This leaves a yellow as bright as Tidy's, and
    // any darker it's olive.
    quiet = (color) =>
      dark ? nearest(color, (one) => contrast(one, page) <= QUIET * contrast(plainly, page), false) : color;
  const terminal = (bright) => NAMES.map((name) => on(page, ui[`terminal.ansi${bright}${name}`])),
    [, red, green, yellow, blue, magenta, cyan] = terminal(""),
    needs = trueRed(red),
    [good, busy] = [green, yellow].map(quiet),
    waits = mix(blue, magenta, 0.5),
    accent = on(page, ui["textLink.foreground"]),
    clear = (color, from) => from.every((one) => apart(mark(color), mark(one)) >= APART);
  // What's new to you and a link are in the theme's own accent, unless that's too near a color that already means something, as ruby is
  // to the red of what needs you. Then they're its blue, and the accent stays on what you pick.
  const fresh = quiet(clear(accent, [red, yellow, green]) ? accent : blue),
    decided = [cyan, inCode("entity.name.type"), magenta].find((one) => clear(one, [green, fresh])) ?? cyan;
  // The details can be read on a raised card too, and in the board's gray (`onLane` in look.js) on one that needs you.
  const [card, loud] = [0.07, 0.18].map((part) => mix(page, tint, part)),
    middle = (dim) =>
      nearest(
        mix(page, plainly, 0.6),
        (one) => contrast(one, page) ** 2 >= contrast(plainly, page) * contrast(dim, page),
        true,
      ),
    dim = dark
      ? nearest(word(mix(page, ink, 0.6), [card]), (one) => contrast(mix(one, middle(one), 0.5), loud) >= WORDS, true)
      : word(mix(page, ink, 0.6)),
    // The second line, halfway between the first and the details. On black it was all but the details' own gray.
    muted = dark ? middle(dim) : mix(page, ink, 0.8);
  // A color that's also a fill behind words in the plain ink, `part` strong: theirs are bright enough in a dark theme to take the words with them.
  const behind = (color, part) => nearest(mark(color), (one) => contrast(ink, mix(page, one, part)) >= WORDS, !dark),
    added = behind(green, 0.4); // An added word in a diff (tc-changes/row-text.js), where a found one is a third.
  const washes = [
    [added, 0.18],
    [word(red), 0.14],
  ].map(([color, part]) => mix(page, color, part)); // An added line's and a removed one's.
  const code = (color) => word(color, washes);

  // A program's words are only on the page. In a light one theirs has black as the page's own white, and here it's black: a program that
  // writes in it, or on white, counts on that.
  const plain = terminal(""),
    bright = terminal("Bright"),
    said = (color) => readable(color, [page], WORDS, dark);
  const ansi = [
    dark ? plain[0] : ink,
    ...plain.slice(1, 7).map(said),
    dark ? plain[7] : dim,
    readable(bright[0], [page], 4, dark), // The gray of what's said on the side.
    ...bright.slice(1, 7).map(said),
    dark ? said(bright[7]) : ink,
  ];
  const theme = {
    background: page,
    foreground: ink,
    selection: on(page, ui["editor.selectionBackground"]),
    cursor: mark(on(page, ui["editorCursor.foreground"])),
    ansi,
    colors: {
      surface: page,
      canvas,
      pane_edge: contrast(page, canvas) < 1.02 ? mix(page, tint, 0.16) : page,
      chrome: side,
      popover: float,
      raised,
      hover: `${steps}0d`,
      selected: `${steps}14`,
      border: `${steps}1a`,
      input: `${steps}26`,
      foreground: plainly,
      muted,
      dim,
      accent: word(accent),
      accent_foreground: page,
      ring: muted,
      solid: plainly,
      solid_foreground: page,
      working: mark(busy),
      blocked: mark(needs),
      done: word(fresh),
      idle: dim,
      unknown: dim,
      needs: mark(needs),
      needs_words: word(needs),
      needs_count: word(needs, [mix(side, needs, 0.2)]),
      wrong: word(inCode("constant.numeric")),
      waiting: mark(waits),
      waiting_words: word(waits),
      working_words: word(busy),
      finished: mark(good),
      finished_words: word(good),
      verdict_words: word(good),
      decided: mark(decided),
      unread: word(fresh),
      unread_words: word(fresh),
      picked: word(accent),
      link: word(fresh),
      focus: word(accent),
      added,
      added_words: code(green),
      removed: word(red),
      changed: mark(busy),
      changed_words: word(busy),
      renamed: word(blue),
      folder: mark(fresh),
      match: behind(yellow, 1 / 3),
      match_words: word(fresh),
      match_words_on: word(fresh, [raised]),
      nearly_full: mark(busy),
      nearly_full_words: word(busy),
      error: word(red),
      error_words: word(red),
      ends: word(red),
      // What ours take from elsewhere (look.js, OPTIONAL): what fills and lines lean to, what's behind something new, and code as theirs has it.
      tint,
      unread_wash: dark ? mix("#000000", fresh, 0.55) : fresh, // As it is over near-black, it would glare.
      code_keyword: code(inCode("keyword.control")),
      code_string: code(inCode("string")),
      code_function: code(inCode("entity.name.function")),
      code_type: code(inCode("entity.name.type")),
      code_number: code(inCode("constant.numeric")),
      code_constant: code(inCode("constant")),
    },
  };
  // On a tinted row a small mark can disappear even though it reads on
  // the page. Keep its meaning: use its own text ink when that reads there.
  const { colors } = theme,
    t = dress({ background: page, ...colors });
  const agent = on(on(side, t.selected), pickedLight(t));
  for (const role of ["working", "waiting", "finished", "changed"]) {
    const ground = role === "changed" ? on(page, t.hover) : agent;
    const stronger = colors[`${role}_words`];
    if (contrast(colors[role], ground) < MARKS && contrast(stronger, ground) >= MARKS) colors[role] = stronger;
  }
  return theme;
}

// ---- Putting them in

const fileOf = (id) => `bearded-theme-${id}.json`;
const FOLDER = join(homedir(), ".vscode", "extensions", `beardedbear.beardedtheme-${VERSION}`, "themes");
const sourceUrl = (id) =>
  `https://raw.githubusercontent.com/BeardedBear/bearded-theme/${COMMIT}/themes/${encodeURIComponent(fileOf(id))}`;

const sum = (text) => createHash("sha256").update(text).digest("hex");
const read = (path) => {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
};
// Whether a layout or the settings name it. Herdr doesn't open a layout whose theme is gone, so with a file that's there and can't be
// read, it counts as named.
function isPicked(themes, name) {
  const home = dirname(themes);
  const names = (read) => {
    try {
      return read();
    } catch (error) {
      return error.code !== "ENOENT";
    }
  };
  return ["layouts/.state", "layouts", "."].some((folder) =>
    names(() =>
      readdirSync(join(home, folder))
        .filter((file) => (folder === "." ? file === "settings.json" : file.endsWith(".json")))
        .some((file) => names(() => readFileSync(join(home, folder, file), "utf8").includes(JSON.stringify(name)))),
    ),
  );
}
// Whole at once, since an open window reads a theme the moment it changes, and an install can be stopped anywhere.
function write(path, text) {
  const aside = `${path}.${process.pid}.new`;
  try {
    writeFileSync(aside, text);
    renameSync(aside, path);
  } catch (error) {
    rmSync(aside, { force: true });
    throw error;
  }
}
// Makes the ones that aren't there as this file makes them, and says what it did in installer lines.
export async function put(
  to,
  {
    themes = BEARDED,
    folder = FOLDER,
    ask = fetch,
    by = sum(
      readFileSync(new URL(import.meta.url), "utf8") +
        readFileSync(new URL("./shared/look.js", import.meta.url), "utf8"),
    ),
  } = {},
) {
  const noteAt = join(to, "bearded.made"), // Which are ours, and what made them. Herdr reads only the .json files there.
    at = (name) => join(to, `${name}.json`);
  let made = {};
  const manifest = read(noteAt);
  try {
    const noted = JSON.parse(manifest);
    if (noted && typeof noted === "object" && !Array.isArray(noted)) made = noted;
  } catch {}
  const note = () => write(noteAt, `${JSON.stringify(made, null, 2)}\n`);
  const download = jsonReader(ask, { budget: 15_000 });
  const isOurs = (name, text) => text !== null && made[name]?.sum === sum(text),
    lines = [],
    yours = [],
    failed = new Map(); // Why, and which.
  mkdirSync(to, { recursive: true });
  const make = async ([name, id]) => {
    let why = "they couldn't be written because the existing theme couldn't be read";
    try {
      const before = read(at(name));
      if (isOurs(name, before) && made[name].by === by && made[name].id === id) return false;
      why = "the installed VS Code theme couldn't be read";
      const local = read(join(folder, fileOf(id)));
      if (local === null) why = "no extension in VS Code, and GitHub didn't answer";
      const from = local === null ? await download(sourceUrl(id)) : JSON.parse(local);
      why = "what came isn't the kind of file it was";
      const text = `${JSON.stringify(convert(from), null, 2)}\n`;
      why = "they couldn't be written because the existing theme couldn't be read";
      const has = read(at(name));
      // One you changed, or have by the same name, stays.
      if (has !== before || (has !== null && has !== text && !isOurs(name, has))) {
        yours.push(name);
        return false;
      }
      why = "they couldn't be written";
      write(at(name), text);
      made[name] = { id, by, sum: sum(text) };
      note();
      return true;
    } catch (error) {
      if (why.endsWith("answer")) why += ` (${error.message})`;
      failed.set(why, [...(failed.get(why) ?? []), name]);
      return false;
    }
  };
  const count = (await Promise.all(themes.map(make))).filter(Boolean).length;
  // One that left the list goes, once what's in its place is there.
  const listed = new Set(themes.map(([name]) => name.toLowerCase()));
  for (const name of failed.size ? [] : Object.keys(made).filter((one) => !themes.some(([has]) => has === one))) {
    // A name in other capitals is the same file on Windows and most Macs.
    if (!listed.has(name.toLowerCase()) && isOurs(name, read(at(name)))) {
      if (isPicked(to, name)) {
        lines.push(`  NOTE  ${name} isn't in shared/bearded.js any more, and stays until you pick another theme`);
        continue;
      }
      rmSync(at(name));
      lines.push(`  PRUNE ${at(name)} (not in shared/bearded.js any more)`);
    }
    delete made[name];
    note();
  }
  if (count) lines.push(`  WRITE ${count} Bearded themes -> herdr-app/themes, to pick under Settings > Look`);
  if (yours.length)
    lines.push(
      `  SKIP  ${yours.join(", ")}: that theme file is your own, so it stays; delete it to have ours made again`,
    );
  for (const [why, names] of failed)
    lines.push(`  SKIP  ${names.length} Bearded themes, until the next install: ${why}. Any made before stay`);
  if (!lines.length) lines.push(`  OK    ${themes.length} Bearded themes in ${to}`);
  return lines;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  if (!process.argv[2]) {
    console.error("usage: node bearded.mjs <app home>/themes");
    process.exit(2);
  }
  for (const line of await put(process.argv[2])) console.log(line);
}
