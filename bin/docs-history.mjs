#!/usr/bin/env node
// docs-history: keeps older versions of the docs in ~/docs, in a git history on this computer only.
//
//   docs-history init    sets the history up and saves; the installer runs it
//   docs-history save    saves what changed, and says why when it can't
//   docs-history hook    the same at the end of a turn: reads the hook's JSON, prints nothing, exits 0
//
// Read an older version with plain git: `git -C ~/docs log -- <task>/plan.md`, then
// `git -C ~/docs show <commit>:<task>/plan.md`.
//
// The history sits in ~/.local/state/docs-history and ~/docs holds only a .git file naming it. The
// Docs page watches ~/docs and all below it, so a .git folder there would reload it on every save.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const DOCS = path.join(os.homedir(), "docs");
const HISTORY = path.join(os.homedir(), ".local", "state", "docs-history");

// Past this a file is left out, since every version of it would be kept whole.
const MAX_BYTES = 10 * 1024 * 1024;
// Videos are big, and recorded again rather than read back.
const EXCLUDE = ["node_modules/", "*.mp4", "*.webm", "*.mov"];

// How long a save waits for another one, or for a git command of the user's.
const WAIT_MS = 10_000;
// A lock older than this was left by a save that was killed, since no save takes near as long.
const STALE_MS = 5 * 60_000;

// The end of a transcript is enough to find the turn that just ended.
const TRANSCRIPT_TAIL = 16 * 1024 * 1024;

