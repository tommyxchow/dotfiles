// Draws every part of our Herdr UI on one board and photographs it, dark and light, in under a minute: look at it after a change
// instead of opening each screen. It also says what it can find without eyes, and how long each part takes to draw.
//
//   node herdr-app/board.mjs [section...] [--keep] [--to <folder>]
//
// Sections are the ones in parts/tc-parts/sections.js, like buttons or home; with none it's all of them. The sheets go to
// ~/.local/state/herdr-photos/<checkout>/board/, in place of the last run's, each small enough to be seen at full size, with index.html beside them, and it prints
// which changed since the last run. It opens a private window out of sight (try.sh) and closes it. On a Mac that shows meanwhile.
// With --keep the window stays for the next run, which then takes half as long. The first run without it closes it.
// It fails for a part that doesn't draw. What else it finds is printed, for you to judge.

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
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import { PHOTOS, cuts, offLine, overlaps, read } from "./parts/ink.mjs";
import { TIMES } from "./parts/tc-parts/zoom.js";
import { decodePng } from "./settle.mjs";
import { SCREENS } from "./stress.mjs";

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

// Each file's Herdr kit is the one that says where icons are, and a page of Docs or the sidebar uses the board's copy of what's shared.
const JS = /\.js$/;
// Only what's new, since a window that's still open loads a changed file again.
const save = (path, text) => {
  if (!existsSync(path) || readFileSync(path, "utf8") !== text) writeFileSync(path, text);
};
function put(from, to, up, shared = "./shared/", instead = {}) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from)) {
    if (!JS.test(name)) continue;
    const text = instead[name] ?? readFileSync(join(from, name), "utf8");
    save(
      join(to, name),
      name === "ink.js" || name === "board-kit.js"
        ? text
        : text.replaceAll('from "gpui-kit"', `from "${up}/board-kit.js"`).replaceAll('"./shared/', `"${shared}`),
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
  // One pane with the board and nothing else.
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
      children: [{ id: "board", type: "block", content: { mod: "tc-parts" } }],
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
  put(join(here, "shared"), join(mod, "shared"), "..");
  put(join(here, "mods/tc-docs"), join(mod, "docs"), "..", "../shared/");
  put(join(here, "mods/tc-side"), join(mod, "side"), "..", "../shared/");
  save(join(mod, "shared/probe.js"), readFileSync(join(here, "parts/probe.js"), "utf8"));
  save(join(mod, "mod.json"), readFileSync(join(here, "parts/tc-parts/mod.json"), "utf8"));
  put(join(here, "parts/tc-parts"), mod, ".", "./shared/", {
    "board-icons.js": `export const ICONS = ${JSON.stringify(icons)};\n`,
    "stamp.js": `export const STAMP = ${stamp};\n`,
  });
}

// ---- pictures

// A photo from a sharper screen, like a Mac's, with a pixel for each of the page's own.
function plainSize(photo, width) {
  const by = Math.round(photo.width / width);
  if (Math.abs(photo.width / width - by) > 0.01)
    throw new Error(
      `this screen is scaled to ${Math.round((photo.width / width) * 100)}%, and the board needs 100% or 200%`,
    );
  if (by <= 1) return photo;
  const small = { width: Math.floor(photo.width / by), height: Math.floor(photo.height / by) },
    data = Buffer.alloc(small.width * small.height * 4);
  for (let y = 0, to = 0; y < small.height; y++)
    for (let x = 0; x < small.width; x++, to += 4)
      photo.data.copy(data, to, (y * photo.width + x) * by * 4, (y * photo.width + x) * by * 4 + 4);
  return { ...small, data };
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
export function encodePng({ width, height, data }) {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0, to = 0; y < height; y++) {
    raw[to++] = 2; // Each line as what differs from the one above, which on a screen is mostly nothing.
    for (let x = 0, at = y * width * 4; x < width; x++, at += 4)
      for (let c = 0; c < 3; c++) raw[to++] = data[at + c] - (y ? data[at + c - width * 4] : 0);
  }
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type, "ascii"), body]),
      out = Buffer.alloc(named.length + 8);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), named.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", head),
    chunk("IDAT", deflateSync(raw, { level: 3 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---- the run

async function main(asked, { to, keep }) {
  const known = [...readFileSync(join(here, "parts/tc-parts/sections.js"), "utf8").matchAll(/^  id: "(.+)",$/gm)].map(
      ([, id]) => id,
    ),
    odd = asked.filter((id) => !known.includes(id));
  if (odd.length) throw new Error(`no section is called ${odd.join(" or ")}. There are ${known.join(", ")}`);
  if (to && !isOurs(to)) throw new Error(`${to} has something else in it, so the board isn't put there`);
  const from = Date.now(),
    took = () => `${((Date.now() - from) / 1000).toFixed(1)}s`,
    say = (words) => process.env.BOARD_SLOW && console.error(took(), words);
  const temp = realpathSync(process.platform === "win32" ? tmpdir() : "/tmp"),
    work = slash(join(temp, `herdr-board-${checkout}`)),
    home = `${work}/home`,
    dir = `${home}/try`,
    app = `${dir}/home`;
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    TRY_SHOW: "away",
    TRY_SIZE: "3840x2160",
    HERDR_APP_NO_SOUND: "1",
    TRY_SOURCE_HOME: own,
    XDG_STATE_HOME: state,
    GH_CONFIG_DIR: `${home}/.config/gh`,
  };
  for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "TRY_REAL_SPACES"]) delete env[name];
  const tryIt = (...args) =>
    new Promise((done, fail) =>
      execFile(bash, [`${here}/try.sh`, ...args], { env, encoding: "utf8" }, (error, out, err) =>
        error ? fail(new Error(err || out || error.message)) : done(out),
      ),
    );
  const close = async () => {
    if (existsSync(dir)) await tryIt("down", dir).catch(() => tryIt("down", dir));
    rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  const lock = `${work}.pid`;
  claim(lock);
  const answers = () => {
    try {
      execFileSync("herdr-app", ["status"], { env: { ...env, HERDR_APP_HOME: app }, stdio: "ignore" });
      return true;
    } catch {
      return false;
    }
  };
  let closing;
  const shut = (keeps) =>
    (closing ??= (keeps ? Promise.resolve() : close()).finally(() => rmSync(lock, { force: true })));
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => shut().finally(() => process.exit(130)));
  try {
    const stamp = Date.now(),
      up = existsSync(app) && sameStill(app) && answers();
    if (up) putParts(join(app, "mods/tc-parts"), stamp);
    else {
      await close(); // What a run that was killed left, or a window with an icon or a color that has changed since.
      mkdirSync(`${home}/AppData/Local`, { recursive: true }); // Or PowerShell keeps its cache in the folder this runs in.
      build(app, stamp);
      say("built");
      await tryIt("up", dir);
      await tryIt("wait", dir);
    }
    say("open");
    let n = stamp;
    const ask = async (what) => {
      writeFileSync(`${app}/board.json`, JSON.stringify({ n: ++n, stamp, ...what }));
      for (const until = Date.now() + 15_000; Date.now() < until; await sleep(20))
        try {
          const said = JSON.parse(readFileSync(`${app}/board-out-${n}.json`, "utf8"));
          if (said.n === n) return said;
        } catch {
          /* None yet, or half written. */
        }
      throw new Error(
        `the board never answered. ${execFileSync("herdr-app", ["status"], { env: { ...env, HERDR_APP_HOME: app }, encoding: "utf8" }).slice(0, 2000)}`,
      );
    };
    const shot = (name) => {
      execFileSync("herdr-app", ["shot", `${work}/${name}.png`], { env: { ...env, HERDR_APP_HOME: app } });
      return `${work}/${name}.png`;
    };
    const look = async (theme) => {
      const file = `${app}/settings.json`;
      writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), appearance: theme }));
      for (let left = 40; left--; await sleep(60))
        if ((await ask({ does: "theme" })).dark === (theme === "dark")) return;
      throw new Error(`the window didn't turn ${theme}`);
    };
    await look("dark");
    const { sheets, wide, width, missing } = await ask({ does: "sheets", only: asked });
    if (missing.length) throw new Error(`these never said how tall they are: ${missing.join(", ")}`);
    say(`${sheets.length} sheets`);
    const seen = (file) => plainSize(decodePng(readFileSync(file)), width);
    const first = seen(shot("first")),
      across = Math.max(1, Math.floor(first.width / wide)),
      turns = [];
    for (let i = 0; i < sheets.length; i += across) turns.push(sheets.slice(i, i + across).map((_, k) => i + k));
    const photos = {},
      errors = [];
    const inks = [];
    for (const theme of THEMES) {
      if (theme !== "dark") await look(theme);
      for (const [i, turn] of turns.entries()) {
        const { errors: bad } = await ask({ does: "turn", turn });
        if (theme === "dark") errors.push(...bad);
        photos[`${theme}-${i}`] = shot(`${theme}-${i}`);
        if (theme !== "dark") continue;
        const lit = { leaves: null, files: [] };
        for (let photo = 0; photo < PHOTOS; photo++) {
          const said = await ask({ does: "turn", turn, photo });
          lit.leaves ??= said.leaves;
          lit.files.push(shot(`ink-${i}-${photo}`));
        }
        inks.push(lit);
      }
      say(`${theme} photographed`);
    }
    const { times } = await ask({ does: "time", only: asked });
    say("timed");
    const gone = keep ? null : tryIt("down", dir).catch(() => {}); // `shut` tries again.

    // Everything from here is only pictures.
    const out = `${state}/herdr-photos/${checkout}/board`,
      was = existsSync(`${out}/board.json`) ? JSON.parse(readFileSync(`${out}/board.json`, "utf8")) : { prints: {} },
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
      found.push(...overlaps(pairs), ...cuts(leaves), ...offLine(leaves));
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
      `${fresh}/board.json`,
      JSON.stringify({ at: Date.now(), prints, found, speed, errors, files: names.map(({ file }) => file) }),
    );
    writeFileSync(`${fresh}/index.html`, pageOf({ names, found, speed, errors, screens: screens() }));
    rmSync(out, { recursive: true, force: true });
    renameSync(fresh, out);
    writeFileSync(`${state}/herdr-photos/${checkout}/checkout`, `${dirname(here)}\n`); // photos.sh clears one that's gone by it.
    if (to) {
      for (const file of lastIn(to)) rmSync(join(to, file), { force: true });
      cpSync(out, to, { recursive: true });
    }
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
      found.map(({ part, says }) => `${part}: ${says}`),
    );
    list("Slowest, of the 50 ms a draw has", speed.slice(0, 5).map(timeSays));
    await gone;
    return errors.length ? 1 : 0;
  } finally {
    await shut(keep);
  }
}
// The sheets a run before this one put in `folder`, which has nothing else of ours. Only those are ever taken away.
function lastIn(folder) {
  try {
    return JSON.parse(readFileSync(join(folder, "board.json"), "utf8")).files.filter((file) =>
      /^[\w-]+\.png$/.test(file),
    );
  } catch {
    return [];
  }
}
const isOurs = (folder) => !existsSync(folder) || !readdirSync(folder).length || lastIn(folder).length > 0;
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
        throw new Error(`another board of this checkout is running (process ${other})`);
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

