// The Kitchen sink: every part of our Herdr UI in every state, drawn and photographed, dark and light. Look at the
// sections a change touches after it, instead of opening each screen. It also says what it can find without eyes, and how long each part takes.
//
//   node herdr-app/kitchen-sink.mjs [section... | all] [--keep] [--check] [--dark] [--theme "Monokai Black"]
//
// Sections are the ones in parts/tc-parts/sections.js, like buttons or home, and in pages.js there, whole pages of ours read from made-up
// facts, like sidebar or changes-page. With none it draws the ones this branch's changes touch, and with `all` every one, for a change to
// what everything is drawn with. The sheets go to ~/.local/state/herdr-photos/<checkout>/kitchen-sink/, in place of the last
// run's, each small enough to be seen at full size, and it prints which parts changed since the last run. It opens a private window out of
// sight (try.sh) and closes it, one after another for the big pages, since a window's memory doesn't hold them all. On a Mac that shows meanwhile. With --keep the last window stays for the next run of a few parts, which then takes half as
// long. The first run without it closes it. --theme draws one of ours in place of the Tidy that's as dark or light, with its sheets
// in a folder of their own, like kitchen-sink-oled. --dark leaves light out, for the rounds before the last look. It fails for a part that doesn't draw, and with --check for room that's
// uneven (parts/room.mjs), as GitHub runs it (.github/workflows/empty-room.yml). What else it finds is printed, for you to judge.
//
//   node herdr-app/kitchen-sink.mjs --page [--now]
//
// is what Docs runs as its Kitchen sink page opens (kitchen-page.mjs). It ends at once when nothing that's drawn has changed since the page was
// made. Else it draws the sections that did, at low priority, once the computer isn't full, and with nothing looked for or timed. --now
// doesn't wait, and is for a page that isn't there yet. On a Mac, where the window would show, only --now draws.

import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cpSync,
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
import { constants, cpus, homedir, setPriority, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";
import { readReply } from "./parts/tc-parts/reply.js";
import { isSaid, pageIn, placesIn, redrawn, savePage, sectionHashes, staleIn } from "./kitchen-page.mjs";
import {
  PHOTOS,
  alone,
  cuts,
  folds,
  nearly,
  offLine,
  onPictures,
  overlaps,
  sharing,
  signs,
  twoLooks,
  uneven,
  unseen,
} from "./parts/ink.mjs";
import { emptyRoom, isLeft, unmeasured } from "./parts/room.mjs";
import { boxesIn, cornerSays, misfits, notches, unlike, zigzags } from "./parts/corners.mjs";
import { TIMES } from "./parts/tc-parts/zoom.js";
import { pickTheme, slugOf, themeNamed } from "./pick-theme.mjs";
import { decodePng, encodePng, plainSize } from "./settle.mjs";
import { OUR_THEMES } from "./shared/bearded.js";
import { setOf } from "./stand-ins.mjs";
import { sessionsIn } from "./try-safe/idle.mjs";
import { lending, take, tellCrash } from "./windows.mjs";
import { tempFolder } from "./test/temp-folder.mjs";

const slash = (path) => path.replaceAll("\\", "/"),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const here = slash(dirname(fileURLToPath(import.meta.url))),
  checkout = basename(dirname(here)),
  own = slash(process.env.TRY_SOURCE_HOME ?? join(homedir(), ".config/herdr-app")),
  state = slash(process.env.XDG_STATE_HOME ?? join(homedir(), ".local/state")),
  bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "/bin/bash";
const THEMES = ["dark", "light"],
  MANY = 24; // Past this, which parts changed says nothing.

// ---- the window's own copy of our code

// What one window draws. Herdr gives the panels of a window one fixed amount of memory, and our pages fill it: with all of them in one, those after
// it's full never opened. What isn't here is small, and goes together. GitHub has each of these on a computer of its own (empty-room.yml).
const WINDOWS = [
  ["sidebar"],
  ["home-page"],
  ["docs-page"],
  ["activity-page", "files-page", "search-tabs", "over-page"],
  ["changes-page"],
  ["analytics-page"],
];
export const inWindows = (sections) =>
  [...WINDOWS, null]
    .map((some) => sections.filter((id) => (some ? some.includes(id) : !WINDOWS.flat().includes(id))))
    .filter((some) => some.length);

// Each file's Herdr is a made-up one whose kit says where icons are (parts/tc-parts/sink-*.js), and a page of ours uses the one copy of what's shared.
const JS = /\.js$/;
// Only what's new, since a window that's still open loads a changed file again.
const save = (path, text) => {
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
};
// The clock of a made-up page stands still (sink-world.js), but how long a draw has gone on is real time, or a long list never leaves its last
// rows for the next draw, and Herdr cuts each one off. Each of these is in motion.js.
export const DRAWS_FOR = ["this.began = Date.now()", "Date.now() - this.began"];
const realTime = (text) =>
  DRAWS_FOR.reduce((all, one) => all.replaceAll(one, one.replace("Date.now()", "globalThis.sinkClock.now()")), text);
// What talks to Herdr itself.
const REAL = new Set(["main.js", "ink.js", "sink-kit.js", "sink-world.js", "sink-fs.js"]);
function put(from, to, { up = "..", instead = {} } = {}) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (!JS.test(name)) continue;
    const text = instead[name] ?? readFileSync(join(from, name), "utf8");
    save(
      join(to, name),
      up === "." && REAL.has(name)
        ? text
        : realTime(text)
            .replaceAll('from "gpui-kit"', `from "${up}/sink-kit.js"`)
            .replaceAll('from "herdr"', `from "${up}/sink-world.js"`)
            .replaceAll("globalThis.tcLists", "globalThis.sinkLists") // The window's own panels go on hearing of its sessions.
            .replaceAll("globalThis.tcFileEdits", "globalThis.sinkFileEdits") // And a made-up edit is never kept as one of yours.
            .replaceAll('from "fs/promises"', `from "${up}/sink-fs.js"`)
            .replaceAll('"./shared/', `"${up}/shared/`),
    );
  }
}
// `stamp` tells this run's code from what a kept window still has loaded.
export function build(app, stamp) {
  const copy = (from, to) =>
      cpSync(from, to, { recursive: true, dereference: true, filter: (path) => !path.endsWith(".test.mjs") }),
    mod = join(app, "mods/tc-parts");
  for (const name of ["icons", "keys.json", "installed.json", "seen.json", "update-notes.json", "settings.json"])
    if (existsSync(join(own, name))) copy(join(own, name), join(app, name));
  for (const [from, to] of still()) {
    mkdirSync(dirname(join(app, to)), { recursive: true });
    cpSync(from, join(app, to));
  }
  putParts(mod, stamp);
  // One pane with it and nothing else.
  const layout = JSON.parse(readFileSync(join(own, "layouts/tc.json"), "utf8"));
  mkdirSync(join(app, "layouts"), { recursive: true });
  writeFileSync(
    join(app, "layouts/tc.json"),
    JSON.stringify({
      id: "root",
      type: "column",
      ui_font: layout.ui_font,
      theme: layout.theme,
      titlebar: "none",
      // The look with gaps, which is what's on screen: a shape's corner is another one there.
      options: { pane_gaps: { kind: "switch", label: "Pane gaps", default: true } },
      children: [{ id: "sink", type: "block", content: { mod: "tc-parts" } }],
    }),
  );
  writeFileSync(join(app, "shared.json"), JSON.stringify({ layout: "tc", "frame.welcomed": true }));
  for (const name of readdirSync(join(own, "mods")))
    if (!name.startsWith("tc-")) copy(join(own, "mods", name), join(app, "mods", name));
  // Herdr says things in a corner, at its own time.
  mkdirSync(join(app, "mods/toast"), { recursive: true });
  writeFileSync(
    join(app, "mods/toast/main.js"),
    'import { View, div } from "gpui-kit";\nimport { props, closeOverlay } from "herdr";\nexport default class Toast extends View {\n  init() { closeOverlay(props().overlay); }\n  render() { return div(); }\n}\n',
  );
}
export const iconFiles = (kind = /\.svg$/) =>
  readdirSync(join(here, "mods")).flatMap((name) =>
    readdirSync(join(here, "mods", name))
      .filter((file) => kind.test(file))
      .map((file) => `mods/${name}/${file}`),
  );
