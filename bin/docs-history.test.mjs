// Tests for docs-history, each in a throwaway home folder. Run: node --test bin/docs-history.test.mjs
import { test } from "node:test";
import { photo, shades } from "./docs-pictures.fixture.mjs";
import { dailyFinished } from "./when-away.fixture.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { UPDATES, linesIn, recordIn } from "../herdr-app/shared/doc-updates.js";
import { PATIENCE } from "../herdr-app/test/patience.mjs";

const script = fileURLToPath(new URL("./docs-history.mjs", import.meta.url));
// No sample hooks in the repos made here: they were a fifth of the files written, and Windows scans each one.
process.env.GIT_TEMPLATE_DIR = "";

function home(t, files = { "nav/plan.md": "one\n" }) {
  const dir = tempFolder("docs-history-");
  t?.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const h = {
    dir,
    history: path.join(dir, ".local", "state", "docs-history"),
    env: { ...process.env, HOME: dir, USERPROFILE: dir, XDG_STATE_HOME: path.join(dir, ".local", "state") },
    doc: (file) => path.join(dir, "docs", file),
    write(file, text) {
      const full = path.join(dir, "docs", file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
    },
    run: (command, { input = "", env = {}, cwd, args = [] } = {}) =>
      spawnSync(process.execPath, [script, command, ...args], {
        input,
        encoding: "utf8",
        cwd,
        env: { ...h.env, ...env },
      }),
    git: (...args) => execFileSync("git", ["-C", path.join(dir, "docs"), ...args], { encoding: "utf8", env: h.env }),
    log: (...args) =>
      h
        .git("log", "--format=%s", ...args)
        .trim()
        .split("\n"),
    // A transcript of one turn that ran these tools, under this session name. A third item in a
    // tool is what its result carries besides the id, like an error.
    transcript(name, tools, after = []) {
      const file = path.join(dir, `${name}.jsonl`);
      const lines = [
        { type: "user", message: { content: "an older turn" } },
        {
          type: "assistant",
          message: { content: [{ type: "tool_use", name: "Write", input: { file_path: h.doc("older/plan.md") } }] },
        },
        { type: "user", message: { content: "go" } },
        ...tools.flatMap(([tool, input, result], i) => [
          { type: "assistant", message: { content: [{ type: "tool_use", id: `toolu_${i}`, name: tool, input }] } },
          {
            type: "user",
            message: { content: [{ type: "tool_result", tool_use_id: `toolu_${i}`, content: "done", ...result }] },
          },
        ]),
        ...after,
        { type: "agent-name", agentName: name },
      ];
      fs.writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
      return file;
    },
    turn(name, tools = [], options = {}) {
      const input = JSON.stringify({
        session_id: `id-${name}`,
        cwd: "/work/app",
        transcript_path: h.transcript(name, tools),
      });
      const result = h.run("hook", { input, ...options });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
    },
  };
  for (const [file, text] of Object.entries(files)) h.write(file, text);
  return h;
}

// The home folder that `make` sets up, which it does once for all tests, and each gets a copy. Most of them begin the same way,
// and doing that again starts Git some fifteen times.
const ready = new Map();
function copied(t, make) {
  if (!ready.has(make)) ready.set(make, make());
  const h = home(t, {});
  fs.cpSync(ready.get(make).dir, h.dir, { recursive: true });
  // The one file in there that names where it is, in Git's own spelling, which isn't always the one the home folder was given by.
  fs.rmSync(h.doc(".git")); // Git hides it on Windows, which lets nobody write over it.
  fs.writeFileSync(h.doc(".git"), `gitdir: ${fs.realpathSync.native(h.history).replaceAll("\\", "/")}\n`);
  return h;
}
const started = (t, files) => (files ? setUp(t, files) : copied(t, setUp));
function setUp(t, files) {
  const h = home(t, files);
  const result = h.run("init");
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^ {2}SET {3}~\/docs keeps older versions/);
  return h;
}

const old = (file) => {
  const then = new Date(Date.now() - 10 * 60_000);
  fs.utimesSync(file, then, then);
};

test("init saves the folder as it is, changes no doc, and runs again without a new save", (t) => {
  const h = started(t, {
    "nav/plan.md": "one\r\ntwo\r\n",
    "nav/shot.png": Buffer.from([137, 80, 0, 13, 10]),
    "loose.md": "x",
  });
  assert.equal(fs.readFileSync(path.join(h.dir, "docs/nav/plan.md"), "utf8"), "one\r\ntwo\r\n");
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "one\r\ntwo\r\n");
  assert.deepEqual(h.git("ls-files").trim().split("\n"), ["loose.md", "nav/plan.md", "nav/shot.png"]);
  const again = h.run("init");
  assert.equal(again.status, 0);
  assert.match(again.stdout, /^ {2}OK /);
  assert.deepEqual(h.log(), ["The docs as they were when this history began"]);
});

test("init makes a missing ~/docs, and the first doc in it is saved", (t) => {
  const h = started(t, {});
  h.write("nav/plan.md", "one\n");
  h.turn("nav", [["Write", { file_path: h.doc("nav/plan.md") }]]);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "one\n");
});

test("a doc that your own Git ignores everywhere is saved all the same", (t) => {
  const h = home(t);
  h.env.XDG_CONFIG_HOME = path.join(h.dir, ".config");
  fs.mkdirSync(path.join(h.dir, ".config", "git"), { recursive: true });
  fs.writeFileSync(path.join(h.dir, ".config", "git", "ignore"), "*.png\ndrafts/\n");
  assert.equal(h.run("init").status, 0);
  h.write("nav/shot.png", "a picture");
  h.write("drafts/plan.md", "one\n");
  h.turn("nav", [
    ["Write", { file_path: h.doc("nav/shot.png") }],
    ["Write", { file_path: h.doc("drafts/plan.md") }],
  ]);
  assert.deepEqual(h.git("ls-tree", "-r", "--name-only", "HEAD").trim().split("\n"), [
    "drafts/plan.md",
    "nav/plan.md",
    "nav/shot.png",
  ]);
});

