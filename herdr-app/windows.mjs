// Lends out the PC's private Herdr windows: two at once for every session together, a third for a check that says why it needs its
// own, and where a Linux for them was made (in-linux.mjs) those in there, for what looks the same on made-up data. On 2026-12-24 nine stood open at once, each with a Herdr and up to twelve terminals under it.
//
//   node herdr-app/windows.mjs                 who has one, and who waits
//   node herdr-app/windows.mjs take <dir>      try.sh, before it opens a window in <dir>: waits in line for one
//   node herdr-app/windows.mjs closing <dir>   try.sh, before it closes that window, so nobody gets it until that's done
//   node herdr-app/windows.mjs give <dir>      try.sh, once it's closed
//
// Whoever came first goes first. One that nobody used for two minutes closes by itself (try-safe/idle.mjs). TRY_WHY says why a check needs
// a third. TRY_HOLDER is the process id of a program that opens and closes its window more than once, which keeps its turn while it runs.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  appendFileSync,
  closeSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, uptime } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { closeThere } from "./in-linux.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  TURNS = ["1", "2"],
  THIRD = "3",
  MOCK = ["mock"], // The made-up Herdr somebody opened to look around in (mock.mjs), which is there for hours and takes nobody's turn.
  LINUX = ["L1", "L2", "L3"], // Each takes about half a GB, and all of them share four processors (in-linux-inside.sh).
  OPENING_MS = 180_000, // To copy its home and open it, or to close it. A full PC took 60 seconds for each.
  FORGOTTEN_MS = 10 * 60_000, // Each looks after itself twice a minute, so one that didn't for this long is gone, and its id another program's.
  STALE_MS = 10_000,
  GONE_MS = 30_000, // One in line that said nothing for this long was stopped.
  UNUSED_MS = 2 * 60_000,
  WAIT_MS = 30 * 60_000; // A few timings in a row take that.
// TRY_LINE is for the tests, whose windows are stand-ins.
export const folder = () =>
  process.env.TRY_LINE || join(process.env.XDG_STATE_HOME || join(homedir(), ".local/state"), "herdr-windows");

// try.sh ends well for a window that crashed as it closed, so what it says of that is passed on.
export const tellCrash = (said) => {
  if (String(said).includes("CRASHED")) process.stderr.write(said);
};

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const path = (dir) => {
  const at = resolve(dir).replaceAll("\\", "/");
  return process.platform === "win32" ? at.toLowerCase() : at;
};
const running = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};
const changedAt = (file) => statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;

// Whose this is: the session's own terminal, in this checkout, under the name people know it by.
export const me = (env = process.env) => ({
  owner: `${env.HC_TERMINAL_ID || env.CLAUDE_CODE_SESSION_ID || "by hand"} ${here}`,
  name: basename(dirname(here)).replace(/^[^-]+chow-/, ""),
});

// Whether the window in a folder is there. A process id of Git Bash's own says nothing here, so then its file does.
export function isUp(dir) {
  try {
    const [first, pid] = readFileSync(join(dir, "app.pid"), "utf8").split(" ");
    if (first === "win") return running(Number(pid));
    return process.platform === "win32" || running(Number(first));
  } catch {
    return false;
  }
}
const isHeld = ({ holder }) => Boolean(holder && running(holder));
// `state` is "open" from the moment it's lent, "closing", or "closed" for one whose program goes on and will open it again.
export function inUse(turn, now, started = Date.now() - uptime() * 1000) {
  if (turn.at < started) return false; // From before the PC started, so its ids are other programs'.
  if (isHeld(turn)) return true;
  // Nothing here can look into the Linux, so there the clock alone says it. The window closes itself by the same one.
  if (turn.linux) return now - Math.max(turn.at, changedAt(join(turn.dir, "used"))) < UNUSED_MS;
  if (turn.state !== "closed" && now - turn.at < OPENING_MS) return true;
  const seen = Math.max(turn.at, ...["used", "looked"].map((file) => changedAt(join(turn.dir, file))));
  return now - seen <= FORGOTTEN_MS && isUp(turn.dir);
}