// What an open window reads only once: this checkout's icons, themes and fonts, each as [where it is, its place in the app].
export function still() {
  const fonts = join(here, "../fonts");
  return [
    ...iconFiles(/\.(svg|png)$/).map((file) => [join(here, file), file]),
    ...readdirSync(join(here, "themes")).map((file) => [join(here, "themes", file), `themes/${file}`]),
    ...readdirSync(fonts, { withFileTypes: true })
      .filter((family) => family.isDirectory())
      .flatMap(({ name }) =>
        readdirSync(join(fonts, name))
          .filter((file) => /\.(ttf|otf)$/.test(file))
          .map((file) => [join(fonts, name, file), `fonts/${file}`]),
      ),
  ];
}
const sameStill = (app) =>
  still().every(([from, to]) => existsSync(join(app, to)) && readFileSync(from).equals(readFileSync(join(app, to))));
function putParts(mod, stamp) {
  const icons = iconFiles();
  put(join(here, "shared"), join(mod, "shared"));
  for (const name of readdirSync(join(here, "mods")))
    put(join(here, "mods", name), join(mod, name.replace(/^tc-/, "")));
  save(join(mod, "shared/probe.js"), readFileSync(join(here, "parts/probe.js"), "utf8"));
  save(join(mod, "mod.json"), readFileSync(join(here, "parts/tc-parts/mod.json"), "utf8"));
  put(join(here, "parts/tc-parts"), mod, {
    up: ".",
    instead: {
      "sink-icons.js": `export const ICONS = ${JSON.stringify(icons)};\n`,
      "sink-sessions.js": `const SETS = ${JSON.stringify(Object.fromEntries(["few", "after", "parts", "heavy"].map((set) => [set, setOf(set)])))};\nexport const setOf = (set) => SETS[set];\n`,
      "stamp.js": `export const STAMP = ${stamp};\n`,
    },
  });
}

// ---- pictures

