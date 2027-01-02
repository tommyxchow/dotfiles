// Closes this private window once nobody has used it for UNUSED_MS. main.js beside this runs it every half minute for as long as the
// window is up, so nothing of it is left once the window is gone:
//
//   node <dir>/home/mods/try-safe/idle.mjs <when somebody last had it in front, or 0>
//
// Herdr says nowhere that a command or a shot reached it, so used is the newest of what does tell, and what can't be told is use too:
//
// - a try.sh command for it, which leaves `<dir>/used`;
// - a change to its settings, layouts, mods or what it shows, as an edit, a key and most window commands make;
// - an agent at work in its own Herdr, or a new turn or terminal there;
// - somebody who has it in front;
// - a herdr-app command by any session, off the transcripts. One that doesn't say which window it's for counts for each window of the
//   session that opened it. With no transcript of that one, as for a window opened by hand or from OpenCode, it has half an hour;
// - a program that opens and closes its window more than once, for as long as it runs (TRY_HOLDER).
//
// Whatever is at work in it, it goes once the script that opened it was stopped, and after some hours in any case (`isOver`). Made-up agents
// can say they work for ever, and a window like that went on for 33 hours and took 399 minutes of the processor (2026-12-25).

import { spawn, execFileSync } from "node:child_process";
import {
  closeSync,
  existsSync,
  fstatSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

// Short, since the PC has two private windows for everyone (../windows.mjs).
export const UNUSED_MS = 2 * 60_000;
const UNTOLD_MS = 30 * 60_000;
const CLOSING_MS = 3 * 60_000,
  HOUR = 3600_000,
  MOST = 2, // Hours a window has from when it opened,
  KEPT = 8; // and one that was left open on purpose or opened by hand.
const USED = ["layouts", "mods", "themes", "settings.json", "keys.json", "view.json", "window.json"];
const CHUNK = 4 * 1024 * 1024;

const plain = (path) =>
  path
    .replace(/\\+/g, "/")
    .replace(/^\/([a-z])\//i, "$1:/")
    .replace(/\/+$/, "")
    .toLowerCase();
const real = (path) => {
  try {
    return plain(realpathSync.native(path));
  } catch {
    return plain(path);
  }
};
const read = (path) => {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
};

const OURS = /^try-\d+-\d+$/;
// Whether the window whose home folder this is, run with these marks, is one that try.sh opened. The person's own is in none of the
// folders try.sh writes, and its Herdr has no such name.
export function isPrivate(home, { HERDR_APP_HOME = "", HC_SESSION = "" }, own = join(homedir(), ".config/herdr-app")) {
  const dir = dirname(home),
    core = read(join(dir, "core"));
  return (
    basename(home) === "home" &&
    real(HERDR_APP_HOME) === real(home) &&
    real(home) !== real(own) &&
    Boolean(openedAt(dir)) &&
    existsSync(join(home, "try-safe/ready")) &&
    // With no core of its own it's open on the person's spaces, and only the window goes. One that restarted itself as `down` ended the one before
    // still has the name of the core that went, which only try.sh gives.
    (core ? OURS.test(core) && core === HC_SESSION : !HC_SESSION || OURS.test(HC_SESSION))
  );
}

const STOPPED = "its script was stopped";
// What closes it, for bash, and where that runs. The made-up Herdr (../mock.mjs) has a made-up home around its window that the script that
// opened it takes away. With that one stopped this does, once the window is gone: a close that failed leaves it for the next one.
export function closes(dir, turn, by = join(dir, "home/mods/try-safe/try.sh")) {
  const script = (path) => path.replace(/\\/g, "/"),
    down = [script(by), "down", script(dir)],
    made = dirname(dir);
  return turn?.mock && basename(dir) === "try" && existsSync(join(made, "mock/state.json"))
    ? {
        args: [
          "-c",
          'bash "$1" "$2" "$3" && [ ! -e "$3/app.pid" ] && rm -rf -- "$4" && { [ -s "$4.log" ] || rm -f -- "$4.log"; }',
          "bash",
          ...down,
          script(made),
        ],
        cwd: dirname(made),
      }
    : { args: down, cwd: homedir() };
}
// Why it goes though something may still be at work in it, or null. `turn` is what the list of lent windows has on it (windows.mjs): who
// holds it by now, with nobody for one that `--keep` left open, and `bed` for one a session goes back to. Only that says it, since the window
// was started with the number of the script that opened it, and another can have taken it over.
export function isOver({ stopped, turn, opened, seen = 0, now = Date.now() }) {
  if (stopped) return STOPPED;
  // The made-up Herdr somebody clicks around in (../mock.mjs) stays for as long as it's looked at now and then.
  if (turn?.mock) return opened && now - Math.max(opened, seen) >= KEPT * HOUR ? `${KEPT} hours` : null;
  const most = turn && !turn.bed && !turn.holder ? KEPT : MOST,
    from = Math.max(opened ?? 0, turn?.heldAt ?? 0); // Another run that took it over has its own two hours.
  return from && now - from >= most * HOUR ? `${most} hours` : null;
}

// When the window in this folder came up. One that restarts itself as `down` ends the one before it is there with no app.pid, and two of those went
// on for over two hours with the processor (2027-01-02). The last try.sh command for it says it then.
export const openedAt = (dir) =>
  ["app.pid", "used"].map((name) => statSync(join(dir, name), { throwIfNoEntry: false })?.mtimeMs).find(Boolean);

export function newest(path) {
  let at = 0;
  try {
    const it = statSync(path);
    at = it.mtimeMs;
    if (it.isDirectory()) for (const name of readdirSync(path)) at = Math.max(at, newest(join(path, name)));
  } catch {
    /* It isn't there, or went just now. */
  }
  return at;
}

// Whether a command can have reached the window with this home folder: it names its folder, or it's one for a window and doesn't
// say which. What it sets first, like `S=C:/x; HERDR_APP_HOME=$S/home`, is filled in.
// Then it's `unsaid` that comes back.
export function reaches(command, home, unsaid = true) {
  const set = new Map(),
    fill = (text) => text.replace(/\$\{?(\w+)\}?/g, (all, name) => set.get(name) ?? all);
  for (const [, name, quoted, bare] of command.matchAll(
    /(?:^|[\s;&(])(?:\$env:)?(\w+) ?= ?(?:["']([^"'\n]*)["']|([^\s;&)]+))/g,
  ))
    set.set(name, fill(quoted ?? bare));
  const said = plain(fill(command)).replace(/\/([a-z])\//g, (all, drive, at, text) =>
    /[\s"'=]/.test(text[at - 1] ?? " ") ? `${drive}:/` : all,
  );
  const dir = plain(dirname(home)),
    ends = (from) => !/[\w.-]/.test(said[from] ?? " ");
  for (let at = said.indexOf(dir); at >= 0; at = said.indexOf(dir, at + 1)) if (ends(at + dir.length)) return true;
  // One in the temp folder has another name there: /tmp/look in Git Bash, and /private/tmp/look or /var/folders/x/look on a Mac.
  for (const [path] of said.matchAll(/\/(?:tmp|var)\/[^\s"';&|)]+/g))
    if (`${path}/`.includes(`/${basename(dir)}/`)) return true;
  if (!/herdr_app_home|pointer\.(?:ps1|sh)|try-safe/.test(said)) return false;
  const named = set.get("HERDR_APP_HOME");
  return unsaid && (!named || named.includes("$") || !/^([a-z]:)?[\\/]/i.test(named));
}

// When any session, or a helper of one, last ran one, 0 for not since `since`, or null when the one that opened it has no transcript
// to tell by.
export function lastCommand(session, home, since, projects) {
  let files;
  try {
    files = readdirSync(projects, { recursive: true }).filter((name) => name.endsWith(".jsonl"));
  } catch {
    return null;
  }
  const isOwn = (name) =>
    name
      .replace(/\\/g, "/")
      .split("/")
      .some((part) => part === session || part === `${session}.jsonl`);
  if (!session || !files.some(isOwn)) return null;
  return Math.max(
    0,
    ...files.map((name) => {
      try {
        const file = join(projects, name);
        return statSync(file).mtimeMs < since ? 0 : lastIn(file, home, since, isOwn(name));
      } catch {
        return Date.now(); // It went, or can't be read.
      }
    }),
  );
}
function lastIn(file, home, since, own) {
  for (const line of backwards(file)) {
    try {
      const { type, timestamp, message } = JSON.parse(line),
        at = Date.parse(timestamp);
      if (type !== "assistant") continue; // Its commands are all in these, and a summary carries an earlier time than what's over it.
      if (at < since) return 0;
      if (
        Array.isArray(message?.content) &&
        message.content.some(
          (part) => part.type === "tool_use" && reaches(String(part.input?.command ?? ""), home, own),
        )
      )
        return at;
    } catch {
      /* The last line can be half written. */
    }
  }
  return 0;
}
// The lines of a file from the last one up. A picture a session looked at is megabytes, so there's no telling how far back half an
// hour is.
function* backwards(file) {
  const from = openSync(file, "r");
  try {
    let end = fstatSync(from).size,
      pieces = []; // What's read of the line that starts further up.
    while (end > 0) {
      const chunk = Buffer.alloc(Math.min(end, CHUNK));
      end -= chunk.length;
      readSync(from, chunk, 0, chunk.length, end);
      const first = chunk.indexOf(10);
      if (first < 0) {
        pieces.unshift(chunk);
        continue;
      }
      const lines = Buffer.concat([chunk.subarray(first + 1), ...pieces])
        .toString("utf8")
        .split("\n");
      pieces = [chunk.subarray(0, first)];
      yield* lines.reverse();
    }
    yield Buffer.concat(pieces).toString("utf8");
  } finally {
    closeSync(from);
  }
}

// Where the transcripts are. A window on made-up data has a made-up home, so what opens it says so in TRY_SESSIONS.
export const sessionsIn = (env) =>
  env.TRY_SESSIONS || join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "projects");

// What its own Herdr holds, which is kept beside the time it was last something else. Null when that's use by itself, or Herdr doesn't answer.
export function lastTurn(kept, holds, now) {
  const was = JSON.parse(read(kept) || "{}");
  if (holds !== null && was.holds === holds) return was.at;
  // Also when it's null, since an agent that stops can look just as it did before it worked.
  writeFileSync(kept, JSON.stringify({ holds: holds ?? was.holds, at: now }));
  return now;
}
// Null while an agent works in it, however long its turn. The `madeUp` ones of a shared window (../win.mjs --demo) only say they do.
export const holds = ({ terminals }, madeUp = []) =>
  terminals.some(({ address, status }) => status === "working" && !madeUp.includes(address))
    ? null
    : JSON.stringify(terminals.map(({ address, state, status, turn }) => [address, state, status, turn]));
const askHc = () => execFileSync("hc", ["ls", "--json"], { encoding: "utf8", windowsHide: true, timeout: 20_000 });
export function holdsNow(madeUp, ask = askHc) {
  try {
    return holds(JSON.parse(ask()), madeUp);
  } catch {
    return null;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const here = dirname(fileURLToPath(import.meta.url)),
    home = dirname(dirname(here)),
    dir = dirname(home),
    now = Date.now(),
    idle = (at, ms = UNUSED_MS) => Date.now() - at >= ms,
    untouched = (ms) =>
      idle(Math.max(...["used", ...USED.map((name) => `home/${name}`)].map((name) => newest(join(dir, name)))), ms),
    held = () => {
      try {
        return Boolean(Number(process.env.TRY_HOLDER) && process.kill(Number(process.env.TRY_HOLDER), 0));
      } catch {
        return false;
      }
    },
    noCommand = () => {
      const at = lastCommand(process.env.CLAUDE_CODE_SESSION_ID, home, now - UNUSED_MS, sessionsIn(process.env));
      return at === null ? untouched(UNTOLD_MS) : idle(at);
    };
  // Asked at each look, since this one's two minutes run from the first time it's asked.
  const noTurn =
    !process.env.HC_SESSION ||
    !existsSync(join(dir, "core")) || // Closed with its Herdr and started again by itself, so nothing is left there to work or to answer.
    idle(
      lastTurn(
        join(home, "try-safe/holds.json"),
        holdsNow(JSON.parse(read(join(dir, "demo/made-up.json")) || "[]")),
        now,
      ),
    );
  writeFileSync(join(dir, "looked"), ""); // The window is there, which its turn goes by (windows.mjs).
  const isOurs = isPrivate(home, process.env);
  let over = null,
    turn = null;
  if (isOurs) {
    const { lending } = await import(existsSync(join(here, "windows.mjs")) ? "./windows.mjs" : "../windows.mjs"),
      lent = lending();
    turn = lent.turns().find((one) => real(one.dir) === real(dir));
    const [stopped] = turn ? lent.orphans(turn.dir) : [];
    if (turn?.state === "closing" && now - turn.at < CLOSING_MS) process.exit(); // A second close could meet the next window here.
    over = isOver({
      stopped,
      turn,
      opened: openedAt(dir),
      seen: Number(process.argv[2]) || 0,
    });
  }
  if (
    over ||
    (isOurs && idle(Number(process.argv[2]) || 0) && !held() && untouched() && noTurn && noCommand() && untouched()) // Once more, since the two before it take seconds.
  ) {
    // It has to outlast the window that ran this.
    const bash = process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash",
      { args, cwd } = closes(dir, turn, join(here, "try.sh")),
      down = spawn(bash, args, {
        cwd,
        env: {
          ...process.env,
          [over ? "TRY_OVER" : "TRY_UNUSED"]: [Math.floor(now / 1000), over].filter(Boolean).join(" "),
          ...(over === STOPPED && { TRY_STOPPED: "1" }),
        },
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      });
    down.unref();
  }
}
