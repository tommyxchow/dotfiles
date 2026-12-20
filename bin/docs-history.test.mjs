// Tests for docs-history, each in a throwaway home folder. Run: node --test bin/docs-history.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./docs-history.mjs", import.meta.url));

function home(t, files = { "nav/plan.md": "one\n" }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "docs-history-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const h = {
    dir,
    history: path.join(dir, ".local", "state", "docs-history"),
    env: { ...process.env, HOME: dir, USERPROFILE: dir },
    doc: (file) => path.join(dir, "docs", file),
    write(file, text) {
      const full = path.join(dir, "docs", file);
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, text);
    },
    run: (command, { input = "", env = {} } = {}) => spawnSync(process.execPath, [script, command], { input, encoding: "utf8", env: { ...h.env, ...env } }),
    git: (...args) => execFileSync("git", ["-C", path.join(dir, "docs"), ...args], { encoding: "utf8", env: h.env }),
    log: (...args) => h.git("log", "--format=%s", ...args).trim().split("\n"),
    // A transcript of one turn that ran these tools, under this session name.
    transcript(name, tools, after = []) {
      const file = path.join(dir, `${name}.jsonl`);
      const lines = [
        { type: "user", message: { content: "an older turn" } },
        { type: "assistant", message: { content: [{ type: "tool_use", name: "Write", input: { file_path: h.doc("older/plan.md") } }] } },
        { type: "user", message: { content: "go" } },
        ...tools.map(([tool, input]) => ({ type: "assistant", message: { content: [{ type: "tool_use", name: tool, input }] } })),
        { type: "user", message: { content: [{ type: "tool_result", content: "done" }] } },
        ...after,
        { type: "agent-name", agentName: name },
      ];
      fs.writeFileSync(file, lines.map((line) => JSON.stringify(line)).join("\n"));
      return file;
    },
    turn(name, tools = [], options = {}) {
      const input = JSON.stringify({ session_id: `id-${name}`, cwd: "/work/app", transcript_path: h.transcript(name, tools) });
      const result = h.run("hook", { input, ...options });
      assert.deepEqual([result.status, result.stdout, result.stderr], [0, "", ""]);
    },
  };
  for (const [file, text] of Object.entries(files)) h.write(file, text);
  return h;
}

function started(t, files) {
  const h = home(t, files);
  const result = h.run("init");
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /^ {2}SET {3}~\/docs keeps older versions/);
  return h;
}

const old = (file) => { const then = new Date(Date.now() - 10 * 60_000); fs.utimesSync(file, then, then); };

test("init saves the folder as it is, changes no doc, and runs again without a new save", (t) => {
  const h = started(t, { "nav/plan.md": "one\r\ntwo\r\n", "nav/shot.png": Buffer.from([137, 80, 0, 13, 10]), "loose.md": "x" });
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

test("a turn that changed a doc saves it under the session's name, and the older version is still there", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.turn("nav-flicker", [["Edit", { file_path: h.doc("nav/plan.md") }]]);
  assert.equal(h.log("--", "nav/plan.md")[0], "nav/plan.md changed by nav-flicker");
  assert.match(h.git("log", "-1", "--format=%b"), /^changed nav\/plan\.md\n\nSession: id-nav-flicker \(Claude Code, in \/work\/app\)/);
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
  assert.deepEqual(h.log().slice(0, 2), ["nav/plan.md and 1 more changed, saved when ui-work finished a turn", "ui/plan.md added by ui-work"]);
});

test("a turn that was interrupted or compacted keeps its name on what it wrote", (t) => {
  const h = started(t);
  const ends = [
    { type: "user", message: { content: [{ type: "text", text: "[Request interrupted by user]" }] } },
    { type: "user", isCompactSummary: true, message: { content: "This session is being continued" } },
  ];
  for (const [i, end] of ends.entries()) {
    h.write("nav/plan.md", `${i}\n`);
    h.run("hook", { input: JSON.stringify({ transcript_path: h.transcript("nav", [["Write", { file_path: h.doc("nav/plan.md") }]], [end]) }) });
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
  h.run("hook", { input: JSON.stringify({ transcript_path: h.transcript("nav", [["Write", { file_path: h.doc("nav/plan.md") }]], later) }) });
  assert.equal(h.log()[0], "nav/plan.md changed, saved when nav finished a turn");
});

test("what a killed save left staged isn't put under the next session's name", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  h.git("add", "nav/plan.md");
  h.write("ui/plan.md", "x");
  h.turn("ui-work", [["Write", { file_path: h.doc("ui/plan.md") }]]);
  assert.deepEqual(h.log().slice(0, 2), ["nav/plan.md changed, saved when ui-work finished a turn", "ui/plan.md added by ui-work"]);
});

// Windows can't open a file named nul, and elsewhere a file nobody may read does the same.
test("a file git can't read doesn't stop the rest, and init names it", { skip: process.getuid?.() === 0 && "root reads anything" }, (t) => {
  const h = started(t);
  const bad = process.platform === "win32" ? "nul" : "secret.md";
  const full = path.join(h.dir, "docs", "nav", bad);
  fs.writeFileSync(process.platform === "win32" ? `\\\\?\\${full}` : full, "x", { mode: 0o000 });
  t.after(() => fs.rmSync(process.platform === "win32" ? `\\\\?\\${full}` : full, { force: true }));
  h.write("nav/plan.md", "two\n");
  h.turn("nav", [["Write", { file_path: h.doc("nav/plan.md") }]]);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
  h.write("nav/plan.md", "three\n");
  assert.match(h.run("init").stdout, new RegExp(`WARN {2}~/docs history: everything is saved but nav/${bad}, which git can't read`));
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "three\n");
});