const EDGE = 12; // Round a part in its picture. There's that much round it on a sheet too.
// The same box of both photos, without the empty room at its right and its foot.
function trimmed([one, other], { x, y, w, h }) {
  const wide = Math.min(w, one.width - x),
    high = Math.min(h, one.height - y);
  let right = 0,
    foot = 0;
  for (const { data, width } of [one, other]) {
    const at = (cx, cy) => data.readUInt32LE(((y + cy) * width + x + cx) * 4),
      blank = at(wide - 1, 0);
    for (let cy = 0; cy < high; cy++)
      for (let cx = wide - 1; cx >= 0; cx--)
        if (at(cx, cy) !== blank) {
          foot = cy;
          right = Math.max(right, cx);
          break;
        }
  }
  const size = [Math.min(wide, right + 1 + EDGE), Math.min(h + EDGE, one.height - y, foot + 1 + EDGE)];
  return [one, other].map((it) => {
    const out = crop(it, x, y, ...size);
    // The shadow of the part over it ends in that room.
    for (let row = 0; row < EDGE; row++)
      for (let cx = 0; cx < out.width; cx++)
        it.data.copy(
          out.data,
          (row * out.width + cx) * 4,
          (y * it.width + x + wide - 1) * 4,
          (y * it.width + x + wide) * 4,
        );
    return out;
  });
}
const crop = ({ width, data }, x, y, w, h) => {
  const out = Buffer.alloc(w * h * 4);
  for (let row = 0; row < h; row++)
    data.copy(out, row * w * 4, ((y + row) * width + x) * 4, ((y + row) * width + x + w) * 4);
  return { width: w, height: h, data: out };
};
// Copies the box `from` of `it` to `to` in it, each pixel as a square of `TIMES`.
function enlarge(it, from, to) {
  for (let y = 0; y < from.h * TIMES; y++)
    for (let x = 0; x < from.w * TIMES; x++) {
      const at = ((from.y + Math.floor(y / TIMES)) * it.width + from.x + Math.floor(x / TIMES)) * 4,
        into = ((to.y + y) * it.width + to.x + x) * 4;
      if (into + 4 <= it.data.length && at + 4 <= it.data.length) it.data.copy(it.data, into, at, at + 4);
    }
}
// ---- the run

const SIGNALS = ["SIGINT", "SIGTERM"];

// With `forPage` it only photographs, and gives back { parts, order, errors } for the page.
const workOf = () =>
    slash(join(realpathSync(process.platform === "win32" ? tmpdir() : "/tmp"), `herdr-sink-${checkout}`)),
  lockOf = () => `${workOf()}.pid`;
const knownSections = () =>
  ["sections.js", "pages.js"].flatMap((name) =>
    [...readFileSync(join(here, "parts/tc-parts", name), "utf8").matchAll(/^  id: "(.+)",$/gm)].map(([, id]) => id),
  );
