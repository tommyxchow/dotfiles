// Draws the town on the card behind "48 shipped today" (shipped-card.js), which town-picture.js runs with Node as something ships:
//
//   node draw-town.mjs battery      says { battery }, whether this computer runs on it, for what moves in the sidebar's town
//   node draw-town.mjs '{ "folder", "key", "theme", "now", "beats", "most", "rows": [{ "id", "at", "app" }], "fresh": [id], "launches", "flies", "crew": [app] }'
//
// It says { drawn }, with what it `lacks` when a launch had to do without its parts, { waits: <why> } for what passes by itself, `soon` or not, or { fails: <why> }, `never` to be tried again today. The folder ends up with the last few pictures and
// town.json, which says what each of them shows. It runs beside your work, so it takes the graphics card a few milliseconds at a time,
// goes behind every other program for the processor, and leaves it for later on battery or while memory is short.

import { execFile } from "node:child_process";
import {
  existsSync,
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
import { BLOCK, DRAWING, GROUND, PETS, SAYS, SLOPE, WIDE, seasonOf, skyAt, townOf } from "./town.js";
import { build, petsOf, rocketOf } from "./town-blocks.mjs";
import { BOX } from "./town-box.mjs";
import { spotsOf } from "./town-spots.mjs";
import { alone, heaven, packed, photograph, setting, shader } from "./town-light.mjs";

export const LIST = "town.json";
const KEPT = 4; // Pictures, for a theme that's switched back and one that a card still shows.
const FULL = 85; // Percent of memory. A drawing takes about half a gigabyte for a few seconds.
const SHARP = 4; // Pixels of a picture for each block, so a screen with two for each px has them all.
const ROUNDS = 64, // How many times light is followed through all of it. Fewer leave grain in the shadows.
  SLICE_MS = 4, // Of the graphics card at a time, a quarter of a frame, so anything else that draws gets its turn.
  IN_A_ROW = 6, // Of those before it rests.
  MOST_MS = 25_000, // Then it makes do with the rounds it has.
  BRIEF_MS = 10_000, // For what's only seen for a second, until the launch is over, with half the rounds.
  READY_MS = 11_000; // For the town a rocket flies over, so that one's own picture still fits in LAUNCH_MS.
const BEHIND = 0.17; // How bright the sky can be behind white words, so they stand out 4.7 to 1.
const LAUNCH_MS = 22_000, // For a launch's own pictures together.
  STRIP_MS = 15_000, // For the sidebar's.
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
  {
    launch,
    memory = memoryNow,
    battery = onBattery,
    rounds = ROUNDS,
    launchMs = LAUNCH_MS,
    stripMs = STRIP_MS,
    deadline = DEADLINE_MS,
  },
) {
  const { folder, key, theme, now, beats, most, rows, fresh = [], launches = false, flies = false, crew = [] } = asked;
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
    const sky = skyAt(now),
      holiday = HOLIDAYS.findIndex(({ on }) => on(new Date(now))),
      wears = HOLIDAYS[holiday]?.name ?? null,
      how = { fresh: new Set(fresh), crew, wears, season: seasonOf(now), isDay: sky === "day" };
    browser = await launch({ width: 800, height: 600, waits: 20_000 });
    const { cdp } = await browser.newPage();
    const shoot = async (scene, built, more = {}, as = (told) => told) => {
      const all = {
        shader,
        heaven,
        told: as(setting(scene, built, sky, theme, SHARP)),
        rounds,
        quality: 0.92,
        sliceMs: SLICE_MS,
        inARow: IN_A_ROW,
        mostMs: MOST_MS,
        box: [BOX.wide, BOX.tall, built.deep],
        blocks: packed(built.blocks),
        lights: built.lights,
        twice: false,
        cut: false,
        words: [SAYS.left, SAYS.top, SAYS.wide, SAYS.high].map((px) => (px * SHARP) / BLOCK),
        mostBehind: BEHIND,
        ...more,
      };
      const { fails, ...took } = await cdp.evaluate(`(${photograph})(${JSON.stringify(all)})`, all.mostMs + 30_000);
      if (fails) throw Object.assign(new Error(fails), took);
      return took;
    };
    const files = { file: null, before: null, ready: null, rocket: null, front: null, strip: null },
      lacks = [],
      // Without these the town is whole all the same, so it's kept.
      more = async (ms, work) => {
        try {
          await within(ms, work());
        } catch (e) {
          lacks.push(String(e?.message ?? e).slice(0, 300));
        }
      };
    const scene = rows.length ? townOf({ rows, now, beats, most }) : null,
      built = scene && build(scene, how),
      goesUp = Boolean(scene) && scene.pad !== null && (launches || (flies && !most)),
      // Which of them the card shows while things move in it. A rocket that flies isn't in the picture, and the long photo of the best day has none.
      isOff = goesUp && !most,
      isNew = fresh.length > 0;
    let took = {},
      moves = null; // What can move on the card (card-moves.js).
    // The card's. A day with nothing yet has none.
    if (scene) {
      const twice = isNew && !goesUp,
        { shots, ...its } = await shoot(scene, built, { twice, cut: !isOff });
      took = its;
      files.file = shots[0];
      files.before = twice ? shots[1] : null;
      files.front = isOff ? null : shots.at(-1);
      moves = { ...spotsOf(scene, built), orb: setting(scene, built, sky, theme, SHARP).orb };
    }
    // The town right before the launch, whose new windows are the dark ones then, and the rocket alone.
    const readyToGo = async () => {
      const brief = { rounds: rounds / 2, mostMs: BRIEF_MS, shaded: took.shade },
        its = most ? brief : { mostMs: READY_MS, shaded: took.shade, cut: true },
        [ready, before, front] = (await shoot(scene, build(scene, { ...how, isReady: true }), { ...its, twice: true }))
          .shots,
        one = rocketOf(scene, built),
        [rocket] = most ? [null] : (await shoot(scene, one, brief, (told) => alone(told))).shots;
      Object.assign(files, { ready, before, rocket, front: front ?? files.front });
    };
    if (goesUp) await more(launchMs, readyToGo);
    // The sidebar's, with nothing behind it, and the ones who stand in it, which only look different by the light and what they wear.
    const small = townOf({ rows, now, isStrip: true }),
      pets = `pets-${[DRAWING, theme, sky, holiday + 1].join("-")}.webp`;
    let spots = null; // What can move in it (town-moves.js).
    const strip = async () => {
      const clear = { words: [0, 0, 1, 1], mostBehind: 1, mostMs: BRIEF_MS },
        cut = (told) => alone(told, 0);
      if (!existsSync(join(folder, pets))) {
        const box = {
          ...small,
          buildings: [],
          front: PETS.z,
          ground: GROUND + SLOPE[1] * PETS.z,
          high: PETS.high,
          wide: PETS.wide,
        };
        put(folder, pets, Buffer.from((await shoot(box, petsOf(how), clear, cut)).shots[0], "base64"));
      }
      const town = build(small, how),
        { shots, ...rest } = await shoot(small, town, clear);
      spots = spotsOf(small, town);
      files.strip = shots[0];
      took = scene ? took : rest;
    };
    if (scene) await more(stripMs, strip);
    else await strip();
    const names = {};
    for (const [what, shot] of Object.entries(files)) {
      names[what] = shot ? `${key}${what === "file" ? "" : `-${what}`}.webp` : null;
      if (shot) put(folder, names[what], Buffer.from(shot, "base64"));
    }
    const all = [
        {
          key,
          drawing: DRAWING,
          ...names,
          high: scene?.high ?? 0,
          pets: names.strip && pets,
          stripHigh: small.high,
          stripSpans: small.spans,
          spots,
          moves,
          theme,
          now,
          beats,
          most,
          rows,
          fresh,
        },
        ...listIn(folder),
      ],
      // The last empty one of each theme too, for the sidebar's bottom while a new day has none yet.
      empty = new Set(["dark", "light"].map((theme) => all.find((one) => one.theme === theme && !one.rows.length))),
      kept = all.filter((one, i) => i < KEPT || empty.has(one));
    put(folder, LIST, JSON.stringify({ pictures: kept }));
    // Whatever else of its own is there, like what a stopped one left. A card can still have an old one up, and Herdr keeps what it has drawn.
    const stays = new Set(
      kept.flatMap((one) => [one.file, one.before, one.ready, one.rocket, one.front, one.strip, one.pets]),
    );
    for (const name of readdirSync(folder))
      if (/\.(webp|\d+)$/.test(name) && !stays.has(name)) rmSync(join(folder, name), { force: true });
    return { drawn: key, lacks: lacks.join("; ") || undefined, ...took };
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
  if (process.argv[2] === "battery") {
    console.log(JSON.stringify({ battery: await onBattery() }));
    process.exit();
  }
  const launch = async (size) =>
    (await import(pathToFileURL(join(homedir(), ".claude/skills/uat/walk.mjs")).href)).launchChrome(size);
  console.log(JSON.stringify(await drawTown(JSON.parse(process.argv[2]), { launch })));
  process.exit();
}