// The user's git settings stay out of it: signing could ask for a passphrase, hooks could refuse,
// and fsmonitor would leave a process running. So do GIT_DIR and the like from a calling git.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("GIT_")));
Object.assign(ENV, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" });

function run(args, { input = "", env = {} } = {}) {
  return execFileSync("git", args, { input, encoding: "utf8", env: { ...ENV, ...env }, windowsHide: true, timeout: 60_000, maxBuffer: 64 * 1024 * 1024, stdio: ["pipe", "pipe", "pipe"] });
}
const git = (args, input) => run(args, { input, env: { GIT_DIR: HISTORY, GIT_WORK_TREE: DOCS, GIT_LITERAL_PATHSPECS: "1" } });

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const age = (file) => { try { return Date.now() - fs.statSync(file).mtimeMs; } catch { return 0; } };
const isSetUp = () => fs.existsSync(path.join(HISTORY, "HEAD"));

// Paths that differ from the last save, leaving out what is too big and, as a path ending in a
// slash, a git repo someone put in ~/docs, which git can't store the files of.
function changedPaths() {
  const entries = git(["status", "--porcelain", "-z", "--no-renames", "--untracked-files=all"]).split("\0");
  return entries.filter(Boolean).map((entry) => entry.slice(3)).filter((file) => {
    if (file.endsWith("/")) return false;
    const stat = fs.statSync(path.join(DOCS, file), { throwIfNoEntry: false });
    return !stat || stat.size <= MAX_BYTES; // No file there is one that was deleted.
  });
}

// Runs `work` as the only save on this computer. False when another one held on for too long.
function alone(work) {
  const lock = path.join(HISTORY, "docs-history.lock");
  for (const deadline = Date.now() + WAIT_MS; ; sleep(50)) {
    try { fs.closeSync(fs.openSync(lock, "wx")); break; } catch (err) {
      // Windows answers EPERM for a file another process is just deleting.
      if (err.code !== "EEXIST" && err.code !== "EPERM") throw err;
      if (age(lock) > STALE_MS) fs.rmSync(lock, { force: true });
      if (Date.now() > deadline) return false;
    }
  }
  try {
    for (const left of ["index.lock", "HEAD.lock", "refs/heads/main.lock"]) {
      const file = path.join(HISTORY, left);
      if (age(file) > STALE_MS) fs.rmSync(file, { force: true });
    }
    work();
    return true;
  } finally { fs.rmSync(lock, { force: true }); }
}

const locked = (err) => /\.lock'?: File exists/.test(err.stderr ?? "");

// A git command of the user's holds git's own lock for a moment, so one that fails on it is tried again.
function patiently(work) {
  for (const deadline = Date.now() + WAIT_MS; ; sleep(100)) {
    try { return work(); } catch (err) {
      if (!locked(err) || Date.now() > deadline) throw err;
    }
  }
}

const stage = (files) => patiently(() => git(["add", "--all", "--pathspec-from-file=-", "--pathspec-file-nul"], files.join("\0")));

// Whether a file is still there. Its folder says so even for one that can't be opened.
function listed(file) {
  const full = path.join(DOCS, file);
  try { return fs.readdirSync(path.dirname(full)).includes(path.basename(full)); } catch { return false; }
}

// Commits these files, and gives back the ones git couldn't read.
function commit(files, message) {
  const unread = [];
  try { stage(files); } catch (err) {
    if (locked(err)) throw err;
    // One file can fail them all, like one that is gone again, one another program has locked, or
    // one named `nul` on Windows, so the rest go in one at a time.
    for (const file of files) {
      try { stage([file]); } catch { if (listed(file)) unread.push(file); }
    }
  }
  const fields = git(["diff", "--cached", "--name-status", "--no-renames", "-z"]).split("\0");
  const staged = [];
  for (let i = 0; i + 1 < fields.length; i += 2) staged.push({ did: { A: "added", D: "deleted" }[fields[i]] ?? "changed", file: fields[i + 1] });
  if (staged.length) patiently(() => git(["commit", "--quiet", "--file=-"], message(staged)));
  return unread;
}

// What a save says: the docs first, since `git log -- <doc>` shows this line for each version.
function says(staged, by, session) {
  const did = staged.every((one) => one.did === staged[0].did) ? staged[0].did : "changed";
  const more = staged.length > 1 ? ` and ${staged.length - 1} more` : "";
  return [`${staged[0].file}${more} ${did}${by}`, "", ...staged.map((one) => `${one.did} ${one.file}`), ...(session ? ["", session] : [])].join("\n");
}

// The hook's session: its name, a line to find it by, and whether it changed a doc in the turn that ended.
function sessionOf(hook) {
  const lines = transcriptTail(hook.transcript_path);
  const named = (key) => lines.findLast((line) => line.includes(`"${key}":`))?.match(new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`))?.[1];
  const title = hook.name || ["agentName", "customTitle", "aiTitle"].map(named).filter(Boolean).map((text) => JSON.parse(text))[0];
  const harness = hook.harness ?? "Claude Code", folder = hook.cwd ? path.basename(hook.cwd) : "";
  const name = String(title || `a ${harness} session${folder ? ` in ${folder}` : ""}`).replace(/\s+/g, " ").slice(0, 60);
  const wrote = turnWrites(lines);
  return {
    name,
    line: `Session: ${hook.session_id ?? "unknown"} (${harness}${hook.cwd ? `, in ${hook.cwd}` : ""})`,
    changed: (file) => wrote.has(key(path.join(DOCS, file))),
  };
}

function transcriptTail(file) {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const { size } = fs.fstatSync(fd), length = Math.min(size, TRANSCRIPT_TAIL), buffer = Buffer.alloc(length);
      fs.readSync(fd, buffer, 0, length, size - length);
      return buffer.toString("utf8").split("\n");
    } finally { fs.closeSync(fd); }
  } catch { return []; } // OpenCode has no such file.
}

// One spelling for a path, since Windows takes either slash and any case.
const key = (file) => { const full = path.resolve(file); return process.platform === "win32" ? full.toLowerCase() : full; };

// The files the last turn wrote with an edit tool. A command that names a doc may only read it, so
// what a script drew isn't in here.
function turnWrites(lines) {
  const wrote = new Set();
  let opened = false;
  for (const line of lines.toReversed()) {
    if (!/"tool_use"|"type":"user"|"stop_reason":"(end_turn|stop_sequence)"/.test(line)) continue;
    let entry;
    try { entry = JSON.parse(line); } catch { continue; } // The tail starts in the middle of a line.
    const content = entry.message?.content;
    if (entry.type === "user" && startsTurn(entry, content)) break;
    // A system note can open a turn too, so a finished reply before any user entry ends the scan.
    if (opened && ["end_turn", "stop_sequence"].includes(entry.message?.stop_reason)) break;
    opened ||= entry.type === "user";
    if (entry.type !== "assistant" || !Array.isArray(content)) continue;
    for (const part of content) {
      const file = part.input?.file_path ?? part.input?.notebook_path;
      if (part.type === "tool_use" && ["Write", "Edit", "NotebookEdit"].includes(part.name) && typeof file === "string") wrote.add(key(file));
    }
  }
  return wrote;
}

// Tool results, a compaction's summary and the note an interrupt leaves are user entries too.
function startsTurn(entry, content) {
  if (entry.isMeta || entry.isCompactSummary) return false;
  const parts = Array.isArray(content) ? content : [{ type: "text", text: content }];
  return !parts.some((part) => part.type === "tool_result" || part.text?.startsWith("[Request interrupted"));
}

// Saves what changed. `hook` is the session whose turn ended, or nothing when no session asked.
function save(hook) {
  if (!changedPaths().length) return; // Nearly every turn ends here.
  const session = hook && sessionOf(hook), unread = [];
  const done = alone(() => {
    // A save that was killed can leave files staged, which would go in under this session's name.
    patiently(() => git(["reset", "--quiet"]));
    const files = changedPaths(); // The save this one waited for may have taken them.
    const first = !fs.existsSync(path.join(HISTORY, "refs", "heads", "main")) && !fs.existsSync(path.join(HISTORY, "packed-refs"));
    if (!session) return files.length && unread.push(...commit(files, first ? () => "The docs as they were when this history began" : (staged) => says(staged, ", by hand or by a session that didn't save")));
    const own = files.filter(session.changed), others = files.filter((file) => !session.changed(file));
    if (own.length) unread.push(...commit(own, (staged) => says(staged, ` by ${session.name}`, session.line)));
    // Sessions work at once, so a turn that ends often finds a doc another one is still writing, and
    // OpenCode gives no transcript to tell by. This says only what is known.
    if (others.length) unread.push(...commit(others, (staged) => says(staged, `, saved when ${session.name} finished a turn`, session.line)));
  });
  if (!done) throw new Error("another save is still running, so the next one takes these docs");
  if (unread.length) throw new Error(`everything is saved but ${unread.join(", ")}, which git can't read`);
}

// A path with its links followed, as far down as it exists, since a history that was deleted still
// has to match the way git wrote it.
function real(file) {
  const full = path.resolve(file), parent = path.dirname(full);
  try { return fs.realpathSync.native(full); } catch { return parent === full ? full : path.join(real(parent), path.basename(full)); }
}

function init() {
  const pointer = path.join(DOCS, ".git");
  if (fs.existsSync(pointer)) {
    const target = fs.statSync(pointer).isFile() ? fs.readFileSync(pointer, "utf8").match(/^gitdir: (.+?)\s*$/)?.[1] : null;
    if (!target || real(path.resolve(DOCS, target)) !== real(HISTORY)) {
      console.log("  WARN  ~/docs is already a git repo of its own, so it was left alone and keeps no automatic history");
      return;
    }
    if (!isSetUp()) fs.rmSync(pointer); // It names a history that is gone, which git refuses to start over.
  }
  fs.mkdirSync(DOCS, { recursive: true });
  fs.mkdirSync(path.dirname(HISTORY), { recursive: true });
  const fresh = !isSetUp();
  if (fresh || !fs.existsSync(pointer)) run(["init", "--quiet", "--initial-branch=main", `--separate-git-dir=${HISTORY}`, DOCS]);
  // Kept in the history's own settings, so a git command typed in ~/docs sees the files the same way.
  const settings = { "core.autocrlf": "false", "core.fsmonitor": "false", "core.longpaths": "true", "push.default": "nothing", "user.name": "docs-history", "user.email": "docs-history@localhost" };
  for (const [key, value] of Object.entries(settings)) git(["config", key, value]);
  fs.mkdirSync(path.join(HISTORY, "info"), { recursive: true });
  fs.writeFileSync(path.join(HISTORY, "info", "exclude"), `# Written by docs-history init.\n${EXCLUDE.join("\n")}\n`);
  save();
  if (git(["remote"]).trim()) console.log("  WARN  the history of ~/docs has a remote, and it is meant to stay on this computer; remove it with git -C ~/docs remote remove <name>");
  else console.log(`  ${fresh ? "SET " : "OK  "}  ~/docs keeps older versions in ~/.local/state/docs-history`);
}

function main(command) {
  if (command === "hook") {
    // A failed save must never reach the turn it follows, and the next one takes what it missed.
    try { if (isSetUp() && fs.existsSync(DOCS)) save(JSON.parse(fs.readFileSync(0, "utf8"))); } catch {}
    return 0;
  }
  if (command !== "init" && command !== "save") {
    console.error("usage: docs-history init | save | hook");
    return 64;
  }
  try {
    if (command === "init") init();
    else if (!isSetUp()) throw new Error("no history yet, so run docs-history init");
    else save();
    return 0;
  } catch (err) {
    const why = err.code === "ENOENT" && err.syscall?.startsWith("spawn") ? "git is missing" : (err.stderr || err.message).trim().split("\n")[0];
    if (command === "init") console.log(`  WARN  ~/docs history: ${why}`);
    else console.error(`docs-history: ${why}`);
    return 1;
  }
}

process.exitCode = main(process.argv[2]);
