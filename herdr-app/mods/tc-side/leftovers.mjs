// Programs a session left running when it ended, for the card at the sidebar's foot (leftover-rows.js), which runs it with Node as
// the card opens:
//
//   node leftovers.mjs list <live>         [{ pid, at, what, folder, bytes }]
//   node leftovers.mjs end <live> <which>  ends those of `which` ([{ pid, at }]) that it would still list, and says which are gone
//   node leftovers.mjs sweep <live>        ends by itself what has been one for LEFT_MS, and says { left, ended, consoles? }:
//                                          the list after that, what ended today and any unusually high console count
//
// `live` is the terminals that are up, as [[address, folder]]. What's listed gets ended on a press, so it lists only what it can
// prove, and leaves out whatever it can't tell. Never by a name alone. A program carries its session's marks in its own
// environment: the Claude that started it, that session, and its terminal. It's a leftover when
//
// - it's one of the KINDS an agent leaves behind, or a test window of try.sh, and has run for OLD_MS;
// - all the marks it has are of something that's over, a number that another program has by now included;
// - nothing that still runs started it, and everything it started is just as provably left over;
// - no terminal that's up works in its folder, for one that may be a server that terminal uses.
//
// The one thing a live session can have here is the Herdr of a test window whose window is gone, once nobody used it for LEFT_MS.
//
// `sweep` runs as the card opens and just after a session ended, and asks for more, since nobody presses anything: every look
// since LEFT_MS ago or longer found it left over and at rest, none of them found a live session's folder or a connection to a
// server of it, and Herdr itself, asked again, says the same of the terminals that are up. At rest is a server with an open port,
// or a command that's done in a moment, that used no processor and read and wrote nothing since. Any other can be a job that's
// still at work, or waits for its next step, so it stays in the list as one that may be. What it ends is a line in LOG.

import { execFile } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, uptime } from "node:os";
import { takeLock, releaseLock } from "./owner-lock.mjs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { replaceFile } from "./replace-file.mjs";

const OLD_MS = 10 * 60_000,
  LEFT_MS = 30 * 60_000;
const KINDS = /^(node|bun|deno|pythonw?[\d.]*|py|jq|bash|sh|zsh)$/i,
  SERVERS = /^(node|bun|deno|pythonw?[\d.]*|py)$/i,
  SHELLS = /^(bash|sh|zsh)$/i,
  // What one of those starts for itself, and goes with it.
  HELPERS = /^(esbuild|git|cmd)$/i,
  BROWSERS = /^(chrome|chromium|msedge|chrome-headless-shell|headless_shell)$/i,
  CONSOLE = /^conhost$/i,
  WINDOW = /^herdr(-app)?$/i,
  // What else runs in one: its own Herdr, a shell in each terminal, and what our mods ask.
  INSIDE = /^(herdr(-app|-core)?|hc|openconsole|pwsh|powershell|gh|reg)$/i,
  AGENTS = /^(claude|opencode|codex)/i,
  // The name try.sh gives a test window's own Herdr.
  TEST = /^try-\d+-\d+$/;
