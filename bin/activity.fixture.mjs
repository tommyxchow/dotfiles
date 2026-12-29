import { after, mock } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs, { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import { main } from "./activity.mjs";
import { answersIn, entriesIn } from "../herdr-app/shared/activity.js";
import { nodeAs } from "../herdr-app/test/node-as.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

const SCRIPT = fileURLToPath(new URL("activity.mjs", import.meta.url));
// The log leaves out all of /tmp, which is where Linux makes temp folders. Another one there, as on a Mac, so the
// checkouts made here count as work.
if (process.platform === "linux") process.env.TMPDIR = "/var/tmp";
const temp = () => tempFolder("activity-");
const at = (day, hour, minute = 0) => new Date(2026, 11, day, hour, minute).getTime();
const line = (fields) =>
  JSON.stringify({ id: "a", at: new Date(at(19, 15)).toISOString(), kind: "shipped", title: "A title", ...fields });
const only = (...lines) => entriesIn([lines.join("\n")]);

// Every command runs on this clock, which starts at noon on 12/19, since a test that ran over midnight would find its first
// entries on the day before.
const realNow = Date.now.bind(Date);
const time = { ahead: at(19, 12) - realNow() };
mock.method(Date, "now", () => realNow() + time.ahead);
after(() => mock.restoreAll());
// The same clock for a program of its own.
const clocked = () => ({
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=data:text/javascript,const%20now=Date.now;Date.now=()=>now()+(${time.ahead})`,
});

// Each command has a home folder of its own, and is outside Herdr unless told otherwise.
const setting = (home, env) => ({ ...process.env, HOME: home, USERPROFILE: home, HC_TERMINAL_ID: "", ...env });
const logIn = (home) => join(home, ".local/state/activity");
function program(args, { home = temp(), input = "", env = {}, cwd } = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    input,
    cwd,
    env: { ...setting(home, env), ...clocked() },
  });
  return { ...r, home, log: logIn(home) };
}
// The same command without a program of its own, which takes a tenth of a second to start, and this file runs hundreds.
function cli(args, { home = temp(), input = "", env = {}, cwd } = {}) {
  const said = { stdout: "", stderr: "" },
    was = { env: { ...process.env }, cwd: process.cwd() },
    become = (env) => {
      for (const name of Object.keys(process.env)) if (!(name in env)) delete process.env[name];
      Object.assign(process.env, env);
    },
    { readFileSync: read } = fs;
  const stands = [
    mock.method(console, "log", (...words) => (said.stdout += `${format(...words)}\n`)),
    mock.method(console, "error", (...words) => (said.stderr += `${format(...words)}\n`)),
    mock.method(fs, "readFileSync", (file, ...how) => (file === 0 ? input : read(file, ...how))),
  ];
  time.ahead += 1; // Two commands are never in one millisecond, as two programs aren't.
  try {
    become(setting(home, env));
    if (cwd) process.chdir(cwd);
    return { status: main(args), ...said, home, log: logIn(home) };
  } finally {
    process.chdir(was.cwd);
    become(was.env);
    for (const stand of stands) stand.mock.restore();
  }
}

// Stands in for Herdr's hc, which on Windows has to be a real program: Node by that name, asked to run a
// file called "get" or "ls" in the folder it's run from.
function inHerdr(terminal, others = []) {
  const home = temp(),
    bin = join(home, "bin"),
    answer = JSON.stringify(terminal);
  mkdirSync(bin);
  nodeAs(join(bin, "hc"));
  const list = others.length ? { terminals: [terminal, ...others] } : terminal;
  writeFileSync(join(home, "ls"), `console.log(JSON.stringify(${JSON.stringify(list)}))`);
  writeFileSync(
    join(home, "get"),
    `console.log(JSON.stringify(process.argv[2] === "t1" ? ${answer} : ${JSON.stringify(others)}.find(t => t.address === process.argv[2]) ?? null))`,
  );
  return { home, env: { HC_TERMINAL_ID: "t1", PATH: `${bin}${delimiter}${process.env.PATH}` } };
}

// ---- what programs write

const iso = (hour, minute = 0) => new Date(at(19, hour, minute)).toISOString();
const closed = (id, hour, minute, more) =>
  line({
    id,
    at: iso(hour, minute),
    kind: undefined,
    closed: true,
    session: "s1",
    repo: "app",
    title: `Work ${id}`,
    ...more,
  });
const push = (sha, result, hour, minute, more) =>
  line({
    id: `push-${sha}`,
    at: iso(hour, minute),
    kind: undefined,
    push: result,
    since: iso(hour, minute - 5),
    session: "s1",
    branch: "main",
    repo: "app",
    title: `feat: ${sha}`,
    ...more,
  });
// Each entry by the message it has, which for what shipped is its last step.
const told = (...lines) => only(...lines).map((entry) => `${entry.kind}: ${entry.last ?? entry.title}`);
// A session's checkout. The log leaves out one in a temp folder, which this is and which the test's own can be too, so the command
// is given another temp folder, its home.
const REPO = join(temp(), "app");
mkdirSync(REPO);
for (const args of [
  ["init", "-q"],
  ["-c", "user.email=me@example.test", "-c", "user.name=x", "commit", "-q", "--allow-empty", "-m", "feat: start"],
]) {
  assert.equal(spawnSync("git", args, { cwd: REPO }).status, 0);
}
const tempIn = (folder) => ({ TMPDIR: folder, TEMP: folder, TMP: folder });
const DONE = "The nav no longer flickers. It waits for the session now.\n\nChecks: ran.";
// The end of a turn, as Claude Code tells its hook.
const ended = (home, message, more = {}, env = {}) =>
  cli(["close"], {
    home,
    env: { ...tempIn(home), ...env },
    input: JSON.stringify({
      hook_event_name: "Stop",
      session_id: "s1",
      cwd: REPO,
      last_assistant_message: message,
      ...more,
    }),
  });
const written = (log) =>
  existsSync(log)
    ? readdirSync(log)
        .filter((name) => name.endsWith(".jsonl"))
        .flatMap((name) =>
          readFileSync(join(log, name), "utf8")
            .split("\n")
            .filter(Boolean)
            .map((text) => JSON.parse(text)),
        )
    : [];

// A repo of one commit that origin has. The command's own temp folder is somewhere else, so this one
// doesn't count as a trial. It's made once, and each test gets a copy.
let whole;
function project() {
  const home = temp(),
    folder = join(temp(), "app"),
    env = { OPENCODE_SESSION_ID: "", CLAUDE_CODE_SESSION_ID: "s1", TMPDIR: home, TEMP: home, TMP: home };
  if (whole) cpSync(whole.folder, folder, { recursive: true });
  else mkdirSync(folder);
  const git = (...args) => {
    const r = spawnSync("git", args, { cwd: folder, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };
  const as = ["-c", "user.name=t", "-c", "user.email=t@t.test"];
  const commit = (title) => {
    writeFileSync(join(folder, title.replace(/\W+/g, "-")), title);
    git("add", ".");
    git(...as, "commit", "-q", "-m", title);
    return git("rev-parse", "HEAD");
  };
  // As GitHub does it, and the session's next look at main has it.
  const squash = (name) => {
    git("checkout", "-q", "main");
    git(...as, "merge", "-q", "--squash", name);
    git(...as, "commit", "-q", "-m", `${name} squashed`);
    push();
  };
  const push = () => git("update-ref", "refs/remotes/origin/main", "HEAD");
  if (!whole) {
    git("init", "-q", "-b", "main");
    const first = commit("feat(nav): wait");
    push();
    whole = { folder: join(temp(), "whole"), first };
    cpSync(folder, whole.folder, { recursive: true });
  }
  const { first } = whole;
  return {
    home,
    folder,
    env,
    git,
    commit,
    push,
    squash,
    first,
    merge: (name, number, when = Date.now()) =>
      cli(
        ["merged", `https://github.com/me/app/pull/${number}`, "--branch", name, "--title", name, "--at", String(when)],
        { home, env, cwd: folder },
      ),
    links: () =>
      cli(["--json"], { home })
        .stdout.split("\n")
        .filter(Boolean)
        .map((text) => JSON.parse(text))
        .map((entry) => [entry.last ?? entry.title, ...entry.links])
        .sort(),
    pushed: (...args) => cli(["pushed", ...args], { home, env, cwd: folder }),
    close: (message, cwd = folder) => ended(home, message, { cwd }, env),
    said: () => written(join(home, ".local/state/activity")),
    list: () =>
      cli(["--json"], { home })
        .stdout.split("\n")
        .filter(Boolean)
        .map((text) => JSON.parse(text))
        .map((entry) => `${entry.kind}: ${entry.last ?? entry.title}`),
  };
}