const ago = (ms) =>
  ms < 90_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : `${Math.round(ms / 60_000)} minutes`;

// Windows Defender can have a file for a moment.
function patiently(act) {
  for (let left = 50; ; left--)
    try {
      return act();
    } catch (error) {
      if (!left) throw error;
      nap(20);
    }
}
// Waits for the lock and says when it was made, which is how its program knows it's still its own.
function lockIt(lock) {
  for (let left = 1500; ; left--)
    try {
      mkdirSync(lock);
      return changedAt(lock);
    } catch (error) {
      if (!["EEXIST", "EPERM", "EACCES"].includes(error.code) || !left) throw error;
      if (isStale(lock)) clearStale(lock);
      nap(20);
    }
}
const isStale = (lock) => Date.now() - (changedAt(lock) || Date.now()) > STALE_MS;
// Its program was stopped. One at a time looks again and clears it, or the second would clear the first one's new lock.
function clearStale(lock) {
  const clearing = `${lock}-clearing`;
  try {
    mkdirSync(clearing);
  } catch {
    if (isStale(clearing)) rmSync(clearing, { recursive: true, force: true });
    return;
  }
  try {
    if (isStale(lock)) rmSync(lock, { recursive: true, force: true });
  } finally {
    rmSync(clearing, { recursive: true, force: true });
  }
}