// What only passes a word on and is done in a moment. One cancelled partway can stay frozen for good on Windows.
const ONCE = /^("?|.*[\\/])(hc(\.exe)?"? label|herdr-app(\.exe)?"? (status|shot|check|ls|commands|do))\b/i;
const isOnce = ({ name, command }) => /^(hc|herdr-app)$/i.test(name) && ONCE.test(command);
// One of those that never began: it used no processor and read nothing in its whole life. A jq is one too, which our statusline starts.
const neverBegan = (one) => one.work === 0 && (isOnce(one) || /^jq$/i.test(one.name));
// Git keeps this for every program in a repo, whichever of them happened to start it.
const FSMONITOR = /fsmonitor--daemon/;
// Agents themselves, where they run on Node, and the helper that's joined to the person's own Chrome.
const NEVER = /[\\/@](claude-code|opencode|openai|codex)[\\/\s@"-]|chrome-devtools-mcp.*--auto-connect/i;
const MARKS = [
  "CLAUDECODE",
  "CLAUDE_PID",
  "CLAUDE_CODE_SESSION_ID",
  "OPENCODE",
  "HC_TERMINAL_ID",
  "HC_SESSION",
  "HERDR_APP_HOME",
  "CLAUDE_CONFIG_DIR",
];

// Node's own error has all that was printed so far in it, which here can be other programs' passwords, so it goes no further.
// `some` takes what there is.
export const run = (command, args, { some = false, timeout = 15_000 } = {}) =>
  promisify(execFile)(command, args, {
    windowsHide: true,
    timeout,
    maxBuffer: 1 << 25,
    env: { ...process.env, LC_ALL: "C", TZ: "UTC0" },
  }).then(
    ({ stdout }) => stdout,
    ({ stdout, code, signal }) => {
      if (some) return stdout ?? "";
      throw new Error(`${basename(command)} failed (${signal ?? code})`);
    },
  );
const realPath = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};
const plain = (path = "") => path.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

// ---- what runs, as { pid, from, at, bytes, work, name, folder, command, marks }, where `marks` is null when it can't be read, and
// `work` is what it did so far, in no unit: it only grows, and stands still while a program does nothing

export const readWindows = (text) =>
  text.split(/\r?\n/).flatMap((line) => {
    const [pid, from, at, bytes, work, name, folder, command, ...marks] = line.split("\t");
    return command === undefined
      ? []
      : [
          {
            pid: Number(pid),
            from: Number(from),
            at: Number(at),
            bytes: Number(bytes),
            work: Number(work),
            name: name.replace(/\.exe$/i, ""),
            folder,
            command,
            marks:
              marks[0] === "?"
                ? null
                : Object.fromEntries(
                    marks.map((one) => [one.slice(0, one.indexOf("=")), one.slice(one.indexOf("=") + 1)]),
                  ),
          },
        ];
  });

// One per console, without its conhost partner. A high count alone says nothing about who can safely end one.
export function manyConsoles(programs) {
  let count = 0;
  for (const { name, command } of programs)
    if (/^openconsole$/i.test(name) && /\s-Embedding\s*$/i.test(command)) count++;
  return count > 50 ? count : undefined;
}

// macOS adds the environment to the end of the command line, for the person's own programs. What it holds back, and what it adds
// nothing for, can't be told. `commands` is the same list without it, so an argument is never taken for a mark.
// Its times are in UTC, as `run` asks, since a local one comes twice on the night the clocks go back.
const began = (text) => Date.parse(`${text.trim()} UTC`);
const LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.]+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(\S+)\s+(.*)$/;
export function readMac(commands, whole) {
  const all = (text) =>
    text
      .split("\n")
      .map((line) => LINE.exec(line)?.slice(1))
      .filter(Boolean);
  const more = new Map(all(whole).map(([pid, , , , at, , command]) => [`${pid} ${at}`, command])),
    // "12:34.56" of the processor, in hundredths of a second. It says nothing of what a program read or wrote.
    hundredths = (time) => Math.round(time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0) * 100);
  return all(commands).map(([pid, from, kb, time, at, name, command]) => {
    const both = more.get(`${pid} ${at}`) ?? "",
      own = both.startsWith(`${command} `) ? both.slice(command.length) : "";
    return {
      pid: Number(pid),
      from: Number(from),
      at: began(at),
      bytes: Number(kb) * 1024,
      work: hundredths(time),
      name: name.replace(/^.*\//, ""),
      folder: "",
      command,
      marks: / \w+=/.test(own)
        ? Object.fromEntries(
            MARKS.flatMap((mark) => {
              const [, value] = new RegExp(` ${mark}=(.*?)(?= [A-Za-z_]\\w*=|$)`).exec(own) ?? [];
              return value === undefined ? [] : [[mark, value]];
            }),
          )
        : null,
    };
  });
}
// "p12", "fcwd" and "n/the/folder" for each. One with letters it writes as "\\xc3" isn't known.
export const readFolders = (text) =>
  new Map(
    [...text.matchAll(/^p(\d+)\n(?:f.*\n)?n(.*)$/gm)].map(([, pid, folder]) => [
      Number(pid),
      folder.includes("\\") ? "" : folder,
    ]),
  );

// Whose folder is worth asking for: what an agent started, and a test window's own Herdr, which says only its name.
export const isMarked = ({ marks }) =>
  Boolean(marks?.CLAUDECODE || marks?.OPENCODE || TEST.test(marks?.HC_SESSION ?? ""));

