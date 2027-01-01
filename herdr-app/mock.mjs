#!/usr/bin/env node
// Opens a made-up Herdr you can click around in: the real panels on made-up docs, repos, sessions and requests, with every state within reach.
//
//   node herdr-app/mock.mjs          opens it on a normal day
//   node herdr-app/mock.mjs close    closes it
//
// It's a window like any other, and stays for as long as you leave it open. A strip at its foot says it's made up, and switches between a
// normal, a crowded and a nearly empty day, puts a session in any state, and makes what a page reads take forever or fail. Its Parts button
// opens every shared part, live (parts/tc-live).
//
// Nothing in it reaches anything real: mock/mock-seal.js has what each panel may ask for, and mock.test.mjs and mock-bait.mjs prove it.
// It's a private window of try.sh's with a turn of its own (windows.mjs), so it never takes one of a session's two. A program of its own
// (`keep`) opens it, does what the strip asks, and waits for the window to go. Then it ends every program in it and deletes its folder. If that
// program is stopped first, the window notices within half a minute and closes, and the next open clears what's left.
//
// It runs the code of this checkout as it was when it opened, so close it and open it again after an edit.

import { execFile, execFileSync, spawn } from "node:child_process";
import {
  chmodSync,
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { changedFiles, changedPanels, layoutVersion } from "./changed-panels.mjs";
import { iconFiles } from "./kitchen-sink.mjs";
import { SHELL_SAYS, coreOf, setOf, start } from "./stand-ins.mjs";
import { AGENT_NAMES, standIn } from "./mock/mock-seal.js";
import { folder, isUp, lending } from "./windows.mjs";

const slash = (path) => path.replaceAll("\\", "/"),
  sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const here = slash(dirname(fileURLToPath(import.meta.url))),
  bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash";
// By the name the strip has for it, what photos-demo.mjs and stand-ins.mjs call it.
export const SETS = { normal: "after", crowded: "heavy", empty: "few" };
const LOOK_MS = 250,
  OPENS_MS = 180_000,
  CLOSES_MS = 60_000;

// ---- what's in the window's folder

// The made-up home is the folder itself, and the window's own folder is inside it, since Herdr lets a panel read only its home folders.
const placesIn = (made) => ({
  made,
  dir: `${made}/try`,
  app: `${made}/try/home`,
  desk: `${made}/mock`, // What the strip, the sessions and the program that keeps the window say to each other.
});
const read = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null; // It isn't there yet, or is being written.
  }
};
const save = (file, what) => {
  writeFileSync(`${file}.new`, JSON.stringify(what));
  for (let left = 20; ; left--)
    try {
      return renameSync(`${file}.new`, file);
    } catch (error) {
      if (!left) throw error; // Windows refuses one that's being read.
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25);
    }
};

// ---- the seal, from outside

// What a real sign-in, core or session is found by. TRY_ and HERDR_ are another window's, but for where Herdr itself and its home are.
const KEPT = /^(?:TRY_(?:SOURCE_HOME|SIZE|LINE|HC)|HERDR_APP|HERDR_CLOUD_SCREEN)$/,
  REAL =
    /^(?:HC|CLAUDE|ANTHROPIC|OPENAI|OPENCODE|CODEX|GEMINI|GH|GITHUB|GIT|SSH|GPG|AWS|TRY|HERDR|XDG_CONFIG|XDG_DATA)(?:_|$)|^(?:CLAUDECODE|ZDOTDIR|ENV|BASH_ENV|NODE_OPTIONS)$|TOKEN|SECRET|PASSWORD|CREDENTIAL|API_?KEY/i;