export function lending({ at = folder(), now = Date.now, alive = inUse } = {}) {
  const file = join(at, "lent.json"),
    lock = join(at, "lock");
  mkdirSync(at, { recursive: true });
  // Everything is one file that one program at a time reads and writes, for a few milliseconds.
  const change = (act) => {
    for (;;) {
      const mine = lockIt(lock),
        still = () => changedAt(lock) === mine;
      try {
        const all = patiently(() => {
          try {
            return JSON.parse(readFileSync(file, "utf8"));
          } catch (error) {
            // The first time, or it was cut off as the PC went down, and then no window is open either.
            if (error.code === "ENOENT" || error instanceof SyntaxError) return { turns: [], line: [] };
            throw error;
          }
        });
        const said = act(all),
          made = `${file}.${randomUUID()}`,
          fd = openSync(made, "wx");
        let saved = false;
        try {
          try {
            writeFileSync(fd, JSON.stringify(all));
          } finally {
            closeSync(fd);
          }
          saved = patiently(() => {
            if (!still()) return false;
            renameSync(made, file);
            return true;
          });
          if (saved) return said;
        } finally {
          if (!saved) patiently(() => rmSync(made, { force: true }));
        }
      } finally {
        if (still()) rmSync(lock, { recursive: true, force: true });
      }
    }
  };
  const of = (all, dir) => all.turns.find((turn) => path(turn.dir) === path(dir)),
    free = (all, turn) => all.turns.splice(all.turns.indexOf(turn), 1);
  return {
    // One look at whether it's this one's turn, which also keeps its place in line. `dirOf` says the folder it's for, by turn.
    // `linux` is for one that can be done in a window there, which leaves the two here for the others, and "only" for one that goes nowhere else.
    tryFor: ({ id, since, why, name, linux = false, mock = false }, dirOf, more = {}) =>
      change((all) => {
        const mine = all.line.find((one) => one.id === id) ?? { id, since, why, name, linux, mock };
        mine.seen = now();
        all.line = [...all.line.filter((one) => one.id !== id && now() - one.seen <= GONE_MS), mine].sort(
          (a, b) => a.since - b.since || (a.id < b.id ? -1 : 1),
        );
        all.turns = all.turns.filter((turn) => alive(turn, now()));
        // Those with a reason have a line and a window of their own: a timing goes on for minutes, and one look for seconds.
        const turnsOf = (one) =>
            one.mock
              ? MOCK
              : one.why
                ? [THIRD]
                : one.linux === "only"
                  ? LINUX
                  : one.linux
                    ? [...LINUX, ...TURNS]
                    : TURNS,
          turn = turnsOf(mine).find(
            (turn) =>
              !all.turns.some((one) => one.turn === turn) &&
              all.line.find((one) => turnsOf(one).includes(turn)) === mine,
          );
        if (!turn) return null;
        const got = { turn, dir: dirOf(turn), at: now(), state: "open", why, name, ...more };
        if (LINUX.includes(turn)) got.linux = true;
        all.turns.push(got);
        all.line = all.line.filter((one) => one !== mine);
        return got;
      }),
    leave: (id) =>
      change((all) => {
        all.line = all.line.filter((one) => one.id !== id);
      }),
    // A folder that has its turn already, for one that opens its window again. False when it has none, and "wait" while the last window
    // there is still being closed.
    again: (dir, holder = null) =>
      change((all) => {
        const turn = of(all, dir);
        if (!turn || !alive(turn, now())) return false;
        if (turn.state === "closing" && now() - turn.at < OPENING_MS) return "wait";
        // Whoever opens it again has it now, unless its own program still runs, as for a step of that one.
        if (!isHeld(turn)) Object.assign(turn, { holder, heldAt: now() });
        Object.assign(turn, { at: now(), state: "open" });
        return true;
      }),
    // For a program that goes on in a window another run left open. "wait" while that's still being closed.
    hold: (dir, holder) =>
      change((all) => {
        const turn = of(all, dir);
        if (turn?.state === "closing" && now() - turn.at < OPENING_MS) return "wait";
        if (turn) Object.assign(turn, { holder, heldAt: now(), at: now(), state: "open" });
        return true;
      }),
    // The window this session has been using, taken for one more call. Null when there's none, or it's on its way out.
    mine: (owner, holder) =>
      change((all) => {
        const turn = all.turns.find((one) => one.bed && one.owner === owner && one.state === "open");
        if (!turn || !alive(turn, now())) return null;
        if (isHeld(turn)) return { busy: true };
        turn.holder = holder;
        return { ...turn };
      }),
    letGo: (dir) =>
      change((all) => {
        const turn = of(all, dir);
        if (turn && !alive({ ...turn, holder: null, state: "closed" }, now())) free(all, turn);
        else if (turn) turn.holder = null;
      }),
    // This session's own, with nothing at work in it, marked as closing: it goes before another is asked for, or a session could wait
    // for itself.
    spare: (owner) =>
      change((all) =>
        all.turns
          .filter((one) => one.bed && one.owner === owner && !isHeld(one))
          .filter((one) => one.state === "open" || now() - one.at > OPENING_MS)
          .map((one) => Object.assign(one, { at: now(), state: "closing" }).dir),
      ),
    // Those whose program was stopped before it could close them, marked as closing, for whoever waits to close. One of a session's own
    // (`bed`) is that session's to go on with, and one that isn't up yet couldn't be closed. With `dir`, only the window there.
    orphans: (dir = null) =>
      change((all) =>
        all.turns
          .filter((one) => one.holder && !one.bed && !isHeld(one) && (!dir || path(one.dir) === path(dir)))
          // One whose close never got done is closed again.
          .filter((one) => (one.state === "open" || now() - one.at > OPENING_MS) && isUp(one.dir))
          .map((one) => Object.assign(one, { at: now(), state: "closing" }).dir),
      ),
    // False when it's to close for being unused, or because its script was `stopped`, and somebody took it up just now.
    closing: (dir, unused = false, stopped = false) =>
      change((all) => {
        const turn = of(all, dir);
        if (!turn) return true;
        if (stopped && (isHeld(turn) || !turn.holder)) return false;
        if (unused && (isHeld(turn) || now() - changedAt(join(turn.dir, "used")) < UNUSED_MS)) return false;
        Object.assign(turn, { at: now(), state: "closing" });
        return true;
      }),
    // `done` is a program that's through with it, and not only closing it to open it again.
    give: (dir, done = false) =>
      change((all) => {
        const turn = of(all, dir);
        if (turn && isHeld(turn) && !done) turn.state = "closed";
        else if (turn) free(all, turn);
      }),
    turns: () => change((all) => all.turns.filter((turn) => alive(turn, now()))),
    says: () =>
      change((all) => {
        const has = all.turns
            .filter((turn) => alive(turn, now()))
            .map(({ name, since, at, why }) => `${name} for ${ago(now() - (since ?? at))}${why ? ` (${why})` : ""}`),
          waits = all.line
            .filter(({ seen }) => now() - seen <= GONE_MS)
            .map(({ name, since }) => `${name} for ${ago(now() - since)}`);
        return `${has.length ? `Private windows in use: ${has.join(", ")}.` : "No private window is open."}${waits.length ? ` In line: ${waits.join(", ")}.` : ""}`;
      }),
    log: (what) => appendFileSync(join(at, "log.jsonl"), `${JSON.stringify(what)}\n`),
  };
}