async function main(asked, { keep = false, ...how } = {}) {
  const known = knownSections(),
    odd = asked.filter((id) => !known.includes(id));
  if (odd.length) throw new Error(`no section is called ${odd.join(" or ")}. There are ${known.join(", ")}`);
  const windows = inWindows(asked.length ? asked : known),
    came = [];
  for (const [i, its] of windows.entries())
    came.push(
      await drawn(its, { ...how, keep: keep && i === windows.length - 1, adds: i > 0, isOnly: windows.length === 1 }),
    );
  return how.forPage
    ? { order: came[0].order, parts: came.flatMap(({ parts }) => parts), errors: came.flatMap(({ errors }) => errors) }
    : Math.max(...came);
}
// Draws these in one window. With `adds` its sheets go beside the last one's, and only one that is `isOnly` goes on in a window that was kept, or
// that would hold two windows' worth.
async function drawn(asked, { keep, check = false, forPage = false, dark = false, named = null, adds, isOnly }) {
  const from = Date.now(),
    took = () => `${((Date.now() - from) / 1000).toFixed(1)}s`,
    say = (words) => process.env.SINK_TIMES && console.error(took(), words);
  const work = workOf(),
    home = `${work}/home`,
    dir = `${home}/try`,
    app = `${dir}/home`;
  const env = {
    ...process.env,
    TRY_SESSIONS: sessionsIn(process.env),
    HOME: home,
    USERPROFILE: home,
    TRY_SHOW: process.env.TRY_SHOW || "away",
    TRY_SIZE: "3840x2160",
    TRY_HOLDER: process.pid,
    HERDR_APP_NO_SOUND: "1",
    TRY_SOURCE_HOME: own,
    XDG_STATE_HOME: state,
    GH_CONFIG_DIR: `${home}/.config/gh`,
  };
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "TRY_REAL_SPACES"]) delete env[name];
  const tryIt = (...args) =>
    new Promise((done, fail) =>
      execFile(bash, [`${here}/try.sh`, ...args], { env, encoding: "utf8", windowsHide: true }, (error, out, err) => {
        tellCrash(err);
        if (error) fail(new Error(err || out || error.message));
        else done(out);
      }),
    );
  const close = async () => {
    if (existsSync(dir)) await tryIt("down", dir).catch(() => tryIt("down", dir));
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  const lock = lockOf();
  claim(lock);
  const answers = () => {
    try {
      execFileSync("herdr-app", ["status"], {
        env: { ...env, HERDR_APP_HOME: app },
        stdio: "ignore",
        windowsHide: true,
      });
      return true;
    } catch {
      return false;
    }
  };
  let closing,
    reader,
    isFine = false; // A window something went wrong in is no use to the next run.
  const shut = (keeps) =>
    (closing ??= // Given back here, since this program can go on to another window, and would wait for its own place.
      (keeps ? Promise.resolve(lending().letGo(dir)) : close().finally(() => lending().give(dir, true))).finally(() =>
        rmSync(lock, { force: true }),
      ));
  const stopped = () => shut().finally(() => process.exit(130));
  for (const signal of SIGNALS) process.once(signal, stopped);
  try {
    const stamp = Date.now(),
      isUp = isOnly && existsSync(app) && sameStill(app) && answers();
    let waited = false;
    while (isUp && lending().hold(dir, process.pid) === "wait") {
      waited = true; // It's on its way out.
      await sleep(500);
    }
    const goesOn = isUp && (!waited || answers());
    if (isUp && !goesOn) lending().give(dir, true); // Or this would wait in line for itself.
    if (goesOn) {
      putParts(join(app, "mods/tc-parts"), stamp);
    } else {
      await close(); // What a run that was killed left, or a window with an icon or a color that has changed since.
      mkdirSync(`${home}/AppData/Local`, { recursive: true }); // Or PowerShell keeps its cache in the folder this runs in.
      build(app, stamp);
      say("built");
      await take(() => dir, { holder: process.pid });
      await tryIt("up", dir);
      await tryIt("wait", dir);
    }
    say("open");
    let n = stamp;
    const ask = async (what) => {
      writeFileSync(`${app}/sink.json`, JSON.stringify({ n: ++n, stamp, ...what }));
      // Opening every page takes a while on a busy computer.
      for (
        const until = Date.now() + (what.does === "sheets" ? 150_000 : 20_000);
        Date.now() < until;
        await sleep(20)
      ) {
        let said;
        try {
          said = readReply(`${app}/sink-out-${n}.json`, readFileSync);
        } catch {
          // A hidden Mac window only draws when asked for a frame.
          if (process.platform === "darwin" && env.TRY_SHOW !== "1") shot("waiting");
          continue; // None yet, or half written.
        }
        if (said.failed) throw new Error(`the window couldn't do "${what.does}": ${said.failed}`);
        if (said.n === n) return said;
      }
      throw new Error(
        `the window never answered. ${execFileSync("herdr-app", ["status"], { env: { ...env, HERDR_APP_HOME: app }, encoding: "utf8", windowsHide: true }).slice(0, 2000)}`,
      );
    };
    const shot = (name) => {
      execFileSync("herdr-app", ["shot", `${work}/${name}.png`], {
        env: { ...env, HERDR_APP_HOME: app },
        windowsHide: true,
      });
      return `${work}/${name}.png`;
    };
    // A window an earlier run kept may still have that one's theme.
    const themes = { dark: "tidy-dark", light: "tidy-light" };
    if (named) themes[pickTheme(app, named)] = named;
    if (dark && themes.light === named) throw new Error(`${named} is a light theme, so --dark would leave it out`);
    const looks = dark ? ["dark"] : THEMES;
    const look = async (theme) => {
      const file = `${app}/settings.json`;
      if (!forPage) pickTheme(app, themes[theme]);
      const { background } = JSON.parse(readFileSync(`${app}/themes/${themes[theme]}.json`, "utf8"));
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), appearance: theme, zoom: 1 }));
      for (let left = 40; left--; await sleep(60)) {
        const has = await ask({ does: "theme" });
        if (has.dark === (theme === "dark") && (forPage || has.page === background)) return ask({ does: "recolor" });
      }
      throw new Error(`the window didn't turn ${theme}`);
    };
    await look("dark");
    say("dark");
    const { sheets, wide, left, order, width, missing } = await ask({ does: "sheets", only: asked });
    if (missing.length) throw new Error(`these never said how tall they are: ${missing.join(", ")}`);
    say(`${sheets.length} sheets`);
    const seen = (file) => plainSize(decodePng(readFileSync(file)), width);
    const first = seen(shot("first")),
      across = Math.max(1, Math.floor(first.width / wide)),
      turns = [];
    // Whole pages by themselves, which take far longer to draw than a part.
    for (const [i, { pages }] of sheets.entries())
      if (turns.at(-1)?.length < across && sheets[turns.at(-1)[0]].pages === pages) turns.at(-1).push(i);
      else turns.push([i]);
    const photos = {},
      cache = {},
      errors = [];
    const inks = [],
      wants = [],
      corners = [];
    if (!forPage) reader = readerOf(width);
    for (const theme of looks) {
      if (theme !== "dark") await look(theme);
      for (const [i, turn] of turns.entries()) {
        const { errors: bad } = await ask({ does: "turn", turn });
        if (theme === "dark") errors.push(...bad);
        photos[`${theme}-${i}`] = shot(`${theme}-${i}`);
        if (forPage) continue;
        // Last, since it leaves each box in a color of its own until the next turn.
        const shapes = async () =>
          corners.push({ i, turn, ...(await ask({ does: "boxes" })), file: shot(`shapes-${i}`) });
        if (theme !== "dark") {
          await shapes();
          continue;
        }
        // A page that was cut off in one of the photos has other numbers from there on, so they're all taken once more.
        for (const isLast of [false, true]) {
          const lit = { leaves: null, files: [] },
            cut = new Set();
          let said = [];
          for (let photo = 0; photo < PHOTOS && (isLast || !cut.size); photo++) {
            const its = await ask({ does: "turn", turn, photo });
            lit.leaves ??= its.leaves;
            said = its.wants ?? said;
            for (const part of its.cut) cut.add(part);
            lit.files.push(shot(`ink-${i}-${photo}`));
          }
          if (cut.size && !isLast) continue;
          lit.leaves = lit.leaves.filter(({ part }) => !cut.has(part));
          errors.push(...[...cut].map((id) => ({ id, error: "it was cut off, so nothing in it was measured" })));
          errors.push(
            ...sharing(lit.leaves).map((id) => ({
              id,
              error: "the check ran out of numbers, so some of its words weren't seen",
            })),
          );
          inks.push(reader.read(lit));
          wants.push(...said.filter(({ part }) => !cut.has(part)));
          break;
        }
        if (dark) {
          await ask({ does: "turn", turn }); // Drawn as it is again, after the photos for the letters.
          await shapes();
        }
      }
      say(`${theme} photographed`);
    }
    if (forPage) {
      const parts = sheets.flatMap(({ tall, parts }, at) => {
        const i = turns.findIndex((turn) => turn.includes(at)),
          k = turns[i].indexOf(at);
        const [dark, light] = THEMES.map((theme) => {
          const photo = (cache[`${theme}-${i}`] ??= seen(photos[`${theme}-${i}`]));
          return crop(photo, k * wide, 0, Math.min(wide, photo.width), Math.min(tall, photo.height));
        });
        return parts.map(({ y, tall, zoom, ...part }) => {
          for (const { small, big } of zoom ?? []) for (const it of [dark, light]) enlarge(it, small, big);
          const [one, other] = trimmed([dark, light], {
            x: left - EDGE,
            y: y - EDGE,
            w: wide - left + EDGE,
            h: tall + EDGE,
          });
          return { ...part, dark: encodePng(one), light: encodePng(other) };
        });
      });
      return { parts, order, errors };
    }
    const { times } = await ask({ does: "time", only: asked });
    say("timed");
    const gone = keep ? null : tryIt("down", dir).catch(() => {}); // `shut` tries again.

    // Everything from here is only pictures.
    const out = `${state}/herdr-photos/${checkout}/kitchen-sink${named ? `-${slugOf(named)}` : ""}`,
      was = existsSync(`${out}/run.json`) ? JSON.parse(readFileSync(`${out}/run.json`, "utf8")) : { prints: {} },
      fresh = `${out}.new`,
      prints = { ...was.prints }, // The others keep their last ones for the next run that draws them.
      changed = new Set(),
      names = [];
    rmSync(fresh, { recursive: true, force: true });
    mkdirSync(fresh, { recursive: true });
    if (adds) for (const file of was.files ?? []) cpSync(`${out}/${file}`, `${fresh}/${file}`);
    for (const theme of looks)
      for (const [i, turn] of turns.entries()) {
        const photo = seen(photos[`${theme}-${i}`]);
        for (const [k, at] of turn.entries()) {
          const { name, tall, parts } = sheets[at],
            it = crop(photo, k * wide, 0, Math.min(wide, photo.width), Math.min(tall, photo.height));
          for (const part of parts) {
            const from = part.y * it.width * 4,
              print = createHash("sha1")
                .update(it.data.subarray(from, from + part.tall * it.width * 4))
                .digest("hex"),
              key = `${theme} ${part.id}`;
            if (prints[key] !== undefined ? prints[key] !== print : was.prints[key] !== print) changed.add(part.id);
            prints[key] = print;
            for (const { small, big } of part.zoom ?? []) enlarge(it, small, big);
          }
          const file = `${theme}-${name}${sheets.filter((one, j) => one.name === name && j < at).length || ""}.png`;
          writeFileSync(`${fresh}/${file}`, encodePng(it));
          names.push({ file, theme });
        }
      }
    say("cut");
    const found = adds ? [] : drawnTwice(); // It's of the icons' files, and not of what this window draws.
    for (const { tall, parts } of sheets)
      if (tall > first.height)
        found.push({ part: parts.at(-1).id, says: `is ${tall - first.height}px taller than this screen has room for` });
    const all = await Promise.all(inks);
    for (const { leaves, pairs } of all)
      found.push(
        ...overlaps(pairs),
        ...[cuts, uneven, folds, alone, nearly, signs, onPictures].flatMap((finds) => finds(leaves)),
      );
    found.push(
      ...unseen(
        all.flatMap(({ leaves }) => leaves),
        wants,
      ),
    );
    for (const finds of [offLine, twoLooks]) found.push(...finds(all.flatMap(({ leaves }) => leaves)));
    for (const { i, turn, shapes, cut, file } of corners) {
      // With no boxes and lines to measure from it would find nothing, and call that even.
      if (check)
        errors.push(
          ...unmeasured(all[i].leaves, shapes, cut).map((id) => ({
            id,
            error: "its boxes and lines weren't drawn whole, so its room wasn't measured",
          })),
        );
      const drawn = boxesIn(seen(file), shapes);
      for (const one of emptyRoom(all[i].leaves, drawn))
        found.push({
          part: one.part,
          says: one.says,
          at: [...one.at, file],
          isNew: !isLeft(one) && `${one.kind} ${one.id}`,
        });
      const boxes = drawn.filter(({ line }) => !line);
      for (const { box, says, isNew } of [
        ...misfits(boxes).map((one) => ({ box: one.inner.box, says: cornerSays(one) })),
        ...unlike(boxes).map((one) => ({ ...one, isNew: "corners" })), // These fail the check.
        ...zigzags(boxes, all[i].leaves),
        // Only the last theme has that photo, and a box lies in the same place in both.
        ...looks.flatMap((theme) => notches(boxes, seen(photos[`${theme}-${i}`]))),
      ]) {
        const { left, top } = box,
          sheet = sheets[turn[Math.floor(left / wide)]],
          part = sheet?.parts.findLast(({ y }) => y <= top);
        if (part) found.push({ part: part.id, says, at: [left, top, file], isNew: isNew && `${isNew} ${part.id}` });
      }
    }
    say("read");
    // One Herdr cut off before it was timed is the slowest of all, so it's first.
    const speed = times
      .filter(({ id }) => !errors.some((one) => one.id === id))
      .map(({ id, ms, real }) => ({
        id,
        ms,
        all: ms === undefined ? null : real ? ms * real[0] : ms,
        says: real?.[1] ?? "",
      }))
      .sort((a, b) => (b.all ?? Infinity) - (a.all ?? Infinity) || 0);
    writeFileSync(
      `${fresh}/run.json`,
      JSON.stringify({
        at: Date.now(),
        prints,
        found: [...((adds && was.found) || []), ...found],
        speed: [...((adds && was.speed) || []), ...speed],
        errors: [...((adds && was.errors) || []), ...errors],
        files: [...((adds && was.files) || []), ...names.map(({ file }) => file)],
      }),
    );
    rmSync(out, { recursive: true, force: true });
    renameSync(fresh, out);
    writeFileSync(`${state}/herdr-photos/${checkout}/checkout`, `${dirname(here)}\n`); // photos.sh clears one that's gone by it.
    const list = (title, lines) =>
      lines.length && console.log(`\n${title}\n${lines.map((line) => `  ${line}`).join("\n")}`);
    console.log(`${sheets.length} sheets in ${dark ? "dark alone" : "each theme"}, in ${took()}: ${out}`);
    for (const { file, theme } of names) if (theme === "dark") console.log(`  ${file}`);
    if (changed.size > MANY) console.log(`\n${changed.size} parts changed since the last run`);
    else list("Changed since the last run", [...changed]);
    list(
      "Didn't draw",
      errors.map(({ id, error }) => `${id}: ${error}`),
    );
    list(
      "To look at",
      Object.values(Object.groupBy(found, ({ says }) => says)).map(
        ([{ part, says }, ...more]) => `${part}: ${says}${more.length ? `, and in ${more.length} more` : ""}`,
      ),
    );
    if (found.some(({ places }) => places)) console.log(`  Every place is in ${out}/run.json, under "places"`);
    list("Slowest, of the 50 ms a draw has", speed.slice(0, 5).map(timeSays));
    await gone;
    isFine = true;
    const many = check ? new Set(found.filter(({ isNew }) => isNew).map(({ says }) => says)).size : 0;
    if (many)
      list("New, by kind and name", [
        ...new Set(found.flatMap(({ isNew, says }) => (isNew ? [`${isNew}: ${says}`] : []))),
      ]);
    if (check)
      console.log(
        many
          ? `\nThe room is uneven or two corners differ in ${many} new places, which are among those to look at. Even it out, or for the room say in parts/room.mjs why it's meant.`
          : "\nThe room is even, but for what's listed in parts/room.mjs.",
      );
    return errors.length || many ? 1 : 0;
  } finally {
    reader?.end();
    await shut(keep && isFine);
    for (const signal of SIGNALS) process.off(signal, stopped); // Or it would end the program before the next window is closed.
  }
}
// Reads the photos of each sheet while the next ones are taken (parts/ink-worker.mjs), one sheet after another.
function readerOf(width) {
  const worker = new Worker(new URL("./parts/ink-worker.mjs", import.meta.url)),
    waits = [];
  let failed = null;
  worker.on("message", (it) => waits.shift().done(it));
  worker.on("error", (error) => {
    failed = error;
    for (const { fail } of waits.splice(0)) fail(error);
  });
  return {
    read(lit) {
      const its = new Promise((done, fail) => (failed ? fail(failed) : waits.push({ done, fail })));
      its.catch(() => {}); // It's told where it's waited for.
      worker.postMessage({ ...lit, width });
      return its;
    },
    end: () => void worker.terminate(),
  };
}
// Two runs would close each other's window. No run takes as long as this, so an older one's number is some other program's by now.
const LOCK_MS = 5 * 60_000;
function claim(lock) {
  for (const last of [false, true])
    try {
      return writeFileSync(lock, String(process.pid), { flag: "wx" });
    } catch (error) {
      if (error.code !== "EEXIST" || last) throw error;
      const other = Number(readFileSync(lock, "utf8"));
      if (Date.now() - statSync(lock).mtimeMs < LOCK_MS && alive(other))
        throw new Error(`another drawing of this checkout is under way (process ${other})`);
      rmSync(lock, { force: true });
    }
}
// Icons of one name that aren't one drawing, since a mod keeps its own copy of each.
export function drawnTwice(folder = join(here, "mods")) {
  const all = readdirSync(folder).flatMap((mod) =>
    readdirSync(join(folder, mod))
      .filter((file) => file.endsWith(".svg"))
      .map((file) => ({
        mod,
        file,
        says: readFileSync(join(folder, mod, file), "utf8")
          .replace(/ class="[^"]*"/, "")
          .replace(/\s*([<>])\s*/g, "$1")
          .replace(/\s+/g, " ")
          .replace(/ ?(\/?>)/g, "$1"),
      })),
  );
  return Object.values(Object.groupBy(all, ({ file }) => file))
    .filter((same) => new Set(same.map(({ says }) => says)).size > 1)
    .map((same) => ({
      part: "icons",
      says: `${same[0].file} isn't one drawing: ${same.map(({ mod }) => mod).join(", ")}`,
    }));
}
const UNTIMED = "over 50 ms";
const timeSays = ({ id, ms, all, says }) =>
  all === null
    ? `${UNTIMED}  ${id}, so Herdr cut it off`
    : `${all.toFixed(1)} ms  ${id}${says ? `, for ${says} (${ms.toFixed(1)} ms here)` : ""}`;
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// ---- the page in Docs