const NOWHERE = "http://127.0.0.1:9"; // Nothing listens there, so what does try to go out fails at once.
// What every program of the window gets: this computer's own, without what leads to the person's work.
export function envFor(from, { made, desk }, holder = process.pid) {
  const env = Object.fromEntries(Object.entries(from).filter(([name]) => KEPT.test(name) || !REAL.test(name))),
    home = from.HOME ?? homedir(),
    path = Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH";
  return {
    ...env,
    HOME: made,
    USERPROFILE: made,
    XDG_CONFIG_HOME: `${made}/.config`,
    GH_CONFIG_DIR: `${made}/.config/gh`, // Empty, so it's signed out.
    // The window's own core and its turn are found here, both under names that are no other's (try.sh).
    XDG_STATE_HOME: from.XDG_STATE_HOME ?? slash(join(home, ".local/state")),
    TRY_SOURCE_HOME: from.TRY_SOURCE_HOME ?? slash(join(home, ".config/herdr-app")),
    TRY_FOLDER: `${made}/Developer`,
    TRY_SHOW: from.TRY_SHOW === "away" ? "away" : "1",
    TRY_HOLDER: String(holder),
    TRY_MOCK: `${here}/mock.mjs`, // try.sh runs its `put` before the window opens.
    ...(from.APPDATA && { APPDATA: `${made}/AppData/Roaming` }),
    [path]: [`${desk}/bin`, env[path]].filter(Boolean).join(delimiter), // First the `gh` that our own scripts ask (`putHome`).
    GIT_ALLOW_PROTOCOL: "file",
    GIT_TERMINAL_PROMPT: "0",
    HERDR_APP_NO_UPDATE: "1",
    HERDR_APP_NO_SOUND: "1",
    DO_NOT_TRACK: "1",
    ...Object.fromEntries(
      ["HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY"].flatMap((name) => [
        [name, NOWHERE],
        [name.toLowerCase(), NOWHERE],
      ]),
    ),
    NO_PROXY: "",
    no_proxy: "",
    NODE_USE_ENV_PROXY: "1", // Or Node's own fetch goes around those.
  };
}

const prints = (what) => `console.log(${JSON.stringify(JSON.stringify(what))});\n`;
// Our scripts that would read this computer or GitHub, by file, with what makes the one that stands in for it. These say the same as the
// Kitchen sink's and photos.sh's do, so there's one set of made-up data.
const demo = (what) => (set) =>
  execFileSync(process.execPath, [`${here}/photos-demo.mjs`, what, set], { encoding: "utf8", windowsHide: true });
const facts = () => import("./mock/made-up-computer.mjs");
export const MADE_UP = {
  "reviews.mjs": demo("reviews"),
  "cloud.mjs": demo("cloud"),
  "badge.mjs": demo("pushes"),
  "failure.mjs": demo("why"),
  "machine.mjs": async () => (await facts()).machine(),
  "vitals.mjs": async () => (await facts()).vitals(),
  "parts.mjs": async () => (await facts()).parts(),
  "leftovers.mjs": async (set) => (await facts()).leftovers(set),
};
async function putMadeUp({ app }, set) {
  const side = `${app}/mods/tc-side`;
  // The stand-in for the pushes asks the real one what the made-up repos hold. With a nearly empty day that one answers alone.
  if (existsSync(`${side}/badge.mjs`) && !existsSync(`${side}/badge-real.mjs`))
    copyFileSync(`${side}/badge.mjs`, `${side}/badge-real.mjs`);
  for (const [name, make] of Object.entries(MADE_UP)) {
    if (!existsSync(`${side}/${name}`)) continue;
    writeFileSync(
      `${side}/${name}`,
      name === "badge.mjs" && set === "few" ? readFileSync(`${side}/badge-real.mjs`) : await make(set),
    );
  }
}