export async function programsNow() {
  if (process.platform === "win32") {
    const script = join(dirname(fileURLToPath(import.meta.url)), "leftovers.ps1");
    return readWindows(
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script]),
    );
  }
  if (process.platform !== "darwin") return [];
  const fields = "pid=,ppid=,rss=,time=,lstart=,ucomm=,command=",
    [commands, whole] = await Promise.all([
      run("ps", ["-A", "-ww", "-o", fields]),
      run("ps", ["-A", "-E", "-ww", "-o", fields]),
    ]),
    all = readMac(commands, whole),
    marked = all.filter(isMarked);
  if (!marked.length) return all;
  // It says 1 where one of them ended meanwhile, and still says the rest.
  const folders = readFolders(
    await run("lsof", ["-a", "-d", "cwd", "-Fn", "-p", marked.map(({ pid }) => pid).join(",")], { some: true }),
  );
  return all.map((one) => ({ ...one, folder: folders.get(one.pid) ?? "" }));
}

// Claude Code keeps a file for each session that's up, with its number. One that can't be read, as while it's written, has no
// `sessionId`, and with no folder to read there's no telling at all.
export function claudesNow(folder) {
  try {
    return readdirSync(folder)
      .filter((name) => /^\d+\.json$/.test(name))
      .map((name) => {
        const pid = Number.parseInt(name, 10);
        try {
          const { sessionId, cwd = "" } = JSON.parse(readFileSync(join(folder, name), "utf8"));
          return { pid, sessionId, cwd };
        } catch {
          return { pid };
        }
      });
  } catch {
    return null;
  }
}

// ---- which of them are left over

// Only accept marks from accounts whose sessions we checked. A custom config stays isolated.
function accounts(home, config) {
  const main = join(home, ".claude"),
    second = join(home, ".claude2");
  if (![main, second].some((dir) => plain(dir) === plain(config))) return [config];
  return [main, second].filter((dir) => plain(dir) === plain(config) || existsSync(join(dir, "sessions")));
}

