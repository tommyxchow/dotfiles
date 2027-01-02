// The installer's last step for the Herdr desktop app's panels: node herdr-app/fresh-engine.mjs <app folder> [--now]
// Once the code of about five installs has piled up in the script engine the panels share, it waits for a quiet moment and has them
// start a fresh one, which mods/tc-side does (shared/fresh-engine.js says why, and what to take out once Herdr fixes it).
// Panels blink, toasts close and an open search closes. Typed answers and comments stay, and terminals don't notice.
// --now doesn't wait for five. A window whose panels failed or stopped answering gets no request and exits with 3.
// With --sent it only waits until nothing is being sent from Docs, the Inbox or Changes, since loading their code again would cut that off,
// and until nobody has pressed a key or moved the pointer for three seconds, so the window doesn't stop in the middle of a word. Half a
// minute at most for both, and --now leaves out the second (install-mods.sh). With the window closed there's nothing to wait for.
// With --room it ends with 3 where new code could end the window, 4 to try again later, before read-ahead, or 7 where only a closed window
// has room (install-mods.sh). With --sent, 4 is also for hands that never paused. A panel that fails to return after either restart ends with 5. With --open it ends with 0 only where a
// window with our panels is open, and with --still-open it says so loudly when none is (install.sh looks with both, before and after).

import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

// Loads of a panel's code. About ten are there to begin with, in 48MB, and an install of a file they share adds one for each panel on
// screen: the usual four are 16MB, so this is 120MB after five installs. The engine holds 256MB, and the trouble starts near 170,
// where it stops clearing what isn't used anymore (a private window, 2026-12-24).
export const MANY = 30,
  DANGER = 42;
const QUIET_MS = 60_000, // Before asking, since the request expires sooner. The sidebar checks again before the swap.
  WAIT_MS = 4 * 60_000, // For that, since the installer's caller waits too.
  BACK_MS = 45_000; // For the fresh engine, on a busy computer.

// How long nobody has pressed a key or moved the pointer. Null when that can't be read. Neither way asks for a permission.
export const idleIn = (ioreg) => {
  const found = /"HIDIdleTime" = (\d+)/.exec(ioreg); // In billionths of a second.
  return found && Math.floor(found[1] / 1e6);
};
export async function untouched() {
  if (process.platform === "darwin")
    return run("ioreg", ["-c", "IOHIDSystem"], { timeout: 30_000, maxBuffer: 1 << 26 }).then(
      ({ stdout }) => idleIn(stdout),
      () => null,
    );
  const asks = `Add-Type -Namespace W -Name I -MemberDefinition '[StructLayout(LayoutKind.Sequential)] public struct L { public uint s; public uint t; } [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref L l); [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);'
foreach ($button in 1,2,4,5,6) { if ([W.I]::GetAsyncKeyState($button) -lt 0) { 0; exit } }
$l = New-Object W.I+L; $l.s = 8; if ([W.I]::GetLastInputInfo([ref]$l)) { ([long][Environment]::TickCount - [long]$l.t) -band 0xffffffffL }`;
  try {
    const { stdout } = await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", asks], {
      timeout: 30_000,
      windowsHide: true,
    });
    return /^\d+$/.test(stdout.trim()) ? Number(stdout) : null;
  } catch {
    return null;
  }
}

// Whether Docs, the Inbox or Changes has something on its way, by what they keep in the window's shared state. `SEND_LIMIT` in
// shared/doc-answers.js is how long one that says no more still counts.
const SEND_LIMIT = 60_000,
  SENT_MS = 30_000,
  HANDS_OFF = 3000;