// Each panel's Herdr, kit and files are ours, which pass on only what stays in the window (mock/).
const INSTEAD = { herdr: "mock-herdr.js", "gpui-kit": "mock-kit.js", "fs/promises": "mock-disk.js" };
const IMPORTS = /(\bfrom\s*|\bimport\s*\(?\s*)(["'])(herdr|gpui-kit|fs\/promises)\2/g;
export const sealedText = (text, up = ".") =>
  text.replace(IMPORTS, (_, start, quote, name) => `${start}${quote}${up}/${INSTEAD[name]}${quote}`);
const OURS = /^mock-[a-z]+\.js$/;
// The files of every panel in the window, and of Herdr's own pages, like its settings and its palette. What guards it is no panel, and talks
// to Herdr itself.
const panelFiles = (app) =>
  ["mods", "frame"]
    .filter((kind) => existsSync(`${app}/${kind}`))
    .flatMap((kind) => readdirSync(`${app}/${kind}`).map((mod) => ({ kind, mod, at: `${app}/${kind}/${mod}` })))
    .filter(({ mod, at }) => mod !== "try-safe" && statSync(at).isDirectory())
    .flatMap(({ kind, mod, at }) =>
      readdirSync(at, { recursive: true })
        .map(slash)
        .filter((name) => name.endsWith(".js"))
        .map((name) => ({ kind, mod, at, name, file: `${at}/${name}` })),
    );
// Those Herdr comes with are left for once the window is open, since it puts one that was changed before back as it opens. Until then
// they can start nothing and read nothing real either: the seal is the whole world's, and ours have closed it by then.
export function sealPanels(app, rules, isOpen = true) {
  const own = isOpen ? {} : (read(`${app}/installed.json`) ?? {}),
    isIn = ({ kind, mod }) => isOpen || (kind === "mods" && !(mod in own));
  const shims = readdirSync(`${here}/mock`).filter((name) => OURS.test(name) && name !== "mock-rules.js");
  for (const at of new Set(
    panelFiles(app)
      .filter(isIn)
      .map(({ at }) => at),
  )) {
    for (const name of shims) copyFileSync(`${here}/mock/${name}`, `${at}/${name}`);
    writeFileSync(`${at}/mock-rules.js`, `export const RULES = ${JSON.stringify(rules)};\n`);
  }
  for (const { name, file } of panelFiles(app).filter(isIn)) {
    if (OURS.test(name)) continue;
    const text = readFileSync(file, "utf8"),
      now = sealedText(text, name.includes("/") ? name.replace(/[^/]+/g, "..").replace(/\/\.\.$/, "") : ".");
    if (now !== text) writeFileSync(file, now);
  }
  const left = unsealed(app, isIn);
  if (left.length) throw new Error(`${left.join(", ")} would still ask Herdr itself`);
}
// Herdr keeps a copy of each of its own panels that somebody edits, as `menu-edited`, and its picker would list them all.
function dropCopies({ app }) {
  for (const mod of Object.keys(read(`${app}/installed.json`) ?? {}))
    rmSync(`${app}/mods/${mod}-edited`, { recursive: true, force: true });
}
const rulesFor = ({ made }, isShellOurs = true) => ({
  made,
  node: slash(process.execPath),
  agent: `${here}/stand-ins.mjs`,
  isShellOurs,
});
// Any panel that still asks Herdr itself.
export const unsealed = (app, isIn = () => true) =>
  panelFiles(app)
    .filter(isIn)
    .filter(
      ({ name, file }) => !OURS.test(name) && sealedText(readFileSync(file, "utf8")) !== readFileSync(file, "utf8"),
    )
    .map(({ mod, name }) => `${mod}/${name}`);

// A made-up agent by each one's name, first in the window's PATH. A panel never starts the real one (mock-seal.js), but `herdr-app do tab.new`
// from a session outside asks no panel. On Windows Herdr finds that program by the person's own PATH, so there only the guide says not to.
export function putAgents({ made, desk }) {
  const bin = `${desk}/bin`;
  mkdirSync(bin, { recursive: true });
  for (const name of AGENT_NAMES) {
    const words = standIn(rulesFor({ made }), "new", name);
    writeFileSync(
      `${bin}/${name}`,
      `#!/bin/sh\nexec ${words.map((word) => `'${word.replaceAll("'", "'\\''")}'`).join(" ")} "$@"\n`,
    );
    chmodSync(`${bin}/${name}`, 0o755);
  }
}
// What a terminal of the window starts, and what git may reach there. The core and its shell get few of the variables the window was started
// with (`envFor`), but the made-up home is always theirs.
function putHome(at) {
  const { made, desk } = at,
    says = "gh is signed out in the made-up window";
  // Node doesn't start a .cmd by that name, so on Windows a script gets the real one, which finds no sign-in and no way out (`envFor`).
  mkdirSync(`${desk}/bin`, { recursive: true });
  writeFileSync(`${desk}/bin/gh`, `#!/bin/sh\necho "${says}" >&2\nexit 1\n`);
  chmodSync(`${desk}/bin/gh`, 0o755);
  putAgents(at);
  for (const folder of CONFIGS) {
    mkdirSync(`${made}/${folder}/herdr-core`, { recursive: true });
    writeFileSync(
      `${made}/${folder}/herdr-core/config.toml`,
      `shell = ${JSON.stringify(standIn(rulesFor(at), "shell"))}\n`,
    );
  }
  // With no helper a Mac's or Windows's saved sign-in stays out too, which their own git setup names.
  writeFileSync(
    `${made}/.gitconfig`,
    '[protocol]\n\tallow = never\n[protocol "file"]\n\tallow = always\n[credential]\n\thelper =\n',
  );
}
const CONFIGS = [".config", "AppData/Roaming"]; // Where the core looks on a Mac and Linux, and on Windows.
// Whether the core took that shell. The window opens with one plain terminal, so that one is asked.
async function isShellOurs(hc) {
  for (let left = 40; left; left--, await sleep(250))
    // Ten seconds, and it's there in one.
    for (const { address } of await terminalsOf(hc)) if ((await hc("read", address)).includes(SHELL_SAYS)) return true;
  return false;
}
// Where it didn't, the keys that open a terminal go, since they ask no panel. The panels' own buttons name the shell then (mock-seal.js).
const dropTerminalKeys = ({ app }) =>
  edit(`${app}/keys.json`, (keys) => withoutKeys(keys, /^(?:tab\.new|space\.new|pane\.split|terminal\.open)\b/));
// The key for a new space says where, as the seal does for a button (`commandRule`).
export const spacesIn = (keys, folder) =>
  JSON.parse(JSON.stringify(keys), (_, key) =>
    key === "space.new" ? { command: "space.new", args: { folder } } : key,
  );
export const withoutKeys = (keys, commands) =>
  Object.fromEntries(
    Object.entries(keys).map(([where, held]) => [
      where,
      held && typeof held === "object"
        ? Object.fromEntries(
            Object.entries(held).filter(([, key]) => !key?.args?.argv && !commands.test(key?.command ?? key)),
          )
        : held,
    ]),
  );

// ---- the window's own home, before it opens

const edit = (file, change) => writeFileSync(file, `${JSON.stringify(change(read(file) ?? {}), null, 2)}\n`);
const STRIP = "tc-mock";
export const STRIP_TALL = 34;
// What a layout says of its outermost box. The rest is for the whole window, like which panel its notices are, and counts only at the top.
const BOX = new Set(["id", "type", "background", "divider", "gap", "padding", "corners"]);
// Ours under everything, and the guard before it all, so nothing has drawn by the time it's up.
export function withStrip(layout) {
  if (layout.id === "mock-window") return layout;
  const { children = [], ...rest } = layout,
    isGuard = (child) => child?.id === "try-safe",
    pick = (isBox) => Object.fromEntries(Object.entries(rest).filter(([name]) => BOX.has(name) === isBox));
  return {
    ...pick(false),
    id: "mock-window",
    type: "column",
    children: [
      ...children.filter(isGuard),
      { ...pick(true), children: children.filter((child) => !isGuard(child)) },
      { id: STRIP, type: "block", size: { px: STRIP_TALL }, min: STRIP_TALL, content: { mod: STRIP } },
    ],
  };
}
async function put(app) {
  const at = placesIn(slash(dirname(dirname(app)))),
    set = SETS[read(`${at.desk}/state.json`)?.set ?? "normal"];
  putStrip(at);
  putLive(at);
  await putMadeUp(at, set);
  sealPanels(app, rulesFor(at, false), false); // Until one of its terminals has shown which shell it has (`keep`).
  for (const name of readdirSync(`${app}/layouts`).filter((name) => name.endsWith(".json")))
    edit(`${app}/layouts/${name}`, withStrip);
  edit(`${app}/settings.json`, ({ wsl: _wsl, worktrees: _worktrees, ...settings }) => settings); // Both can be folders of this computer's own.
  edit(`${app}/shared.json`, (state) => ({ ...state, "frame.welcomed": "finished" }));
  // A terminal's own paste keys read the real clipboard, and ask no panel.
  edit(`${app}/keys.json`, (keys) => spacesIn(withoutKeys(keys, /^terminal\.(?:copy|paste)/), `${at.made}/Developer`));
}
// Every .js file of `from` in `to`, each as `change` makes it, or as it is.
function copyPanel(from, to, { change = (text) => text, skips = new Set(), instead = {} } = {}) {
  mkdirSync(to, { recursive: true });
  for (const name of readdirSync(from).filter((name) => /\.js(?:on)?$/.test(name) && !skips.has(name)))
    writeFileSync(`${to}/${name}`, instead[name] ?? change(readFileSync(`${from}/${name}`, "utf8")));
}
// The two panels only this window has.
function putStrip({ app }) {
  copyPanel(`${here}/parts/${STRIP}`, `${app}/mods/${STRIP}`);
  copyPanel(`${here}/shared`, `${app}/mods/${STRIP}/shared`);
}
// The page of live parts, with a copy of the Kitchen sink's list and of all it draws with. Each of those gets a Herdr that stays in the page
// (parts/tc-live), and what they keep for the whole window is the page's own, so a press there never changes the real panels.
const LIVE = { herdr: "live-world.js", "gpui-kit": "live-kit.js", "gpui-base": "live-base.js" },
  OF_PHOTOS = [
    "main.js",
    "mod.json",
    "ink.js",
    "shapes.js",
    "reply.js",
    "sink-kit.js",
    "sink-fs.js",
    "sink-world.js",
    "sink-sessions.js",
  ],
  OF_PAGES = ["made-up-week.js", "made-up-numbers.js"];
export const liveText = (text, up = "..") =>
  text
    .replace(/(\bfrom )"(herdr|gpui-kit|gpui-base)"/g, (_, from, name) => `${from}"${up}/${LIVE[name]}"`)
    .replaceAll('"./sink-world.js"', '"./live-world.js"')
    .replace(/globalThis\.tc(?=[A-Z])/g, "globalThis.tcLive")
    .replaceAll('"./shared/', `"${up}/shared/`);
function putLive({ app }) {
  const to = `${app}/mods/tc-live`;
  copyPanel(`${here}/shared`, `${to}/shared`, { change: (text) => liveText(text) });
  for (const mod of readdirSync(`${here}/mods`))
    copyPanel(`${here}/mods/${mod}`, `${to}/${mod.replace(/^tc-/, "")}`, {
      change: (text) => liveText(text),
      skips: new Set(["mod.json"]),
    });
  copyPanel(`${here}/parts/tc-parts`, to, {
    change: (text) => liveText(text, "."),
    skips: new Set([...OF_PHOTOS, ...OF_PAGES]),
    instead: {
      "sink-icons.js": `export const ICONS = ${JSON.stringify(iconFiles())};\n`,
      "pages.js": "export const SECTIONS = [];\n", // The pages themselves are in the window.
    },
  });
  copyPanel(`${here}/parts/tc-live`, to);
}

// ---- the program that keeps it

const running = (pid) => {
  try {
    return process.kill(pid, 0);
  } catch (error) {
    return error.code === "EPERM";
  }
};
// On a Mac the app goes on with no window, and on Windows the number Git Bash noted says nothing, so there the window itself is asked. A busy
// computer's answers late or not every time, so it's gone once it has missed `most` in a row.
export function answering(ask, { every = 1500, most = 10 } = {}) {
  let last = 0,
    missed = 0;
  return async () => {
    if (Date.now() - last < every) return true;
    last = Date.now();
    missed = (await ask()) ? 0 : missed + 1;
    return missed < most;
  };
}
const again = async (act, times = 20) => {
  for (let left = times; ; left--)
    try {
      return act();
    } catch (error) {
      if (!left) throw error; // Windows keeps a folder some program was in for a moment after it ended.
      await sleep(250);
    }
};
// Everything of a day, and nothing of the window itself or of what its terminals start with.
const KEEPS = new Set(["try", "mock", ".gitconfig", ".config", "AppData"]);
const wipe = (made) =>
  again(() => {
    for (const name of readdirSync(made))
      if (!KEEPS.has(name)) rmSync(join(made, name), { recursive: true, force: true });
  });
function build({ made }, set, env) {
  const run = (...args) =>
    execFileSync(process.execPath, [`${here}/photos-demo.mjs`, ...args], { env, stdio: "pipe", windowsHide: true });
  run(made);
  if (set !== "after") run(set, made);
}

async function keep(named) {
  const made = `${slash(folder())}/mock`,
    at = placesIn(made),
    env = envFor(process.env, at),
    lent = lending();
  const tryIt = (...args) =>
    new Promise((done, fail) =>
      execFile(
        bash,
        [`${here}/try.sh`, ...args],
        { env, encoding: "utf8", windowsHide: true, maxBuffer: 1 << 24 },
        (error, out, err) => (error ? fail(new Error(`${out}${err}`.trim() || error.message)) : done(out)),
      ),
    );
  const herdr = (...args) =>
    execFileSync(process.env.HERDR_APP || "herdr-app", args, {
      env: { ...env, HERDR_APP_HOME: at.app },
      encoding: "utf8",
      stdio: "pipe",
      windowsHide: true,
    });
  const answers = answering(
    () =>
      new Promise((done) =>
        execFile(
          process.env.HERDR_APP || "herdr-app",
          ["status"],
          { env: { ...env, HERDR_APP_HOME: at.app }, windowsHide: true, timeout: 5000 },
          (error) => done(!error),
        ),
      ),
  );
  const state = { set: named, busy: "opens", turn: 0, keeper: process.pid },
    say = (more) => {
      Object.assign(state, more);
      if (existsSync(at.desk)) save(`${at.desk}/state.json`, state);
    };
  const clear = async () => {
    if (existsSync(`${at.dir}/app.pid`) || existsSync(`${at.dir}/core`)) await tryIt("down", at.dir);
    if (existsSync(`${at.dir}/app.pid`)) throw new Error("its window is still open");
    await again(() => rmSync(made, { recursive: true, force: true }));
  };
  const who = { id: `mock-${process.pid}`, since: Date.now(), name: "the made-up Herdr", mock: true };
  // What a window that was stopped hard left behind goes first.
  for (const dir of lent.orphans(at.dir)) await tryIt("down", dir).catch(() => {});
  const turn = lent.tryFor(who, () => at.dir, { holder: process.pid, owner: "mock", mock: true });
  if (!turn) {
    lent.leave(who.id);
    throw new Error("another one is open, or still closing");
  }
  let isOver = false,
    failed = null;
  // Ended from outside, it takes the window with it. What can't be caught, the window sees to itself (try-safe/idle.mjs).
  for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => (isOver = true));
  try {
    await clear();
    mkdirSync(at.desk, { recursive: true });
    mkdirSync(`${at.desk}/sessions`);
    say({});
    putHome(at);
    build(at, SETS[named], env);
    const changed = changedFiles() ?? [];
    env.TRY_LAYOUT = layoutVersion(changed) ? "1" : "";
    await tryIt("up", at.dir, ...changedPanels(changed).map((mod) => `${here}/mods/${mod}`));
    await tryIt("wait", at.dir, "60");
    const isOurs = await isShellOurs(await ownCore(at.dir, env));
    if (!isOurs) dropTerminalKeys(at);
    await quietly(at, async () => {
      sealPanels(at.app, rulesFor(at, isOurs)); // Once more, for Herdr's own, which are as it ships them until it's open. It loads what changed again.
      await fill(at, SETS[named], { env, herdr });
    });
    dropCopies(at);
    const putBack = ownFiles(at.app);
    say({ busy: null });
    let asked = 0;
    while (!isOver && isUp(at.dir) && (process.platform === "linux" || (await answers()))) {
      await sleep(LOOK_MS);
      if (putBack()) await again(() => herdr("do", "layout.switch", "--name", LAYOUT), 8).catch(() => {});
      const ask = read(`${at.desk}/ask.json`);
      if (!ask || ask.n === asked) continue;
      asked = ask.n;
      if (ask.close) break;
      if (ask.reload) reload(at);
      if (SETS[ask.set]) await change(at, ask.set, { env, herdr, say, state });
    }
  } catch (error) {
    failed = error;
  }
  try {
    await clear();
  } catch (error) {
    // Its turn stays taken while anything of it is left, so the next one to open or close sees to that.
    throw new Error(failed ? `${failed.message}\nThen it couldn't be closed: ${error.message}` : error.message);
  }
  lent.give(at.dir, true);
  dropLog();
  if (failed) throw failed;
}

// The window's core, once it has shown that it's the one try.sh started, since what runs in it is ended here. A name isn't enough: a socket in
// somebody's setup makes their own core answer to it.
export async function ownCore(dir, env, ask = coreOf(dir, env)) {
  const id = JSON.parse(await ask("server", "status")).core?.id;
  if (!id || id !== readFileSync(`${dir}/core.id`, "utf8").trim())
    throw new Error("another core answers in place of the window's own, so nothing in it was touched");
  return ask;
}
const terminalsOf = async (hc) => JSON.parse(await hc("ls", "--json")).terminals;
// Starts a day's sessions and puts the first in front, as when you come to your computer. Whatever was in the window goes once they're there.
async function fill({ made, dir, desk }, set, { env, herdr }) {
  const hc = await ownCore(dir, env),
    before = (await terminalsOf(hc)).map(({ address }) => address),
    list = setOf(set),
    at = await start(hc, made, list, { atOnce: 4, desk }),
    first = list.find((kind) => !kind.under);
  save(`${desk}/made-up.json`, Object.values(at));
  const tabs = () => JSON.parse(herdr("ls")).spaces.flatMap((space) => space.tabs);
  const shown = (address) => tabs().find((tab) => tab.terminals.some(({ terminal }) => terminal === address));
  for (let left = 60; left && !shown(at[first.name ?? first.title]); left--) await sleep(250);
  const front = shown(at[first.name ?? first.title]);
  if (front) herdr("do", "tab.select", "--id", front.id);
  for (const address of before) await hc("kill", address).catch(() => {});
}
// A day's sessions start all at once, and each would say so in a corner. The notices are back once they're there, for what changes after.
const NOTICE = "tc-notice";
const SILENT = `import { View, div } from "gpui-kit";
import { closeOverlay, props } from "herdr";
export default class Silent extends View {
  init() {
    closeOverlay(props().overlay);
  }
  render() {
    return div();
  }
}
`;
async function quietly({ app }, act) {
  const file = `${app}/mods/${NOTICE}/main.js`,
    was = existsSync(file) && readFileSync(file);
  if (was) writeFileSync(file, SILENT);
  await sleep(500); // Herdr loads a saved panel again within half a second.
  try {
    await act();
    await sleep(1500); // The last of them is told a moment after it has said how it is.
  } finally {
    if (was) writeFileSync(file, was);
  }
}
// Herdr's own way out of a broken setup, Ctrl+Alt+Shift+Escape, moves our layout and keys aside, and with them the strip and what keeps the
// clipboard out. Nothing can bind it to something else, so they're put back.
const LAYOUT = "tc";
export function ownFiles(app) {
  const layout = `${app}/layouts/${LAYOUT}.json`,
    own = [`${app}/keys.json`, layout].filter((file) => existsSync(file)).map((file) => [file, readFileSync(file)]);
  // Says whether they were gone.
  return () => {
    const areGone = !existsSync(layout);
    if (areGone) for (const [file, was] of own) writeFileSync(file, was);
    return areGone;
  };
}
// Another day in the same window. The sessions of the old one end, its docs and repos go, and then every panel starts over with no memory of it.
async function change(at, named, { env, herdr, say, state }) {
  const set = SETS[named],
    turn = state.turn + 1;
  say({ busy: named, failed: null });
  try {
    // From before the old ones end, since that says so in a corner too.
    await quietly(at, async () => {
      const hc = await ownCore(at.dir, env);
      // One plain terminal stays, or the window would have nothing to show.
      await hc(
        "run",
        "--bg",
        "--no-parent",
        "--no-notify",
        "--label",
        "herdr.space=try",
        "--cwd",
        at.desk,
        "--",
        ...standIn(rulesFor(at), "shell"),
      );
      const all = await terminalsOf(hc),
        spare = all.at(-1).address;
      await Promise.all(
        all.filter(({ address }) => address !== spare).map(({ address }) => hc("kill", address).catch(() => {})),
      );
      await wipe(at.made);
      build(at, set, env);
      await putMadeUp(at, set);
      say({ set: named, turn }); // The strip forgets what the panels kept (parts/tc-mock).
      await forgotten(at.desk, turn);
      reload(at);
      await fill(at, set, { env, herdr });
    });
    say({ busy: null });
  } catch (error) {
    say({ busy: null, failed: `Couldn't switch to that day. ${String(error.message).split("\n")[0]}` });
  }
}
// A panel that starts over before the strip has forgotten the last day would show that one's answers, and a busy computer can take its time.
export async function forgotten(desk, turn, most = 10_000) {
  for (const end = Date.now() + most; Date.now() < end; await sleep(50))
    if (read(`${desk}/forgot.json`)?.turn === turn) return true;
  return false;
}
// Herdr starts a panel again once one of its files is saved.
function reload({ app }) {
  const now = new Date();
  for (const mod of readdirSync(`${app}/mods`))
    if (!["try-safe", STRIP].includes(mod) && existsSync(`${app}/mods/${mod}/main.js`))
      utimesSync(`${app}/mods/${mod}/main.js`, now, now);
}

// ---- the command

async function open(named) {
  const at = placesIn(`${slash(folder())}/mock`),
    was = read(`${at.desk}/state.json`);
  if (
    was &&
    running(was.keeper) &&
    lending()
      .turns()
      .some((turn) => turn.mock)
  ) {
    console.log(
      "The made-up Herdr is open already. To have your last edits in it, close it first:\n  node herdr-app/mock.mjs close",
    );
    return;
  }
  mkdirSync(folder(), { recursive: true });
  const out = openSync(logFile(), "w");
  const keeper = spawn(process.execPath, [fileURLToPath(import.meta.url), "keep", named], {
    cwd: folder(),
    detached: true, // It outlasts the terminal or session this is run from.
    stdio: ["ignore", out, out],
    windowsHide: true,
  });
  closeSync(out);
  let isGone = false;
  keeper.on("exit", () => (isGone = true));
  for (const until = Date.now() + OPENS_MS; Date.now() < until; await sleep(LOOK_MS)) {
    if (isGone) throw new Error(`it didn't open. What it said: ${logSaid()}`);
    const now = read(`${at.desk}/state.json`);
    if (now?.keeper !== keeper.pid || now.busy) continue;
    keeper.unref();
    console.log(
      "The made-up Herdr is open. Everything in it is made up, and nothing you do there reaches your own.\nClose its window when you're done, or run: node herdr-app/mock.mjs close",
    );
    return;
  }
  throw new Error(`it isn't open after ${OPENS_MS / 60_000} minutes. What it said: ${logSaid()}`);
}
// What the keeper said, which is nothing unless something went wrong. Windows keeps the file for as long as the keeper has it open, and then
// the next open or close takes it.
const logFile = () => join(folder(), "mock.log"),
  logSaid = () => (existsSync(logFile()) ? readFileSync(logFile(), "utf8").trim() : "") || "nothing";
function dropLog() {
  try {
    if (logSaid() === "nothing") rmSync(logFile(), { force: true });
  } catch {
    /* It's still open. */
  }
}
async function close() {
  const made = `${slash(folder())}/mock`,
    at = placesIn(made),
    state = read(`${at.desk}/state.json`),
    keeper = state?.keeper;
  if (!existsSync(made)) return console.log("The made-up Herdr isn't open.");
  if (
    keeper &&
    running(keeper) &&
    lending()
      .turns()
      .some((turn) => turn.mock && turn.holder === keeper)
  )
    save(`${at.desk}/ask.json`, { n: Date.now(), close: true });
  else {
    // What kept it is gone, so this does its last part.
    const env = envFor(process.env, at);
    if (existsSync(at.dir))
      execFileSync(bash, [`${here}/try.sh`, "down", at.dir], { env, stdio: "pipe", windowsHide: true });
    if (existsSync(`${at.dir}/app.pid`)) throw new Error("its window is still open, so try that again");
    await again(() => rmSync(made, { recursive: true, force: true }));
  }
  // It hears that only once it's open, or on the day it's changing to.
  const most = state?.busy ? OPENS_MS + CLOSES_MS : CLOSES_MS;
  for (const until = Date.now() + most; existsSync(made); await sleep(LOOK_MS))
    if (Date.now() > until)
      throw new Error(
        `it's still closing after ${most / 60_000} minute${most > 60_000 ? "s" : ""}. What it said: ${logSaid()}`,
      );
  rmSync(logFile(), { force: true });
  console.log("The made-up Herdr is closed, and nothing of it is left.");
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [what = "normal", more] = process.argv.slice(2);
  try {
    if (what === "keep") await keep(more);
    else if (what === "put") await put(slash(more));
    else if (what === "close") await close();
    else if (SETS[what]) await open(what);
    else {
      console.error(`usage: node herdr-app/mock.mjs [${Object.keys(SETS).join(" | ")} | close]`);
      process.exitCode = 2;
    }
  } catch (error) {
    console.error(`mock.mjs: ${error.message}`);
    process.exitCode = 1;
  }
}
