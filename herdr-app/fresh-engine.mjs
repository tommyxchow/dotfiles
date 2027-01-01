// The installer's last step for the Herdr desktop app's panels: node herdr-app/fresh-engine.mjs <app folder> [--now]
// Once the code of about five installs has piled up in the script engine the panels share, it waits for a quiet moment and has them
// start a fresh one, which mods/tc-side does (shared/fresh-engine.js says why, and what to take out once Herdr fixes it).
// Panels blink, toasts close and an open search closes. Typed answers and comments stay, and terminals don't notice.
// --now doesn't wait for five. A window whose panels failed or stopped answering gets no request and exits with 3.
// With --sent it only waits until nothing is being sent from Docs, the Inbox or Changes, since loading their code again would cut that off,
// and until nobody has pressed a key or moved the pointer for three seconds, so the window doesn't stop in the middle of a word. Half a
// minute at most for both, and --now leaves out the second (install-mods.sh).
// With --room it ends with 3 where new code could end the window, and says so (install-mods.sh). With --open it ends with 0 only where a
// window with our panels is open, and with --still-open it says so loudly when none is (install.sh looks with both, before and after).

import { execFile } from "node:child_process";
import { existsSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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
export async function sent(app, { now = true, rest = sleep, clock = Date.now, idle = untouched } = {}) {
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
export async function noRoom(app, its) {
  if (!existsSync(join(app, "panel-engine.json"))) return null;
  const seen = await windowStatus(app, its);
  const was = engineOf(app);
  if (exhausted(app, was, seen, (its?.clock ?? Date.now)())) return `${EXHAUSTED}, then run ./install.sh again`;
  if (was?.tight)
    return "WARN  Herdr's panels need to start afresh before this update. Pause typing for a few seconds, then run ./install.sh again";
  if (!seen) return null;
  if (!was || was.sound || was.loads < UNSOUND_MANY) return null;
  return `WARN  Herdr's panels were left as they are, whatever COPY says above, since new code could end this window, which was opened before a fix; ${REOPEN}, then run ./install.sh again right away`;
}

export async function freshEngine(app, { now = false, platform = process.platform, ...its } = {}) {
  const { idle, look, rest, clock } = {
      idle: untouched,
      look: () => status(app),
      rest: sleep,
      clock: Date.now,
      ...its,
    },
    engine = () => engineOf(app);
  let was = engine();
  const due = () => was && (now || was.loads >= MANY);
  if (!due()) return null;
  const first = await look();
  if (exhausted(app, was, first, clock())) return EXHAUSTED;
  if (!first) return null;
  const full = `the code of ${was.loads} panel loads has piled up in Herdr`,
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
      return `${danger}  ${full}, and Herdr was in use, so the panels weren't started afresh; the next install tries again`;
    await rest(wait);
  }
  if (!(await sent(app, { rest, clock }))) return `WARN  Herdr is still sending. The panels stayed open`;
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
  if (after.errors.length)
    return `WARN  the panels started afresh, and not all came back (${after.errors.join("; ")}); ${REOPEN}`;
  return `OK    the panels started afresh, since ${full}, and all came back without an error`;
}

if (process.argv[1] && basename(process.argv[1]) === "fresh-engine.mjs") {
  const [app] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
  if (!app) {
    console.error(
      "usage: node herdr-app/fresh-engine.mjs <app folder> [--now] [--sent | --room | --open | --still-open]",
    );
    process.exit(2);
  }
  if (process.argv.includes("--sent")) {
    const clear = await sent(app, { now: process.argv.includes("--now") });
    // A window can run out while the installer waits for an answer to go through.
    const why =
      (await noRoom(app)) ??
      (!clear &&
        "WARN  Herdr couldn't confirm a pause. The panels stayed as they were; run ./install.sh again after sending or typing");
    if (why) console.log(`  ${why}`);
    process.exit(why ? 3 : 0);
  }
  if (process.argv.includes("--open")) process.exit(engineOf(app) && (await isOpen(app)) ? 0 : 1);
  if (process.argv.includes("--room")) {
    const why = await noRoom(app);
    if (why) console.log(`  ${why}`);
    process.exit(why ? 3 : 0);
  }
  const says = process.argv.includes("--still-open")
    ? await stillOpen(app)
    : await freshEngine(app, { now: process.argv.includes("--now") });
  if (says) console.log(`  ${says}`);
  if (says === EXHAUSTED) process.exitCode = 3;
}