// Waits in line for a window and says who has them meanwhile.
export async function take(
  dirOf,
  {
    linux = false,
    why = process.env.TRY_WHY,
    holder = Number(process.env.TRY_HOLDER) || null,
    most = WAIT_MS,
    ...more
  } = {},
) {
  const lent = lending(),
    { owner, name } = me(),
    since = Date.now(),
    who = { id: `${since}-${process.pid}`, since, why, name, linux };
  try {
    for (const dir of lent.spare(owner)) closeWindow(dir);
    for (let said = ""; ;) {
      for (const dir of lent.orphans()) closeWindow(dir);
      const got = lent.tryFor(who, dirOf, { holder, owner, since: Date.now(), ...more }),
        waited = Date.now() - since;
      if (got) {
        if (said) console.error(`Got a window after ${ago(waited)}.`);
        lent.log({ at: since, name, waited, turn: got.turn });
        return got;
      }
      if (waited > most) throw new Error(`no private window came free in ${ago(most)}. ${lent.says()}`);
      const has = lent
        .turns()
        .map(({ dir, since }) => `${dir} ${since}`)
        .join();
      if (has !== said)
        console.error(
          `Waiting for ${why ? "the one private window for a check that needs its own" : linux ? "a private window" : "a private window, of which there are two for the whole PC"}. ${lent.says()}`,
        );
      said = has || "nobody";
      await new Promise((done) => setTimeout(done, 500));
    }
  } finally {
    lent.leave(who.id);
  }
}
function closeWindow(dir) {
  const turn = lending()
    .turns()
    .find((one) => path(one.dir) === path(dir));
  if (turn?.linux) {
    closeThere(turn.turn);
    lending().give(dir, true);
    return;
  }
  const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
    ours = here.replaceAll("\\", "/");
  try {
    // The made-up Herdr has a made-up home around its window, which goes with it.
    const [program, ...args] =
      turn?.mock && existsSync(`${ours}/mock.mjs`)
        ? [process.execPath, `${ours}/mock.mjs`, "close"]
        : [bash, `${ours}/try.sh`, "down", dir];
    execFileSync(program, args, {
      stdio: ["ignore", "ignore", "inherit"],
      windowsHide: true,
      timeout: 90_000,
    });
  } catch {
    /* It has its turn until it's gone, and this one waits in line like any other. */
  }
}

if (process.argv[1] && basename(process.argv[1]) === "windows.mjs") {
  const [what, dir] = process.argv.slice(2),
    lent = lending();
  if (!what) console.log(lent.says());
  else if (what === "give" && dir) lent.give(dir);
  else if (what === "closing" && dir)
    process.exitCode = lent.closing(dir, Boolean(process.env.TRY_UNUSED), Boolean(process.env.TRY_STOPPED)) ? 0 : 3;
  else if (what === "take" && dir) {
    let has;
    while ((has = lent.again(dir, Number(process.env.TRY_HOLDER) || null)) === "wait") nap(500);
    if (!has)
      try {
        await take(() => resolve(dir));
      } catch (error) {
        console.error(`try.sh: ${error.message}`);
        process.exitCode = 1;
      }
  } else {
    console.error("usage: node herdr-app/windows.mjs [take|closing|give <dir>]");
    process.exitCode = 2;
  }
}
