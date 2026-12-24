// Programs a session left running when it ended, for the card at the sidebar's foot (leftover-rows.js), which runs it with Node as
// the card opens:
//
//   node leftovers.mjs list <live>         [{ pid, at, what, folder, bytes }]
//   node leftovers.mjs end <live> <which>  ends those of `which` ([{ pid, at }]) that it would still list, and says which are gone
//
// `live` is the terminals that are up, as [[address, folder]]. What's listed gets ended on a press, so it lists only what it can
// prove, and leaves out whatever it can't tell. Never by a name alone. A program carries its session's marks in its own
// environment: the Claude that started it, that session, and its terminal. It's a leftover when
//
// - it's one of the KINDS an agent leaves behind, or a test window of try.sh, and has run for OLD_MS;
// - all the marks it has are of something that's over, a number that another program has by now included;
// - nothing that still runs started it, and everything it started is just as provably left over;
// - no terminal that's up works in its folder, for one that may be a server that terminal uses.

import { execFile } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const OLD_MS = 10 * 60_000;
const KINDS = /^(node|bun|deno|pythonw?[\d.]*|py|jq|bash|sh|zsh)$/i,
  SERVERS = /^(node|bun|deno|pythonw?[\d.]*|py)$/i,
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

// ---- what runs, as { pid, from, at, bytes, name, folder, command, marks }, where `marks` is null when it can't be read

export const readWindows = (text) =>
  text.split(/\r?\n/).flatMap((line) => {
    const [pid, from, at, bytes, name, folder, command, ...marks] = line.split("\t");
    return command === undefined
      ? []
      : [
          {
            pid: Number(pid),
            from: Number(from),
            at: Number(at),
            bytes: Number(bytes),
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

// macOS adds the environment to the end of the command line, for the person's own programs. What it holds back, and what it adds
// nothing for, can't be told. `commands` is the same list without it, so an argument is never taken for a mark.
// Its times are in UTC, as `run` asks, since a local one comes twice on the night the clocks go back.
const began = (text) => Date.parse(`${text.trim()} UTC`);
const LINE = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]+\s+\d{4})\s+(\S+)\s+(.*)$/;
export function readMac(commands, whole) {
  const all = (text) =>
    text
      .split("\n")
      .map((line) => LINE.exec(line)?.slice(1))
      .filter(Boolean);
  const more = new Map(all(whole).map(([pid, , , at, , command]) => [`${pid} ${at}`, command]));
  return all(commands).map(([pid, from, kb, at, name, command]) => {
    const both = more.get(`${pid} ${at}`) ?? "",
      own = both.startsWith(`${command} `) ? both.slice(command.length) : "";
    return {
      pid: Number(pid),
      from: Number(from),
      at: began(at),
      bytes: Number(kb) * 1024,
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

export async function programsNow() {
  if (process.platform === "win32") {
    const script = join(dirname(fileURLToPath(import.meta.url)), "leftovers.ps1");
    return readWindows(
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script]),
    );
  }
  if (process.platform !== "darwin") return [];
  const fields = "pid=,ppid=,rss=,lstart=,ucomm=,command=",
    [commands, whole] = await Promise.all([
      run("ps", ["-A", "-ww", "-o", fields]),
      run("ps", ["-A", "-E", "-ww", "-o", fields]),
    ]),
    all = readMac(commands, whole),
    marked = all.filter(({ marks }) => marks?.CLAUDECODE || marks?.OPENCODE);
  if (!marked.length) return all;
  // It says 1 where one of them ended meanwhile, and still says the rest.
  const folders = readFolders(
    await run("lsof", ["-a", "-d", "cwd", "-Fn", "-p", marked.map(({ pid }) => pid).join(",")], { some: true }),
  );
  return all.map((one) => ({ ...one, folder: folders.get(one.pid) ?? "" }));
}

// Claude Code keeps a file for each session that's up, with its number. One that can't be read, as while it's written, has no
// `sessionId`, and with no folder to read there's no telling at all.
export const claudeFolder = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
export function claudesNow(folder = join(claudeFolder(), "sessions")) {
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

export function leftovers(
  programs,
  live,
  {
    now = Date.now(),
    claudes = [],
    appHome = "",
    own = "",
    home = homedir(),
    config = claudeFolder(),
    isTest = (folder) => existsSync(join(folder, "try-safe")),
    real = realPath,
  } = {},
) {
  // With no terminal up there's no telling a list that's empty from one that couldn't be had, and a test window knows nothing of
  // the person's own terminals.
  if (!live.length || !claudes || TEST.test(own)) return [];
  const by = new Map(programs.map((one) => [one.pid, one])),
    addresses = new Set(live.map(([address]) => address)),
    // A number is used again once its program has ended, so one that's newer than what it's said to have started isn't it.
    alive = (pid, since) => Boolean(by.get(pid) && by.get(pid).at <= since),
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
      Boolean(CLAUDE_CONFIG_DIR && plain(CLAUDE_CONFIG_DIR) !== plain(config)) ||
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
    if (seen.has(one.pid)) return [];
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
      (KINDS.test(one.name) || HELPERS.test(one.name) || headless(one)));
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

  const found = [];
  for (const one of programs) {
    if (!(now - one.at >= OLD_MS) || !over(one)) continue;
    if (WINDOW.test(one.name)) {
      const { HERDR_APP_HOME: folder, HC_SESSION: core } = one.marks;
      if (!folder || plain(folder) === ours || !isTest(folder) || !TEST.test(core)) continue;
      // Its own Herdr and the terminals in that run apart from it, and carry its name.
      const mine = ({ marks }) => marks?.HC_SESSION === core,
        all = [...new Set([one, ...programs.filter(mine)].flatMap((from) => tree(from)))],
        // An editor or a browser that was first opened from one of its terminals is the person's.
        kind = (each) => [INSIDE, KINDS, HELPERS].some((names) => names.test(each.name)) || headless(each);
      if (
        all.every((each) => CONSOLE.test(each.name) || naps(each) || (mine(each) && kind(each) && !claimed(each, core)))
      )
        found.push({ one, all, what: "Test window", folder: dirname(folder) });
      continue;
    }
    if (!KINDS.test(one.name) || alive(one.from, one.at)) continue;
    const all = tree(one),
      servers = all.filter(({ name }) => SERVERS.test(name));
    if (!all.every((each) => goes(each))) continue;
    if (servers.some(({ folder }) => inUse(folder))) continue;
    found.push({ one, all, what: named(servers[0] ?? one), folder: (servers[0] ?? one).folder });
  }
  return found
    .map(({ one, all, what, folder }) => ({
      pid: one.pid,
      at: one.at,
      what,
      folder: basename(folder.replace(/\\/g, "/")),
      bytes: all.reduce((sum, { bytes }) => sum + bytes, 0),
      all: all.map(({ pid, at }) => ({ pid, at })),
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

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const [what, live, which] = process.argv.slice(2),
    look = async () =>
      leftovers(await programsNow(), JSON.parse(live), {
        claudes: claudesNow(),
        own: process.env.HC_SESSION ?? "",
        // It's run from its copy in there: <home>/mods/tc-side.
        appHome: process.env.HERDR_APP_HOME || dirname(dirname(dirname(fileURLToPath(import.meta.url)))),
      }),
    said = what === "end" ? await end(JSON.parse(which), look) : (await look()).map(({ all: _all, ...one }) => one);
  process.stdout.write(JSON.stringify(said));
}
