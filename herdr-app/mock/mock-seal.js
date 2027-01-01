// Keeps the made-up window (../mock.mjs) from everything that's real. Each panel of that window has a copy of this, and the first one
// Herdr loads closes it for all of them, before any panel has drawn: they share one JavaScript world, and every file, program and session a
// panel asks Herdr for goes through the one function swapped here. What doesn't go through it, like a window command, comes by mock-herdr.js.
//
// It lets through only what's listed, so what a panel learns to start tomorrow is refused until somebody has looked at it. What reaches
// the screen or the clipboard is try-safe/guard.js's, as in every private window.
//
// The strip at the window's foot also makes any reader wait or fail from here (`modes`), so each page can be seen loading and broken.

import { RULES } from "./mock-rules.js";

const plain = (path) => String(path ?? "").replaceAll("\\", "/");
// A path with its `.` and `..` worked out, or null for one that says no place by itself.
function placeOf(path) {
  const all = plain(path);
  if (!/^(?:\/(?!\/)|[a-z]:\/)/i.test(all)) return null;
  const out = [];
  for (const part of all.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  const at = `${/^[a-z]:/i.test(all) ? "" : "/"}${out.join("/")}`;
  return /^[a-z]:/i.test(at) ? at.toLowerCase() : at;
}
export function isInside(path, made) {
  const at = placeOf(path),
    home = placeOf(made);
  return at !== null && (at === home || at.startsWith(`${home}/`));
}

// Real agents, by the name of their program. Each is a made-up one here (../stand-ins.mjs).
export const AGENT_NAMES =
  "claude claude2 opencode codex gemini copilot cursor-agent amp aider goose droid pi qwen kimi grok".split(" ");
export const AGENTS = new RegExp(`^(?:claude\\d+|${AGENT_NAMES.join("|")})$`);
const nameOf = (program) =>
  plain(program)
    .split("/")
    .at(-1)
    .toLowerCase()
    .replace(/\.(?:exe|cmd|ps1|bat|sh)$/, "");
// Ours, in a terminal of this window. It's told where the window keeps what its sessions are asked, since a core on Windows hands a program
// the person's own home.
export const standIn = ({ node, agent, made } = RULES, ...words) => [node, agent, `--desk=${made}/mock`, ...words];
// A made-up session in place of an agent, and a made-up terminal in place of any other program, since a real one would start with this
// computer's own files and sign-ins.
export function madeUp(argv, rules = RULES) {
  if (!Array.isArray(argv) || !argv.length || (argv[0] === rules.node && argv[1] === rules.agent)) return argv;
  const at = argv.findIndex((word) => AGENTS.test(nameOf(word)));
  // Behind a shell, as `pwsh -File claude2.ps1`, or `env X=1 claude`. Further on it's only a word, like in `git log claude`.
  const starts = at === 0 || (at > 0 && /^(?:pwsh|powershell|cmd|sh|bash|zsh|env|npx|bunx)$/.test(nameOf(argv[0])));
  return starts ? standIn(rules, "new", nameOf(argv[at]), ...argv.slice(at + 1)) : standIn(rules, "shell");
}

// The paths among what a program is given that could lead out: a word that is one, what comes after its `=`, and each in a word that's JSON.
const WHOLE = /^(?:[a-z]:(?=\S)|file:|[\\/~])|(?:^|[\\/])\.\.(?:[\\/]|$)/i;
function pathsIn(word) {
  return [word, word.slice(word.indexOf("=") + 1)].flatMap((said) => {
    if (/^[[{]/.test(said))
      try {
        const found = [];
        JSON.parse(said, (key, value) => {
          found.push(...pathsIn(key), ...(typeof value === "string" ? pathsIn(value) : []));
          return value;
        });
        return found;
      } catch {
        /* Only words. */
      }
    return WHOLE.test(said) ? [said] : [];
  });
}
const leaves = (words, made) => words.flatMap(pathsIn).some((path) => !isInside(path, made));
// What somebody typed is words, whatever it looks like: what git searches for, and a title, a note or a message our scripts are given, which they
// only keep or compare.
const ofGit = (words) => words.filter((_, i) => words[i - 1] !== "-e");
const WORDS = /^--(?:note|title|more|answers|by)=/;
function ofScript(words) {
  const end = /\/bin\/activity$/.test(words[0]) ? words.indexOf("--") : -1,
    last = /\/(?:finish\.mjs arrived|who-asked\.mjs) /.test(`${words.slice(0, 2).join(" ")} `) ? -1 : undefined;
  return words.slice(0, end < 0 ? last : end).filter((word) => !WORDS.test(word));
}
// The same for a PowerShell script, where a path is between quotes, or written as the numbers of its letters (tc-docs/listing.js). It has to
// name one, or it would read the folder it starts in, and nothing else in it may say a place.
const QUOTED = /'((?:[^'‘’‚‛]|['‘’‚‛]{2})*)['‘’‚‛]/g,
  LETTERS = /\[char\[\]\]\(([\d,]+)\)/g;
function scriptLeaves(script, made) {
  const said = [
      ...[...script.matchAll(QUOTED)].map(([, words]) => words.replace(/(['‘’‚‛])./g, "$1")),
      ...[...script.matchAll(LETTERS)].map(([, codes]) => String.fromCharCode(...codes.split(",").map(Number))),
    ].filter((words) => /[\\/:~$]/.test(words)),
    rest = script.replace(QUOTED, "");
  return (
    !said.length ||
    !said.every((path) => isInside(path, made)) ||
    /[\\/~]|\$\{|\$(?:env|home|pwd|profile)\b|Environment|Location/i.test(rest)
  );
}

// Ours that would go out to the internet, open a window of their own, or send our scripts to another computer. Those that read this
// computer's own programs are made-up ones in the window (../mock.mjs, MADE_UP).
export const REFUSED = new Set(["kitchen-sink.mjs", "link-title.mjs", "on-pc.mjs", "carry.mjs"]);
const GIT_OUT = new Set(["push", "pull", "fetch", "clone", "ls-remote", "remote-https", "credential"]);
const READS = /Get-ChildItem/,
  ACTS =
    /\b(?:Start|Stop|Invoke|Remove|Set|New|Copy|Move|Add|Out|Send|Clear)-\w+|DllImport|::(?:Start|Kill|Delete|Write)/i;
const OUTWARD =
  /(?:^|[\s;&|(`])(?:open|osascript|ioreg|pbcopy|pbpaste|xclip|curl|wget|ssh|scp|gh|kill|pkill|hc)(?:[\s;]|$)/;
const refused = (why) => ({ refused: why });

// What becomes of a program a panel would start: null to let it run as it is, `args` to run it with others, or `refused` and why.
export function programRule(program, args = [], { cwd, on } = {}, rules = RULES) {
  const { made } = rules,
    name = nameOf(program),
    words = args.map(String),
    first = words.find((word) => !word.startsWith("-"));
  if (on) return refused("there is no other computer here");
  if (cwd !== undefined && cwd !== null && !isInside(cwd, made)) return refused(`${cwd} isn't made up`);
  if (name === "node") {
    const at = words.findIndex((word) => !word.startsWith("-"));
    if (at !== 0 || !isInside(first, made)) return refused("only our own scripts run here");
    if (leaves(ofScript(words), made)) return refused("it would read outside the made-up home");
    return REFUSED.has(nameWithEnd(first)) ? refused(`${nameWithEnd(first)} would leave this window`) : null;
  }
  if (name === "git") {
    if (
      leaves(ofGit(words), made) ||
      words.includes("--no-index") ||
      words.some((word, i) => word === "-C" && !isInside(words[i + 1], made))
    )
      return refused("only the made-up repos are read here");
    return words.some((word) => GIT_OUT.has(word)) ? refused("nothing goes to or comes from GitHub here") : null;
  }
  if (name === "hc") return sessionRule(words, rules);
  if (name === "herdr-app") return first === "status" ? null : refused("only this window's own status is asked");
  if (name === "sh" || name === "bash")
    return words[0] === "-c" && !OUTWARD.test(` ${words[1]}`) && !leaves(words.slice(2), made)
      ? null
      : refused("that command isn't one of ours");
  if (name === "powershell" || name === "pwsh") {
    const script = words.at(-1) ?? "";
    return words.slice(0, -1).join(" ") === "-NoProfile -Command" &&
      READS.test(script) &&
      !ACTS.test(script) &&
      !scriptLeaves(script, made)
      ? null
      : refused("that command isn't one of ours");
  }
  if (name === "cmd") {
    const asked = words.slice(3).filter((word) => !/^\/[a-z-]+$/i.test(word)),
      isDir = words.slice(0, 3).join(" ") === "/d /c dir" && !/[&|<>^%"]/.test(asked.join(""));
    return isDir && asked.length && asked.every((path) => isInside(path, made))
      ? null
      : refused("that command isn't one of ours");
  }
  if (name === "robocopy")
    return isInside(words[0], made) && words[1] === "C:\\not-a-folder" && words.some((word) => /^\/l$/i.test(word))
      ? null
      : refused("it would copy files, or list real ones");
  if (name === "readlink")
    return words.every((word) => word.startsWith("-") || isInside(word, made))
      ? null
      : refused("it isn't in the made-up home");
  if (name === "reg") return /^query$/i.test(words[0]) ? null : refused("it would change this computer");
  if (name === "defaults") return words[0] === "read" ? null : refused("it would change this computer");
  return refused(`${name} doesn't run here`);
}
const nameWithEnd = (path) => plain(path).split("/").at(-1);
// The same for `hc`, which is always this window's own one.
export function sessionRule(args, rules = RULES) {
  const [what, ...rest] = args.map(String);
  if (/^(?:machine|server|update|connect|exec|put|file)$/.test(what))
    return what === "machine" && rest[0] === "ls" ? null : refused(`hc ${what} doesn't run here`);
  if (rest.some((word) => word === "--on" || word.startsWith("--on=")))
    return refused("there is no other computer here");
  const at = args.indexOf("--");
  if (what !== "run") return null;
  if (at < 0) return refused("a session here is started with its own command");
  if (
    args
      .slice(1, at)
      .some(
        (word, i, all) =>
          (word === "--cwd" && !isInside(all[i + 1], rules.made)) ||
          (word.startsWith("--cwd=") && !isInside(word.slice(6), rules.made)),
      )
  )
    return refused("a session here works in the made-up home");
  const argv = args.slice(at + 1),
    now = madeUp(argv, rules);
  return now === argv ? null : { args: [...args.slice(0, at + 1), ...now] };
}

// Window commands that would reach the real clipboard, and the app's own that stay in this window. Any other of the app's is an update, a word to
// Herdr's maker, or a second copy of the app that nothing here ends.
const COPIES = /^terminal\.(?:copy|paste)/;
const STAYS = /^app\.(?:palette|settings|help|welcome|whats_new|theme|zoom_\w+|quit|hide|hide_others|show_all)$/;
// The other layouts are as Herdr ships them, with nothing in them that says it's made up or that closes the window.
const LAYOUTS = /^layout\.(?:switch|clone|reset)$/,
  OPENS = /^(?:tab\.new|space\.new|terminal\.open)$/;
// What becomes of a window command: null for one that isn't run, or what it's run with.
export function commandRule(name, asked, rules = RULES) {
  // A new space that names no folder can start in the computer's own home.
  const args = name === "space.new" && !asked?.folder ? { ...asked, folder: `${rules.made}/Developer` } : asked;
  if (COPIES.test(name) || LAYOUTS.test(name) || (name.startsWith("app.") && !STAYS.test(name))) return null;
  if (args?.machine) return null;
  if (OPENS.test(name) && [args?.folder, args?.cwd].some((folder) => folder && !isInside(folder, rules.made)))
    return null;
  // A terminal with nothing named to run has the core's own shell, which is a made-up one (../mock.mjs) unless the core wouldn't take it.
  if (!rules.isShellOurs && name === "pane.split" && !args?.mod) return null;
  if (!rules.isShellOurs && OPENS.test(name) && !args?.argv && !args?.mod)
    return [name, { ...args, argv: standIn(rules, "shell") }];
  const argv = args?.argv && madeUp(args.argv, rules);
  return [name, argv && argv !== args.argv ? { ...args, argv } : args];
}

// What a panel reads, by the names win.mjs's `hold` has too, and the ones the strip lists. In words for a path or a command.
export const READERS = {
  docs: /\/docs(?:\/|$)|\/\.claude\/plans(?:\/|$)/i,
  git: /(?:^|[\s/])git(?:\.exe)?(?:\s|$)|commits\.mjs/,
  reviews: /reviews\.mjs/,
  pushes: /(?:badge|failure)\.mjs/,
  cloud: /cloud\.mjs/,
  log: /\/state\/(?:activity|today)\b|\/bin\/activity\b/,
  spent: /token-spend|\/state\/analytics\b/,
  machine: /herdr-machine\.json|(?:machine|vitals|parts|leftovers)\.mjs/,
  sessions: /^hc (?:get|read|ls|label)\b/,
};
export function readerOf(name, args) {
  const words =
    name === "hc" ? `hc ${args[0]?.join(" ")}` : plain([args[0], ...(Array.isArray(args[1]) ? args[1] : [])].join(" "));
  return Object.keys(READERS).find((one) => READERS[one].test(words)) ?? null;
}

const LOOK_MS = 250;
const READS_FILES = new Set(["readTextFile", "watchFolder", "readFile", "readdir", "exists"]);
const ENDED = (why) => ({ code: 1, stdout: "", stderr: why });

// Closes it once for a world, and gives what the strip and the shims work with.
export function seal(world = globalThis, rules = RULES) {
  // The rules are written once more when the window is open, and the panels that load again by that bring them (../mock.mjs).
  if (world.__mock) return Object.assign(world.__mock, { rules });
  const real = world.__host_async_call;
  if (typeof real !== "function")
    throw new Error("mock: Herdr no longer has __host_async_call, so this window can't be sealed");
  const mock = {
    rules,
    modes: {}, // By reader: "slow" until it's let go, or "fails".
    turn: 0, // Goes up as the panels are to forget what they know: another day, or a reader that changed.
    turned: [], // The last things it refused, newest first, for whoever looks into it.
    wait: null, // Only a view can wait in Herdr, so the one that's there all along hands this over (../try-safe/main.js).
    flash: null, // The strip's, which says that something was held back.
  };
  const refuse = (what, why) => {
    mock.turned.unshift(`${what}: ${why}`);
    mock.turned.length = Math.min(mock.turned.length, 50);
    return why;
  };
  mock.refuse = refuse;
  // Waits for as long as its reader is slow, and says whether it fails.
  mock.held = async (name, args) => {
    const reader = readerOf(name, args);
    while (reader && mock.modes[reader] === "slow" && mock.wait) await mock.wait(LOOK_MS);
    return mock.modes[reader] === "fails";
  };
  const FAILED = "Made up: this one is set to fail";
  async function exec(from, program, args = [], options = {}) {
    const rule = programRule(program, args, options ?? {}, rules);
    if (rule?.refused) return ENDED(refuse([program, ...args].join(" ").slice(0, 200), rule.refused));
    if (await mock.held("exec", [program, args])) return ENDED(FAILED);
    return real(from, "exec", program, rule?.args ?? args, options);
  }
  async function sessions(from, args) {
    const rule = sessionRule(args, rules);
    if (rule?.refused) return ENDED(refuse(`hc ${args.join(" ")}`.slice(0, 200), rule.refused));
    if (await mock.held("hc", [args])) return ENDED(FAILED);
    return real(from, "hc", rule?.args ?? args);
  }
  async function file(from, name, path, ...rest) {
    const on = rest.find((one) => one?.on);
    if (on || !isInside(path, rules.made)) throw new Error(refuse(`${name} ${path}`, "it isn't in the made-up home"));
    if (READS_FILES.has(name) && (await mock.held(name, [path]))) throw new Error(FAILED);
    return real(from, name, path, ...rest);
  }
  const calls = {
    exec,
    hc: sessions,
    readTextFile: (from, ...args) => file(from, "readTextFile", ...args),
    writeTextFile: (from, ...args) => file(from, "writeTextFile", ...args),
    // It comes back at once with a `cancel` of its own, so it isn't made to wait.
    watchFolder: (from, path) => {
      if (!isInside(path, rules.made)) throw new Error(refuse(`watchFolder ${path}`, "it isn't in the made-up home"));
      return real(from, "watchFolder", path);
    },
    nextCommand: (from) => real(from, "nextCommand"),
    // The ones we start are always here, whatever this computer has.
    knownAgents: async (from) =>
      (await real(from, "knownAgents")).map((one) =>
        AGENTS.test(one.key) ? { ...one, installed: true, run: [one.key] } : { ...one, installed: false, run: [] },
      ),
    // As if the window that asks was closed with nothing picked, since it shows this computer's own folders.
    pickFolder: async () => (refuse("pickFolder", "it shows real folders"), null),
    pickFiles: async () => (refuse("pickFiles", "it shows real files"), null),
  };
  world.__host_async_call = (from, name, ...args) => {
    if (from !== "herdr") return real(from, name, ...args);
    const call = calls[name];
    if (call) return call(from, ...args);
    return Promise.reject(new Error(refuse(name, "it doesn't run in the made-up window")));
  };
  world.fetch = () => Promise.reject(new Error(refuse("fetch", "nothing here goes out")));
  return (world.__mock = mock);
}