function isSending(app, now) {
  try {
    const all = JSON.parse(readFileSync(`${app}/shared.json`, "utf8"));
    return [
      ...Object.values(all["tc.docs.answers"] ?? {}).map(({ sending }) => sending),
      ...Object.values(all["tc.side.answers"]?.sending ?? {}),
      ...Object.values(all["tc.changes.sending"] ?? {}),
      ...Object.values(all["tc.failures"] ?? {}).map(({ at, state }) => (state === "going" ? at : 0)),
    ].some((at) => now - (at ?? 0) < SEND_LIMIT);
  } catch {
    return false;
  }
}
export async function sent(
  app,
  { now = true, rest = sleep, clock = Date.now, idle = untouched, closed = () => isClosed(app, rest) } = {},
) {
  if (await closed()) return true;
  const until = clock() + SENT_MS,
    alone = now || !existsSync(`${app}/panel-engine.json`); // That file is there once our panels have run.
  while (clock() < until) {
    if (isSending(app, clock())) {
      await rest(500);
      continue;
    }
    const still = alone ? null : await idle();
    // Send is often the last key you press, so it's looked at once more after the pause.
    if (!alone && still === null) return false;
    if (still !== null && still < HANDS_OFF) await rest(HANDS_OFF - still);
    else if (!isSending(app, clock())) return true;
  }
  return false;
}

// Whether `herdr-app status` failed since nobody listens there, by the system's own numbers for a refused connection and a missing file.
// A window that's only slow takes the connection and lets the time run out.
export const saysClosed = ({ code, stderr }) =>
  code === 2 && /no Herdr window at .*\(os error (?:10061|61|111|2)\)/s.test(stderr ?? "");
// Twice, since one that's just opening listens a moment later.
async function isClosed(app, rest = sleep) {
  for (let i = 0; i < 2; i++) {
    if (i) await rest(500);
    const refused = await run("herdr-app", ["status"], {
      env: { ...process.env, HERDR_APP_HOME: app },
      timeout: 20_000,
      windowsHide: true,
    }).then(() => false, saysClosed);
    if (!refused) return false;
  }
  return true;
}

// What the window says is open and what failed, or null when it isn't open.
async function status(app) {
  try {
    const { stdout } = await run("herdr-app", ["status"], {
      env: { ...process.env, HERDR_APP_HOME: app },
      timeout: 20_000,
      windowsHide: true,
    });
    const { overlays, errors } = JSON.parse(stdout);
    return Array.isArray(overlays) && Array.isArray(errors) ? { overlays, errors } : null;
  } catch {
    return null;
  }
}

// Three looks, since a busy computer can miss one.
async function windowStatus(app, { look = () => status(app), rest = sleep } = {}) {
  for (let i = 0; i < 3; i++) {
    if (i) await rest(1500);
    const seen = await look();
    if (seen) return seen;
  }
  return null;
}
export const isOpen = async (app, its) => Boolean(await windowStatus(app, its));
export const stillOpen = async (app, its) =>
  (await isOpen(app, its))
    ? null
    : `WARN  HERDR'S WINDOW IS GONE: the one of ${app} was open before this install and doesn't answer now. If nobody closed it, the install ended it. Open Herdr again; its terminals are still running`;

const REOPEN = "close Herdr's window and open it again, which leaves every terminal running";
const EXHAUSTED = `WARN  Herdr's panels ran out of memory or stopped answering. Keep a copy of any unsaved words, then ${REOPEN}`;

// Herdr can report no errors while every panel shows Null"null". Even an older sidebar may have saved the
// first failure in the draw error log. Ignore previous engines, including a window already reopened.
function exhausted(app, was, seen, now) {
  if (
    was?.exhausted ||
    (seen && now - was?.checked > BACK_MS) ||
    seen?.errors?.some((e) => /out of memory|Null"null"/i.test(typeof e === "string" ? e : JSON.stringify(e)))
  )
    return true;
  if (!was) return false;
  try {
    const since = was.started ?? statSync(join(app, "panel-engine.json")).mtimeMs,
      dir = resolve(app) === join(homedir(), ".config", "herdr-app") ? join(homedir(), ".local/state") : app;
    return readFileSync(join(dir, "herdr-errors.jsonl"), "utf8")
      .split("\n")
      .some((line) => {
        if (!/out of memory/i.test(line)) return false;
        const { last, says } = JSON.parse(line);
        return Date.parse(last) >= since && /out of memory/i.test(says);
      });
  } catch {
    return false;
  }
}

