#!/usr/bin/env node
// docs-history: keeps older versions of the docs in ~/docs, in a git history on this computer. docs-backup
// sends a copy of the docs to GitHub once a day, only where that was switched on by hand.
//
//   docs-history init    sets the history up and saves; the installer runs it
//   docs-history save    saves what changed, and says why when it can't
//   docs-history hook [harness]
//                        the same at the end of a turn: reads the hook's JSON, prints nothing, exits 0
//   docs-history check   at the end of a Codex turn: tells Codex what a doc it wrote breaks (codex-docs.mjs), and exits 0
//   docs-history trim [--dry-run]
//                        drops pictures that were replaced or deleted over a month ago, or only lists them,
//                        and tidies git's files. A part of `daily`.
//   docs-history updates works out what was new in each doc at every save, from the history, and keeps it beside that for the Docs
//                        page. A save keeps it up from there, and init does it when it's missing.
//   docs-history daily   waits until nobody is at the computer (when-away.mjs), then packs the pictures in ~/docs tighter, once the
//                        ones they were are saved here, sends docs-backup's copy, and trims. The hook starts it once a day.
//
// Read an older version with plain git: `git -C ~/docs log -- <task>/plan.md`, then
// `git -C ~/docs show <commit>:<task>/plan.md`.
//
// The history sits in ~/.local/state/docs-history and ~/docs holds only a .git file naming it. The
// Docs page watches ~/docs and all below it, so a .git folder there would reload it on every save.
import { execFile, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { answerTo } from "./codex-docs.mjs";
import { sendJob } from "./docs-backup.mjs";
import { countJob } from "./disk-care.mjs";
import { packJob } from "./docs-pictures.mjs";
import { replaceFile } from "./replace-file.mjs";
import { titleIn, transcriptTail } from "./transcript.mjs";
import { isDue, runWhenAway } from "./when-away.mjs";
import { UPDATES, linesIn, recordIn, withSave, written } from "../herdr-app/shared/doc-updates.js";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a gh.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";
process.umask(0o077); // Another account on a Mac or Linux has no business in what this writes.

const DOCS = path.join(os.homedir(), "docs");
const HISTORY = path.join(os.homedir(), ".local", "state", "docs-history");
const PHOTO_STATE = process.env.XDG_STATE_HOME || path.dirname(HISTORY);
const POINTER = path.join(DOCS, ".git");

// Past this a file is left out, since every version of it would be kept whole.
const MAX_BYTES = 10 * 1024 * 1024;
// Videos are big, and recorded again rather than read back. A phone's copy of a doc (phone-doc.mjs) is made again from the doc.
const EXCLUDE = ["node_modules/", "/phone/", "*.mp4", "*.webm", "*.mov"];

// Pictures were nearly all of its size in the first days, at over 100 MB a day (2026-12-21), so an older
// one goes, while the words stay for good. One still in ~/docs, or that was until lately, stays too.
const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|bmp|heic|tiff?)"?$/i;
const PICTURE_MS = 31 * 24 * 60 * 60_000;
const TRIM_EVERY_MS = 24 * 60 * 60_000;
const TRIMMED = path.join(HISTORY, "docs-history.trimmed"); // Its time is when the last daily one began.
const WAITING = path.join(HISTORY, "docs-history.waiting");

// How long a save waits for another one, or for a git command of the user's.
const WAIT_MS = Number(process.env.DOCS_HISTORY_WAIT_MS) || 10_000; // The tests that wait it out make it shorter.
// A lock older than this was left by a save that was killed, since no save takes near as long.
const STALE_MS = 5 * 60_000;
// A lock of git's own with no killed save's lock beside it may be a git command of the user's, waiting
// in an editor. Past this it was left behind, and keeping it would stop the history unseen.
const GIT_STALE_MS = 24 * 60 * 60_000;

