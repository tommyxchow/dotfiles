#!/usr/bin/env node
// Drives a private Herdr window (try.sh), so nobody needs a script or a sleep of their own for it:
//
//   node herdr-app/win.mjs "do tc-docs.page=home" "shot home.png" "theme light" "shot home-light.png"
//   node herdr-app/win.mjs --real "shot side.png tc-side"
// --real takes one shot of the window already open, with no other steps. The sidebar and tab row can be
// named tc-side and tc-tabs (or sidebar and tabs) in either window.
//
// Each step is one argument, and the next one starts once the page has drawn what this one did (settle.mjs), so no step needs a
// pause. The window is one of the few the PC has for every session (windows.mjs). The first call waits in line for one and opens it with
// nothing of the last session's in it, on this branch's own layout where it changes that, and it's yours until you `close` it or leave it for two minutes. Each call loads what you
// edited since. So take several scenes in one call, and close it when you go on to other work.
//
//   open [mod...]          only to name a panel to load beside the ones your branch changes, which it has by itself
//   do <command> [args]    a window command, as `herdr-app do` has it. After a `=` the rest is one value, spaces and all
//   click x,y              also `right`, `middle`, `move`, `down` and `up`, in the window's pixels, never with your own pointer (not on a Mac)
//   ctrl-move x,y          the pointer comes there with Ctrl held, and `ctrl-click` presses there with it (Windows only)
//   double x,y             two presses as close together as a hand's (not on a Mac)
//   drag x,y x,y           from one spot to the other with the button down (not on a Mac)
//   wheel x,y <notches>    scrolls there, down with a minus (not on a Mac)
//   type <words>           into the box that has the keyboard there, like one a click went in (not on a Mac)
//   key enter              or escape, backspace, tab, up, down, left, right, end, ctrl-s, ctrl-shift-z and the like, but never ctrl-c, x or v, which
//                          have what you last copied (not on a Mac)
//   theme dark|light       or one of our themes by its name, like `theme Monokai Black` or `theme OLED`. Each window starts in Tidy, whatever
//                          is picked in the real one, and `theme tidy-dark` goes back to it
//   gaps on|off            Pane gaps, under Settings > Look. The made-up window starts with them off, and mine has them on
//   zoom <times>           how large everything is, like 1 or 1.25
//   size 1920x2160         (not on a Mac; there TRY_SIZE on the first call)
//   still [seconds]        until nothing has moved for that long, 2 unless it says, for what loads late
//   shot <file> [x,y,w,h]  saves the window, or that part of it. With `after <seconds>` at its end it's taken that long after the last
//                          press, however much still moves, and the press waits for nothing: "click 300,900" "shot a.png after 1"
//   film <file.mp4> [x,y,w,h] [for <seconds>]: <step> ; <step> ; wait <seconds> ; <step>
//                          films that part of the window at up to 60 pictures a second while it does those steps, none of which waits for the
//                          page, and for a second after the last one unless it says. Then jumps.mjs lists what jumped in it, each with its
//                          time and place (Windows only, and it takes ffmpeg)
//   agent <name> <states>  starts a made-up session that says it's in each of them, 1.2 seconds apart, like `agent new-one working,done`,
//                          to see what one that comes, changes and moves does to the lists (with --demo)
//   first <folder> dark|light open|folded <reader>   with --demo, open Home and save timed PNGs and, on Windows, a film. Repeat to reopen with state.
//                          TRY_SIZE=1920x2160 node herdr-app/win.mjs --demo "first cold dark open log" "first warm dark open log" close
//                          The reader waits three seconds: machine, log, docs, git, reviews, sessions, all or none.
//   hold <seconds> [reader] every file and program a panel reads takes that much longer from here on, so what shows while it loads can be
//                          seen: "hold 3" "do tc-docs.page=home" "shot loading.png after 1" "still" "shot loaded.png". `hold 0` ends it
//   corners [file.png]     names each thing whose round corner doesn't fit the round box it's in, on the pages that are up, Herdr's own panes included
//                          (parts/corners.mjs), and saves the photo it read, with each box in a color of its own. Point at something first and what
//                          comes up is looked at too (Windows only)
//   close                  gives it back
//
// `--demo` before the steps has it on the made-up docs, repos and sessions photos.sh uses, until it's given back.
// `--heavy` instead opens photos.sh's crowded day, including ~/docs/statements/plan.md. On a Windows PC that window
// can be one in its Linux (in-linux.mjs), where it looks the same and more fit at once. TRY_LINUX=0 before the command keeps it on Windows.
// It takes TRY_FOLDER, TRY_SIZE and TRY_GITHUB as try.sh does. TRY_SHOW=1 makes its window visible.
// On a Linux computer with no screen, like a cloud session's, put `herdr-app/cloud.sh` before it.
import { execFile, execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  closeSync,
  copyFileSync,
  cpSync,
  existsSync,
  ftruncateSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { toolPng } from "../plugins/tc/skills/uat/picture.mjs";
import { changedFiles, changedPanels, drawnWith, layoutVersion, panels } from "./changed-panels.mjs";
import { NotThere, drive as driveInLinux, fits } from "./in-linux.mjs";
import { jumpsIn, record, saysOf } from "./jumps.mjs";
import { pickTheme, themeNamed } from "./pick-theme.mjs";
import { pointerFor } from "./pointer.mjs";
import { boxesIn, cornerSays, misfits, roundInPhoto, tight, tightSays } from "./parts/corners.mjs";
import { decodePng, encodePng, settle } from "./settle.mjs";
import { OUR_THEMES } from "./shared/bearded.js";
import { FRAME, ROUND } from "./shared/folded.js";
import { coreOf, start } from "./stand-ins.mjs";
import { sessionsIn } from "./try-safe/idle.mjs";
import { folder, lending, me, take, tellCrash } from "./windows.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const slash = (path) => path.replaceAll("\\", "/");
// A page never paused longer than 0.3 seconds between two draws of one press, or 0.8 in a new tab, on a busy PC (2026-12-24).
const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
const QUIET = 600,
  QUIET_NEW = 1200;

const SPOT = /^(-?\d+),(-?\d+)$/;
const spot = (word = "") => SPOT.exec(word)?.slice(1).map(Number);
// What `shot … after` counts from.
const PRESSES = new Set(
  "do click ctrl-move ctrl-click right middle double drag move down up wheel type key size theme gaps zoom agent".split(
    " ",
  ),
);
const STATES = new Set("working blocked done idle error".split(" "));
const READERS = new Set("machine log docs git reviews sessions".split(" "));
// What each step is, or why it isn't one. Every step is read before the first is done, so a typo costs nothing.
export function stepOf(text, platform = process.platform) {
  const [name, ...words] = text.trim().split(/\s+/),
    rest = text.trim().slice(name.length).trim(),
    bad = (why) => ({ error: `"${text}": ${why}` });
  if (name === "open") {
    const unknown = words.find((word) => !panels().includes(word));
    return unknown ? bad(`there is no panel called ${unknown}`) : { name, mods: words };
  }
  if (name === "do") {
    if (!rest) return bad("do needs a command, like do tc-docs.page=home");
    return { name, args: words[0].includes("=") ? [rest] : words };
  }
  // Not even with xdotool alone, for reasons nobody has found (0.1.21, 2026-12-25).
  if (name.startsWith("ctrl-") && platform === "linux")
    return bad("Herdr doesn't see Ctrl held with the pointer on Linux, so try this one on Windows");
  if (["click", "ctrl-move", "ctrl-click", "double", "right", "middle", "move", "down", "up"].includes(name))
    return words.length === 1 && spot(words[0])
      ? { name, at: spot(words[0]) }
      : bad(`${name} needs a spot, like 400,120`);
  if (name === "drag")
    return words.length === 2 && words.every(spot)
      ? { name, at: spot(words[0]), to: spot(words[1]) }
      : bad("drag needs two spots, like drag 480,500 400,500");
  if (name === "type") return rest ? { name, words: rest } : bad("type needs words");
  if (name === "key")
    return /^(enter|escape|backspace|tab|up|down|left|right|end|ctrl-(shift-)?[abd-uwyz])$/.test(rest)
      ? { name, key: rest }
      : bad(
          "key is enter, escape, backspace, tab, up, down, left, right, end, or ctrl- and a letter that isn't c, v or x",
        );
  if (name === "wheel")
    return spot(words[0]) && /^-?\d+$/.test(words[1] ?? "")
      ? { name, at: spot(words[0]), by: Number(words[1]) }
      : bad("wheel needs a spot and how far, like wheel 900,500 -3");
  if (name === "theme") {
    if (["dark", "light"].includes(rest)) return { name, theme: rest };
    const pick = themeNamed(rest);
    return pick ? { name, pick } : bad(`theme is dark, light or one of ${OUR_THEMES.join(", ")}`);
  }
  if (name === "gaps") return ["on", "off"].includes(rest) ? { name, on: rest === "on" } : bad("gaps are on or off");
  if (name === "zoom")
    return Number(rest) >= 0.5 && Number(rest) <= 3
      ? { name, times: Number(rest) }
      : bad("zoom takes a number from 0.5 to 3");
  if (name === "size") {
    const size = /^(\d+)x(\d+)$/.exec(rest)?.slice(1).map(Number);
    return size ? { name, size } : bad("size is a width and a height, like 1920x2160");
  }
  if (name === "still") {
    const seconds = rest ? Number(rest) : 2;
    return seconds > 0 && seconds <= 30 ? { name, seconds } : bad("still takes up to 30 seconds");
  }
  if (name === "shot") {
    const part =
      /^(.+?\.png)(?:\s+(?:(\d+),(\d+),(\d+),(\d+)|(tc-side|sidebar|tc-tabs|tabs)))?(?:\s+after\s+(\d+(?:\.\d+)?))?$/i.exec(
        rest,
      );
    if (!part) return bad("shot needs a .png file");
    return {
      name,
      file: part[1],
      ...(part[2] && { part: part.slice(2, 6).map(Number) }),
      ...(part[6] && { part: part[6].toLowerCase() }),
      ...(part[7] && { after: Number(part[7]) }),
    };
  }
  if (name === "agent") {
    const [who, says = "", ...more] = words,
      states = says.split(",");
    return /^[a-z0-9-]{1,32}$/.test(who) && !more.length && states.every((one) => STATES.has(one))
      ? { name, who, states }
      : bad(`agent needs a name and its states, like new-one working,done, out of ${[...STATES].join(", ")}`);
  }
  if (name === "wait") {
    const seconds = Number(rest || NaN);
    return seconds > 0 && seconds <= 30 ? { name, seconds } : bad("wait takes up to 30 seconds");
  }
  if (name === "film") {
    const film = /^(.+?\.mp4)(?:\s+(\d+),(\d+),(\d+),(\d+))?(?:\s+for\s+(\d+(?:\.\d+)?))?\s*:\s+(.+)$/i.exec(rest);
    if (!film) return bad("film needs a .mp4 file, a colon and the steps to film, like film menu.mp4: click 300,900");
    if (platform !== "win32") return bad("film is for Windows, since it takes the window by its handle there");
    const texts = film[7].split(/\s+;\s+/),
      acts = texts.map((text) => stepOf(text, platform)),
      wrong = acts.findIndex((act) => act.error || !(act.name === "wait" || PRESSES.has(act.name)));
    if (wrong >= 0) return bad(acts[wrong].error ?? `${texts[wrong]} can't be filmed`);
    return {
      name,
      file: film[1],
      acts,
      texts,
      seconds: Number(film[6] ?? 1),
      ...(film[2] && { part: film.slice(2, 6).map(Number) }),
    };
  }
  if (name === "first") {
    const [, folder, theme, side, reader] = /^(.+) (dark|light) (open|folded) (\w+)$/.exec(rest) ?? [];
    return READERS.has(reader) || ["all", "none"].includes(reader)
      ? { name, folder, theme, folded: side === "folded", reader }
      : bad("first needs a folder, dark or light, open or folded and a reader");
  }
  if (name === "hold") {
    const seconds = Number(words[0]),
      reader = words[1];
    return seconds >= 0 && seconds <= 30 && words.length <= 2 && (!reader || READERS.has(reader))
      ? { name, seconds, ...(reader && { reader }) }
      : bad("hold takes up to 30 seconds and an optional reader, and 0 ends it");
  }
  if (name === "corners") {
    if (platform !== "win32") return bad("corners is for a private window on Windows");
    return !rest || /\.png$/i.test(rest) ? { name, file: rest || null } : bad("corners takes a .png file or nothing");
  }
  if (name === "close") return rest ? bad("close takes nothing") : { name };
  return bad("no such step");
}

// Herdr's settings with what such a step asks for. Our layout is `tc`, and Pane gaps is one of its options.
export const withLook = (settings, { theme, on, times }) => ({
  ...settings,
  ...(theme && { appearance: theme }),
  ...(times && { zoom: times }),
  ...(on !== undefined && {
    layouts: { ...settings.layouts, tc: { ...settings.layouts?.tc, pane_gaps: on } },
  }),
});

export function cut({ width, height, data }, [x, y, w, h]) {
  const wide = Math.min(w, width - x),
    tall = Math.min(h, height - y);
  if (wide < 1 || tall < 1) throw new Error(`${x},${y} is outside the window, which is ${width} by ${height}`);
  const out = Buffer.alloc(wide * tall * 4);
  for (let row = 0; row < tall; row++)
    data.copy(out, row * wide * 4, ((y + row) * width + x) * 4, ((y + row) * width + x + wide) * 4);
  return { width: wide, height: tall, data: out };
}

// A restored size can be hundreds of pixels off. Ask the window itself, on both sides of a fresh shot.
async function measure(home, ask, allowOverlays = false) {
  const { layout, overlays, floats } = JSON.parse(ask("status"));
  if (layout !== "tc" || (!allowOverlays && (overlays?.length || Object.keys(floats ?? {}).length)))
    throw new Error("named shots need the tc layout with nothing over it");
  const id = randomBytes(16).toString("hex"),
    file = join(home, `measure-${id}.json`);
  writeFileSync(file, "", { flag: "wx" });
  try {
    ask("do", `tc-tabs.measure=${id}`);
    for (const end = Date.now() + 3000; Date.now() < end;) {
      const reply = readFileSync(file, "utf8");
      if (reply) return reply;
      await new Promise((done) => setTimeout(done, 20));
    }
    throw new Error("the tab row didn't report the live window size");
  } finally {
    rmSync(file, { force: true });
  }
}

// Check before starting the recorder and again on the handle we write, in case the file changed during filming.
function filmNotes(file, timing) {
  const notes = file.replace(/\.mp4$/i, ".json"),
    was = lstatSync(notes, { throwIfNoEntry: false }),
    conflict = new Error(`${notes} already exists. Pick a new film name.`);
  if (!was) {
    if (timing) writeFileSync(notes, timing, { flag: "wx" });
    return;
  }
  if (!was.isFile() || was.nlink !== 1) throw conflict;
  const fd = openSync(notes, "r+");
  try {
    const text = readFileSync(fd, "utf8");
    try {
      if (!Array.isArray(JSON.parse(text)?.marks)) throw conflict;
    } catch {
      throw conflict;
    }
    if (timing) {
      const bytes = Buffer.from(timing);
      let at = 0;
      while (at < bytes.length) at += writeSync(fd, bytes, at, bytes.length - at, at);
      ftruncateSync(fd, at);
    }
  } finally {
    closeSync(fd);
  }
}

export async function filmStep({ file, part, acts, texts, seconds }, startRecording, actOf) {
  filmNotes(file);
  mkdirSync(dirname(resolve(file)), { recursive: true });
  const { stop, began } = await startRecording({ part, file });
  const marks = [];
  try {
    for (const [i, act] of acts.entries()) {
      marks.push({ at: Date.now() - began, step: texts[i] });
      if (act.name === "wait") await new Promise((done) => setTimeout(done, act.seconds * 1000));
      else await actOf(act)?.();
    }
    await new Promise((done) => setTimeout(done, seconds * 1000));
  } finally {
    await stop();
  }
  filmNotes(file, JSON.stringify({ part, marks }, null, 2));
  return marks;
}

function savePng(file, png) {
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, png);
}