// A window opened before 2026-12-26 may hold things that end it once Herdr swaps its script engine (shared/fresh-engine.js), and Herdr does that by itself when
// a panel loads again with the engine three quarters full. So past this many loads such a window gets no new code until it's opened again.
// Ten can be there without any install, one for each panel you used. With my own amounts of data an install adds three and 25 MB, so 10 end
// at 13 and about 165 MB, and Herdr swaps at 192.
const UNSOUND_MANY = 11;
const engineOf = (app) => {
  try {
    return JSON.parse(readFileSync(`${app}/panel-engine.json`, "utf8"));
  } catch {
    return null;
  }
};
// Then comes why. "Couldn't confirm enough room" stood for all of it, until an install at 2:20am said that of a window that was only being typed in
// (2027-01-02).
const LATER = "NOTE  The panel update is left for later: ";
const later = (why) =>
  LATER + (why ? why.replace(/^[A-Z]+ +/, "") : "Herdr's window closed or started afresh meanwhile");
const MAC =
  "NOTE  This panel update needs more room. Save your drafts, quit Herdr completely and run ./install.sh before reopening Herdr.";
const CLOSED =
  "NOTE  The new engine still needs more room. Save your drafts, close Herdr's window and run ./install.sh before reopening it.";
const MISSING = "WARN  the panels started afresh, and not all came back";
export function roomStatus(why) {
  if (!why) return 0;
  if (why.startsWith(MISSING)) return 5;
  if ([MAC, CLOSED].includes(why)) return 7;
  return why === STALE || why.startsWith(LATER) ? 4 : 3;
}
const STALE =
  "NOTE  Herdr has no recent memory reading. If this persists, save your drafts, reopen Herdr and try again later.";
const PRESSURE = 150,
  URGENT = 171; // shared/fresh-engine.js

// During the upgrade from the first sidebar with minute readings, use only a line from this engine
// with the same load count. It didn't list panels, so allow for the largest possible set of changes.
function reading(app, engine, now) {
  let { keptMB, clearedAt } = engine;
  if (!("keptMB" in engine)) {
    const dir = resolve(app) === join(homedir(), ".config", "herdr-app") ? join(homedir(), ".local/state") : app;
    try {
      const line = readFileSync(join(dir, "herdr-draws.jsonl"), "utf8").trim().split("\n").at(-1);
      const { at, memory } = JSON.parse(line || "{}");
      // No reading format at all: keep the old guards so this sidebar can get its first reporting update.
      if (memory === undefined) return undefined;
      const time = Date.parse(at);
      if (
        !memory ||
        memory.loads !== engine.loads ||
        memory.urgent ||
        memory.failedClear ||
        !Number.isFinite(memory.secondsSinceClear) ||
        Math.floor((time - engine.started) / 1000) !== memory.engineSeconds
      )
        return null;
      keptMB = memory.keptMB;
      clearedAt = time - memory.secondsSinceClear * 1000;
    } catch (error) {
      return error.code === "ENOENT" ? undefined : null;
    }
  }
  return Number.isFinite(keptMB) &&
    keptMB > 0 &&
    clearedAt >= engine.started &&
    clearedAt <= now &&
    now - clearedAt <= WAIT_MS
    ? keptMB
    : null;
}

// Four loaded panels: 4.58 million new source bytes took 22.39 MB to import and the swap peaked
// another 12.85 MB higher. Round up to 5.25 times the bytes and 3.25 MB per panel starting over.
// Use the installed entry, since a previous interrupted install may have left unused pieces on disk.
function updateMB(app, staged, engine) {
  const sizes = [];
  for (const name of readdirSync(staged)) {
    if (engine.panels && !engine.panels.includes(name)) continue;
    if (!existsSync(join(staged, name, "main.js")) || !existsSync(join(app, "mods", name, "main.js"))) continue;
    const folder = join(staged, ".one", name, ".pieces");
    if (!existsSync(folder)) continue;
    const last = readFileSync(join(app, "mods", name, "main.js"), "utf8");
    let bytes = 0;
    for (const file of readdirSync(folder)) {
      if (!last.includes(JSON.stringify(file))) bytes += statSync(join(folder, file)).size;
    }
    sizes.push(bytes);
  }
  const loaded = sizes.sort((a, b) => b - a).slice(0, engine.loads);
  return Math.ceil((5.25 * loaded.reduce((a, b) => a + b, 0)) / (1 << 20) + 3.25 * loaded.length);
}

