// Where a panel's programs run and where its files are, for all of our panels.
//
// "This computer" is mostly the one Herdr's window is on. In Windows it can also be a Linux inside it (`wsl` in Herdr's settings), and
// then Herdr runs every program there, while the window, our panels and what they keep stay in Windows. So:
//
//   exec       what's about a session, git or a doc runs where the sessions do. Herdr's own `exec` does that already.
//   helper     one of our own scripts there. Linux can't start one by its path in Windows, so they're sent over first (carry.mjs).
//   onPc       what's about the screen, the clipboard, notifications or the whole PC runs in Windows.
//   seenOnPc   how a program in Windows finds a file of that Linux.
//   watchFolder   Windows is told nothing of a change in there, so a program of ours waits for one (watch-folder.mjs).
//   readdir, readFile   Herdr lets a mod read only Windows' own files itself, so those of that Linux come from a program in it.
//
// `helper` with `on` runs on another of Herdr's machines, which is how sessions in a Linux beside Windows are asked about.

import { appHome, exec, settings, watchFolder as watchHere, window } from "herdr";
import { Buffer } from "buffer";
import * as disk from "fs/promises";
import * as system from "process";
import { unlessCut } from "./unless-cut.js";

const slash = (path) => path.replace(/\\/g, "/");
// The name of the Linux that is "This computer", or null.
export const linux = () => settings()?.wsl || null;
const isThere = (path) => linux() !== null && /^\/(?!\/)/.test(path);
export const seenOnPc = (path) => (isThere(path) ? `//wsl.localhost/${linux()}${path}` : path);

// Herdr's home() can still be the Windows folder. Ask the shell that starts the terminals for both answers in one trip.
export async function linuxHome(folder, timeout) {
  const { code, stdout } = await exec("sh", ["-c", 'printf %s "$HOME"; test -d "$HOME/$1"', "home", folder], {
    timeout,
  });
  return (code === 0 || code === 1) && stdout.startsWith("/") ? { home: stdout, hasFolder: code === 0 } : null;
}

// Hands a file, a folder or an address to the desktop itself, since what a panel starts in Windows ends with whatever that started. It
// never says whether it could.
export const openOnPc = (what) => onPc("explorer.exe", [what]);

let asked = 0;
const LIMIT_MS = 25_000; // Herdr stops a program in Windows after 30 seconds.
// As `exec`, but always in Windows where the window is there.
/** @param {string} command @param {string[]} args @param {{ timeout?: number, cwd?: string }} [options] */
export async function onPc(command, args, { timeout = LIMIT_MS, cwd } = {}) {
  if (!linux()) return exec(command, args, { timeout, cwd });
  const kept = globalThis.__trySafe?.keeps(command, args); // A private window lets nothing reach the person's screen (try-safe/guard.js).
  if (kept) return kept;
  const app = slash(appHome()),
    file = `${app}/on-pc/${Date.now()}-${Math.random().toString(36).slice(2)}-${asked++}`;
  await disk.mkdir(`${app}/on-pc`, { recursive: true });
  const env = { ...globalThis.__trySafe?.env, HERDR_APP_HOME: app };
  await disk.writeFile(file, JSON.stringify({ command, args, cwd, env, timeout: Math.min(timeout, LIMIT_MS) }));
  try {
    const starter = `${app}/mods/tc-side/on-pc.jscript`;
    const windows = (path) => path.replaceAll("/", "\\");
    await system.run("C:\\Windows\\System32\\wscript.exe", [
      "//B",
      "//Nologo",
      "//E:JScript",
      windows(starter),
      windows(file),
    ]);
    const answer = JSON.parse(await disk.readFile(`${file}.out`, "utf8"));
    if (answer.error) throw new Error(answer.error);
    return answer;
  } finally {
    for (const one of [file, `${file}.out`]) disk.unlink(one).catch(() => {});
  }
}

// Herdr keeps this file's memory when it reloads a panel, and drops what the panel was waiting for, which then never ends. So only what
// came of something is kept here, and never a promise of it.
const carried = new Map(); // By machine, where our scripts are there and when they were sent. "" is this computer.
// They're sent again after this long, since an update can change one while a panel stays open, and what nobody has sent for a week is
// deleted there.
const AGAIN_MS = 10 * 60_000;
async function scriptsOn(on) {
  const known = carried.get(on ?? "");
  if (known && Date.now() - known.at < AGAIN_MS) return known.folder;
  const at = Date.now(),
    { code, stdout, stderr } = await onPc("node", [
      `${slash(appHome())}/mods/tc-side/carry.mjs`,
      ...(on ? [on] : ["--wsl", linux()]),
    ]);
  if (code !== 0) throw new Error(`Couldn't put our helpers on ${on ?? linux()}: ${stderr.trim()}`);
  carried.set(on ?? "", { folder: stdout.trim(), at });
  return stdout.trim();
}
// Runs one of our scripts, named from the folder of all panels like "tc-side/finish.mjs", with Node, where the sessions are.
export async function helper(script, args = [], options = {}) {
  const { on } = options;
  if (!on && !linux()) return exec("node", [`${appHome()}/mods/${script}`, ...args], options);
  const run = async () => exec("node", [`${await scriptsOn(on)}/${script}`, ...args], options),
    said = await run();
  // An update puts one panel in place after the other, so this one can have sent them before all were there.
  if (said.code === 0 || !/Cannot find module/.test(said.stderr)) return said;
  carried.delete(on ?? "");
  return run();
}
// The same in Windows, for one that's about the PC or makes a file for the window to draw.
export const helperOnPc = (script, args = [], options = {}) =>
  onPc("node", [`${appHome()}/mods/${script}`, ...args], options);