test("a turn that changed a doc saves it under the session's name, and the older version is still there", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.turn("nav-flicker", [["Edit", { file_path: h.doc("nav/plan.md") }]]);
  assert.equal(h.log("--", "nav/plan.md")[0], "nav/plan.md changed by nav-flicker");
  assert.match(
    h.git("log", "-1", "--format=%b"),
    /^changed nav\/plan\.md\n\nSession: id-nav-flicker \(Claude Code, in \/work\/app\)/,
  );
  assert.equal(h.git("show", "HEAD~1:nav/plan.md"), "one\n");
});

test("a doc this turn didn't write isn't put under its session's name", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.write("older/plan.md", "from the turn before\n");
  h.write("ui/plan.md", "x");
  h.turn("ui-work", [
    ["Read", { file_path: h.doc("nav/plan.md") }],
    ["Bash", { command: `cat ${h.doc("nav/plan.md")}` }],
    ["Edit", { file_path: path.join(h.dir, "repo", "docs", "nav", "plan.md") }],
    ["Write", { file_path: h.doc("ui/plan.md") }],
  ]);
  assert.deepEqual(h.log().slice(0, 2), [
    "nav/plan.md and 1 more changed, saved when ui-work finished a turn",
    "ui/plan.md added by ui-work",
  ]);
});

test("a doc whose edit failed isn't put under its session's name", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "another session's\n");
  h.write("ui/plan.md", "x");
  h.turn("ui-work", [
    ["Edit", { file_path: h.doc("nav/plan.md") }, { is_error: true, content: "String to replace not found" }],
    ["Edit", { file_path: h.doc("ui/plan.md") }, { is_error: true, content: "File has not been read yet" }],
    ["Write", { file_path: h.doc("ui/plan.md") }],
  ]);
  assert.deepEqual(h.log().slice(0, 2), [
    "nav/plan.md changed, saved when ui-work finished a turn",
    "ui/plan.md added by ui-work",
  ]);
});

test("a turn that was interrupted or compacted keeps its name on what it wrote", (t) => {
  const h = started(t);
  const ends = [
    { type: "user", message: { content: [{ type: "text", text: "[Request interrupted by user]" }] } },
    { type: "user", isCompactSummary: true, message: { content: "This session is being continued" } },
  ];
  for (const [i, end] of ends.entries()) {
    h.write("nav/plan.md", `${i}\n`);
    h.run("hook", {
      input: JSON.stringify({
        transcript_path: h.transcript("nav", [["Write", { file_path: h.doc("nav/plan.md") }]], [end]),
      }),
    });
    assert.equal(h.log()[0], "nav/plan.md changed by nav");
  }
});

test("a turn that a system note opened isn't named for the turn before", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "another session's\n");
  const later = [
    { type: "assistant", message: { content: [{ type: "text", text: "Done." }], stop_reason: "end_turn" } },
    { type: "user", isMeta: true, message: { content: "a system note" } },
    { type: "assistant", message: { content: [{ type: "text", text: "Noted." }], stop_reason: "end_turn" } },
  ];
  h.run("hook", {
    input: JSON.stringify({
      transcript_path: h.transcript("nav", [["Write", { file_path: h.doc("nav/plan.md") }]], later),
    }),
  });
  assert.equal(h.log()[0], "nav/plan.md changed, saved when nav finished a turn");
});

test("what a killed save left staged isn't put under the next session's name", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.git("add", "nav/plan.md");
  h.write("ui/plan.md", "x");
  h.turn("ui-work", [["Write", { file_path: h.doc("ui/plan.md") }]]);
  assert.deepEqual(h.log().slice(0, 2), [
    "nav/plan.md changed, saved when ui-work finished a turn",
    "ui/plan.md added by ui-work",
  ]);
});

// Windows can't open a file named nul, and elsewhere a file nobody may read does the same.
test(
  "a file git can't read doesn't stop the rest, and init names it",
  { skip: process.getuid?.() === 0 && "root reads anything" },
  (t) => {
    const h = started(t);
    const bad = process.platform === "win32" ? "nul" : "secret.md";
    const full = path.join(h.dir, "docs", "nav", bad);
    fs.writeFileSync(process.platform === "win32" ? `\\\\?\\${full}` : full, "x", { mode: 0o000 });
    t.after(() => fs.rmSync(process.platform === "win32" ? `\\\\?\\${full}` : full, { force: true }));
    h.write("nav/plan.md", "two\n");
    h.turn("nav", [["Write", { file_path: h.doc("nav/plan.md") }]]);
    assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
    h.write("nav/plan.md", "three\n");
    assert.match(
      h.run("init").stdout,
      new RegExp(`WARN {2}~/docs history: everything is saved but nav/${bad}, which git can't read`),
    );
    assert.equal(h.git("show", "HEAD:nav/plan.md"), "three\n");
    // Nor the day's packing.
    const pictures = path.join(h.dir, ".local", "state", "docs-pictures"),
      png = path.join(h.dir, "docs", "nav", "a.png"),
      autopilot = path.join(h.dir, ".local", "state", "hq", "autopilot");
    fs.writeFileSync(png, photo(300, 200, shades));
    fs.utimesSync(png, new Date(), new Date(Date.now() - 3_600_000));
    const { size } = fs.statSync(png);
    for (const [file, text] of [
      [path.join(pictures, "due"), "5"],
      [autopilot, "1"],
    ]) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
    }
    assert.equal(h.run("daily").status, 0);
    assert.ok(fs.statSync(png).size < size);
  },
);