export function leftovers(
  programs,
  live,
  {
    now = Date.now(),
    appHome = "",
    own = "",
    home = homedir(),
    config = process.env.CLAUDE_CONFIG_DIR || join(home, ".claude"),
    configs = accounts(home, config),
    claudes = configs.map((dir) => claudesNow(join(dir, "sessions"))).flat(),
    isTest = (folder) => existsSync(join(folder, "try-safe")),
    real = realPath,
    old = OLD_MS,
    starter = () => null,
    lastUse = (folder) => statSync(join(folder, "used")).mtimeMs,
  } = {},
) {
  // With no terminal up there's no telling a list that's empty from one that couldn't be had, and a test window knows nothing of
  // the person's own terminals.
  if (!live.length || !claudes || claudes.includes(null) || TEST.test(own)) return [];
  const by = new Map(programs.map((one) => [one.pid, one])),
    addresses = new Set(live.map(([address]) => address)),
    // A number is used again once its program has ended, so one that's newer than what it's said to have started isn't it.
    // On a Mac, whatever has lost the one that started it is said to be started by the first program of all.
    alive = (pid, since) => pid > 1 && Boolean(by.get(pid) && by.get(pid).at <= since),
    up = claudes.filter(({ pid }) => by.has(pid)),
    // OpenCode's sessions can share one service, whose terminal says nothing of who it works for.
    openCode = programs.some(
      ({ name, command }) => /^opencode/i.test(name) || (SERVERS.test(name) && /[\\/@]opencode/i.test(command)),
    ),
    sessions = new Set(up.map(({ sessionId }) => sessionId)),
    agents = new Set(up.map(({ pid }) => pid)),
    under = new Map();
  if (up.some(({ sessionId }) => !sessionId)) return [];
  for (const one of programs)
    if (one.from !== one.pid && alive(one.from, one.at)) under.set(one.from, [...(under.get(one.from) ?? []), one]);

  // Whether anything it's marked with is up, or can't be told. A terminal's address means nothing in another Herdr than the one
  // `live` is from (`own`, as HC_SESSION names it).
  const claimed = ({ pid, at, name, command, marks }, core) => {
    const { CLAUDE_PID: claude, HC_TERMINAL_ID: address, CLAUDE_CODE_SESSION_ID: session, CLAUDE_CONFIG_DIR } = marks;
    return (
      agents.has(pid) ||
      AGENTS.test(name) ||
      NEVER.test(command) ||
      Boolean(marks.OPENCODE && openCode) ||
      Boolean(CLAUDE_CONFIG_DIR && !configs.some((dir) => plain(CLAUDE_CONFIG_DIR) === plain(dir))) ||
      Boolean(claude && alive(Number(claude), at)) ||
      Boolean(session && sessions.has(session)) ||
      Boolean(address && (marks.HC_SESSION ?? "") !== core) ||
      Boolean(address && core === own && addresses.has(address))
    );
  };
  // Whether an agent started it, and all that says which is over, with at least one thing that does.
  const over = (one) =>
    Boolean(
      one.marks &&
      (one.marks.CLAUDECODE || one.marks.OPENCODE) &&
      (one.marks.CLAUDE_PID || one.marks.HC_TERMINAL_ID) &&
      !claimed(one, own),
    );
  const tree = (one, seen = new Set()) => {
    if (seen.has(one.pid) || FSMONITOR.test(one.command)) return [];
    seen.add(one.pid);
    return [one, ...(under.get(one.pid) ?? []).flatMap((next) => tree(next, seen))];
  };
  const ours = plain(appHome),
    inMods = ({ command }) => Boolean(ours) && plain(command).includes(`${ours}/mods/`);
  // Git Bash hides the environment of its own `sleep`, which works for nobody but the script that waits on it.
  const naps = ({ name, marks }) => /^sleep$/i.test(name) && marks && !Object.keys(marks).length;
  // A browser with no window, or a part of one. The person's own has one.
  const headless = ({ name, command, from, at }) =>
    BROWSERS.test(name) && (command.includes("--headless") || (alive(from, at) && headless(by.get(from))));
  const goes = (one) =>
    CONSOLE.test(one.name) ||
    naps(one) ||
    (over(one) &&
      !one.marks.HC_SESSION && // It's in a test window's own Herdr, and goes with that window.
      !inMods(one) &&
      (KINDS.test(one.name) || HELPERS.test(one.name) || isOnce(one) || headless(one)));
  // Whether a terminal or a session that's up works where it does, so what may be a server there is one it could be using.
  const both = (folder) => (folder ? [...new Set([plain(folder), plain(real(folder))])] : []),
    homes = both(home),
    used = [...live.map(([, cwd]) => cwd), ...up.map(({ cwd }) => cwd)].flatMap(both);
  const inUse = (folder) =>
    !folder ||
    both(folder).some((at) =>
      used.some(
        (there) => there === at || there.startsWith(`${at}/`) || (!homes.includes(there) && at.startsWith(`${there}/`)),
      ),
    );

  // All that carries the name of a test window's own Herdr, which it and the terminals in it do apart from the window, with what
  // they started. Null when any of it may be somebody's.
  const wholeOf = (core, ...more) => {
    const mine = ({ marks }) => marks?.HC_SESSION === core,
      all = [...new Set([...more, ...programs.filter(mine)].flatMap((from) => tree(from)))],
      // An editor or a browser that was first opened from one of its terminals is the person's.
      kind = (each) => [INSIDE, KINDS, HELPERS].some((names) => names.test(each.name)) || headless(each);
    return all.every(
      (each) => CONSOLE.test(each.name) || naps(each) || (mine(each) && kind(each) && !claimed(each, core)),
    )
      ? all
      : null;
  };

  // Without its window only try.sh still reaches it, which notes each time, so one that has rested for as long as a window may
  // goes also while the session that opened it is up (try-safe/idle.mjs closes the ones with a window).
  const isUnused = (folder) => {
    try {
      return Boolean(folder) && now - lastUse(folder) >= LEFT_MS;
    } catch {
      return false;
    }
  };

  const found = [];
  for (const one of programs) {
    if (!(now - one.at >= old)) continue;
    // A test window's Herdr outlives the window when that is stopped from outside, and says only its own name, so try.sh notes
    // the marks of who started it.
    const own = one.marks?.HC_SESSION;
    if (TEST.test(own ?? "") && /^(hc|herdr-core)$/i.test(one.name) && / serve\s*$/.test(one.command)) {
      if (
        alive(one.from, one.at) ||
        programs.some((w) => WINDOW.test(w.name) && !isOnce(w) && (!w.marks || w.marks.HC_SESSION === own))
      )
        continue;
      const from = starter(own),
        isOver = from && over({ ...one, marks: from }),
        rests = from && isUnused(from.TRY_DIR),
        all = (isOver || rests) && wholeOf(own, one);
      if (all)
        found.push({
          one,
          all,
          what: "Test window",
          folder: one.folder,
          from,
          near: isOver && (!rests || inUse(one.folder)),
          rests: true, // Its own `used` says so, and its Herdr is never quite still.
        });
      continue;
    }
    if (!over(one)) continue;
    if (WINDOW.test(one.name) && !isOnce(one)) {
      const { HERDR_APP_HOME: folder, HC_SESSION: core } = one.marks;
      if (!folder || plain(folder) === ours || !isTest(folder) || !TEST.test(core)) continue;
      const all = wholeOf(core, one);
      // It closes by itself (try-safe/idle.mjs), which can tell that another session has it, as nothing here can.
      if (all) found.push({ one, all, what: "Test window", folder: dirname(folder), near: true });
      continue;
    }
    if (!(KINDS.test(one.name) || isOnce(one)) || alive(one.from, one.at)) continue;
    const all = tree(one),
      servers = all.filter(({ name }) => SERVERS.test(name));
    if (!all.every((each) => goes(each))) continue;
    if (servers.some(({ folder }) => inUse(folder))) continue;
    found.push({
      one,
      all,
      what: named(servers[0] ?? one),
      folder: (servers[0] ?? one).folder,
      // One that never began can't be what a session there uses.
      near: all.some((each) => !CONSOLE.test(each.name) && !naps(each) && !neverBegan(each) && inUse(each.folder)),
      rests: all.every((each) => CONSOLE.test(each.name) || isOnce(each) || neverBegan(each)),
      // Whether it's all one server, with what that started. A script that runs one beside something else, or sleeps, has a next step.
      serves: all.every(
        (each) =>
          [CONSOLE, SERVERS, HELPERS].some((names) => names.test(each.name)) ||
          (SHELLS.test(each.name) &&
            all.filter(({ from, name }) => from === each.pid && !CONSOLE.test(name)).length === 1),
      ),
      work: all.reduce((sum, { work = 0 }) => sum + work, 0),
    });
  }
  return found
    .map(({ one, all, what, folder, near, rests = false, serves = false, work = 0, from = one.marks }) => ({
      pid: one.pid,
      at: one.at,
      what,
      folder: basename(folder.replace(/\\/g, "/")),
      bytes: all.reduce((sum, { bytes }) => sum + bytes, 0),
      // Whether a session that's up works where it does, which every kind has to mind before it ends by itself, and who left it.
      near,
      // Whether standing still is enough to know that it's done, which for what only `serves` its open port says, and what it did so far.
      rests,
      serves,
      work,
      by: from.CLAUDE_CODE_SESSION_ID ?? from.HC_TERMINAL_ID ?? "",
      all: all.map(({ pid, at, from }) => ({ pid, at, from })),
    }))
    .sort((a, b) => b.bytes - a.bytes);
}

