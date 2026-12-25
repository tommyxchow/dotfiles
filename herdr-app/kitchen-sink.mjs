// The Kitchen sink: every part of our Herdr UI in every state, drawn and photographed, dark and light, in about a minute. Look at the
// sections a change touches after it, instead of opening each screen. It also says what it can find without eyes, and how long each part takes.
//
//   node herdr-app/kitchen-sink.mjs [section...] [--keep]
//
// Sections are the ones in parts/tc-parts/sections.js, like buttons or home, and in pages.js there, whole pages of ours read from made-up
// facts, like sidebar or changes-page; with none it's all of them. The sheets go to ~/.local/state/herdr-photos/<checkout>/kitchen-sink/, in place of the last
// run's, each small enough to be seen at full size, and it prints which parts changed since the last run. It opens a private window out of
// sight (try.sh) and closes it. On a Mac that shows meanwhile. With --keep the window stays for the next run, which then takes half as
// long. The first run without it closes it. It fails for a part that doesn't draw. What else it finds is printed, for you to judge.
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
import { isSaid, pageIn, placesIn, redrawn, savePage, sectionHashes, staleIn } from "./kitchen-page.mjs";
import { PHOTOS, alone, cuts, nearly, offLine, onPictures, overlaps, read, twoLooks, uneven } from "./parts/ink.mjs";
import { TIMES } from "./parts/tc-parts/zoom.js";
import { decodePng, encodePng } from "./settle.mjs";
import { setOf } from "./stand-ins.mjs";
import { sessionsIn } from "./try-safe/idle.mjs";
import { lending, take } from "./windows.mjs";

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

// Each file's Herdr is a made-up one whose kit says where icons are (parts/tc-parts/sink-*.js), and a page of ours uses the one copy of what's shared.
const JS = /\.js$/;
// Only what's new, since a window that's still open loads a changed file again.
const save = (path, text) => {
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
};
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
        : text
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
const iconFiles = () =>
  readdirSync(join(here, "mods")).flatMap((name) =>
    readdirSync(join(here, "mods", name))
      .filter((file) => file.endsWith(".svg"))
      .map((file) => `mods/${name}/${file}`),
  );