// The machine a session is on, undefined for this computer, and its address there: Herdr writes both as one, `linux/t3`.
export const machineOf = (address) => (address?.includes("/") ? address.split("/")[0] : undefined);
export const onIts = (address) => address.slice(address.indexOf("/") + 1);

// ---- files

const WATCH_MS = 3 * 60_000, // Longer than the program itself goes on for.
  CLOCKS_MS = 1000; // A Linux's clock can be this much off Windows'.
let watches = 0;

// These readers all start together. The board and the log took up to 305 ms to finish between draws.
// Give each a half-second of its own on the first round, then keep its usual interval.
export function everyApart(cx, ms, place, run) {
  if (!cx.timer?.every) return;
  if (!place) return cx.timer.every(ms, run);
  let timer;
  timer = cx.timer.after(ms - place * 500, (cx) => {
    timer = cx.timer.every(ms, run);
    return run(cx);
  });
  return { cancel: () => timer?.cancel?.() };
}

// A watch can stay pending through a save. Keep it in place and check separately while the window shows.
export function checkFolder(cx, check, place = 0) {
  let reading = false;
  return everyApart(cx, 30_000, place, (cx) => {
    if (reading || window()?.visible === false) return;
    return cx.spawn(async (cx) => {
      reading = true;
      try {
        // A week's log can take a minute. A read Herdr cut off mustn't block every later tick.
        await unlessCut(cx, check(cx), 60_000);
      } catch {
        // A file mid-save gets another look on the next event or tick.
      } finally {
        reading = false;
      }
    });
  });
}
// As Herdr's: the paths that change next in a folder, with a `cancel`. `mine` is an object of the caller's own, the same one at each
// call of one loop, which remembers when it last looked, so what changes between two calls isn't missed.
export function watchFolder(path, mine = {}) {
  if (!isThere(path)) return watchHere(path);
  const asked = Date.now(),
    name = `watch-${asked}-${Math.random().toString(36).slice(2)}-${watches++}`; // So it alone can be ended.
  let isOver = false,
    stop;
  const next = async () => {
    for (;;) {
      if (!mine.at) await scriptsOn(); // It takes a while the first time, and the watch looks back over it.
      const since = mine.at ?? asked - Date.now() - CLOCKS_MS;
      if (isOver) return [];
      const said = await helper("tc-side/watch-folder.mjs", [path, String(since), name], { timeout: WATCH_MS });
      if (said.code !== 0) throw new Error(said.stderr.trim() || `Couldn't watch ${path}`);
      const { at, paths } = JSON.parse(said.stdout);
      if (isOver) return [];
      mine.at = at;
      if (paths.length) return paths;
    }
  };
  const stopped = new Promise((_, fail) => (stop = fail));
  return Object.assign(Promise.race([next(), stopped]), {
    cancel() {
      isOver = true;
      stop(new Error("stopped watching"));
      exec("pkill", ["-f", name]).catch(() => {}); // Else it stays until something changes there.
    },
  });
}

const failed = (what, path, { stderr }) =>
  Object.assign(new Error(stderr.trim().split("\n")[0] || `Couldn't ${what} ${path}`), {
    code: /No such file/.test(stderr) ? "ENOENT" : undefined,
  });
// The names in a folder.
export async function readdir(path) {
  if (!isThere(path)) return disk.readdir(path);
  const said = await exec("sh", ["-c", 'cd -- "$1" && find . -mindepth 1 -maxdepth 1 -printf "%f\\0"', "names", path]);
  if (said.code !== 0) throw failed("look in", path, said);
  return said.stdout.split("\0").filter(Boolean);
}
// A file's bytes, or its words with "utf8". Herdr takes 8 MB of what a program prints, which is 6 MB of bytes.
/**
 * @overload @param {string} path @param {"utf8"} encoding @returns {Promise<string>}
 * @overload @param {string} path @returns {Promise<Uint8Array>}
 * @param {string} path @param {"utf8"} [encoding]
 */
export async function readFile(path, encoding) {
  if (!isThere(path)) return encoding ? disk.readFile(path, encoding) : disk.readFile(path);
  const said = await (encoding ? exec("cat", ["--", path]) : exec("base64", ["-w0", "--", path]));
  if (said.code !== 0) throw failed("read", path, said);
  return encoding ? said.stdout : Buffer.from(said.stdout, "base64");
}