test("a hook with no transcript, as from OpenCode, still saves", (t) => {
  const h = started(t);
  h.write("nav/plan.md", "two\n");
  const result = h.run("hook", { input: JSON.stringify({ harness: "OpenCode", session_id: "ses_1", cwd: "/work/app", name: "gem" }) });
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

test("videos, files over 10 MB, and a git repo inside ~/docs are left out, and don't stop the rest", (t) => {
  const h = started(t);
  h.write("nav/walk.mp4", "video");
  h.write("nav/huge.png", Buffer.alloc(10 * 1024 * 1024 + 1));
  execFileSync("git", ["init", "-q", path.join(h.dir, "docs/nav/clone")], { env: h.env });
  h.write("nav/clone/readme.md", "x");
  h.write("nav/plan.md", "two\n");
  h.turn("nav", [["Bash", { command: "cd ~/docs/nav" }]]);
  assert.deepEqual(h.git("ls-files").trim().split("\n"), ["nav/plan.md"]);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("twelve sessions at once lose no doc, mix up no names, and leave no lock", async (t) => {
  const h = started(t);
  const input = (i) => JSON.stringify({ session_id: `id-${i}`, transcript_path: h.transcript(`s${i}`, [["Write", { file_path: h.doc(`task-${i}/plan.md`) }]]) });
  await Promise.all(Array.from({ length: 12 }, (_, i) => new Promise((resolve, reject) => {
    h.write(`task-${i}/plan.md`, `${i}\n`);
    const child = spawn(process.execPath, [script, "hook"], { env: h.env, stdio: ["pipe", "inherit", "inherit"] });
    child.on("error", reject).on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
    child.stdin.end(input(i));
  })));
  assert.equal(h.git("ls-files").trim().split("\n").length, 13);
  assert.equal(h.git("status", "--porcelain"), "");
  // No save took in what another was staging, so none puts its session's name on another's doc.
  for (const saved of h.git("log", "--format=%x00%s%n%b").split("\0")) {
    const by = saved.match(/ by s(\d+)\n/)?.[1];
    if (by) assert.deepEqual(saved.match(/^\w+ task-\d+\/plan\.md$/gm), [`added task-${by}/plan.md`]);
  }
  assert.deepEqual(fs.readdirSync(h.history).filter((name) => name.endsWith(".lock")), []);
  h.git("fsck", "--strict");
});

test("a locked index: waits for a git command that finishes", async (t) => {
  const h = started(t);
  const lock = path.join(h.history, "index.lock");
  fs.writeFileSync(lock, "");
  h.write("nav/plan.md", "two\n");
  const child = spawn(process.execPath, [script, "save"], { env: h.env, stdio: "inherit" });
  const ended = new Promise((resolve) => child.on("exit", resolve));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(child.exitCode, null, "it gave up, or went around the lock");
  fs.rmSync(lock);
  assert.equal(await ended, 0);
  assert.equal(h.git("show", "HEAD:nav/plan.md"), "two\n");
});

test("a lock held throughout: the hook stays quiet, leaves it, and the next turn saves", (t) => {
  const h = started(t);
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
  assert.deepEqual(fs.readdirSync(h.history).filter((name) => name.endsWith(".lock")), []);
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
  fs.writeFileSync(path.join(h.dir, ".gitconfig"), `[commit]\n\tgpgsign = true\n[gpg]\n\tprogram = nothing-here\n[core]\n\thooksPath = ${hooks.replaceAll("\\", "/")}\n`);
  h.write("nav/plan.md", "two\n");
  h.turn("nav", [], { env: { GIT_DIR: path.join(h.dir, "elsewhere"), GIT_INDEX_FILE: path.join(h.dir, "other-index") } });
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