// What one is, in a word or two: the package it runs with what it was told to do, like "next dev", or its script's name. Never
// more of its command line, which can hold a password.
export function named({ name, command }) {
  const words = [...command.matchAll(/"([^"]*)"|(\S+)/g)].map(([, quoted, bare]) => quoted ?? bare).slice(1),
    first = words.findIndex((word) => !word.startsWith("-")),
    script = (words[first] ?? "").replace(/\\/g, "/"),
    told = /^[a-z][a-z-]{1,14}$/.test(words[first + 1] ?? "") ? ` ${words[first + 1]}` : "";
  if (isOnce({ name, command })) return `stuck ${name} ${script}`;
  if (!SERVERS.test(name) || words.slice(0, first).some((word) => /^(-e|-c|-p|--eval|--print)$/.test(word)))
    return name;
  if (/^(python|py)/i.test(name) && words[0] === "-m" && /^[\w.]+$/.test(words[1] ?? "")) return words[1];
  const [, pack] = /.*\/node_modules\/((?:@[^/]+\/)?[^/.][^/]*)\//.exec(script) ?? [];
  if (pack) return pack + told;
  return /^[\w.@-]+\.\w+$/.test(basename(script)) ? basename(script) : name;
}

// ---- ending them

async function stop(all) {
  if (process.platform === "win32") {
    const script = join(dirname(fileURLToPath(import.meta.url)), "leftovers.ps1");
    const which = all.map(({ pid, at }) => `${pid}@${at}`).join(",");
    await run("powershell.exe", [
      "-NoProfile",
      "-NonInteractive",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      script,
      "-End",
      which,
    ]);
    return;
  }
  for (const { pid, at } of all) {
    if (began(await run("ps", ["-o", "lstart=", "-p", String(pid)]).catch(() => "")) !== at) continue;
    try {
      process.kill(pid);
    } catch {
      /* It ended by itself. */
    }
  }
}
// It looks at everything anew, and one that isn't on that list any more is left alone. The one that started the others goes first,
// or it would start them again.
export async function end(
  which,
  look,
  { kill = stop, wait = (ms) => new Promise((done) => setTimeout(done, ms)) } = {},
) {
  const same = ({ pid, at }) => `${pid} ${at}`,
    asked = new Set(which.map(same)),
    due = (await look()).filter((one) => asked.has(same(one)));
  if (due.length) await kill(due.flatMap(({ all }) => all));
  let left = new Set();
  for (let i = 0; due.length && i < 3; i++) {
    left = new Set((await look()).map(same));
    if (!due.some((one) => left.has(same(one)))) break;
    await wait(500);
  }
  return due.filter((one) => !left.has(same(one))).map(({ pid, at }) => ({ pid, at }));
}