const TRY_AGAIN_MS = 60 * 60_000,
  FULL = 0.85,
  WAITS_MS = 30 * 60_000;
// How much of the computer was at work over a second.
async function load() {
  const all = () => cpus().map(({ times }) => [times.idle, Object.values(times).reduce((sum, ms) => sum + ms, 0)]),
    was = all();
  await sleep(1000);
  const now = all(),
    idle = now.reduce((sum, [ms], i) => sum + ms - was[i][0], 0);
  return (
    1 -
    idle /
      Math.max(
        1,
        now.reduce((sum, [, ms], i) => sum + ms - was[i][1], 0),
      )
  );
}
const git = (...args) => {
  try {
    return execFileSync("git", ["-C", here, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    }).trim();
  } catch {
    return "";
  }
};
// The sections this checkout's changes have a part in, saved or not, beside where its branch left main. Null when Git can't say. What main's were
// is kept in `kept`, since Windows looks through each file that was just unpacked, for five seconds in all.
export function touched(
  root = dirname(here),
  kept = join(state, "herdr-photos", basename(root), "sections-on-main.json"),
) {
  try {
    const base = gitIn(root, "merge-base", "HEAD", "origin/main").trim(),
      by = `${base} ${createHash("sha1")
        .update(readFileSync(join(here, "kitchen-page.mjs")))
        .digest("hex")}`;
    let was = null;
    try {
      was = JSON.parse(readFileSync(kept, "utf8"));
    } catch {
      /* None yet. */
    }
    if (was?.by !== by) {
      was = { by, hashes: hashesAt(root, base) };
      mkdirSync(dirname(kept), { recursive: true });
      writeFileSync(kept, JSON.stringify(was));
    }
    const now = sectionHashes(join(root, "herdr-app"));
    return Object.keys(now).filter((id) => now[id] !== was.hashes[id]);
  } catch {
    return null;
  }
}
const gitIn = (root, ...args) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: "pipe", windowsHide: true });
function hashesAt(root, commit) {
  const folder = tempFolder("herdr-sink-was-");
  try {
    gitIn(root, "archive", "--format=tar", "-o", join(folder, "was.tar"), commit, "herdr-app", "fonts");
    execFileSync("tar", ["-xf", "was.tar"], { cwd: folder, stdio: "pipe", windowsHide: true }); // In its folder, since GNU's reads C: as another computer.
    return sectionHashes(join(folder, "herdr-app"));
  } finally {
    rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}
// Whether the one whose number is in `file` is still at it. A number that old is some other program's by now.
const held = (file, ms) => {
  try {
    return Date.now() - statSync(file).mtimeMs < ms && alive(Number(readFileSync(file, "utf8")));
  } catch {
    return false; // It's gone.
  }
};
// What the pictures take from this computer's own Herdr, so the page looks as the real window does: which one it is, and its fonts and
// shortcuts. Dark or light and the zoom are left out, since both are drawn, at full size.
const ownLook = () =>
  ["update-notes.json", "settings.json", "keys.json", "layouts/tc.json"]
    .map((name) => {
      const file = join(own, name);
      if (!existsSync(file)) return "";
      const { appearance, zoom, sounds, ...rest } = JSON.parse(readFileSync(file, "utf8"));
      if (name === "update-notes.json") return String(rest.last_run);
      return JSON.stringify(name === "layouts/tc.json" ? [rest.ui_font, rest.theme] : rest);
    })
    .join("\n");
async function page({ now }) {
  const places = placesIn(homedir(), state),
    waits = join(places.folder, "page.pid"); // Beside the page, which all checkouts here share.
  let was = pageIn(places),
    hashes = {},
    stale = [];
  const marked = () => JSON.stringify(stale.map((id) => hashes[id])),
    say = (busy, more) => savePage({ ...was, ...more }, places, { busy }),
    sayFailed = (error) =>
      say(`A newer one couldn't be drawn: ${error.message.slice(0, 200)}.`, {
        failed: { mark: marked(), at: Date.now() },
      });
  try {
    hashes = sectionHashes(here, ownLook());
  } catch (error) {
    sayFailed(error); // Docs throws away what this prints.
    throw error;
  }
  stale = staleIn(was, hashes, places);
  if (!stale.length) {
    // Or it would still say that the last try didn't work, after what changed was taken back.
    if (!held(waits, WAITS_MS + LOCK_MS) && !isSaid(was, places)) savePage(was, places);
    return 0;
  }
  if (!now && was.failed?.mark === marked() && Date.now() - was.failed.at < TRY_AGAIN_MS) return 0;
  if (process.platform === "darwin" && !now) {
    say("What it shows has changed since. On a Mac the drawing would show in a window, so ask a session to draw it.");
    return 0;
  }
  // One waits for all of them, however often the page is opened.
  if (held(waits, WAITS_MS + LOCK_MS) || (now && held(lockOf(), LOCK_MS))) {
    if (now) console.log("Another drawing is under way, so this one did nothing.");
    return 0;
  }
  mkdirSync(places.folder, { recursive: true });
  writeFileSync(waits, String(process.pid));
  try {
    say("What it shows has changed since, so a new one is being drawn and takes its place here.");
    if (!now) {
      setPriority(constants.priority.PRIORITY_LOW); // What it starts is as low.
      // A session that draws its own sheets goes first too.
      for (const until = Date.now() + WAITS_MS; held(lockOf(), LOCK_MS) || (await load()) > FULL; await sleep(4000))
        if (Date.now() > until) throw new Error("this computer was busy for half an hour");
      was = pageIn(places); // Another checkout may have drawn it meanwhile, or an install have come.
      hashes = sectionHashes(here, ownLook());
      stale = staleIn(was, hashes, places);
      if (!stale.length) {
        savePage(was, places); // What changed was taken back.
        return 0;
      }
    }
    const { parts, order, errors } = await main(stale, { forPage: true });
    if (errors.length)
      throw new Error(errors.map(({ id, error }) => `${id} didn't draw: ${error.split("\n")[0]}`).join("; "));
    const repo = git("remote", "get-url", "origin")
        .replace(/^git@([^:]+):/, "https://$1/")
        .replace(/\.git$/, ""),
      pages = order.filter(([, section]) => /^(sidebar|.*-page|search-tabs)$/.test(section));
    const next = redrawn(
      was,
      {
        drawn: parts,
        order: [...pages, ...order.filter((one) => !pages.includes(one))].map(([id]) => id), // The screens first, then what they're made of.
        hashes,
        sections: stale,
        at: Date.now(),
        commit: git("rev-parse", "HEAD"),
        repo: repo.startsWith("https://") ? repo : null,
      },
      places.folder,
    );
    savePage(next, places);
    console.log(`${parts.length} parts drawn: ${places.doc}`);
    return 0;
  } catch (error) {
    sayFailed(error);
    throw error;
  } finally {
    rmSync(waits, { force: true });
  }
}

if (process.argv[1] && basename(process.argv[1]) === "kitchen-sink.mjs") {
  const args = process.argv.slice(2),
    flag = (name) => args.includes(name) && Boolean(args.splice(args.indexOf(name), 1)),
    keep = flag("--keep"),
    check = flag("--check"),
    dark = flag("--dark"),
    forDocs = flag("--page"),
    now = flag("--now"),
    at = args.indexOf("--theme"),
    [, asked = null] = at < 0 ? [] : args.splice(at, 2),
    named = asked && themeNamed(asked);
  if (at >= 0 && !named) {
    console.error(`kitchen-sink.mjs: --theme takes one of ${OUR_THEMES.join(", ")}`);
    process.exit(2);
  }
  if (args.some((arg) => arg.startsWith("-")) || (forDocs && (args.length || named || dark))) {
    console.error(
      "usage: node herdr-app/kitchen-sink.mjs [section... | all] [--keep] [--check] [--dark] [--theme <name>], or --page [--now]",
    );
    process.exit(2);
  }
  const run = () => {
    if (args.includes("all")) return main([], { keep, check, dark, named });
    if (args.length) return main(args, { keep, check, dark, named });
    const ours = touched();
    if (!ours) console.log("Git can't say what this checkout changed, so this draws everything.");
    else if (!ours.length) {
      console.log("Nothing on it is drawn with what this checkout changed. `all` draws it anyway.");
      return Promise.resolve(0);
    } else console.log(`Drawing what this checkout's changes touch: ${ours.join(", ")}`);
    return main(ours ?? [], { keep, check, dark, named });
  };
  (forDocs ? page({ now }) : run()).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`kitchen-sink.mjs: ${error.message}`);
      process.exit(1);
    },
  );
}