test("the turn hook schedules saved screenshots under the photo tools' state folder", (t) => {
  const h = started(t),
    state = path.join(h.dir, "elsewhere"),
    shots = path.join(state, "herdr-photos", "shop", "before");
  fs.mkdirSync(shots, { recursive: true });
  fs.writeFileSync(path.join(shots, "shot.png"), photo(300, 200, shades));
  h.turn("photos", [], { env: { XDG_STATE_HOME: state } });
  assert.ok(Number(fs.readFileSync(path.join(state, "herdr-photo-packing", "due"), "utf8")) > Date.now());
});

test("a hook with no transcript, as from OpenCode, still saves", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  const result = h.run("hook", {
    input: JSON.stringify({ harness: "OpenCode", session_id: "ses_1", cwd: "/work/app", name: "gem" }),
  });
  assert.equal(result.status, 0);
  assert.equal(h.log()[0], "nav/plan.md changed, saved when gem finished a turn");
  assert.match(h.git("log", "-1", "--format=%b"), /Session: ses_1 \(OpenCode/);
});

test("a turn with no doc changed adds nothing", (t) => {
  const h = started(t);
  h.turn("nav");
  assert.equal(h.log().length, 1);
});

test("a deleted doc is saved as deleted and can still be read", (t) => {
  const h = started(t, { "nav/plan.md": "one\n", "nav/[old] note.md": "note\n" });
  fs.rmSync(path.join(h.dir, "docs/nav/[old] note.md"));
  h.turn("nav", [["Bash", { command: "rm ~/docs/nav/*note.md" }]]);
  assert.equal(h.log()[0], "nav/[old] note.md deleted, saved when nav finished a turn");
  assert.equal(h.git("show", "HEAD~1:nav/[old] note.md"), "note\n");
});