// The sidebar already records the handoff. Until another install adds code, repeating
// the same restart on a replacement that's still full has nothing more to release.
function justReplaced(app, engine) {
  let last;
  try {
    last = JSON.parse(readFileSync(join(app, "mods/tc-side/engine.json"), "utf8"));
  } catch {
    return false;
  }
  const delay = engine.started - last?.at;
  if (!(delay >= 0 && delay < BACK_MS) || last.reasons?.at(-1)?.why !== "installer") return false;
  return !(statSync(join(app, "commit.txt"), { throwIfNoEntry: false })?.mtimeMs >= engine.started);
}

async function beforeUpdate(app, was, its) {
  const cost = updateMB(app, its.staged, was);
  if (!cost) return null;
  const { clock = Date.now, rest = sleep } = its;
  const kept = reading(app, was, clock());
  if (kept === undefined) return null;
  if (kept === null || !was.id) return STALE;
  if (kept + cost < PRESSURE) return null;
  if ((its.platform ?? process.platform) === "darwin") return MAC;
  if (justReplaced(app, was)) return CLOSED;
  const restarted = await freshEngine(app, { ...its, forUpdate: was.id });
  if (typeof restarted === "string" && (restarted.startsWith(MISSING) || restarted === EXHAUSTED)) return restarted;
  if (!restarted?.confirmed) return later(restarted);

  // The first report can precede the first clearing. Give even the minute log a turn.
  const until = clock() + QUIET_MS + BACK_MS;
  while (clock() < until) {
    const next = engineOf(app);
    if (
      !next?.sound ||
      next.id !== restarted.confirmed ||
      next.tight ||
      next.exhausted ||
      clock() - next.checked > BACK_MS
    )
      return later("the panels started afresh, and Herdr didn't settle after that");
    const mb = reading(app, next, clock());
    if (Number.isFinite(mb)) {
      const peak = mb + updateMB(app, its.staged, next);
      // A fresh window can already hold 121 MB. Two four-panel updates added 35.24 and 41.99 MB
      // against estimates of 36 and 43. The larger peaked at 166.94 MB from a 125 MB start.
      return peak < PRESSURE || (mb <= 125 && peak < URGENT) ? null : CLOSED;
    }
    await rest(3000);
  }
  return STALE;
}

export async function noRoom(app, its = {}) {
  if (!existsSync(join(app, "panel-engine.json"))) return null;
  // What its engine held went with it, and that file still says what the last one said.
  if (await (its.closed ?? (() => isClosed(app, its.rest)))()) return null;
  const seen = await windowStatus(app, its);
  const was = engineOf(app);
  if (exhausted(app, was, seen, (its?.clock ?? Date.now)())) return `${EXHAUSTED}, then run ./install.sh again`;
  if (was?.tight)
    return "WARN  Herdr's panels need to start afresh before this update. Pause typing for a few seconds, then run ./install.sh again";
  if (!seen) return null;
  if (its.staged && was?.sound) return beforeUpdate(app, was, its);
  if (!was || was.sound || was.loads < UNSOUND_MANY) return null;
  return `WARN  Herdr's panels were left as they are, since new code could end this window, which was opened before a fix; ${REOPEN}, then run ./install.sh again right away`;
}