async function saveShot({ file, part }, getFrame, home, ask) {
  const named = typeof part === "string",
    before = named && (await measure(home, ask));
  let png = getFrame();
  if (named) {
    if (before !== (await measure(home, ask))) throw new Error("the window changed during the shot");
    const { width, height, row, tabs, side } = JSON.parse(before),
      frame = decodePng(png),
      scale = frame.width / width;
    if (
      ![width, height, row, tabs, side].every((n) => Number.isFinite(n) && n > 0) ||
      row >= width ||
      tabs >= height ||
      Math.abs(width - row - side) > 1 ||
      Math.abs(height * scale - frame.height) > 1
    )
      throw new Error("the live panel sizes don't match the window");
    // Round into the requested panel so even a fractional edge can't include the next pane.
    const left = Math.ceil(Math.max(side, width - row) * scale);
    part =
      part === "tc-side" || part === "sidebar"
        ? [0, 0, Math.floor(Math.min(side, width - row) * scale), frame.height]
        : [left, 0, frame.width - left, Math.floor((tabs * frame.height) / height)];
    png = encodePng(cut(frame, part));
  } else if (part) png = encodePng(cut(decodePng(png), part));
  savePng(file, toolPng(png, "win.mjs"));
}

function photoScale(photo, panel, settings) {
  // The viewport includes app zoom. Only the photo also includes the display scale.
  const zoom = settings.zoom ?? 1,
    density = photo.width / panel.width,
    scale = density * zoom;
  if (!(scale > 0 && Number.isFinite(scale)) || !(Math.abs(panel.height * density - photo.height) <= 1))
    throw new Error("the live panel sizes don't match the window");
  return scale;
}