test("videos, a phone's copies, files over 10 MB, and a git repo inside ~/docs are left out, and don't stop the rest", (t) => {
  const h = started(t);
  h.write("nav/walk.mp4", "video");
  h.write("phone/Nav.pdf", "made from nav/plan.md");
  h.write("nav/huge.png", Buffer.alloc(10 * 1024 * 1024 + 1));
  execFileSync("git", ["init", "-q", path.join(h.dir, "docs/nav/clone")], { env: h.env });
  h.write("nav/clone/readme.md", "x");
  h.write("nav/plan.md", "two\n");
  h.turn("nav", [["Bash", { command: "cd ~/docs/nav" }]]);
  assert.deepEqual(h.git("ls-files").trim().split("\n"), ["nav/plan.md"]);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("twelve sessions at once lose no doc, mix up no names, and leave no lock", async (t) => {
  const h = patient(started(t));
  const input = (i) =>
    JSON.stringify({
      session_id: `id-${i}`,
      transcript_path: h.transcript(`s${i}`, [["Write", { file_path: h.doc(`task-${i}/plan.md`) }]]),
    });
  await Promise.all(
    Array.from(
      { length: 12 },
      (_, i) =>
        new Promise((resolve, reject) => {
          h.write(`task-${i}/plan.md`, `${i}\n`);
          const child = spawn(process.execPath, [script, "hook"], {
            env: h.env,
            stdio: ["pipe", "inherit", "inherit"],
          });
          child.on("error", reject).on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
          child.stdin.end(input(i));
        }),
    ),
  );
  assert.equal(h.git("ls-files").trim().split("\n").length, 13);
  assert.equal(h.git("status", "--porcelain"), "");
  // No save took in what another was staging, so none puts its session's name on another's doc.
  let named = 0;
  for (const saved of h.git("log", "--format=%x00%s%n%b").split("\0")) {
    const by = saved.match(/ by s(\d+)\n/)?.[1];
    if (by) named++;
    if (by) assert.deepEqual(saved.match(/^\w+ task-\d+\/plan\.md$/gm), [`added task-${by}/plan.md`]);
  }
  assert.ok(named > 0, "the first save to run has its own doc to name");
  assert.deepEqual(
    fs.readdirSync(h.history).filter((name) => name.endsWith(".lock")),
    [],
  );
  h.git("fsck", "--strict");
});

// Lets the script's own waits pass at once: its clock stands still but for them. Each one also runs `code`, which can go by how long
// it has `waited`.
function waitsPass(h, code = "") {
  const file = path.join(h.dir, "waits.mjs");
  fs.writeFileSync(
    file,
    `
import fs from "node:fs";
const start = Date.now();
let waited = 0;
Date.now = () => start + waited;
Atomics.wait = (array, index, value, ms) => { waited += ms; ${code} };
`,
  );
  h.env.NODE_OPTIONS = `--import=${pathToFileURL(file).href}`;
}
// Gives up on a lock after half a second of that clock, for a test where nothing lets go of it.
const hurried = (h) => {
  h.env.DOCS_HISTORY_WAIT_MS = "500";
  waitsPass(h);
  return h;
};
// Never gives up on it, for saves that wait for each other, however slow the computer is.
const patient = (h) => {
  h.env.DOCS_HISTORY_WAIT_MS = "120000";
  return h;
};

test("a locked index: waits for a git command that finishes", (t) => {
  const h = started(t);
  const lock = path.join(h.history, "index.lock"),
    ended = path.join(h.dir, "ended");
  fs.writeFileSync(lock, "");
  h.write("nav/plan.md", "two\n");
  // The git command ends once the save has waited for it for 1.5 seconds. Its lock is moved then, which only works while it's there.
  const [from, to] = [lock, ended].map((file) => JSON.stringify(file));
  waitsPass(h, `if (waited - ms < 1500 && waited >= 1500) fs.renameSync(${from}, ${to});`);
  const result = h.run("save");
  assert.equal(result.status, 0, `it gave up: ${result.stderr}`);
  assert.ok(fs.existsSync(ended), "it went around the lock");
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("a lock held throughout: the hook stays quiet, leaves it, and the next turn saves", (t) => {
  const h = hurried(started(t));
  const lock = path.join(h.history, "index.lock");
  fs.writeFileSync(lock, "");
  h.write("nav/plan.md", "two\n");
  h.turn("nav");
  assert.equal(h.log().length, 1);
  assert.ok(fs.existsSync(lock));
  fs.rmSync(lock);
  h.turn("nav", [["Write", { file_path: h.doc("nav/plan.md") }]]);
  assert.equal(h.log()[0], "nav/plan.md changed by nav");
});

test("locks a killed save left behind are cleared once they are old", (t) => {
  const h = started(t);
  for (const name of ["docs-history.lock", "index.lock"]) {
    fs.writeFileSync(path.join(h.history, name), "");
    old(path.join(h.history, name));
  }
  h.write("nav/plan.md", "two\n");
  h.turn("nav");
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
  assert.deepEqual(
    fs.readdirSync(h.history).filter((name) => name.endsWith(".lock")),
    [],
  );
});

test("a save still takes the lock when clearing the previous one ran past the deadline", (t) => {
  const h = hurried(started(t));
  const lock = path.join(h.history, "docs-history.lock");
  fs.writeFileSync(lock, "");
  old(lock);
  h.write("nav/plan.md", "two\n");
  fs.appendFileSync(
    path.join(h.dir, "waits.mjs"),
    `
const { rmSync } = fs;
fs.rmSync = (file, options) => {
  rmSync(file, options);
  if (file === ${JSON.stringify(lock)}) waited += 501;
};
`,
  );
  const result = h.run("save");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

// Loaded ahead of the script: writes down when it sees an old lock, when it's refused the lock after that, and when its first git
// command under the lock runs. At the moments in UNTIL it holds still until one of those there has happened, so two saves
// meet at the worst moment.
const SLOW = `
import fs from "node:fs";
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const { WHO, EVENTS } = process.env;
const UNTIL = { "late saw": ["quick in"], "quick in": ["late refused", "late in"] };
const { statSync, writeFileSync } = fs, { execFileSync } = child;
const isLock = (file) => String(file).endsWith("docs-history.lock");
const note = (what) => {
  fs.appendFileSync(EVENTS, WHO + " " + what + "\\n");
  const until = UNTIL[WHO + " " + what],
    seen = () => fs.readFileSync(EVENTS, "utf8").split("\\n");
  if (until)
    for (const end = Date.now() + ${PATIENCE}; Date.now() < end && !seen().some((one) => until.includes(one));)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
};
let saw = false;
fs.statSync = (file, ...rest) => {
  const stat = statSync(file, ...rest);
  if (!saw && isLock(file) && Date.now() - stat.mtimeMs > 300_000) { saw = true; note("saw"); }
  return stat;
};
fs.writeFileSync = (file, ...rest) => {
  try {
    return writeFileSync(file, ...rest);
  } catch (err) {
    if (saw && isLock(file)) note("refused");
    throw err;
  }
};
child.execFileSync = (command, args, options) => {
  if (args[0] !== "reset") return execFileSync(command, args, options);
  note("in"); note("out");
  return execFileSync(command, args, options);
};
syncBuiltinESMExports();
`;

test("several saves at once recover from a killed save's locks", async (t) => {
  for (let round = 0; round < 3; round++) {
    const h = patient(started(t));
    for (const name of ["docs-history.lock", "index.lock"]) {
      fs.writeFileSync(path.join(h.history, name), "");
      old(path.join(h.history, name));
    }
    h.write("nav/plan.md", "two\n");
    const codes = await Promise.all(
      Array.from(
        { length: 4 },
        () =>
          new Promise((resolve) =>
            spawn(process.execPath, [script, "save"], { env: h.env, stdio: "inherit" }).on("exit", resolve),
          ),
      ),
    );
    assert.deepEqual(codes, [0, 0, 0, 0]);
    assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
    assert.deepEqual(
      fs.readdirSync(h.history).filter((name) => name.includes(".lock")),
      [],
    );
  }
});

test("clearing a killed save's lock leaves the lock of a git command begun later", (t) => {
  const h = hurried(started(t));
  const index = path.join(h.history, "index.lock"),
    lock = path.join(h.history, "docs-history.lock");
  for (const [file, minutes] of [
    [lock, 10],
    [index, 6],
  ]) {
    const then = new Date(Date.now() - minutes * 60_000);
    fs.writeFileSync(file, "");
    fs.utimesSync(file, then, then);
  }
  h.write("nav/plan.md", "two\n");
  h.turn("nav");
  assert.ok(fs.existsSync(index));
  assert.ok(!fs.existsSync(lock));
  fs.rmSync(index);
  h.turn("nav");
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("a git command that ran out of time leaves the save's lock, so both are cleared later", (t) => {
  const h = started(t);
  const slow = path.join(h.dir, "timeout.mjs"),
    index = path.join(h.history, "index.lock"),
    lock = path.join(h.history, "docs-history.lock");
  fs.writeFileSync(
    slow,
    `
import fs from "node:fs";
import child from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
const { execFileSync } = child;
child.execFileSync = (command, args, options) => {
  if (args[0] !== "reset") return execFileSync(command, args, options);
  fs.writeFileSync(${JSON.stringify(index)}, "");
  throw Object.assign(new Error("spawnSync git ETIMEDOUT"), { code: "ETIMEDOUT" });
};
syncBuiltinESMExports();
`,
  );
  h.write("nav/plan.md", "two\n");
  spawnSync(process.execPath, ["--import", pathToFileURL(slow).href, script, "save"], { env: h.env });
  assert.ok(fs.existsSync(lock));
  old(lock);
  old(index);
  assert.equal(h.run("save").status, 0);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("two saves that find the same old lock still run one after the other", async (t) => {
  const h = patient(started(t));
  const lock = path.join(h.history, "docs-history.lock"),
    events = path.join(h.dir, "events"),
    slow = path.join(h.dir, "slow.mjs");
  fs.writeFileSync(slow, SLOW);
  fs.writeFileSync(events, "");
  fs.writeFileSync(lock, "");
  old(lock);
  h.write("nav/plan.md", "two\n");
  const seen = () => fs.readFileSync(events, "utf8").trim().split("\n");
  const save = (who) =>
    new Promise((resolve) => {
      const env = { ...h.env, WHO: who, EVENTS: events };
      spawn(process.execPath, ["--import", pathToFileURL(slow).href, script, "save"], { env, stdio: "inherit" }).on(
        "exit",
        resolve,
      );
    });
  const late = save("late");
  while (!seen().includes("late saw")) await new Promise((resolve) => setTimeout(resolve, 20));
  const quick = save("quick");
  assert.deepEqual(await Promise.all([late, quick]), [0, 0]);
  const order = seen().filter((line) => / (in|out)$/.test(line));
  assert.deepEqual(order, ["quick in", "quick out", "late in", "late out"]);
  assert.deepEqual(
    fs.readdirSync(h.history).filter((name) => name.includes(".lock")),
    [],
  );
});

test("an old git lock no killed save explains is left to the git command that holds it", (t) => {
  const h = hurried(started(t));
  const lock = path.join(h.history, "index.lock");
  fs.writeFileSync(lock, "");
  old(lock);
  h.write("nav/plan.md", "two\n");
  h.turn("nav");
  assert.ok(fs.existsSync(lock));
  // After a day nothing can be holding it, and one left for good would stop the history unseen.
  const then = new Date(Date.now() - 25 * 60 * 60_000);
  fs.utimesSync(lock, then, then);
  h.turn("nav");
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("a save run from a folder inside ~/docs takes every doc", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.write("ui/plan.md", "x");
  const result = h.run("save", { cwd: path.join(h.dir, "docs", "nav") });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
  assert.equal(h.git("status", "--porcelain"), "");
});

// The installer links it into ~/.local/bin, where a shell on macOS runs only an executable file.
test("git keeps the command executable, and it runs by its own name", () => {
  const folder = path.dirname(script);
  assert.match(
    execFileSync("git", ["-C", folder, "ls-files", "-s", "docs-history.mjs"], { encoding: "utf8" }),
    /^100755 /,
  );
  if (process.platform === "win32") return; // Windows has no such bit to run it by.
  assert.equal(spawnSync(script, [], { encoding: "utf8" }).status, 64);
});

test("with no git, the hook stays quiet and init says so", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  const none = { PATH: path.join(h.dir, "nothing"), Path: path.join(h.dir, "nothing") };
  h.turn("nav", [], { env: none });
  const result = h.run("init", { env: none });
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "  WARN  ~/docs history: git is missing\n");
});

test("before the installer ran, or with ~/docs gone, the hook does nothing", (t) => {
  const h = home(t);
  h.turn("nav");
  assert.ok(!fs.existsSync(h.history));
  h.run("init");
  fs.rmSync(path.join(h.dir, "docs"), { recursive: true, force: true });
  h.turn("nav");
  assert.ok(!fs.existsSync(path.join(h.dir, "docs")));
  // The history outlives the folder, and the installer connects the two again.
  assert.equal(h.run("init").status, 0);
  assert.equal(h.git("show", "HEAD~1:nav/plan.md"), "one\n");
});

test("a ~/docs that is already someone's git repo is left alone", (t) => {
  const h = home(t);
  execFileSync("git", ["init", "-q", path.join(h.dir, "docs")], { env: h.env });
  assert.match(h.run("init").stdout, /WARN {2}~\/docs is already a git repo of its own/);
  h.turn("nav");
  assert.ok(!fs.existsSync(h.history));
  assert.match(h.git("status", "--porcelain"), /\?\? nav\//);
});

test("a git repo put in place of ~/docs isn't recorded into the old history", (t) => {
  const h = started(t);
  fs.rmSync(path.join(h.dir, "docs"), { recursive: true, force: true });
  h.write("readme.md", "someone's repo\n");
  execFileSync("git", ["init", "-q", path.join(h.dir, "docs")], { env: h.env });
  assert.match(h.run("init").stdout, /WARN {2}~\/docs is already a git repo of its own/);
  h.turn("nav");
  const result = h.run("save");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /~\/docs is a git repo of its own/);
  const saves = execFileSync("git", ["--git-dir", h.history, "log", "--format=%s"], { encoding: "utf8", env: h.env });
  assert.equal(saves.trim(), "The docs as they were when this history began");
});

test("a git repo put where a saved doc was can't run a program of its own", (t) => {
  const h = started(t, { "nav/plan.md": "one\n", demo: "a file\n" }),
    demo = path.join(h.dir, "docs", "demo"),
    ran = path.join(h.dir, "ran").replaceAll("\\", "/");
  fs.rmSync(demo);
  execFileSync("git", ["init", "-q", demo], { env: h.env });
  const git = (...args) => execFileSync("git", ["-C", demo, ...args], { env: h.env });
  git("-c", "user.name=x", "-c", "user.email=x@example.com", "commit", "-q", "--allow-empty", "-m", "x");
  git("config", "core.fsmonitor", `touch ${ran}; false`);
  // The first save takes the repo in place of the file, and each one after that looks into it.
  for (const words of ["two\n", "three\n"]) {
    h.write("nav/plan.md", words);
    assert.equal(h.run("save").status, 0);
    assert.ok(!fs.existsSync(ran), words);
    assert.equal(h.git("show", "HEAD:nav/plan.md"), words);
  }
  // And a doc put back there is saved again, as a file and as a folder.
  fs.rmSync(demo, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  h.write("demo", "back\n");
  assert.equal(h.run("save").status, 0);
  assert.equal(h.git("show", "HEAD:demo"), "back\n");
  fs.rmSync(demo);
  h.write("demo/plan.md", "a folder\n");
  assert.equal(h.run("save").status, 0);
  assert.equal(h.git("show", "HEAD:demo/plan.md"), "a folder\n");
});

test("a history that was deleted starts over", (t) => {
  const h = started(t);
  fs.rmSync(h.history, { recursive: true, force: true });
  assert.match(h.run("init").stdout, /SET/);
  assert.equal(h.log().length, 1);
});

test("a deleted history starts over in a home folder reached through a link", (t) => {
  const h = started(t);
  const link = `${h.dir}-link`;
  fs.symlinkSync(h.dir, link, "junction");
  t.after(() => fs.rmSync(link, { force: true }));
  fs.rmSync(h.history, { recursive: true, force: true });
  assert.match(h.run("init", { env: { HOME: link, USERPROFILE: link } }).stdout, /SET/);
  assert.equal(h.log().length, 1);
});

test("the user's own git settings and a calling git's variables don't reach a save", (t) => {
  const h = started(t);
  const hooks = path.join(h.dir, "hooks");
  fs.mkdirSync(hooks);
  fs.writeFileSync(path.join(hooks, "pre-commit"), "#!/bin/sh\nexit 1\n", { mode: 0o755 });
  fs.writeFileSync(
    path.join(h.dir, ".gitconfig"),
    `[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = nothing-here\n[core]\n\thooksPath = ${hooks.replaceAll("\\", "/")}\n`,
  );
  h.write("nav/plan.md", "two\n");
  h.turn("nav", [], {
    env: { GIT_DIR: path.join(h.dir, "elsewhere"), GIT_INDEX_FILE: path.join(h.dir, "other-index") },
  });
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("init warns about a remote, and a plain push goes nowhere", (t) => {
  const h = started(t);
  const remote = path.join(h.dir, "remote.git");
  execFileSync("git", ["init", "-q", "--bare", remote], { env: h.env });
  h.git("remote", "add", "origin", remote);
  assert.match(h.run("init").stdout, /WARN {2}the history of ~\/docs has a remote/);
  assert.throws(() => execFileSync("git", ["-C", path.join(h.dir, "docs"), "push"], { env: h.env, stdio: "pipe" }));
});

// Saves these files as a commit made \`days\` ago, by git itself, since the script saves only as of now.
// A file set to null is deleted.
function savedAgo(h, days, files) {
  for (const [file, text] of Object.entries(files)) text === null ? fs.rmSync(h.doc(file)) : h.write(file, text);
  const date = `${Math.floor(Date.now() / 1000 - days * 86_400)} -0800`;
  h.env.GIT_COMMITTER_DATE = h.env.GIT_AUTHOR_DATE = date;
  h.git("add", "--all");
  h.git(
    "commit",
    "--quiet",
    "-m",
    `${days} days ago\n\nM 100644 0000000000000000000000000000000000000000 shot.png\ndata 5`,
  );
  delete h.env.GIT_COMMITTER_DATE;
  delete h.env.GIT_AUTHOR_DATE;
}
// A history begun by git with old dates, since init saves at once: words and pictures from 60 days ago on.
const longAgo = (t) => copied(t, setUpLongAgo);
function setUpLongAgo(t) {
  const h = home(t, {});
  fs.mkdirSync(path.join(h.dir, "docs"), { recursive: true });
  assert.equal(h.run("init").status, 0);
  savedAgo(h, 60, {
    "nav/plan.md": "one\n",
    "nav/replaced.png": "picture 1",
    "nav/über.PNG": "picture 2",
    "nav/still.png": "picture 3",
    "nav/late.png": "picture 4",
    "nav/moved.png": "picture 5",
  });
  savedAgo(h, 50, { "nav/plan.md": "two\n", "nav/replaced.png": "picture 6", "nav/über.PNG": null });
  savedAgo(h, 40, { "nav/replaced.png": "picture 7", "nav/moved.png": null });
  savedAgo(h, 20, { "nav/late.png": "picture 8", "copy/moved.png": "picture 5" });
  savedAgo(h, 1, { "nav/plan.md": "three\n" });
  return h;
}
const pictures = (h) => {
  const blobs = h
    .git("-c", "core.quotePath=false", "log", "--format=", "--raw", "--no-abbrev", "--no-renames")
    .trim()
    .split("\n")
    .filter((line) => /\.png$/i.test(line))
    .map((line) => line.split(/\s/)[3])
    .filter((blob) => !/^0+$/.test(blob));
  // All in one go, each as a line that says what it is and one with what it holds.
  const said = execFileSync("git", ["--git-dir", h.history, "cat-file", "--batch"], {
    input: blobs.join("\n"),
    encoding: "utf8",
    env: h.env,
  });
  assert.equal(said.includes(" missing\n"), false, said);
  return new Set(
    said
      .trim()
      .split("\n")
      .filter((_, i) => i % 2),
  );
};
const count = (n) => Array.from({ length: n }, (_, i) => `picture ${i + 1}`);

test("trim drops the pictures replaced or deleted over a month ago, and no words and no other picture", (t) => {
  const h = longAgo(t),
    before = h.git("rev-parse", "HEAD^{tree}"),
    log = h.git("log", "--format=%an %ae %ad %cd %B"),
    plans = h.git("log", "-p", "--format=%s", "--", "nav/plan.md");
  const dry = h.run("trim", { args: ["--dry-run"] });
  assert.match(
    dry.stdout,
    /nav\/replaced\.png\n[^]*Would drop 3 pictures replaced or deleted over a month ago, 0\.0 MB\.\n$/,
  );
  assert.deepEqual([...pictures(h)].sort(), count(8), "a dry run drops nothing");
  const result = h.run("trim");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /^Dropped 3 pictures/);
  // Picture 7 is still in the docs, 4 was until 20 days ago, and 5 came back elsewhere.
  assert.deepEqual([...pictures(h)].sort(), ["picture 3", "picture 4", "picture 5", "picture 7", "picture 8"]);
  assert.equal(h.git("rev-parse", "HEAD^{tree}"), before);
  assert.equal(h.git("log", "--format=%an %ae %ad %cd %B"), log);
  assert.equal(h.git("log", "-p", "--format=%s", "--", "nav/plan.md"), plans);
  assert.equal(h.git("status", "--porcelain"), "");
  assert.equal(h.git("fsck", "--full", "--no-dangling").trim(), "");
  assert.match(h.run("trim").stdout, /^No picture/);
  h.write("nav/plan.md", "four\n");
  assert.equal(h.run("save").status, 0);
  assert.equal(h.git("show", "HEAD~5:nav/plan.md"), "one\n");
});

test("trim keeps words where a file became a folder, where a picture had the same bytes, and in a stash", (t) => {
  const h = home(t, {});
  fs.mkdirSync(path.join(h.dir, "docs"), { recursive: true });
  assert.equal(h.run("init").status, 0);
  savedAgo(h, 60, {
    notes: "a file\n",
    "nav/shot.png": "picture 1",
    "nav/empty.png": "",
    "nav/empty.md": "",
    "nav/plan.md": "one\n",
  });
  fs.rmSync(h.doc("notes"));
  savedAgo(h, 50, { "notes/plan.md": "in a folder\n", "nav/shot.png": "picture 2", "nav/empty.png": null });
  savedAgo(h, 5, { "notes/plan.md": "edited\n" });
  h.write("nav/plan.md", "stash 1\n");
  h.git("stash");
  h.write("nav/plan.md", "stash 2\n");
  h.git("stash");
  const words = () => h.git("log", "--raw", "--no-renames", "--no-abbrev", "--format=%s", "--", ":!*.png"),
    before = words();
  assert.match(h.run("trim").stdout, /^Dropped 1 picture /);
  assert.equal(words(), before);
  assert.equal(h.git("show", "HEAD~1:notes/plan.md"), "in a folder\n");
  assert.equal(h.git("stash", "list").trim().split("\n").length, 2);
});

test("a save made with a wrong clock, or a merge, drops no recent picture", (t) => {
  const h = longAgo(t);
  savedAgo(h, 8, { "nav/late.png": "picture 9" });
  savedAgo(h, 900, { "nav/plan.md": "a clock years back\n" });
  assert.match(h.run("trim", { args: ["--dry-run"] }).stdout, /Would drop 3 pictures/);
  h.git("checkout", "-q", "-b", "side", "HEAD~1");
  h.git("merge", "-q", "--no-edit", "main", "--no-ff");
  h.git("branch", "-f", "main");
  h.git("checkout", "-q", "main");
  assert.match(h.run("trim").stdout, /^No picture/);
});

test("trim gives their space back", (t) => {
  const h = longAgo(t),
    blob = h.git("rev-parse", "HEAD~4:nav/replaced.png").trim(),
    has = () => spawnSync("git", ["-C", path.join(h.dir, "docs"), "cat-file", "-e", blob], { env: h.env }).status === 0;
  assert.ok(has());
  // Git passes over what was written within the hour, so this one was written long ago.
  for (const file of fs.readdirSync(path.join(h.history, "objects"), { recursive: true })) {
    const full = path.join(h.history, "objects", file),
      then = new Date(Date.now() - 50 * 86_400_000);
    if (fs.statSync(full).isFile()) {
      fs.chmodSync(full, 0o644);
      fs.utimesSync(full, then, then);
    }
  }
  assert.equal(h.run("trim").status, 0);
  assert.equal(has(), false);
});

test("a save never stops to tidy git's files, and the daily trim does it", (t) => {
  const h = started(t);
  // Git judges how many loose files there are by its folder "17" alone, so these docs all land in it.
  h.git("config", "gc.auto", "1");
  let made = 0;
  for (let i = 0; made < 3; i++) {
    const text = `doc ${i}\n`;
    if (createHash("sha1").update(`blob ${text.length}\0${text}`).digest("hex").startsWith("17"))
      h.write(`nav/${made++}.md`, text);
  }
  const packs = () =>
    fs.readdirSync(path.join(h.history, "objects", "pack")).filter((name) => name.endsWith(".pack")).length;
  h.turn("nav-flicker");
  assert.equal(packs(), 0);
  assert.equal(h.run("trim", { args: ["--dry-run"] }).status, 0);
  assert.equal(packs(), 0);
  assert.equal(h.run("trim").status, 0);
  assert.equal(packs(), 1);
  assert.equal(h.git("fsck", "--full", "--no-dangling").trim(), "");
});

// The daily worker runs below normal priority. On a busy PC Git was still packing at 60s. Use the trim's
// own Git timeout as a backstop for a worker that never finishes.
test("a turn's end trims in the background once a day", { timeout: 15 * 60_000 }, async (t) => {
  const h = longAgo(t),
    stamp = path.join(h.history, "docs-history.trimmed");
  h.turn("nav");
  const first = fs.statSync(stamp).mtimeMs;
  h.turn("nav");
  assert.equal(fs.statSync(stamp).mtimeMs, first, "a second turn that day starts none");
  const yesterday = new Date(Date.now() - 25 * 3_600_000);
  fs.utimesSync(stamp, yesterday, yesterday);
  // As if nobody was at the computer.
  fs.mkdirSync(path.join(h.dir, ".local", "state", "hq"), { recursive: true });
  fs.writeFileSync(path.join(h.dir, ".local", "state", "hq", "autopilot"), "1");
  h.turn("nav");
  await dailyFinished(t, h.history);
  assert.ok(fs.statSync(stamp).mtimeMs > yesterday.getTime(), "the daily job started the trim");
  assert.ok(fs.readdirSync(path.join(h.history, "objects", "pack")).some((file) => file.endsWith(".pack")));
  assert.ok(!fs.existsSync(path.join(h.history, "gc.pid")));
  assert.deepEqual([...pictures(h)].sort(), ["picture 3", "picture 4", "picture 5", "picture 7", "picture 8"]);
});

// What the Docs page reads, as each doc's updates.
const updatesIn = (h) => {
  const lines = linesIn(fs.readFileSync(path.join(h.history, UPDATES), "utf8"));
  return Object.fromEntries([...lines].map(([file, line]) => [file, recordIn(line).all.map(({ says }) => says)]));
};
const stands = (words, more = "") => `# Nav\n\n## Where it stands\n\n${words}\n\n${more}`;

test("each save keeps up the list of what was new in a doc, and working it out again from the history gives the same", (t) => {
  const h = home(t, {
    "nav/plan.md": stands("The nav is drawn."),
    "nav/old name's.md": stands("An old one."),
    "today/log.md": stands("Today."),
  });
  h.run("init");
  assert.deepEqual(updatesIn(h), { "nav/plan.md": ["The nav is drawn"], "nav/old name's.md": ["An old one"] });
  h.write("nav/plan.md", stands("The menu is wider.", "a\n+++ b\n--- c\n@@ -1 +1 @@\n\u0001123\nd"));
  h.turn("one");
  h.write("nav/plan.md", stands("The menu is wider.", "a\nb\nd\ne\n"));
  h.write("nav/new.md", stands("Another one, with an é."));
  fs.rmSync(h.doc("nav/old name's.md"));
  h.turn("two");
  h.write("nav/plan.md", stands("Search finds short words now.", "e"));
  h.turn("three");
  const kept = {
    "nav/plan.md": ["The nav is drawn", "The menu is wider", "Search finds short words now"],
    "nav/new.md": ["Another one, with an é"],
  };
  assert.deepEqual(updatesIn(h), kept);
  fs.writeFileSync(path.join(h.history, UPDATES), "not whole");
  h.write("nav/plan.md", stands("Search finds short words now.", "f"));
  h.turn("four"); // A turn's end leaves one it can't read to the installer, since all of it takes seconds.
  assert.equal(fs.readFileSync(path.join(h.history, UPDATES), "utf8"), "not whole");
  h.run("init");
  assert.deepEqual(updatesIn(h), kept);
});

test("a computer with no docs yet is set up without a warning, and its first doc's news is kept", (t) => {
  const h = home(t, {});
  assert.doesNotMatch(h.run("init").stdout ?? "", /WARN/);
  h.write("nav/plan.md", stands("The nav is drawn."));
  h.turn("one");
  assert.deepEqual(updatesIn(h), { "nav/plan.md": ["The nav is drawn"] });
});

test("a doc its session edited and then moved keeps its updates when the list is made again", (t) => {
  const h = home(t, { "nav/plan.md": stands("The nav is drawn."), "old.md": stands("The old one.") });
  h.run("init");
  h.write("nav/plan.md", stands("The menu is wider now."));
  h.turn("one");
  fs.rmSync(h.doc("nav/plan.md"));
  h.write("menu/plan.md", stands("The menu is wider now.", "more"));
  h.turn("two", [["Edit", { file_path: h.doc("nav/plan.md") }]]);
  const kept = updatesIn(h);
  assert.deepEqual(kept["menu/plan.md"], ["The nav is drawn", "The menu is wider now"]);
  h.run("updates");
  assert.deepEqual(updatesIn(h), kept);
});

test("a doc edited in one save and gone in the next isn't in the list made again", (t) => {
  const h = home(t, { "a.md": stands("The nav is drawn.") });
  h.run("init");
  h.write("a.md", stands("The menu is wider now."));
  h.write("b.md", stands("The pool plays."));
  h.turn("one");
  fs.rmSync(h.doc("a.md"));
  h.turn("two");
  const kept = updatesIn(h);
  h.run("updates");
  assert.deepEqual(updatesIn(h), kept);
  assert.equal(kept["a.md"], undefined);
});

test("a doc its session moved and then edited keeps its updates, though the save puts the two in commits of their own", (t) => {
  const h = home(t, { "nav/plan.md": stands("The nav is drawn.") });
  h.run("init");
  h.write("nav/plan.md", stands("The menu is wider now."));
  h.turn("one");
  fs.rmSync(h.doc("nav/plan.md"));
  h.write("menu/plan.md", stands("The menu is wider now.", "more"));
  h.turn("two", [["Edit", { file_path: h.doc("menu/plan.md") }]]);
  const kept = { "menu/plan.md": ["The nav is drawn", "The menu is wider now"] };
  assert.deepEqual(updatesIn(h), kept);
  h.run("updates");
  assert.deepEqual(updatesIn(h), kept);
});