// ---- ending what has been one for a while, by itself

const STATE = () => process.env.XDG_STATE_HOME || join(homedir(), ".local/state");
const SEEN = () => join(STATE(), "herdr-leftovers.json"), // Since when each has been one.
  LOG = () => join(STATE(), "herdr-leftovers.jsonl");

// Each connection as { pid, local, remote }, with no `remote` for one that only listens. One that was just closed has no pid.
export const readNetstat = (text) =>
  text.split(/\r?\n/).flatMap((line) => {
    const words = line.trim().split(/\s+/);
    if (words[0] !== "TCP" || words.length < 5) return [];
    return [{ pid: Number(words.at(-1)), local: words[1], remote: /:0$/.test(words[2]) ? null : words[2] }];
  });
// "p12", "f21" and "n127.0.0.1:3000->127.0.0.1:5123" for each, or "n*:3000".
export function readLsof(text) {
  let pid = 0;
  return text.split("\n").flatMap((line) => {
    if (line[0] === "p") pid = Number(line.slice(1));
    if (line[0] !== "n") return [];
    const [local, remote = null] = line.slice(1).split("->");
    return [{ pid, local, remote }];
  });
}
// Null when it can't be told. No computer has none at all.
async function socketsNow() {
  const said = await (
    process.platform === "win32"
      ? run("netstat.exe", ["-ano"]).then(readNetstat)
      : run("lsof", ["-nP", "-iTCP", "-Fn"], { some: true }).then(readLsof)
  ).catch(() => []);
  return said.length ? said : null;
}
// Whether anything outside of `all` is connected to a server in it, or just was. Windows keeps a port under the number of the
// program that opened it, also once that has ended and one it started serves there, so a connection under a number that's none of
// `running`, or that one of `all` was started by, could be to anyone's, and counts.
export function isServing(all, sockets, running) {
  if (!sockets) return true;
  const own = new Set(all.map(({ pid }) => pid)),
    starters = new Set(all.map(({ from }) => from)),
    maybe = (pid) => own.has(pid) || starters.has(pid) || pid === 0 || !running.has(pid), // 0 is for one that was just closed.
    port = (address) => address.slice(address.lastIndexOf(":") + 1),
    serves = new Set(sockets.filter(({ pid, remote }) => maybe(pid) && !remote).map(({ local }) => port(local)));
  return sockets.some(
    ({ pid, local, remote }) =>
      remote &&
      serves.has(port(local)) &&
      maybe(pid) &&
      !sockets.some(({ pid, local: here, remote: there }) => own.has(pid) && here === remote && there === local),
  );
}

