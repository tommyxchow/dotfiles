// The installer's last step for the Herdr desktop app's panels: run-js herdr-app/fresh-engine.mjs <app folder> [--now]
// Once the code of about five installs has piled up in the script engine the panels share, it waits for a quiet moment and has them
// start a fresh one, which mods/tc-side does (shared/fresh-engine.js says why, and what to take out once Herdr fixes it).
// Panels blink, toasts close and an open search closes. Typed answers and comments stay, and terminals don't notice.
// It says one line and always ends well, since an install worked with or without it. --now doesn't wait for five.
// With --sent it only waits until nothing is being sent from Docs, the Inbox or Changes, since loading their code again would cut that off,
// and until nobody has pressed a key or moved the pointer for three seconds, so the window doesn't stop in the middle of a word. Half a
// minute at most for both, and --now leaves out the second (install-mods.sh).

import { execFile } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";

const run = promisify(execFile);

// Loads of a panel's code. About ten are there to begin with, in 48MB, and an install of a file they share adds one for each panel on
// screen: the usual four are 16MB, so this is 120MB after five installs. The engine holds 256MB, and the trouble starts near 170,
// where it stops clearing what isn't used anymore (a private window, 2026-12-24).
export const MANY = 30,
  DANGER = 42;
const QUIET_MS = 60_000, // Without a key or the pointer.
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
  const asks = `Add-Type -Namespace W -Name I -MemberDefinition '[StructLayout(LayoutKind.Sequential)] public struct L { public uint s; public uint t; } [DllImport("user32.dll")] public static extern bool GetLastInputInfo(ref L l);'; $l = New-Object W.I+L; $l.s = 8; if ([W.I]::GetLastInputInfo([ref]$l)) { ([long][Environment]::TickCount - [long]$l.t) -band 0xffffffffL }`;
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
    if (still !== null && still < HANDS_OFF) await rest(HANDS_OFF - still);
    else if (!isSending(app, clock())) return;
  }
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

export const isOpen = async (app) => Boolean(await status(app));

const REOPEN = "close Herdr's window and open it again, which leaves every terminal running";

export async function freshEngine(app, { now = false, platform = process.platform, ...its } = {}) {
  const { idle, look, rest, clock } = {
      idle: untouched,
      look: () => status(app),
      rest: sleep,
      clock: Date.now,
      ...its,
    },
    engine = () => {
      try {
        return JSON.parse(readFileSync(`${app}/panel-engine.json`, "utf8"));
      } catch {
        return null;
      }
    };
  let was = engine();
  const due = () => was && (now || was.loads >= MANY);
  if (!due() || !(await look())) return null;
  const full = `the code of ${was.loads} panel loads has piled up in Herdr`,
    danger = was.loads >= DANGER ? "WARN" : "NOTE";
  if (platform !== "win32") return `${danger}  ${full}; when it suits you, ${REOPEN}`; // Nobody has tried the rest on a Mac.

  const until = clock() + WAIT_MS;
  for (let silent = 0; ;) {
    const still = await idle();
    if (still === null)
      return `${danger}  ${full}, and whether you're typing couldn't be read, so it was left; ${REOPEN}`;
    let wait = Math.max(2000, QUIET_MS - still);
    if (still >= QUIET_MS) {
      const seen = await look();
      if (seen && !seen.overlays.some((name) => name !== "tc-notice")) break;
      silent = seen ? 0 : silent + 1;
      if (silent === 3) return null; // The window was closed meanwhile. Once can be a busy computer.
      wait = 10_000;
    }
    if (clock() + wait > until)
      return `${danger}  ${full}, and Herdr was in use, so the panels weren't started afresh; the next install tries again`;
    await rest(wait);
  }
  await sent(app, { rest, clock });
  was = engine();
  if (!due()) return null; // Another install, or opening the window again, got there first.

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
  const [app] = process.argv.slice(2).filter((arg) => !["--now", "--sent"].includes(arg));
  if (!app) {
    console.error("usage: run-js herdr-app/fresh-engine.mjs <app folder> [--now] [--sent]");
    process.exit(2);
  }
  if (process.argv.includes("--sent")) {
    await sent(app, { now: process.argv.includes("--now") });
    process.exit(0);
  }
  const says = await freshEngine(app, { now: process.argv.includes("--now") });
  if (says) console.log(`  ${says}`);
}