// The user's git settings stay out of it: signing could ask for a passphrase, hooks could refuse,
// and fsmonitor would leave a process running. So do GIT_DIR and the like from a calling git.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith("GIT_")));
Object.assign(ENV, { GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" });

let gitKilled = false; // Whether a git command ran out of time, which on Windows leaves its lock behind.

function run(args, { input = "", env = {}, cwd, encoding = "utf8", timeout = 60_000 } = {}) {
  try {
    return execFileSync("git", args, {
      input,
      cwd,
      encoding,
      env: { ...ENV, ...env },
      windowsHide: true,
      timeout,
      maxBuffer: 256 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (err) {
    if (err.code === "ETIMEDOUT") gitKilled = true;
    throw err;
  }
}
// Always from ~/docs, since git reads the paths a save hands it from the folder it runs in.
const git = (args, input, options) =>
  run(args, {
    ...options,
    input,
    cwd: DOCS,
    env: { GIT_DIR: HISTORY, GIT_WORK_TREE: DOCS, GIT_LITERAL_PATHSPECS: "1" },
  });

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const age = (file) => {
  try {
    return Date.now() - fs.statSync(file).mtimeMs;
  } catch {
    return 0;
  }
};
const isSetUp = () => fs.existsSync(path.join(HISTORY, "HEAD"));

// Paths that differ from the last save, leaving out what is too big and, as a path ending in a
// slash, a git repo someone put in ~/docs, which git can't store the files of.
function changedPaths() {
  const entries = git([
    "status",
    "--porcelain",
    "-z",
    "--no-renames",
    "--untracked-files=all",
    "--ignore-submodules=all",
  ]).split("\0");
  return entries
    .filter(Boolean)
    .map((entry) => entry.slice(3))
    .filter((file) => {
      if (file.endsWith("/")) return false;
      const stat = fs.statSync(path.join(DOCS, file), { throwIfNoEntry: false });
      // No file there is one that was deleted. A folder is a repo where a doc was: once taken in, git would never look there again.
      return !stat || (!stat.isDirectory() && stat.size <= MAX_BYTES);
    });
}

// Makes a lock file holding `token`. False when there is one already.
function take(file, token) {
  try {
    fs.writeFileSync(file, token, { flag: "wx" });
    return true;
  } catch (err) {
    // Windows answers EPERM for a file another process is just deleting.
    if (err.code !== "EEXIST" && err.code !== "EPERM") throw err;
    return false;
  }
}

// How long after its own lock a save can still make one of git's.
const SAVE_MS = 2 * 60_000;

const madeAt = (file) => {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return NaN;
  }
};
const GIT_LOCKS = ["index.lock", "HEAD.lock", "refs/heads/main.lock", "packed-refs.lock"].map((name) =>
  path.join(HISTORY, name),
);
const clearOlder = (files, ms) =>
  files.filter((file) => age(file) > ms).forEach((file) => fs.rmSync(file, { force: true }));

// Clears the lock a killed save left, after the locks its git command left. Two saves can find the
// same old one, and the slower would then remove the lock the faster has just made, so each looks
// again while it alone may clear.
function clearOld(lock, token) {
  const clearing = `${lock}.clearing`;
  if (!take(clearing, token)) {
    if (age(clearing) > STALE_MS) fs.rmSync(clearing, { force: true });
    return;
  }
  try {
    if (age(lock) <= STALE_MS) return;
    // The killed save made its git locks just after its own, which stays as the sign of it until they
    // go. Any other is a git command of the user's.
    const its = GIT_LOCKS.filter((file) => {
      const after = madeAt(file) - madeAt(lock);
      return after > -1000 && after < SAVE_MS;
    });
    clearOlder(its, STALE_MS);
    if (its.some((file) => fs.existsSync(file))) return;
    fs.rmSync(lock, { force: true });
  } finally {
    fs.rmSync(clearing, { force: true });
  }
}

// Runs `work` as the only save on this computer. False when another one held on for too long.
function alone(work) {
  const lock = path.join(HISTORY, "docs-history.lock"),
    token = randomUUID();
  for (const deadline = Date.now() + WAIT_MS; !take(lock, token); sleep(50)) {
    if (age(lock) > STALE_MS) {
      clearOld(lock, token);
      if (take(lock, token)) break;
    }
    if (Date.now() > deadline) return false;
  }
  try {
    clearOlder(GIT_LOCKS, GIT_STALE_MS);
    work();
    return true;
  } finally {
    // One that took this long may have been cleared as old, and the lock is then another save's.
    let holder;
    try {
      holder = fs.readFileSync(lock, "utf8");
    } catch {}
    // Kept after a killed git command, so a later save clears that command's lock along with it.
    if (holder === token && !gitKilled) fs.rmSync(lock, { force: true });
  }
}

const locked = (err) => /\.lock'?: File exists/.test(err.stderr ?? "");

// A git command of the user's holds git's own lock for a moment, so one that fails on it is tried again.
function patiently(work) {
  for (const deadline = Date.now() + WAIT_MS; ; sleep(100)) {
    try {
      return work();
    } catch (err) {
      if (!locked(err) || Date.now() > deadline) throw err;
    }
  }
}

const stage = (files) =>
  patiently(() => git(["add", "--all", "--pathspec-from-file=-", "--pathspec-file-nul"], files.join("\0")));

// Whether a file is still there. Its folder says so even for one that can't be opened.
function listed(file) {
  const full = path.join(DOCS, file);
  try {
    return fs.readdirSync(path.dirname(full)).includes(path.basename(full));
  } catch {
    return false;
  }
}

// Commits these files, and gives back the ones git couldn't read.
let saved = []; // What this save has committed, for the list of what was new.
function commit(files, message) {
  const unread = [];
  try {
    stage(files);
  } catch (err) {
    if (locked(err)) throw err;
    // One file can fail them all, like one that is gone again, one another program has locked, or
    // one named `nul` on Windows, so the rest go in one at a time.
    for (const file of files) {
      try {
        stage([file]);
      } catch {
        if (listed(file)) unread.push(file);
      }
    }
  }
  const fields = git(["diff", "--cached", "--name-status", "--no-renames", "-z"]).split("\0");
  const staged = [];
  for (let i = 0; i + 1 < fields.length; i += 2)
    staged.push({ did: { A: "added", D: "deleted" }[fields[i]] ?? "changed", file: fields[i + 1] });
  if (staged.length) {
    patiently(() => git(["commit", "--quiet", "--file=-"], message(staged)));
    saved.push(...staged.map(({ file }) => file));
  }
  return unread;
}

// What a save says: the docs first, since `git log -- <doc>` shows this line for each version.
function says(staged, by, session) {
  const did = staged.every((one) => one.did === staged[0].did) ? staged[0].did : "changed";
  const more = staged.length > 1 ? ` and ${staged.length - 1} more` : "";
  return [
    `${staged[0].file}${more} ${did}${by}`,
    "",
    ...staged.map((one) => `${one.did} ${one.file}`),
    ...(session ? ["", session] : []),
  ].join("\n");
}

// ---- what was new in each doc, for the Docs page

const TOLD = path.join(HISTORY, UPDATES);
// Today is a new page each day, and it's saved with every line of the activity log.
const isTold = (file) => /\.md$/i.test(file) && !file.startsWith("today/");

function toldSoFar() {
  try {
    const lines = linesIn(fs.readFileSync(TOLD, "utf8"));
    return lines && Object.fromEntries([...lines].map(([file, line]) => [file, recordIn(line)]));
  } catch {
    return null; // None yet, or not whole.
  }
}
function tell(docs) {
  const next = `${TOLD}.${process.pid}.next`;
  try {
    fs.writeFileSync(next, written(docs));
    replaceFile(next, TOLD);
  } finally {
    fs.rmSync(next, { force: true });
  }
}

// Right after a save, with its lock. One that finds no list leaves it to init, since all of it takes seconds.
function tellSaved(files) {
  const its = files.filter(isTold),
    docs = its.length && toldSoFar();
  if (!docs) return;
  const changed = its.map((file) => {
    try {
      return { file, text: fs.readFileSync(path.join(DOCS, file), "utf8") };
    } catch {
      return { file, text: null };
    }
  });
  tell(withSave(docs, changed, Date.now()));
}

// All of it, from every version. Git says only what each save changed, a tenth of the bytes of all versions, so the texts are put together from that.
function tellAll() {
  if (!git(["for-each-ref", "refs/heads/main"]).trim()) return tell({}); // With no doc yet, nothing was ever saved.
  const out = run(
    [
      "-c",
      "core.quotepath=off",
      "log",
      "--reverse",
      "--first-parent",
      "-m",
      "--root",
      "--no-renames",
      "--no-color",
    ].concat(
      ["--no-ext-diff", "--format=%x01%ct", "-p", "-U0", "refs/heads/main", "--", "*.md"], // The one command here with a pattern.
    ),
    { cwd: DOCS, env: { GIT_DIR: HISTORY, GIT_WORK_TREE: DOCS } },
  );
  const texts = new Map();
  let docs = {},
    last = { at: 0, was: {}, changed: [] };
  for (const save of out.split(/^\x01(?=\d+$)/m).slice(1)) {
    const at = Number.parseInt(save, 10) * 1000,
      changed = [];
    for (const part of save.split(/^diff --git /m).slice(1)) {
      const { file, isGone, text } = patched(part, texts);
      if (!file) continue;
      if (isGone) texts.delete(file);
      else texts.set(file, text);
      if (isTold(file)) changed.push({ file, text: isGone ? null : text.join("\n") });
    }
    // The two commits of one save, with a moved doc's new place in one and its old one gone in the other. What the later one says of a file holds.
    const goes = (those) => those.some(({ file, text }) => text === null && last.was[file]),
      comes = (those) => those.some(({ file, text }) => text !== null && !last.was[file]),
      isMoved =
        at - last.at < SAVE_MS && ((goes(changed) && comes(last.changed)) || (goes(last.changed) && comes(changed)));
    last = isMoved
      ? { ...last, changed: [...new Map([...last.changed, ...changed].map((one) => [one.file, one])).values()] }
      : { at, was: docs, changed };
    docs = withSave(last.was, last.changed, last.at);
  }
  tell(docs);
}
// One file of a save as git shows it: { file, isGone, text }, the lines it has after it.
function patched(part, texts) {
  const nameIn = (mark) => new RegExp(`^${mark} "?[ab]/(.+?)"?\\t?$`, "m").exec(part)?.[1],
    file = nameIn("\\+\\+\\+") ?? nameIn("---");
  if (!file) return {}; // Nothing in it changed, or it isn't text.
  const isGone = /^\+\+\+ \/dev\/null$/m.test(part),
    lines = isGone ? [] : [...(texts.get(file) ?? [])];
  let put = -1; // Until the first change, its lines are git's own.
  for (const line of part.split("\n")) {
    const [, taken = 1, at, added = 1] = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line) ?? [];
    if (at !== undefined) {
      // With no line of its own it names the one before it.
      put = Number(at) - (Number(added) ? 1 : 0);
      if (!isGone) lines.splice(put, Number(taken));
    } else if (put >= 0 && line[0] === "+" && !isGone) lines.splice(put++, 0, line.slice(1));
  }
  return { file, isGone, text: lines };
}

// The hook's session: its name, a line to find it by, and whether it changed a doc in the turn that ended.
function sessionOf(hook) {
  const lines = transcriptTail(hook.transcript_path);
  const title = hook.name || titleIn(lines);
  const harness = hook.harness ?? "Claude Code",
    folder = hook.cwd ? path.basename(hook.cwd) : "";
  const name = String(title || `a ${harness} session${folder ? ` in ${folder}` : ""}`)
    .replace(/\s+/g, " ")
    .slice(0, 60);
  const wrote = turnWrites(lines);
  return {
    name,
    line: `Session: ${hook.session_id ?? "unknown"} (${harness}${hook.cwd ? `, in ${hook.cwd}` : ""})`,
    changed: (file) => wrote.has(key(path.join(DOCS, file))),
  };
}

// One spelling for a path, since Windows takes either slash and any case.
const key = (file) => {
  const full = path.resolve(file);
  return process.platform === "win32" ? full.toLowerCase() : full;
};

// The files the last turn wrote with an edit tool, by the edits whose result says they worked. A
// command that names a doc may only read it, so what a script drew isn't in here.
function turnWrites(lines) {
  const wrote = new Set(),
    worked = new Set();
  let opened = false;
  for (const line of lines.toReversed()) {
    if (!/"tool_use"|"type":"user"|"stop_reason":"(end_turn|stop_sequence)"/.test(line)) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    } // The tail starts in the middle of a line.
    const content = entry.message?.content;
    if (entry.type === "user" && startsTurn(entry, content)) break;
    // A system note can open a turn too, so a finished reply before any user entry ends the scan.
    if (opened && ["end_turn", "stop_sequence"].includes(entry.message?.stop_reason)) break;
    opened ||= entry.type === "user";
    if (!Array.isArray(content)) continue;
    // Read backwards, so a result comes before the edit it answers.
    for (const part of content) if (part.type === "tool_result" && !part.is_error) worked.add(part.tool_use_id);
    if (entry.type !== "assistant") continue;
    for (const part of content) {
      const file = part.input?.file_path ?? part.input?.notebook_path;
      if (
        part.type === "tool_use" &&
        worked.has(part.id) &&
        ["Write", "Edit", "NotebookEdit"].includes(part.name) &&
        typeof file === "string"
      )
        wrote.add(key(file));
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
  const session = hook && sessionOf(hook),
    unread = [];
  const done = alone(() => {
    saved = [];
    try {
      return commits();
    } finally {
      try {
        tellSaved(saved); // Once for all of it, since a doc's move can be half in each of two commits.
      } catch {} // The docs are saved, which is what counts, and `updates` can work it out again.
    }
  });
  function commits() {
    // A save that was killed can leave files staged, which would go in under this session's name.
    patiently(() => git(["reset", "--quiet"]));
    const files = changedPaths(); // The save this one waited for may have taken them.
    const first =
      !fs.existsSync(path.join(HISTORY, "refs", "heads", "main")) && !fs.existsSync(path.join(HISTORY, "packed-refs"));
    if (!session)
      return (
        files.length &&
        unread.push(
          ...commit(
            files,
            first
              ? () => "The docs as they were when this history began"
              : (staged) => says(staged, ", by hand or by a session that didn't save"),
          ),
        )
      );
    const own = files.filter(session.changed),
      others = files.filter((file) => !session.changed(file));
    if (own.length) unread.push(...commit(own, (staged) => says(staged, ` by ${session.name}`, session.line)));
    // Sessions work at once, so a turn that ends often finds a doc another one is still writing, and
    // OpenCode gives no transcript to tell by. This says only what is known.
    if (others.length)
      unread.push(
        ...commit(others, (staged) => says(staged, `, saved when ${session.name} finished a turn`, session.line)),
      );
  }
  if (!done) throw new Error("another save is still running, so the next one takes these docs");
  if (unread.length)
    throw Object.assign(new Error(`everything is saved but ${unread.join(", ")}, which git can't read`), {
      isRestSaved: true,
    });
}

// Every commit as git's fast-export writes it, the oldest first: `text` up to its message, when it was
// made, and a line for each file it changed. Read as latin1, so a message's length in bytes is its length here.
function exported() {
  const stream = git(["fast-export", "--no-data", `--refspec=refs/heads/main:${REWRITTEN}`, "refs/heads/main"], "", {
    encoding: "latin1",
  });
  const commits = [];
  let first = "";
  for (let at = 0; at < stream.length;) {
    const end = stream.indexOf("\n", at) + 1 || stream.length,
      line = stream.slice(at, end);
    at = end;
    if (line.startsWith("commit ")) commits.push({ text: first + line, at: 0, changes: [] });
    const commit = commits.at(-1);
    if (!commit) {
      first += line;
      continue;
    }
    if (/^[MD] /.test(line)) {
      commit.changes.push(line.trimEnd());
      continue;
    }
    if (line === "\n" || line.startsWith("commit ")) continue; // The blank one ends a commit.
    if (line.startsWith("merge ")) commit.merges = true;
    if (line.startsWith("committer ")) commit.at = Number(/ (\d+) [+-]\d{4}$/.exec(line.trimEnd())?.[1]) * 1000;
    commit.text += line;
    // A message can hold a line that looks like any of these, so it is stepped over whole.
    const message = Number(/^data (\d+)$/.exec(line.trimEnd())?.[1] ?? 0);
    commit.text += stream.slice(at, at + message);
    at += message;
  }
  return commits;
}

const added = (change) => {
  const [, blob, file] = /^M \d+ ([0-9a-f]+) (.+)$/.exec(change) ?? [];
  return blob ? { blob, file } : null;
};

// The picture versions that were already replaced or deleted a month ago, each { blob, file, at }.
function oldPictures(commits, now = Date.now()) {
  // A save never merges. In a history someone merged by hand, the docs of a month ago can't be read off in order.
  if (commits.some((commit) => commit.merges)) return [];
  // The docs as they were a month ago: up to the first newer commit, so one made with a wrong clock can't move it later.
  const newer = commits.findIndex((commit) => !(commit.at <= now - PICTURE_MS)),
    then = (newer < 0 ? commits.length : newer) - 1;
  const files = new Map(),
    old = [];
  for (const { at, changes } of commits.slice(0, then + 1))
    for (const change of changes) {
      const one = added(change);
      if (!one) files.delete(change.slice(2));
      else {
        files.set(one.file, one.blob);
        if (PICTURE.test(one.file)) old.push({ ...one, at });
      }
    }
  // Git keeps one copy of files with the same bytes, so a doc's words can be a picture's too, as two empty files are.
  const words = commits.flatMap(({ changes }) =>
    changes
      .map(added)
      .filter((one) => one && !PICTURE.test(one.file))
      .map((one) => one.blob),
  );
  const kept = new Set([
    ...files.values(),
    ...words,
    ...commits.slice(then + 1).flatMap(({ changes }) => changes.map((change) => added(change)?.blob)),
  ]);
  return old.filter((one) => !kept.has(one.blob));
}

const REWRITTEN = "refs/docs-history/trimmed";

// Writes the history again without these pictures. The new one has to end on the very same docs with every
// change to the words in it, and it takes the old one's place in one step, so a trim that is stopped
// anywhere leaves a whole history behind.
function rewriteWithout(commits, blobs) {
  // Deletes go first, since git deletes a file by its name even where a folder has just taken that name.
  const rewritten = (changes) =>
    changes
      .map((change) => {
        const one = added(change);
        return one && blobs.has(one.blob) ? `D ${one.file}` : change;
      })
      .sort((a, b) => (b[0] === "D") - (a[0] === "D"));
  const text = commits
    .map(
      ({ text, changes }) =>
        `${text}${rewritten(changes)
          .map((change) => `${change}\n`)
          .join("")}\n`,
    )
    .join("");
  const words = (of) =>
    git(["log", "--raw", "--no-renames", "--no-abbrev", "--format=%ct", of])
      .split("\n")
      .filter((line) => line && !PICTURE.test(line))
      .join("\n");
  const was = git(["rev-parse", "refs/heads/main"]).trim();
  try {
    git(["fast-import", "--quiet", "--force"], Buffer.from(text, "latin1"));
    const same = (what, of) => git([...what, REWRITTEN]) === git([...what, of]);
    if (
      !same(["log", "-1", "--format=%T"], was) ||
      !same(["rev-list", "--count"], was) ||
      words(REWRITTEN) !== words(was)
    )
      throw new Error("the shorter history didn't match the docs, so nothing was dropped");
    patiently(() => git(["update-ref", "-m", "trim", "refs/heads/main", REWRITTEN, was]));
    // Both would keep the old history, and the pictures with it.
    patiently(() => git(["reflog", "expire", "--expire=now", "HEAD", "refs/heads/main"]));
    fs.rmSync(path.join(HISTORY, "ORIG_HEAD"), { force: true });
  } finally {
    patiently(() => git(["update-ref", "-d", REWRITTEN]));
  }
}

const megabytes = (bytes) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

function trim(dry) {
  let old = [];
  const look = () => {
    const commits = exported();
    old = oldPictures(commits);
    return commits;
  };
  if (dry) look();
  else if (
    !alone(() => {
      const commits = look();
      if (old.length) rewriteWithout(commits, new Set(old.map((one) => one.blob)));
    })
  )
    throw new Error("a save is still running, so nothing was dropped");
  const blobs = [...new Set(old.map((one) => one.blob))];
  // The daily tidying a save no longer stops for. Git does it only once there are enough loose files to be worth it.
  if (!dry && !blobs.length)
    git(["-c", "gc.autoDetach=false", "gc", "--quiet", "--auto"], "", { timeout: 15 * 60_000 });
  if (!blobs.length) return console.log("No picture was replaced or deleted over a month ago, so nothing goes.");
  const size = new Map(
    git(["cat-file", "--batch-check=%(objectname) %(objectsize)"], blobs.join("\n"))
      .trim()
      .split("\n")
      .map((line) => line.split(" ")),
  );
  if (dry)
    for (const { blob, file, at } of old)
      console.log(`${new Date(at).toLocaleDateString("en-CA")}  ${megabytes(size.get(blob)).padStart(8)}  ${file}`);
  // Git frees the space itself. It passes over what is under an hour old, which a save may just be
  // writing, so this needs no lock, and it can take minutes.
  else git(["gc", "--quiet", "--prune=1.hour.ago"], "", { timeout: 15 * 60_000 });
  const total = megabytes(blobs.reduce((sum, blob) => sum + Number(size.get(blob)), 0));
  console.log(
    `${dry ? "Would drop" : "Dropped"} ${blobs.length} picture${blobs.length === 1 ? "" : "s"} replaced or deleted over a month ago, ${total}.`,
  );
}

// The daily jobs, in their order: a picture is packed before it's sent. Each runs in a program of its own, so the waiter goes on
// saying that it's there. The first trim comes a day after the first save, when a new history has nothing old yet.
const JOBS = [
  packJob({
    // Only ever after a save, so the picture as it was stays readable here for a month.
    around: async (work) => {
      try {
        save();
      } catch (err) {
        if (!err.isRestSaved) throw err; // Packing can't read that one either.
      }
      const done = await work();
      try {
        save();
      } catch {} // The next turn to end does it.
      return done;
    },
  }),
  sendJob,
  // Separate records: these pictures never go through Docs history or backup.
  packJob({
    photos: true,
    docs: path.join(PHOTO_STATE, "herdr-photos"),
    state: path.join(PHOTO_STATE, "herdr-photo-packing"),
  }),
  {
    due() {
      if (fs.existsSync(TRIMMED)) return fs.statSync(TRIMMED).mtimeMs + TRIM_EVERY_MS;
      fs.writeFileSync(TRIMMED, "");
      return Infinity;
    },
    run() {
      fs.writeFileSync(TRIMMED, "");
      return promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), "trim"], { windowsHide: true });
    },
  },
  countJob(), // Last, since the others change what it counts.
];
function startDaily() {
  if (!isDue(JOBS, { waiting: WAITING })) return;
  spawn(process.execPath, [fileURLToPath(import.meta.url), "daily"], {
    cwd: HISTORY,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref(); // In its own folder, or the session's couldn't be removed.
}
async function daily() {
  os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL); // What it starts has it too.
  await runWhenAway(JOBS, { waiting: WAITING });
}

// A path with its links followed, as far down as it exists, since a history that was deleted still
// has to match the way git wrote it.
function real(file) {
  const full = path.resolve(file),
    parent = path.dirname(full);
  try {
    return fs.realpathSync.native(full);
  } catch {
    return parent === full ? full : path.join(real(parent), path.basename(full));
  }
}

// Whether ~/docs is a git repo other than this history's, whose files a save must not take. One with
// no .git at all is still the docs, and the next init connects it again.
function isAnotherRepo() {
  if (!fs.existsSync(POINTER)) return false;
  const target = fs.statSync(POINTER).isFile()
    ? fs.readFileSync(POINTER, "utf8").match(/^gitdir: (.+?)\s*$/)?.[1]
    : null;
  return !target || real(path.resolve(DOCS, target)) !== real(HISTORY);
}

function init() {
  if (isAnotherRepo()) {
    console.log("  WARN  ~/docs is already a git repo of its own, so it was left alone and keeps no automatic history");
    return;
  }
  // One that names a history that is gone, which git refuses to start over.
  if (fs.existsSync(POINTER) && !isSetUp()) fs.rmSync(POINTER);
  fs.mkdirSync(DOCS, { recursive: true });
  fs.mkdirSync(path.dirname(HISTORY), { recursive: true });
  const fresh = !isSetUp();
  if (fresh || !fs.existsSync(POINTER))
    run(["init", "--quiet", "--template=", "--initial-branch=main", `--separate-git-dir=${HISTORY}`, DOCS]);
  // Kept in the history's own settings, so a git command typed in ~/docs sees the files the same way.
  // Git would tidy the history in the middle of a save once it has about 6,700 loose files. On Windows the save waits for
  // that, and at 80 seconds (2026-12-22) it outlasts the minute a save has, so the daily trim does it instead.
  // Git reads your ignore list from ~/.config/git/ignore even with no settings of yours, and would skip a doc it names.
  const settings = {
    "core.autocrlf": "false",
    "core.excludesFile": "",
    "core.fsmonitor": "false",
    "core.longpaths": "true",
    "maintenance.auto": "false",
    "push.default": "nothing",
    "user.name": "docs-history",
    "user.email": "docs-history@localhost",
  };
  for (const [key, value] of Object.entries(settings)) git(["config", key, value]);
  fs.mkdirSync(path.join(HISTORY, "info"), { recursive: true });
  fs.writeFileSync(path.join(HISTORY, "info", "exclude"), `# Written by docs-history init.\n${EXCLUDE.join("\n")}\n`);
  save();
  if (!toldSoFar()) alone(tellAll);
  if (git(["remote"]).trim())
    console.log(
      "  WARN  the history of ~/docs has a remote, and it is meant to stay on this computer; remove it with git -C ~/docs remote remove <name>",
    );
  else console.log(`  ${fresh ? "SET " : "OK  "}  ~/docs keeps older versions in ~/.local/state/docs-history`);
}

// The last of what went wrong at a turn's end, where nobody sees it.
const FAILURES = path.join(HISTORY, "docs-history.failures"),
  FAILURES_KEPT = 100;
function noteFailure(command, err) {
  try {
    // Added in one step, since two turns can end at once. Only a long one is written again.
    fs.appendFileSync(FAILURES, `${new Date().toISOString()} ${command}: ${reasonOf(err)}\n`);
    const lines = fs.readFileSync(FAILURES, "utf8").trimEnd().split("\n");
    if (lines.length > 2 * FAILURES_KEPT) fs.writeFileSync(FAILURES, `${lines.slice(-FAILURES_KEPT).join("\n")}\n`);
  } catch {}
}
const reasonOf = (err) =>
  err.code === "ENOENT" && err.syscall?.startsWith("spawn")
    ? `${path.parse(err.path ?? "git").name} is missing`
    : (err.stderr || err.message).trim().split("\n")[0];

async function main(command, option) {
  if (command === "hook" || command === "check") {
    // A failure must never reach the turn it follows, and the next save takes what this one missed.
    try {
      if (isSetUp() && fs.existsSync(DOCS) && !isAnotherRepo()) {
        const hook = JSON.parse(fs.readFileSync(0, "utf8"));
        if (command === "check")
          process.stdout.write(answerTo(hook, DOCS, { note: (err) => noteFailure(command, err) }));
        else
          try {
            save(option ? { ...hook, harness: option } : hook);
          } finally {
            startDaily();
          }
      }
    } catch (err) {
      noteFailure(command, err);
    }
    return 0;
  }
  const dry = command === "trim" && option === "--dry-run";
  if (!["init", "save", "trim", "updates", "daily"].includes(command) || (option !== undefined && !dry)) {
    console.error("usage: docs-history init | save | hook [harness] | check | trim [--dry-run] | updates | daily");
    return 64;
  }
  try {
    if (command === "init") init();
    else if (!isSetUp()) throw new Error("no history yet, so run docs-history init");
    else if (!fs.existsSync(DOCS)) throw new Error("there is no ~/docs to save");
    else if (isAnotherRepo()) throw new Error("~/docs is a git repo of its own, so its files stay out of this history");
    else if (command === "trim") trim(dry);
    else if (command === "updates") {
      if (!alone(tellAll)) throw new Error("a save is still running, so try again");
    } else if (command === "daily") await daily();
    else save();
    return 0;
  } catch (err) {
    const why = reasonOf(err);
    if (command === "init") console.log(`  WARN  ~/docs history: ${why}`);
    else console.error(`docs-history: ${why}`);
    return 1;
  }
}

process.exitCode = await main(process.argv[2], process.argv[3]);