export function liveBoxes(photo, shapes, panel, settings) {
  const zoom = settings.zoom ?? 1,
    scale = photoScale(photo, panel, settings),
    boxes = roundInPhoto(photo, boxesIn(photo, shapes, scale), ROUND, scale)
      .filter(({ line }) => !line)
      .map(({ box, ...shape }) => ({
        ...shape,
        box: { left: box.left / scale, top: box.top / scale, right: box.right / scale, bottom: box.bottom / scale },
      }));
  // The sidebar's own is painted in slices by two panels and is no box (shared/frame.js).
  if (settings.layouts?.tc?.pane_gaps && panel.side > 0)
    boxes.push({
      says: "the sidebar",
      half: ROUND,
      corners: Array(4).fill(ROUND),
      cut: Array(4).fill(false),
      box: { left: FRAME, top: FRAME, right: panel.side / zoom, bottom: photo.height / scale - FRAME },
    });
  return boxes;
}

// Each box of every panel in a color of its own, for one photo. A theme change makes every panel draw again.
export async function cornersStep({ file }, { home, ask, getFrame, measurePanel }) {
  const mod = `${home}/mods/tc-tabs`,
    own = readFileSync(`${mod}/main.js`),
    settings = `${home}/settings.json`,
    layout = `${home}/layouts/tc.json`,
    veiled = readFileSync(layout, "utf8"),
    was = readFileSync(settings, "utf8"),
    other = JSON.parse(was).appearance === "light" ? "dark" : "light";
  try {
    cpSync(join(here, "parts/tc-parts/box-colors.js"), `${mod}/box-colors.js`);
    writeFileSync(`${mod}/own.js`, own);
    cpSync(join(here, "parts/live-boxes.js"), `${mod}/main.js`);
    writeFileSync(layout, veiled.replace(/("veil": )[\d.]+/g, "$10")); // Over a pane you aren't in, where no color would be its own.
    await ask({ on: true });
    writeFileSync(settings, JSON.stringify(withLook(JSON.parse(was), { theme: other }), null, 2));
    const png = getFrame(),
      { shapes, viewport } = await ask({ tell: true });
    if (file) savePng(file, png);
    const photo = decodePng(png),
      look = JSON.parse(was);
    let panel = viewport ?? photo;
    if (look.layouts?.tc?.pane_gaps) {
      try {
        const measured = JSON.parse(await measurePanel());
        photoScale(photo, measured, look);
        panel = measured;
      } catch {
        // The tab row can be busy. Its sidebar width is optional for the rest of the photo.
      }
    }
    const scale = photoScale(photo, panel, look),
      boxes = liveBoxes(photo, shapes, panel, look);
    const found = [
      ...misfits(boxes).map((one) => ({ box: one.inner.box, says: cornerSays(one) })),
      ...tight(boxes).map((one) => ({ box: one.inner.box, says: tightSays(one) })),
    ];
    console.log(`  ${shapes.length} boxes, ${found.length} that don't fit`);
    for (const { box, says } of found)
      console.log(`  at ${Math.round(box.left * scale)},${Math.round(box.top * scale)}: ${says}`);
  } finally {
    await ask({ on: false }).catch(() => {});
    writeFileSync(settings, was);
    writeFileSync(layout, veiled);
    writeFileSync(`${mod}/main.js`, own);
    for (const name of ["own.js", "box-colors.js"]) rmSync(`${mod}/${name}`, { force: true });
  }
}