// What stress.mjs last measured of whole screens with as much in them as I have, slowest first, or null before its first run.
function screens() {
  try {
    const { sizes, results } = JSON.parse(readFileSync(SCREENS, "utf8")),
      steps = results[sizes.indexOf(1)] ?? [];
    return {
      at: statSync(SCREENS).mtime,
      steps: steps.filter(({ longest }) => longest > 0).sort((a, b) => b.longest - a.longest),
    };
  } catch {
    return null;
  }
}

const safe = (words) => String(words).replaceAll("&", "&amp;").replaceAll("<", "&lt;");
export function pageOf({ names, found, speed, errors, screens }) {
  const rows = (list) =>
    list.map((cells) => `<tr>${cells.map((cell) => `<td>${safe(cell)}</td>`).join("")}</tr>`).join("");
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Every part of our Herdr UI</title>
<style>
  :root { color-scheme: dark light; --page: #100f0f; --words: #cecdc3; --quiet: #878580; --line: #343331; }
  body { margin: 0; padding: 28px 32px 80px; background: var(--page); color: var(--words); font: 14px/1.5 "Allo TT", system-ui, sans-serif; }
  body:has(#light:checked) { --page: #fffcf0; --words: #100f0f; --quiet: #6f6e69; --line: #dad8ce; }
  body:has(#dark:checked) .light, body:has(#light:checked) .dark { display: none; }
  h1 { font-size: 24px; margin: 0 0 12px; } h2 { font-size: 16px; margin: 32px 0 8px; }
  label { margin-right: 16px; cursor: pointer; } img { display: block; max-width: 100%; margin-top: 16px; border: 1px solid var(--line); border-radius: 8px; }
  table { border-collapse: collapse; } td { padding: 3px 24px 3px 0; vertical-align: top; } td:first-child { white-space: nowrap; }
  p { color: var(--quiet); margin: 0 0 8px; }
</style>
<h1>Every part of our Herdr UI</h1>
<label><input type="radio" name="theme" id="dark" checked> Dark</label><label><input type="radio" name="theme" id="light"> Light</label>
${names.map(({ file, theme }) => `<a href="${file}" class="${theme}"><img src="${file}" loading="lazy" alt="${safe(file.replace(".png", ""))}"></a>`).join("\n")}
<h2>To look at</h2>${errors.length + found.length ? `<table>${rows([...errors.map(({ id, error }) => [id, error]), ...found.map(({ part, says }) => [part, says])])}</table>` : "<p>Nothing found.</p>"}
<h2>How long each part takes to draw</h2><p>Herdr stops a draw at 50 ms. The slowest is first, for as many as are on screen at once.</p>
<table>${rows(speed.map(({ id, ms, all, says }) => (all === null ? [UNTIMED, id, "Herdr cut it off"] : [`${all.toFixed(1)} ms`, id, says ? `${says}, ${ms.toFixed(1)} ms for what's here` : ""])))}</table>
${
  screens?.steps.length
    ? `<h2>The slowest draw of a whole screen</h2><p>With as much in it as I have, from stress.mjs, run ${safe(screens.at.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }))}.</p>
<table>${rows(screens.steps.map(({ name, longest }) => [`${longest} ms`, name]))}</table>`
    : ""
}
</html>
`;
}

if (process.argv[1] && basename(process.argv[1]) === "board.mjs") {
  const args = process.argv.slice(2),
    at = args.indexOf("--to"),
    to = at < 0 ? null : args.splice(at, 2)[1],
    kept = args.indexOf("--keep"),
    keep = kept >= 0 && args.splice(kept, 1).length > 0;
  if (args.some((arg) => arg.startsWith("-"))) {
    console.error("usage: node herdr-app/board.mjs [section...] [--keep] [--to <folder>]");
    process.exit(2);
  }
  main(args, { to, keep }).then(
    (code) => process.exit(code),
    (error) => {
      console.error(`board.mjs: ${error.message}`);
      process.exit(1);
    },
  );
}
