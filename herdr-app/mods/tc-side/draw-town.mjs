// Draws the town on the card behind "48 shipped today" (shipped-card.js), which town-picture.js runs with Node as something ships:
//
//   node draw-town.mjs '{ "folder", "key", "theme", "now", "beats", "most", "rows": [{ "id", "at", "app" }], "fresh": [id], "launches", "crew": [app] }'
//
// It says { drawn }, with what it `lacks` when a launch had to do without its parts, { waits: <why> } for what passes by itself, `soon` or not, or { fails: <why> }, `never` to be tried again today. The folder ends up with the last few pictures and
// town.json, which says what each of them shows. It runs beside your work, so it takes the graphics card a few milliseconds at a time,
// goes behind every other program for the processor, and leaves it for later on battery or while memory is short.

import { execFile } from "node:child_process";
import {
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { constants, homedir, setPriority } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { HOLIDAYS } from "../tc-docs/holidays.js";
import { memoryNow } from "./machine.mjs";
import { BLOCK, DRAWING, SAYS, seasonOf, skyAt, townOf } from "./town.js";
import { build, rocketOf } from "./town-blocks.mjs";
import { BOX } from "./town-box.mjs";
import { alone, heaven, packed, photograph, setting, shader } from "./town-light.mjs";

export const LIST = "town.json";
const KEPT = 4; // Pictures, for a theme that's switched back and one that a card still shows.
const FULL = 85; // Percent of memory. A drawing takes about half a gigabyte for a few seconds.
const SHARP = 4; // Pixels of a picture for each block, so a screen with two for each px has them all.
const ROUNDS = 64, // How many times light is followed through all of it. Fewer leave grain in the shadows.
  SLICE_MS = 4, // Of the graphics card at a time, a quarter of a frame, so anything else that draws gets its turn.
  IN_A_ROW = 6, // Of those before it rests.
  MOST_MS = 25_000, // Then it makes do with the rounds it has.
  BRIEF_MS = 10_000; // For what's only seen for a second, until the launch is over, with half the rounds.
const BEHIND = 0.17; // How bright the sky can be behind white words, so they stand out 4.7 to 1.
const LAUNCH_MS = 22_000, // For a launch's own pictures together.
  DEADLINE_MS = 80_000; // For all of it, or a browser that hangs would stay.
const LOCKED_MS = 90_000; // Longer than that, so a lock this old is from one that was stopped.

// Whether this computer runs on its battery. One that can't say is taken to be plugged in.
export async function onBattery(platform = process.platform, run = promisify(execFile)) {
  const how = {
    win32: [
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Add-Type -AssemblyName System.Windows.Forms; [string][System.Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus",
      ],
      /offline/i,
    ],
    darwin: ["pmset", ["-g", "batt"], /'Battery Power'/],
  }[platform];
  if (!how) return false;
  const [command, args, says] = how;
  return says.test((await run(command, args, { windowsHide: true, timeout: 10_000 }).catch(() => null))?.stdout ?? "");
}

export function listIn(folder) {
  try {
    const { pictures } = JSON.parse(readFileSync(join(folder, LIST), "utf8"));
    return Array.isArray(pictures) ? pictures : [];
  } catch {
    return [];
  }
}
// Written whole and then put in place, so a card never reads half of one.
function put(folder, name, what) {
  const next = join(folder, `${name}.${process.pid}`);
  writeFileSync(next, what);
  renameSync(next, join(folder, name));
}

// One drawing at a time, whichever window asked for it. Gives what lets the next one in, or null while another draws.
export function locked(folder, now = Date.now()) {
  const lock = join(folder, "drawing"),
    mine = String(process.pid);
  try {
    if (now - statSync(lock).mtimeMs > LOCKED_MS) rmSync(lock, { force: true });
  } catch {}
  try {
    writeFileSync(lock, mine, { flag: "wx" });
    return () => {
      try {
        if (readFileSync(lock, "utf8") === mine) rmSync(lock);
      } catch {}
    };
  } catch {
    return null;
  }
}

function within(ms, work) {
  let late = null;
  return Promise.race([
    work,
    new Promise((_, fail) => {
      late = setTimeout(() => fail(new Error("it took too long")), ms);
    }),
  ]).finally(() => clearTimeout(late));
}

export async function drawTown(
  asked,
  { launch, memory = memoryNow, battery = onBattery, rounds = ROUNDS, launchMs = LAUNCH_MS, deadline = DEADLINE_MS },
) {
  const { folder, key, theme, now, beats, most, rows, fresh = [], launches = false, crew = [] } = asked;
  mkdirSync(folder, { recursive: true });
  const has = () => listIn(folder).some((one) => one.key === key);
  if (has()) return { drawn: key };
  const done = locked(folder);
  if (!done) return { waits: "another window draws it", soon: true };
  let browser = null;
  const draw = async () => {
    if (has()) return { drawn: key };
    if ((await memory()) >= FULL) return { waits: "memory is short" };
    if (await battery()) return { waits: "on battery" };
    const scene = townOf({ rows, now, beats, most }),
      sky = skyAt(now),
      wears = HOLIDAYS.find(({ on }) => on(new Date(now)))?.name ?? null,
      how = { fresh: new Set(fresh), crew, wears, season: seasonOf(now), isDay: sky === "day" },
      built = build(scene, how),
      goesUp = launches && scene.pad !== null;
    browser = await launch({ width: 800, height: 600, waits: 20_000 });
    const { cdp } = await browser.newPage();
    const shoot = async (built, more = {}, told = setting(scene, built, sky, theme, SHARP)) => {
      const all = {
        shader,
        heaven,
        told,
        rounds,
        quality: 0.92,
        sliceMs: SLICE_MS,
        inARow: IN_A_ROW,
        mostMs: MOST_MS,
        box: [BOX.wide, BOX.tall, built.deep],
        blocks: packed(built.blocks),
        lights: built.lights,
        twice: false,
        words: [SAYS.left, SAYS.top, SAYS.wide, SAYS.high].map((px) => (px * SHARP) / BLOCK),
        mostBehind: BEHIND,
        ...more,
      };
      const { fails, ...took } = await cdp.evaluate(`(${photograph})(${JSON.stringify(all)})`, all.mostMs + 30_000);
      if (fails) throw Object.assign(new Error(fails), took);
      return took;
    };
    const { shots, ...took } = await shoot(built, { twice: fresh.length > 0 && !goesUp }),
      files = { file: shots[0], before: shots[1], ready: null, rocket: null };
    // The town right before the launch, whose new windows are the dark ones then, and the rocket alone.
    const parts = async () => {
      const brief = { rounds: rounds / 2, mostMs: BRIEF_MS, shaded: took.shade },
        [ready, before] = (await shoot(build(scene, { ...how, isReady: true }), { ...brief, twice: true })).shots;
      if (most) return { ready, before };
      const one = rocketOf(scene, built),
        [rocket] = (await shoot(one, brief, alone(setting(scene, one, sky, theme, SHARP)))).shots;
      return { ready, before, rocket };
    };
    // Without them the town is whole all the same, so it's kept.
    let lacks;
    if (goesUp)
      await within(launchMs, parts()).then(
        (drawn) => Object.assign(files, drawn),
        (e) => {
          lacks = String(e?.message ?? e).slice(0, 300);
        },
      );
    const names = {};
    for (const [what, shot] of Object.entries(files)) {
      names[what] = shot ? `${key}${what === "file" ? "" : `-${what}`}.webp` : null;
      if (shot) put(folder, names[what], Buffer.from(shot, "base64"));
    }
    const all = [
        { key, drawing: DRAWING, ...names, high: scene.high, theme, now, beats, most, rows, fresh },
        ...listIn(folder),
      ],
      kept = all.slice(0, KEPT);
    put(folder, LIST, JSON.stringify({ pictures: kept }));
    // Whatever else of its own is there, like what a stopped one left. A card can still have an old one up, and Herdr keeps what it has drawn.
    const stays = new Set(kept.flatMap((one) => [one.file, one.before, one.ready, one.rocket]));
    for (const name of readdirSync(folder))
      if (/\.(webp|\d+)$/.test(name) && !stays.has(name)) rmSync(join(folder, name), { force: true });
    return { drawn: key, lacks, ...took };
  };
  try {
    return await within(deadline, draw());
  } catch (e) {
    const { never = false, card } = e ?? {};
    return { fails: String(e?.message ?? e).slice(0, 300), never, card };
  } finally {
    await browser?.close?.();
    done();
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(new URL(import.meta.url))) {
  // The browser it starts is given the same place in line.
  try {
    setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  } catch {}
  const launch = async (size) =>
    (await import(pathToFileURL(join(homedir(), ".claude/skills/uat/walk.mjs")).href)).launchChrome(size);
  console.log(JSON.stringify(await drawTown(JSON.parse(process.argv[2]), { launch })));
  process.exit();
}