async function realShot(step) {
  const temp = tempFolder("herdr-real-"),
    frame = join(temp, "frame.png"),
    home = process.env.HERDR_APP_HOME || join(homedir(), ".config/herdr-app"),
    ask = (...args) =>
      execFileSync(process.env.HERDR_APP || "herdr-app", args, { encoding: "utf8", windowsHide: true });
  try {
    await saveShot(
      step,
      () => {
        ask("shot", frame);
        return readFileSync(frame);
      },
      home,
      ask,
    );
    return 0;
  } catch (error) {
    console.error(`win.mjs: ${error.message.trim()}`);
    return 1;
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

// A layout is read at startup. Only panel edits can take the shortcut of copying files into a running window.
export function layoutFor(open, previous, layout) {
  if (open && previous === layout) return { reuse: true, request: "" };
  return { reuse: false, request: layout ? "1" : open || previous ? "installed" : "" };
}

// When anything a panel is made of was last saved.
function savedAt() {
  let last = statSync(join(here, "badge.mjs")).mtimeMs;
  for (const folder of ["shared", ...panels().map((mod) => `mods/${mod}`)])
    for (const entry of readdirSync(join(here, folder), { withFileTypes: true }))
      if (entry.isFile() && !/\.test\./.test(entry.name))
        last = Math.max(last, statSync(join(here, folder, entry.name)).mtimeMs);
  return last;
}

const real = (path) => {
  try {
    return slash(realpathSync.native(path)).toLowerCase();
  } catch {
    return slash(resolve(path)).toLowerCase();
  }
};
// Puts what differs of these panels in a window's `home`, a file before the ones that import it, and says which panels had any. Null, and
// nothing is put there, when something else of one differs too, like a picture or a script, which try.sh sees to.
export function putIn(mods, home, root = here) {
  const copies = [],
    differs = (from, to) => !existsSync(to) || !readFileSync(from).equals(readFileSync(to));
  for (const mod of mods) {
    const own = join(root, "mods", mod),
      drawn = drawnWith(mod, { root });
    for (const file of [...drawn].reverse()) {
      const pair = [join(root, file), join(home, mod, file.replace(`mods/${mod}/`, ""))];
      if (differs(...pair)) copies.push([mod, ...pair]);
    }
    const others = readdirSync(own, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !/\.test\./.test(entry.name) && !drawn.has(`mods/${mod}/${entry.name}`))
      .map(({ name }) => [join(own, name), join(home, mod, name)]);
    if (mod === "tc-side") others.push([join(root, "badge.mjs"), join(home, mod, "badge.mjs")]);
    if (others.some((pair) => differs(...pair))) return null;
  }
  for (const [, from, to] of copies) {
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(from, to);
  }
  return [...new Set(copies.map(([mod]) => mod))];
}

// Whether a call goes on in the session's window `mine`, and whether it's on made-up data. One in the Linux always is, so a call that has to
// move from there to Windows is too.
export function goesOn(mine, asksDemo, fitsThere) {
  const demo = asksDemo || mine?.demo || false;
  return { kept: mine && mine.demo === demo && (!mine.linux || fitsThere) ? mine : null, demo };
}

async function main(args) {
  if (args.includes("--real")) {
    const step = args.length === 2 && args[0] === "--real" && stepOf(args[1]);
    if (step.name === "shot" && step.after === undefined) return realShot(step);
    console.error('usage: node herdr-app/win.mjs --real "shot file.png tc-side"');
    return 2;
  }
  const demoFlag = args.includes("--heavy") ? "heavy" : args.includes("--demo"),
    texts = args.filter((arg) => arg !== "--demo" && arg !== "--heavy"),
    steps = texts.map((text) => stepOf(text)),
    wrong = steps.flatMap(({ error, name, after }, i) =>
      name === "shot" && after !== undefined && !steps.slice(0, i).some((one) => PRESSES.has(one.name))
        ? [`"${texts[i]}" has no press before it to count from`]
        : (error ?? []),
    );
  if (!demoFlag && steps.some(({ name }) => name === "first")) wrong.push("first needs --demo");
  if (!steps.length || wrong.length) {
    console.error(
      `win.mjs: ${wrong.join("\n") || "it needs at least one step"}\nusage: node herdr-app/win.mjs [--demo|--heavy] <step>..., where the steps are at the top of that file`,
    );
    return 2;
  }
  const lent = lending(),
    { owner } = me(),
    mine = lent.mine(owner, process.pid);
  if (mine?.busy) {
    console.error(
      "win.mjs: another call of yours is at work in the window, so wait for its end or put the steps in one call",
    );
    return 1;
  }
  if (!mine && steps[0].name === "close") return 0; // It has been given back.
  const { kept, demo: onDemo } = goesOn(mine, demoFlag, fits(steps));
  if (mine?.linux && !kept) console.log("This can't be done in the Linux, so a new window opens on Windows.");
  if (mine && !kept) lent.letGo(mine.dir); // On other content it's opened anew, and `take` closes this one first.
  const got =
      kept ??
      (await take((turn) => slash(join(folder(), `bed-${turn}`)), {
        bed: true,
        demo: onDemo,
        linux: onDemo && fits(steps),
        holder: process.pid,
      })),
    { dir: at, demo } = got,
    home = `${at}/home`,
    made = `${at}/demo`,
    loadedFile = join(at, "loaded.json");
  let off = null;
  if (got.linux) {
    try {
      mkdirSync(at, { recursive: true });
      if (!kept)
        console.log("This window is in the Linux on this PC. TRY_LINUX=0 before the command opens one on Windows.");
      return await driveInLinux({ turn: got.turn, texts, steps, fresh: !kept, demo });
    } catch (error) {
      if (!(error instanceof NotThere)) throw error;
      off = error.fallback;
    } finally {
      writeFileSync(`${at}/used`, "");
      if (off || steps.at(-1).name === "close") lent.give(at, true);
      else lent.letGo(at);
    }
    console.error(`win.mjs: ${off}`);
    process.env.TRY_LINUX = "0";
    return main([demo === "heavy" ? "--heavy" : "--demo", ...texts]);
  }
  try {
    // One nobody looked after, as when the PC slept, can still be there.
    if (!kept && existsSync(`${at}/app.pid`))
      execFileSync(bash, [`${slash(here)}/try.sh`, "down", at], {
        stdio: ["ignore", "ignore", "inherit"],
        windowsHide: true,
      });
    if (!kept)
      for (const old of [loadedFile, made, `${at}/space`])
        rmSync(old, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    return await drive({ steps, texts, at, home, made, demo, loadedFile });
  } finally {
    lent.letGo(at);
  }
}

async function drive({ steps, texts, at, home, made, demo, loadedFile }) {
  const app = process.env.HERDR_APP || "herdr-app",
    set = demo === "heavy" ? "heavy" : "after",
    env = {
      ...process.env,
      TRY_SHOW: process.env.TRY_SHOW || "away",
      HERDR_APP_NO_SOUND: "1",
      HERDR_APP_HOME: home,
      TRY_FRESH: "1",
    };
  delete env.TRY_REAL_SPACES;
  if (demo) {
    Object.assign(env, {
      TRY_SOURCE_HOME: process.env.TRY_SOURCE_HOME ?? slash(join(homedir(), ".config/herdr-app")),
      XDG_STATE_HOME: process.env.XDG_STATE_HOME ?? slash(join(homedir(), ".local/state")),
      TRY_FOLDER: `${made}/Developer/shop`,
      GH_CONFIG_DIR: `${made}/.config/gh`,
      TRY_SESSIONS: sessionsIn(process.env),
      HOME: made,
      USERPROFILE: made,
    });
    for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST"]) delete env[name];
  }
  const node = (...args) => execFileSync(process.execPath, args, { env, encoding: "utf8", windowsHide: true }),
    tryIt = (...args) =>
      new Promise((done, fail) =>
        execFile(
          bash,
          [`${slash(here)}/try.sh`, ...args],
          { env, encoding: "utf8", windowsHide: true },
          (error, out, err) => {
            tellCrash(err);
            if (error) fail(new Error(err || out || error.message));
            else done(out);
          },
        ),
      ),
    herdr = (...args) => {
      try {
        return execFileSync(app, args, { env, encoding: "utf8", windowsHide: true, stdio: "pipe" });
      } catch (error) {
        throw new Error(`herdr-app ${args.join(" ")}: ${error.stderr || error.message}`);
      }
    };
  const up = () => {
    try {
      return JSON.parse(herdr("status"));
    } catch {
      return null;
    }
  };

  const temp = tempFolder("herdr-win-"),
    frameFile = join(temp, "frame.png");
  const shoot = () => {
    herdr("shot", frameFile);
    return readFileSync(frameFile);
  };
  let last = null, // The frame the last step ended on, so the next needs no shot of its own to compare with.
    timed = false, // Whether the step at work is followed by a shot at a time of its own.
    pressed = 0;
  const drawn = (before, more = {}) => {
    const got = settle({ shoot, now: () => Date.now(), quietMs: QUIET, before, ...more });
    if (got.empty) console.log("  what it opened is still empty after 10 seconds");
    else if (!got.settled) console.log("  it kept changing for 10 seconds, so what follows is of a page still moving");
    last = got.png;
    return got;
  };
  const press = async (act, more) => {
    const before = last ?? shoot();
    const said = await act();
    pressed = Date.now();
    if (timed) {
      last = null;
      return said;
    }
    if (!drawn(before, more).changed) console.log("  nothing on the page changed by more than a small mark");
    return said;
  };

  let mover = null;
  const releasePointer = () => {
    mover?.stdin.end();
    mover?.kill();
    mover = null;
  };
  const point = async (line) => {
    if (!mover) {
      const program = pointerFor(readFileSync(`${at}/app.pid`, "utf8").match(/\d+/)[0]);
      if (!program)
        throw new Error("a Mac asks the person before a program may move the pointer, so this step isn't for a Mac");
      mover = spawn(...program, { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
      mover.ended = new Promise((_, fail) => {
        for (const from of [mover, mover.stdin]) from.once("error", fail);
        mover.once("exit", () => fail(new Error("the pointer's script ended")));
      });
      mover.ended.catch(() => {});
      await heard();
      await tell("active"); // Herdr shows no hover in a window it takes for one behind another.
    }
    return tell(line);
  };
  const frame = () => new Promise((done) => setTimeout(done, 40));
  const heard = () => Promise.race([mover.ended, new Promise((done) => mover.stdout.once("data", done))]),
    tell = (line) => {
      const done = heard();
      mover.stdin.write(`${line}\n`);
      return done;
    };

  // What one of the presses does, or null for a setting that is so already.
  const actOf = (step) => {
    const { name } = step,
      spot = step.at?.join(" ");
    if (name === "do") return () => herdr("do", ...step.args);
    if (name === "agent") {
      if (!demo) throw new Error("agent is for made-up data, so give it --demo");
      const kind = { name: step.who, says: step.states, line: "Looking at the order page", where: "shop" };
      return () => start(coreOf(at), made, [kind]);
    }
    if (["click", "right", "middle"].includes(name)) {
      const [down, up] = name === "click" ? ["down", "up"] : [`${name}-down`, `${name}-up`];
      return async () => {
        await point(spot); // It has to be there first, as a hand's is.
        await point(`${down} ${spot}`);
        await point(`${up} ${spot}`);
      };
    }
    if (name === "double")
      return async () => {
        for (const line of [spot, `down ${spot}`, `up ${spot}`, `down ${spot}`, `up ${spot}`]) await point(line);
      };
    if (name === "drag")
      return async () => {
        const [[x, y], [toX, toY]] = [step.at, step.to];
        await point(`${x} ${y}`);
        await frame();
        await point(`down ${x} ${y}`);
        // Herdr takes a press and each move a frame later, so a hand's pace, not all at once.
        for (const part of [0.1, 0.4, 0.7, 1]) {
          await frame();
          await point(`${Math.round(x + (toX - x) * part)} ${Math.round(y + (toY - y) * part)}`);
        }
        await frame();
        await point(`up ${toX} ${toY}`);
      };
    if (name === "move") return () => point(spot);
    if (["ctrl-move", "ctrl-click", "down", "up"].includes(name)) return () => point(`${name} ${spot}`);
    if (name === "wheel") return () => point(`wheel ${spot} ${step.by}`);
    if (name === "type") return () => point(`type ${step.words}`);
    if (name === "key") return () => point(`key ${step.key}`);
    if (name === "size") return () => point(`size ${step.size.join(" ")}`);
    if (step.pick) return () => pickTheme(home, step.pick);
    const file = `${home}/settings.json`,
      was = JSON.parse(readFileSync(file, "utf8")),
      now = withLook(was, step);
    return JSON.stringify(now) === JSON.stringify(was) ? null : () => writeFileSync(file, JSON.stringify(now, null, 2));
  };
  const film = async (step) => {
    const { file, part } = step,
      marks = await filmStep(
        step,
        async (options) => record({ ...options, handle: String(await point("handle")).trim() }),
        actOf,
      );
    last = null;
    pressed = Date.now();
    for (const line of saysOf(await jumpsIn(file), { part, marks })) console.log(`  ${line}`);
  };

  const corners = async (step) => {
    let n = Date.now();
    const ask = async (more) => {
      const out = `${home}/boxes-out-${++n}.json`;
      writeFileSync(`${home}/boxes.json`, JSON.stringify({ n, ...more }));
      for (const end = Date.now() + 10_000; Date.now() < end; await new Promise((done) => setTimeout(done, 30)))
        try {
          const said = JSON.parse(readFileSync(out, "utf8"));
          rmSync(out, { force: true });
          return said;
        } catch {
          /* Not there yet, or half written. */
        }
      throw new Error("the panels didn't answer with their boxes");
    };
    // A strip over a pane only knows where it is once the pointer has moved, and is square till then (mods/tc-pane).
    if (!mover) {
      await point("2 2");
      await frame();
      await point("3 2");
    }
    try {
      await cornersStep(step, {
        home,
        ask,
        getFrame: () => drawn(null, { quietMs: QUIET_NEW }).png,
        measurePanel: () => measure(home, herdr, true),
      });
    } finally {
      last = null;
    }
  };

  // What Herdr's own check says is wrong with a panel, or null. One that failed is checked by the next call too, until it's fine.
  let checks = [];
  const checked = (mod) =>
    new Promise((done) =>
      execFile(app, ["check", `${home}/mods/${mod}`], { env, encoding: "utf8", windowsHide: true }, (error, out, err) =>
        done(error || /WARN/.test(out) ? { mod, says: `${mod}: ${`${out}${err}`.trim() || error.message}` } : null),
      ),
    );

  // Opens it, or loads what was saved since, and says which.
  const fresh = async (named = [], first) => {
    let loaded = { at: 0, mods: [], failed: [] };
    try {
      loaded = JSON.parse(readFileSync(loadedFile, "utf8"));
    } catch {
      /* A new folder. */
    }
    const changed = changedFiles() ?? [],
      mods = [...new Set([...loaded.mods, ...changedPanels(changed), ...named])].sort(),
      saved = savedAt(),
      open = up(),
      layout = layoutVersion(changed),
      { reuse: same, request } = layoutFor(open, loaded.layout, layout),
      reuse = same && !first,
      stale = saved > loaded.at || mods.length > loaded.mods.length || loaded.failed.length > 0;
    if (reuse && !stale) return;
    if (open && !reuse) {
      releasePointer();
      last = null;
      // Only an explicit repeat of the demo on the same layout may restart it. try.sh checks layout changes first.
      if (first && same) {
        herdr("do", "window.close");
        const until = Date.now() + 10000;
        while (up()) {
          if (Date.now() >= until) throw new Error("window did not close");
          await new Promise((done) => setTimeout(done, 50));
        }
        delete env.TRY_FRESH;
      }
    }
    if (demo && !existsSync(made)) {
      node(join(here, "photos-demo.mjs"), made);
      if (demo === "heavy") node(join(here, "photos-demo.mjs"), "heavy", made);
    }
    const before = reuse ? (last ?? shoot()) : null;
    mkdirSync(at, { recursive: true });
    // Panels that are in the window from here already need only what was saved since, and try.sh looks at a hundred files for it, which
    // took half a minute on a full PC (2026-12-24). Its check goes on beside the steps, since a panel that isn't on screen shows no error.
    const put = reuse && mods.length === loaded.mods.length ? putIn(mods, `${home}/mods`) : null;
    const looked = put ? [...new Set([...put, ...loaded.failed])] : [];
    if (put) {
      // It isn't what passed any more, or try.sh would skip its check the next time.
      for (const mod of looked) rmSync(`${home}/try-safe/passed-${mod}`, { force: true });
      checks = looked.map(checked);
    } else {
      // Noted first: one that fails its check is in the window all the same, and needs its fix there too.
      writeFileSync(loadedFile, JSON.stringify({ at: loaded.at, layout: loaded.layout, mods, failed: mods }));
      env.TRY_LAYOUT = request;
      if (first) {
        const hold = first.reader === "none" ? "0" : first.reader === "all" ? "3" : `3:${first.reader}`;
        env.TRY_FIRST = JSON.stringify({ theme: first.theme, folded: first.folded, hold, yesterday: !env.TRY_FRESH });
        env.TRY_FIRST_SET = set;
        env.TRY_LATE_SESSIONS = first.reader === "sessions" ? "1" : "";
        mkdirSync(first.folder, { recursive: true });
      }
      const opened = await tryIt("up", at, ...mods.map((mod) => `${slash(here)}/mods/${mod}`));
      if (first) {
        const aged = opened.match(/^Aged demo summaries: .+$/m);
        if (aged) console.log(`  ${aged[0]}`);
        // try.sh returns after the window appears. Start taking frames as soon as its guard answers.
        const until = Date.now() + 60000;
        while (!existsSync(`${home}/try-safe/ready`) && Date.now() < until)
          await new Promise((done) => setTimeout(done, 50));
        if (!existsSync(`${home}/try-safe/ready`)) throw new Error("the private window's guard did not start");
        writeFileSync(join(first.folder, "00000.png"), shoot());
        const movie =
          process.platform === "win32" &&
          (await record({
            handle: String(await point("handle")).trim(),
            file: join(first.folder, "home.mp4"),
          }));
        const began = Date.now();
        try {
          herdr("do", "tc-docs.page=home");
          while (Date.now() - began < 4000) {
            const png = shoot();
            writeFileSync(join(first.folder, `${String(Date.now() - began).padStart(5, "0")}.png`), png);
          }
        } finally {
          if (movie) await movie.stop();
        }
        // The session list itself is synchronous. Let a window without sessions meet them after the hold.
        if (env.TRY_LATE_SESSIONS) {
          node(join(here, "stand-ins.mjs"), "start", at, made, set);
          writeFileSync(join(first.folder, "sessions.png"), drawn(null).png);
        }
        const delayed = `${home}/try-safe/delayed`;
        if (
          first.reader !== "none" &&
          (!existsSync(delayed) || !readFileSync(delayed, "utf8").split("\n").includes(first.reader))
        )
          console.log(`  no ${first.reader} read was held in four seconds`);
      }
      await tryIt("wait", at, "60");
    }
    if (demo && !reuse && !first) node(join(here, "stand-ins.mjs"), "start", at, made, set);
    writeFileSync(loadedFile, JSON.stringify({ at: saved, layout, mods, failed: looked }));
    drawn(before, { quietMs: QUIET_NEW });
    console.log(`${reuse ? "loaded" : "opened with"} ${mods.join(", ") || "the installed panels"}`);
  };

  try {
    for (const [i, step] of steps.entries()) {
      const began = Date.now();
      timed = steps[i + 1]?.after !== undefined;
      if (step.name === "close") {
        releasePointer();
        await tryIt("down", at);
        env.TRY_FRESH = "1";
        delete env.TRY_FIRST;
        delete env.TRY_LATE_SESSIONS;
        last = null;
      } else {
        if (step.name === "first") {
          await fresh(["tc-docs", "tc-side", "tc-search"], step);
        } else if (i === 0 || step.name === "open") await fresh(step.mods);
        writeFileSync(`${at}/used`, ""); // So it doesn't close itself as unused (try-safe/idle.mjs).
        const { name } = step;
        if (PRESSES.has(name)) {
          const does = actOf(step);
          if (does)
            await press(
              does,
              name === "do" && /^(tab|pane|space)\.(new|split)$/.test(step.args[0])
                ? { quietMs: QUIET_NEW }
                : ["theme", "gaps", "zoom"].includes(name)
                  ? { firstMs: 4000 }
                  : {},
            );
        } else if (name === "wait") await new Promise((done) => setTimeout(done, step.seconds * 1000));
        else if (name === "film") await film(step);
        else if (name === "corners") await corners(step);
        else if (name === "still")
          drawn(null, { quietMs: step.seconds * 1000, timeoutMs: step.seconds * 1000 + 10_000 });
        else if (name === "hold") herdr("do", `try-safe.hold=${step.seconds}${step.reader ? `:${step.reader}` : ""}`);
        else if (name === "shot") {
          if (step.after !== undefined) {
            await new Promise((done) => setTimeout(done, pressed + step.after * 1000 - Date.now()));
            last = null;
          }
          const at = Date.now();
          await saveShot(
            step,
            () => (typeof step.part === "string" || step.after !== undefined ? shoot() : (last ?? drawn(null).png)),
            home,
            herdr,
          );
          if (at - pressed > step.after * 1000 + 100)
            console.log(`  taken ${((at - pressed) / 1000).toFixed(1)}s after`);
        }
      }
      console.log(`${texts[i]} (${((Date.now() - began) / 1000).toFixed(1)}s)`);
    }
    const failed = (await Promise.all(checks)).filter(Boolean);
    if (checks.length)
      writeFileSync(
        loadedFile,
        JSON.stringify({ ...JSON.parse(readFileSync(loadedFile, "utf8")), failed: failed.map(({ mod }) => mod) }),
      );
    let shown = [];
    if (steps.at(-1).name !== "close")
      for (const began = Date.now(); ; await new Promise((done) => setTimeout(done, 200))) {
        shown = up()?.errors ?? ["the window is gone"];
        if (!shown.length || Date.now() - began > 3000) break; // An error from before a fix goes once the panel has loaded again.
      }
    const errors = [...shown, ...failed.map(({ says }) => says)];
    if (!errors.length) return 0;
    console.error(
      `win.mjs: this went wrong:\n${errors.map((one) => (typeof one === "string" ? one : JSON.stringify(one, null, 2))).join("\n")}`,
    );
  } catch (error) {
    console.error(`win.mjs: ${error.message.trim()}`);
  } finally {
    releasePointer();
    rmSync(temp, { recursive: true, force: true });
  }
  return 1;
}

if (process.argv[1] && basename(process.argv[1]) === "win.mjs") process.exitCode = await main(process.argv.slice(2));