// Whether one of `all` has an open port and none waits for an answer from elsewhere, so waiting for somebody to connect is what it
// does. A debugger's port (Node's are from 9229 on) is open beside any job.
const DEBUGS = /:92(29|3\d)$/;
export function isListening(all, sockets) {
  const own = (sockets ?? []).filter(({ pid }) => all.some((one) => one.pid === pid)),
    port = (address) => address.slice(address.lastIndexOf(":") + 1),
    opens = own.filter(({ local, remote }) => !remote && /:\d+$/.test(local)),
    ends = new Set(own.map(({ local }) => local)),
    // One that came in to a port of its own is `isServing`'s, and so is one between two of them.
    ours = new Set(opens.map(({ local }) => port(local)));
  return (
    opens.some(({ local }) => !DEBUGS.test(local)) &&
    own.every(({ local, remote }) => !remote || ours.has(port(local)) || ends.has(remote))
  );
}

const readJson = (path, otherwise) => {
  try {
    return JSON.parse(readFileSync(path, "utf8")) ?? otherwise;
  } catch {
    return otherwise;
  }
};
const readLog = (log = LOG()) => {
  try {
    return readFileSync(log, "utf8");
  } catch {
    return ""; // None ever has.
  }
};
// What ended by itself since midnight here. Each has its line before it's ended, and a second one if it stayed after all.
export function endedToday(text, now = Date.now()) {
  const from = new Date(now).setHours(0, 0, 0, 0),
    ended = new Map();
  for (const line of text.split("\n"))
    try {
      const { at, what, folder, pid, began, gone } = JSON.parse(line);
      if (!gone) ended.delete(`${pid} ${began}`);
      else if (at >= from) ended.set(`${pid} ${began}`, { at, what, folder });
    } catch {
      /* Half a line, or the empty one at the end. */
    }
  return [...ended.values()];
}

// `look` gives every leftover there is, however young, each with `serving` and `listens` beside `near`. Two windows can come here at once, and then the
// second only lists.
export async function sweep(
  look,
  { now = Date.now, elapsed = () => uptime() * 1000, kill = stop, wait, seen = SEEN(), log = LOG() } = {},
) {
  const key = ({ pid, at }) => `${pid} ${at}`,
    free = (one) => !one.near && !one.serving && (one.rests || (one.serves && one.listens)),
    keep = (since) => {
      writeFileSync(`${seen}.new`, JSON.stringify(since));
      replaceFile(`${seen}.new`, seen);
    },
    lock = `${seen}.lock`;
  mkdirSync(dirname(seen), { recursive: true });
  const mine = takeLock(lock),
    ownsLock = () => existsSync(join(lock, mine));
  if (!mine) console.warn(`Another sweep holds ${lock}, so nothing will be stopped.`);
  try {
    let all = await look(),
      since = null;
    if (mine && ownsLock()) {
      const was = readJson(seen, {});
      // One that somebody used meanwhile, or that did something itself, starts over.
      since = Object.fromEntries(
        all.filter(free).map((one) => {
          const { since, started, work } = was[key(one)] ?? {},
            moved = work !== undefined && work !== one.work,
            same = work === one.work && since <= now() && started >= 0 && started <= elapsed();
          return [
            key(one),
            { since: same ? since : now(), started: same ? started : elapsed(), work: one.work, moved },
          ];
        }),
      );
      const due = all.filter(
        (one) => now() - since[key(one)]?.since >= LEFT_MS && elapsed() - since[key(one)]?.started >= LEFT_MS,
      );
      keep(since);
      if (due.length) {
        const say = (one, gone) => {
          const { pid, at: began, what, folder, bytes, by } = one,
            line = {
              at: now(),
              gone,
              what,
              folder,
              pid,
              began,
              since: since[key(one)].since,
              bytes,
              programs: one.all.length,
              by,
            };
          appendFileSync(log, `${JSON.stringify(line)}\n`);
        };
        // Only the look right before the end leaves out what's in use or did something: one that's still there after it did not
        // end. The end can't be taken back, so its line comes first, and a look that fails from then on changes nothing.
        let ending = null;
        const again = async () => {
          if (!ending) return (await look()).filter((one) => free(one) && one.work === since[key(one)]?.work);
          return look().catch(() => []);
        };
        const gone = new Set(
          (
            await end(due, again, {
              wait,
              kill: async (all) => {
                if (!ownsLock()) throw new Error("The sweep lock changed, so the processes stay.");
                const them = new Set(all.map(key));
                ending = due.filter((one) => them.has(key(one)));
                for (const one of ending) say(one, true);
                // Whether it did is for the look after it to say.
                try {
                  await kill(all);
                } catch (error) {
                  console.error(String(error));
                }
              },
            })
          ).map(key),
        );
        for (const one of due) {
          if (ending?.includes(one) && !gone.has(key(one))) say(one, false);
          since[key(one)].since = now(); // One that stayed isn't tried again at each look.
          since[key(one)].started = elapsed();
        }
        if (ownsLock()) keep(since);
        all = all.filter((one) => !gone.has(key(one)));
      }
    }
    // When each may end: null for one that's in use, `maybe` for one that may be at work, and nothing when another window is at it
    // and would know.
    const stands = (one) => {
      if (one.near || one.serving) return { ends: null };
      if (!free(one) || since?.[key(one)]?.moved) return { maybe: true };
      return since?.[key(one)] ? { ends: since[key(one)].since + LEFT_MS } : {};
    };
    return {
      left: all.filter((one) => now() - one.at >= OLD_MS).map((one) => ({ ...one, ...stands(one) })),
      ended: endedToday(readLog(log), now()),
    };
  } finally {
    if (mine && ownsLock()) releaseLock(lock, mine);
  }
}