const PULL = "https://github.com/me/app/pull/";
// ---- answers typed in chat

const questionAt = (path, id, to = "t7", more = {}) => ({
  key: path,
  path,
  title: "Picks",
  needs: true,
  whole: true,
  to: { address: to, name: "nav" },
  questions: [
    {
      key: `k${id}`,
      id,
      title: `Question ${id}?`,
      options: [
        { letter: "a", label: "One" },
        { letter: "b", label: "Two" },
      ],
      ...more,
    },
  ],
});
// A home with these questions open, and an `hc` that says who runs the command.
function asked(docs, { board, me = { address: "t7", name: "nav" }, others } = {}) {
  const { home, env } = inHerdr(me, others);
  mkdirSync(join(home, ".config/herdr-app"), { recursive: true });
  writeFileSync(join(home, ".config/herdr-app/shared.json"), JSON.stringify({ "tc.docs.questions": docs }));
  if (board) {
    mkdirSync(join(home, ".local/state/hq"), { recursive: true });
    writeFileSync(join(home, ".local/state/hq/board.md"), board);
  }
  return { home, cwd: home, env: { ...env, HERDR_APP_HOME: "", HC_SESSION: "" } };
}
const answersOf = ({ home }) => {
  const dir = join(home, ".local/state/activity");
  return existsSync(dir)
    ? answersIn(
        readdirSync(dir)
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => readFileSync(join(dir, name), "utf8")),
      )
    : [];
};
const type = (where, prompt, more) => {
  const r = cli(["said"], {
    ...where,
    input: JSON.stringify({ hook_event_name: "UserPromptSubmit", prompt, ...more }),
  });
  assert.deepEqual([r.status, r.stdout, r.stderr], [0, "", ""]);
};
const brief = (all) => all.map((one) => [one.id, one.pick, one.note, one.back, one.to, one.typed]);

const commit = (sha, title, more = "") => ({ sha, title, more });

export {
  SCRIPT,
  temp,
  at,
  line,
  only,
  realNow,
  time,
  logIn,
  program,
  cli,
  inHerdr,
  iso,
  closed,
  push,
  told,
  DONE,
  ended,
  written,
  project,
  asked,
  type,
  commit,
  clocked,
  setting,
  PULL,
  questionAt,
  answersOf,
  brief,
  tempIn,
};