export async function freshEngine(app, { now = false, forUpdate, platform = process.platform, ...its } = {}) {
  const { idle, look, rest, clock, closed } = {
      idle: untouched,
      look: () => status(app),
      rest: sleep,
      clock: Date.now,
      closed: () => isClosed(app, its.rest),
      ...its,
    },
    engine = () => engineOf(app);
  let was = engine();
  const due = () => was && (forUpdate ? was.id === forUpdate : now || was.loads >= MANY);
  if (!due() || (await closed())) return null;
  const first = await look();
  if (exhausted(app, was, first, clock())) return EXHAUSTED;
  if (!first) return null;
  const full = forUpdate
      ? "it doesn't fit in what's left of the memory Herdr's panels have"
      : `the code of ${was.loads} panel loads has piled up in Herdr`,
    danger = was.loads >= DANGER ? "WARN" : "NOTE";
  if (platform !== "win32") return `${danger}  ${full}; when it suits you, ${REOPEN}`; // Nobody has tried the rest on a Mac.

  if (!was.sound)
    return `${danger}  ${full}, and this window was opened before a fix, so starting its panels afresh could end it; when it suits you, ${REOPEN}`;

  const until = clock() + WAIT_MS;
  for (let silent = 0; ;) {
    const still = await idle();
    if (still === null)
      return `${danger}  ${full}, and whether you're typing couldn't be read, so it was left; ${REOPEN}`;
    const pause = engine()?.tight ? HANDS_OFF : QUIET_MS;
    let wait = Math.max(2000, pause - still);
    if (still >= pause) {
      const seen = await look();
      if (seen && exhausted(app, engine(), seen, clock())) return EXHAUSTED;
      if (seen && !seen.overlays.some((name) => name !== "tc-notice")) break;
      silent = seen ? 0 : silent + 1;
      if (silent === 3) return null; // The window was closed meanwhile. Once can be a busy computer.
      wait = 10_000;
    }
    if (clock() + wait > until)
      return `${danger}  ${full}, and Herdr was in use, so the panels weren't started afresh${forUpdate ? "" : "; the next install tries again"}`;
    await rest(wait);
  }
  if (!(await sent(app, { rest, clock, closed }))) return `WARN  Herdr is still sending. The panels stayed open`;
  const last = await look();
  const id = was.id;
  was = engine();
  if (!due() || was.id !== id) return null; // Another install, or opening the window again, got there first.
  if (!last || !was.sound) return null;
  if (exhausted(app, was, last, clock())) return EXHAUSTED;
  if (!was.checked)
    return `WARN  Herdr's sidebar can't confirm that your words are saved. Before starting the panels afresh, ${REOPEN}`;

  const ask = `${app}/panel-engine-ask.json`,
    asked = clock();
  let next = null,
    before = null;
  try {
    writeFileSync(ask, JSON.stringify({ id: was.id, at: asked }));
    // Back once there's a new engine and nothing more has loaded for a while.
    while (clock() - asked < BACK_MS) {
      await rest(3000);
      const one = engine();
      if (one?.exhausted) return EXHAUSTED;
      if (!one || one.id === was.id) continue;
      next = one;
      if (before === one.loads) break;
      before = one.loads;
    }
  } finally {
    rmSync(ask, { force: true });
  }
  if (!next) return `WARN  ${full}, and the panels didn't start afresh; ${REOPEN}`;
  const after = await look();
  if (!after) return `WARN  the panels started afresh, and Herdr's window doesn't answer; if it's gone, open it again`;
  if (after.errors.length) return `${MISSING} (${after.errors.join("; ")}); ${REOPEN}`;
  if (forUpdate) return { confirmed: next.id };
  return `OK    the panels started afresh, since ${full}, and all came back without an error`;
}

if (process.argv[1] && basename(process.argv[1]) === "fresh-engine.mjs") {
  const [app, staged] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (!app) {
    console.error(
      "usage: node herdr-app/fresh-engine.mjs <app folder> [--now] [--sent | --room | --open | --still-open]",
    );
    process.exit(2);
  }
  if (process.argv.includes("--sent")) {
    const clear = await sent(app, { now: process.argv.includes("--now") });
    // A window can run out while the installer waits for an answer to go through.
    const why = (await noRoom(app)) ?? (!clear && `${LATER}you were typing, moving the pointer or sending something`);
    if (why) console.log(`  ${why}`);
    process.exit(roomStatus(why));
  }
  if (process.argv.includes("--open")) process.exit(engineOf(app) && (await isOpen(app)) ? 0 : 1);
  if (process.argv.includes("--room")) {
    const why = await noRoom(app, { staged });
    if (why) console.log(`  ${why}`);
    process.exit(roomStatus(why));
  }
  const says = process.argv.includes("--still-open")
    ? await stillOpen(app)
    : await freshEngine(app, { now: process.argv.includes("--now") });
  if (says) console.log(`  ${says}`);
  if (says?.startsWith(MISSING)) process.exitCode = 5;
  if (says === EXHAUSTED) process.exitCode = 3;
}