// The marks of who opened a test window, as try.sh notes them in the state folder of that window's own Herdr. That is one of three
// places, and the window's script can have been told another than this one.
export function starterOf(
  core,
  states = [process.env.XDG_STATE_HOME, process.env.LOCALAPPDATA, join(homedir(), ".local/state")],
) {
  const at = states
    .map((state) => state && join(state, "herdr-core", core, "started-by"))
    .find((path) => path && existsSync(path));
  try {
    const text = readFileSync(at, "utf8");
    return Object.fromEntries(
      text.split(/\r?\n/).flatMap((line) => {
        const cut = line.indexOf("=");
        return cut > 0 && [...MARKS, "TRY_DIR"].includes(line.slice(0, cut))
          ? [[line.slice(0, cut), line.slice(cut + 1)]]
          : [];
      }),
    );
  } catch {
    return null;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  let consoles;
  const [what, live, which] = process.argv.slice(2),
    look = async (up = JSON.parse(live), { programs, ...more } = {}) => {
      programs ??= await programsNow();
      if (what === "sweep") consoles = manyConsoles(programs);
      return leftovers(programs, up, {
        own: process.env.HC_SESSION ?? "",
        // It's run from its copy in there: <home>/mods/tc-side.
        appHome: process.env.HERDR_APP_HOME || dirname(dirname(dirname(fileURLToPath(import.meta.url)))),
        starter: starterOf,
        ...more,
      });
    },
    // The sidebar's list of terminals can be a moment old, so Herdr is asked as well, and with no answer nothing ends.
    lookHard = async () => {
      const up = JSON.parse(await run("hc", ["ls", "--json"]))
        .terminals.filter(({ state = "live" }) => state === "live")
        .map(({ address, cwd }) => [address, cwd ?? ""]);
      if (!up.length) throw new Error("no terminal is up");
      const [programs, sockets] = await Promise.all([programsNow(), socketsNow()]),
        running = new Set(programs.map(({ pid }) => pid));
      return (await look([...JSON.parse(live), ...up], { old: 0, programs })).map((one) => ({
        ...one,
        serving: isServing(one.all, sockets, running),
        listens: isListening(one.all, sockets),
      }));
    },
    bare = (all) =>
      all.map(({ pid, at, what, folder, bytes, ends, maybe }) => ({ pid, at, what, folder, bytes, ends, maybe }));
  let said;
  if (what === "end") said = await end(JSON.parse(which), () => look());
  // A test window has the person's own state folder and knows none of their terminals, so it would start every clock over.
  else if (what === "sweep" && TEST.test(process.env.HC_SESSION ?? "")) said = { left: [], ended: [] };
  else if (what === "sweep") {
    const { left, ended } = await sweep(lookHard).catch(async (error) => {
      console.error(String(error));
      // Nobody could say what's connected to a server, so each that isn't done in a moment may be in use.
      const left = (await look()).map((one) => ({ ...one, ...(one.near ? { ends: null } : { maybe: !one.rests }) }));
      return { left, ended: endedToday(readLog()) };
    });
    said = { left: bare(left), ended, consoles };
  } else said = bare(await look());
  process.stdout.write(JSON.stringify(said));
}