// What an open window reads only once: this checkout's icons, themes and fonts, each as [where it is, its place in the app].
export function still() {
  const fonts = join(here, "../fonts");
  return [
    ...iconFiles().map((file) => [join(here, file), file]),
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

// A photo from a sharper screen, like a Mac's, with a pixel for each of the page's own.
function plainSize(photo, width) {
  const by = Math.round(photo.width / width);
  if (Math.abs(photo.width / width - by) > 0.01)
    throw new Error(
      `this screen is scaled to ${Math.round((photo.width / width) * 100)}%, and this needs 100% or 200%`,
    );
  if (by <= 1) return photo;
  const small = { width: Math.floor(photo.width / by), height: Math.floor(photo.height / by) },
    data = Buffer.alloc(small.width * small.height * 4);
  for (let y = 0, to = 0; y < small.height; y++)
    for (let x = 0; x < small.width; x++, to += 4)
      photo.data.copy(data, to, (y * photo.width + x) * by * 4, (y * photo.width + x) * by * 4 + 4);
  return { ...small, data };
}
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

// With `forPage` it only photographs, and gives back { parts, order, errors } for the page.
const workOf = () =>
    slash(join(realpathSync(process.platform === "win32" ? tmpdir() : "/tmp"), `herdr-sink-${checkout}`)),
  lockOf = () => `${workOf()}.pid`;
async function main(asked, { keep = false, forPage = false } = {}) {
  const known = ["sections.js", "pages.js"].flatMap((name) =>
      [...readFileSync(join(here, "parts/tc-parts", name), "utf8").matchAll(/^  id: "(.+)",$/gm)].map(([, id]) => id),
    ),
    odd = asked.filter((id) => !known.includes(id));
  if (odd.length) throw new Error(`no section is called ${odd.join(" or ")}. There are ${known.join(", ")}`);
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
    TRY_SHOW: "away",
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
      execFile(bash, [`${here}/try.sh`, ...args], { env, encoding: "utf8", windowsHide: true }, (error, out, err) =>
        error ? fail(new Error(err || out || error.message)) : done(out),
      ),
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
  let closing;
  const shut = (keeps) =>
    (closing ??= (keeps ? Promise.resolve(lending().letGo(dir)) : close()).finally(() =>
      rmSync(lock, { force: true }),
    ));
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => shut().finally(() => process.exit(130)));
  try {
    const stamp = Date.now(),
      up = existsSync(app) && sameStill(app) && answers();
    if (up) {
      lending().hold(dir, process.pid);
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
      for (const until = Date.now() + (what.does === "sheets" ? 150_000 : 20_000); Date.now() < until; await sleep(20))
        try {
          const said = JSON.parse(readFileSync(`${app}/sink-out-${n}.json`, "utf8"));
          if (said.n === n) return said;
        } catch {
          /* None yet, or half written. */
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
    const look = async (theme) => {
      const file = `${app}/settings.json`;
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), appearance: theme, zoom: 1 }));
      for (let left = 40; left--; await sleep(60))
        if ((await ask({ does: "theme" })).dark === (theme === "dark")) return ask({ does: "recolor" });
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
    const inks = [];
    for (const theme of THEMES) {
      if (theme !== "dark") await look(theme);
      for (const [i, turn] of turns.entries()) {
        const { errors: bad } = await ask({ does: "turn", turn });
        if (theme === "dark") errors.push(...bad);
        photos[`${theme}-${i}`] = shot(`${theme}-${i}`);
        if (theme !== "dark" || forPage) continue;
        // A page that was cut off in one of the photos has other numbers from there on, so they're all taken once more.
        for (const isLast of [false, true]) {
          const lit = { leaves: null, files: [] },
            cut = new Set();
          for (let photo = 0; photo < PHOTOS && (isLast || !cut.size); photo++) {
            const said = await ask({ does: "turn", turn, photo });
            lit.leaves ??= said.leaves;
            for (const part of said.cut) cut.add(part);
            lit.files.push(shot(`ink-${i}-${photo}`));
          }
          if (cut.size && !isLast) continue;
          lit.leaves = lit.leaves.filter(({ part }) => !cut.has(part));
          errors.push(...[...cut].map((id) => ({ id, error: "it was cut off, so nothing in it was measured" })));
          inks.push(lit);
          break;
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
    const out = `${state}/herdr-photos/${checkout}/kitchen-sink`,
      was = existsSync(`${out}/run.json`) ? JSON.parse(readFileSync(`${out}/run.json`, "utf8")) : { prints: {} },
      fresh = `${out}.new`,
      prints = asked.length ? { ...was.prints } : {},
      changed = new Set(),
      names = [];
    rmSync(fresh, { recursive: true, force: true });
    mkdirSync(fresh, { recursive: true });
    for (const theme of THEMES)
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
    const found = drawnTwice();
    for (const { tall, parts } of sheets)
      if (tall > first.height)
        found.push({ part: parts.at(-1).id, says: `is ${tall - first.height}px taller than this screen has room for` });
    for (const { files, leaves } of inks) {
      const pairs = read(files.map(seen), leaves);
      found.push(...overlaps(pairs), ...[cuts, uneven, alone, nearly, onPictures].flatMap((finds) => finds(leaves)));
    }
    for (const finds of [offLine, twoLooks]) found.push(...finds(inks.flatMap(({ leaves }) => leaves)));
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
      JSON.stringify({ at: Date.now(), prints, found, speed, errors, files: names.map(({ file }) => file) }),
    );
    rmSync(out, { recursive: true, force: true });
    renameSync(fresh, out);
    writeFileSync(`${state}/herdr-photos/${checkout}/checkout`, `${dirname(here)}\n`); // photos.sh clears one that's gone by it.
    const list = (title, lines) =>
      lines.length && console.log(`\n${title}\n${lines.map((line) => `  ${line}`).join("\n")}`);
    console.log(`${sheets.length} sheets in each theme, in ${took()}: ${out}`);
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
    list("Slowest, of the 50 ms a draw has", speed.slice(0, 5).map(timeSays));
    await gone;
    return errors.length ? 1 : 0;
  } finally {
    await shut(keep);
  }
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
    forDocs = flag("--page"),
    now = flag("--now");
  if (args.some((arg) => arg.startsWith("-")) || (forDocs && args.length)) {
    console.error("usage: node herdr-app/kitchen-sink.mjs [section...] [--keep], or --page [--now]");
    process.exit(2);
  }
  (forDocs ? page({ now }) : main(args, { keep })).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`kitchen-sink.mjs: ${error.message}`);
      process.exit(1);
    },
  );
}
