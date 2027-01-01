#!/usr/bin/env node
// docs-backup: a second copy of ~/docs, of Claude Code's memory notes, and of the activity log and HQ's notes, in one
// private GitHub repo.
//
//   docs-backup on <owner/repo>   switches it on for this computer, once GitHub says the repo is private
//   docs-backup off               switches it off here; what was sent stays on GitHub
//   docs-backup preview           names what the next send would change on GitHub and what it holds back, and sends nothing
//   docs-backup send              sends what's new now
//   docs-backup status            where it goes, when it last saved, and what stays off GitHub
//   docs-backup allow <file>      what looks like a secret in this file isn't one, so send it: docs/nav/plan.md
//   docs-backup start-over <branch>  sends docs, memory or state as it is now and drops that branch's older days on GitHub, which
//                                 is how something goes from them too. That can't be undone, so nothing else ever does it
//
// It's off on every computer until `on` is run there, since these dotfiles are on machines whose docs must
// never leave them. `on` writes down which computer it was run on, and so does each git folder it keeps, so a home
// folder copied to another one sends nothing from there, and says nothing in Herdr either. A repo that holds another
// computer's copy is refused, by `on` and by every send, before anything is sent.
//
// docs-history's hook starts `send` once a day, while nobody is at the computer (when-away.mjs). Each send adds one
// commit of the files as they are then to a git folder of its own, and pushes it: ~/docs to the branch `docs`,
// ~/.claude/projects/*/memory to `memory`, and to `state` what STATE below names of ~/.local/state. It doesn't send
// docs-history's commits, since those name every file and session, and the daily trim writes them again, which would
// send every picture again.
//
// To get them back on a new computer, before its installer runs:
//   git clone -c core.autocrlf=false -c core.longpaths=true -b docs https://github.com/<owner/repo> ~/docs && rm -rf ~/docs/.git
//   the same with `-b memory` into an empty folder, then copy the folders in it into ~/.claude/projects
//   the same with `-b state` into an empty folder, then copy the folders in it into ~/.local/state. `activity <day>`
//   reads the log then, and HQ its board and notes.
//
// What never goes, in files of ~/.local/state/docs-backup that stay on this computer:
//   left-out    a file or a folder a line: `docs/nav/plan.md`, `memory/<project>/memory/<note>.md` or
//               `state/hq/notes/<note>.md`. The same file under another name stays too, since HQ files its closes away,
//               also when the one on the list is an old copy, a package or a link, which never go by themselves.
//               Once in use, a missing or empty list stops the send. Write `// intentionally empty` alone to clear it.
//               A removed line still protects one successful send. Add a private note's new path before moving it.
//   ~/docs/phone stays here. The phone tools can make those files again.
//   work-words  a word or phrase a line, in any case and however its words are joined, or a /pattern/. A file with one in
//               it or in its name stays here. The log holds many entries in a file, so there only the entry stays, with
//               its later changes and its report. So does an entry that names a file on the left-out list, there or in its
//               report. HQ's notes aren't looked through for those names. A removed word protects one more successful send.
// Of the pictures, only those go that a doc, the log or one of HQ's notes names, since the rest are working shots, and nearly all of the
// repo's size is pictures (2026-12-25). A picture that only a drawn sheet's spec names stays, as does a sheet's light copy, which can be
// drawn again. All of them stay on this computer. A new one goes once it's packed tighter, with every pixel as it was, or as it is after
// three days (docs-pictures.mjs), so GitHub doesn't keep both.
//
// What was sent before any of that was known is out of the copy from the next send on, but not out of its older days on GitHub,
// which by then can be the only place that has a day of the log. `status` names what is still in them. All parts check
// file and folder names for ticket numbers. `state` also holds back what leak-check takes for an employer's, like a
// ticket's number, and what it can't check, like a picture; of those, GitHub keeps the version it had. An entry of the log
// with a ticket in it adds nothing more to what GitHub has of it, and one with a secret in a line only leaves that line out.
import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { isLightCopy } from "../herdr-app/shared/markdown.js";
import { FAILED, WAS, blobId, namer, notPacked } from "./docs-pictures.mjs";
import { hold, plainWhy, replaceFile } from "./replace-file.mjs";
import { SECRET_KINDS, scanText } from "./leak-check.mjs";
import { DAY_MS } from "./when-away.mjs";

// Windows looks for a program in the folder it starts in before PATH, and that can be a cloned repo with a gh.exe of its own.
process.env.NoDefaultCurrentDirectoryInExePath = "1";
process.umask(0o077); // Another account on a Mac or Linux has no business in what this writes.

const HERE = path.join(os.homedir(), ".local", "state", "docs-backup");
const at = (name) => path.join(HERE, name);
const ON = at("on.json"),
  TRIED = at("tried"),
  LAST = at("last.json"),
  TROUBLE = at("trouble.json"),
  LEGACY_LOCK = at("lock");
const LEFT_OUT = at("left-out"),
  ALLOWED = at("allowed.json"),
  KEPT = at("kept-out.json"),
  MATCHED = at("matched.json"),
  WORDS = at("work-words"),
  CHECKED = at("checked.json"),
  LOG_SEEN = at("log-seen.json"),
  LEFT_OUT_IDS = at("left-out-ids.json"),
  STILL = at("still-there.json"),
  HELD = at("held.json"),
  BIG = at("big");

// What goes of ~/.local/state: the activity log, what a new HQ needs, and the retro's trend. Old copies, locks and logs don't,
// and `status` lists them. A close is never an old copy, whatever it's called.
const STATE = ["activity", "hq/board.md", "hq/notes", "hq/closes", "hq/closes-archive", "retro/trend.md"];
const NOT_STATE = /(?:^|\/)memory-backup-[^/]*$|^(?!hq\/closes).*(?:-before-|\.bak\b)[^/]*$|\.(?:log|lock|pid|tmp)$/;
const REPORTS = "activity/reports/";
const LOG = /^activity\/[^/]+\.jsonl$/;

// The folders, and the branch each goes to. A `strict` one was never meant to be read by anyone else, so it's checked for more.
const PARTS = [
  { branch: "docs", dir: at("docs.git"), tree: path.join(os.homedir(), "docs") },
  { branch: "memory", dir: at("memory.git"), tree: path.join(os.homedir(), ".claude", "projects") },
  { branch: "state", dir: at("state.git"), tree: path.join(os.homedir(), ".local", "state"), strict: true },
];
const MAX_BYTES = 50 * 1024 * 1024; // GitHub warns over this, and refuses a push with a file over twice it.

const MUCH_KB = 4 * 1024 * 1024; // GitHub asks for a repo under 10 GB, and this leaves weeks to do something about it.

const AGAIN_MS = 2 * 60 * 60_000; // After one that failed.
const PUSH_MS = 40 * 60_000; // The first holds every picture.
const STALE_MS = 2 * PARTS.length * PUSH_MS + 10 * 60_000; // Longer than a sender and its Git children.

// The tests' stand-in for GitHub: a folder with the repos, and a gh.cjs that answers in place of `gh`.
const TEST = process.env.DOCS_BACKUP_TEST;

// As in docs-history: the user's own git settings and a calling git's variables stay out of it.
const ENV = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) => !key.toUpperCase().startsWith("GIT_") && key.toUpperCase() !== "GH_HOST",
  ),
);
Object.assign(ENV, {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_OPTIONAL_LOCKS: "0",
  GIT_TERMINAL_PROMPT: "0",
  LC_ALL: "C",
});
const SETTINGS = Object.entries({
  "core.autocrlf": "false",
  "core.excludesFile": "",
  "core.fsmonitor": "false",
  "core.fsync": "committed,reference",
  "core.longpaths": "true",
  "core.quotePath": "false",
  "user.name": "docs-backup",
  "user.email": "docs-backup@localhost",
}).flatMap(([key, value]) => ["-c", `${key}=${value}`]);

const run = (command, args, { input = "", encoding = "utf8", timeout = 5 * 60_000, ...options } = {}) => {
  try {
    return execFileSync(command, args, {
      input: Buffer.from(input),
      encoding,
      timeout,
      windowsHide: true,
      maxBuffer: 1024 * 1024 * 1024,
      env: ENV,
      stdio: ["pipe", "pipe", "pipe"],
      ...options,
    });
  } catch (error) {
    throw Object.assign(error, {
      command,
      asksGitHub: command === "gh" || args.some((arg) => /^(?:ls-remote|push)$/.test(arg)),
    });
  }
};
// From outside every tree, since inside one git takes a name to be in the folder it runs in, and `state` holds this folder.
const git = (part, args, options) =>
  run("git", [...SETTINGS, ...args], {
    cwd: os.homedir(),
    env: { ...ENV, GIT_DIR: part.dir, GIT_WORK_TREE: part.tree },
    ...options,
  });
const list = (text) => text.split("\0").filter(Boolean);

const json = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
// Whole or not at all, so one that was killed leaves the old one.
const save = (file, value) => {
  fs.writeFileSync(`${file}.new`, `${JSON.stringify(value, null, 2)}\n`, { flush: true });
  replaceFile(`${file}.new`, file);
};
// One that only this computer has and that says what must stay here, so a broken one can't pass for an empty one.
const mustRead = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw new Error(`${path.basename(file)} can't be read, so nothing was sent`);
  }
};
const entry = (file) => fs.lstatSync(file, { throwIfNoEntry: false });

// The daily job, for when-away.mjs.
export const sendJob = {
  due() {
    if (!fs.existsSync(ON)) return Infinity;
    if (!fs.existsSync(TRIED)) return fs.statSync(ON).mtimeMs;
    return fs.statSync(TRIED).mtimeMs + (fs.existsSync(TROUBLE) ? AGAIN_MS : DAY_MS);
  },
  run() {
    fs.writeFileSync(TRIED, "");
    return promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), "send"], {
      cwd: HERE,
      windowsHide: true,
    });
  },
};

// This computer's id. Where it can't be read, nothing says that this is the one it was switched on for.
function idHere() {
  try {
    return thisComputer();
  } catch {
    throw elsewhere("this computer's own id can't be read, so nothing was sent");
  }
}
// The id the system itself was given, which stays behind when a home folder is copied. Hashed, since only sameness counts.
function thisComputer() {
  const id =
    {
      win32: () =>
        /MachineGuid\s+REG_SZ\s+(\S+)/.exec(
          run("reg", ["query", String.raw`HKLM\SOFTWARE\Microsoft\Cryptography`, "/v", "MachineGuid"]),
        ),
      darwin: () =>
        /"IOPlatformUUID" = "([^"]+)"/.exec(run("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"])),
    }[process.platform]?.() ?? /^(\S+)/.exec(fs.readFileSync("/etc/machine-id", "utf8"));
  if (!id) throw new Error("no id");
  return createHash("sha256").update(id[1]).digest("hex");
}

// A home folder copied from another computer brings all of this along, and this computer never asked for a copy. So it's an
// error for whoever runs a command, and never a line in the Activity log.
const elsewhere = (why) => Object.assign(new Error(why), { elsewhere: true });

// Which computer a part's git folder was made on. It goes along when the folder is copied, so what another computer sent
// can't be taken for this one's and written over.
const madeOn = (part) => path.join(part.dir, "made-on");
function mustBeMine(id, adopt) {
  for (const part of PARTS.filter(({ dir }) => entry(path.join(dir, "HEAD")))) {
    if (adopt && !entry(madeOn(part))) fs.writeFileSync(madeOn(part), id, { flag: "wx" });
    if (!entry(madeOn(part)) || fs.readFileSync(madeOn(part), "utf8") !== id)
      throw elsewhere(
        `what ~/.local/state/docs-backup holds is another computer's, so nothing was sent; delete that folder to start one for this computer, in a repo of its own`,
      );
  }
}

// Asked before every push, since a repo can be made public later, and of github.com, where the push goes.
function mustBePrivate(repo) {
  const args = [
    "api",
    "--hostname",
    "github.com",
    `repos/${repo}`,
    "--jq",
    '"\\(.private and .visibility == "private") \\(.size)"',
  ];
  const says = (TEST ? createRequire(import.meta.url)(path.join(TEST, "gh.cjs"))(args) : run("gh", args)).trim();
  const [isPrivate, size] = says.split(" ");
  if (isPrivate !== "true") throw new Error(`GitHub doesn't say ${repo} is private, so nothing was sent to it`);
  return Number(size) || 0; // In KB.
}
const urlOf = (repo) => (TEST ? path.join(TEST, `${repo}.git`) : `https://github.com/${repo}.git`);
const SIGN_IN = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];

// What each branch on GitHub ends on, once it's sure that this computer sent every one of them.
function headsOn(repo) {
  const heads = Object.fromEntries(
    run(
      "git",
      [...SETTINGS, ...SIGN_IN, "ls-remote", urlOf(repo), ...PARTS.map((part) => `refs/heads/${part.branch}`)],
      { cwd: os.homedir() },
    )
      .split("\n")
      .filter(Boolean)
      .map((line) => line.split("\t").reverse())
      .map(([ref, id]) => [ref.replace("refs/heads/", ""), id]),
  );
  for (const part of PARTS.filter(({ branch }) => heads[branch]))
    try {
      git(part, ["cat-file", "-e", heads[part.branch]]);
    } catch (error) {
      if (damagedObject(error)) throw error;
      throw new Error(
        `the ${part.branch} branch on GitHub isn't from this computer, so it was left alone; each computer needs a repo of its own`,
      );
    }
  return heads;
}

// The left-out list. A line that can't be understood stops the send, since passing over it would send that very file.
const emptyList = "// intentionally empty";
function leftOut(used = false, numbers = new Map()) {
  let text = "";
  try {
    text = fs.readFileSync(LEFT_OUT, "utf8");
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  if (text.trim() === emptyList) return [];
  const lines = text.split(/\r?\n/).flatMap((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith("#")) return [];
    const file = line.replaceAll("\\", "/").replace(/\/+$/, "");
    if (!/^(?:docs|memory|state)(?:\/(?!\.{0,2}(?:\/|$))[^/*?]+)+$/.test(file))
      throw new Error(
        `the left-out list has a line that isn't the name of a file or folder in docs/, memory/ or state/ (line ${index + 1}), so nothing was sent`,
      );
    numbers.set(file, index + 1);
    return [file];
  });
  if (used && !lines.length)
    throw new Error(
      `the left-out list is missing or empty; restore it or write \`${emptyList}\` on a line by itself to clear it`,
    );
  return lines;
}
// Windows and macOS take a name in any case for the same file, and macOS can store an accent as a letter of its own.
const fold = (name) => name.normalize("NFC").toLowerCase();
const covers = (line, name) => fold(name) === fold(line) || fold(name).startsWith(`${fold(line)}/`);
const touches = (one, other) => covers(one, other) || covers(other, one);

// A rename on the same volume preserves the file's identity, even when its bytes change.
const noteId = (stat) => stat.ino && stat.birthtimeMs && `file:${stat.dev}:${stat.ino}:${stat.birthtimeMs}`;
const phone = (name) => covers("docs/phone", name);
function decision({ name, id, why, work, spare, waiting }, { lines, copies }) {
  if (phone(name)) return { action: "hold", why: "generated phone files" };
  if (lines.some((line) => covers(line, name))) return { action: "hold", why: "on the left-out list" };
  if (copies?.has(id)) return { action: "hold", why: "a copy of one on the left-out list" };
  if (work) return { action: "hold", why: work };
  if (spare) return { action: "hold", why: "no doc or log names it, or it can be drawn again" };
  if (waiting) return { action: "previous", why: "not packed yet" };
  if (why) return { action: "previous", why };
  return { action: "send", why: "ready to send" };
}

function listedFiles(lines) {
  return (lines.length ? PARTS_HERE() : []).flatMap((part) => {
    const { files, kept } = filesOf(part);
    return [...files.map((file) => ({ file })), ...kept].map(({ file, why }) => ({
      name: `${part.branch}/${file}`,
      at: path.join(part.tree, file),
      why,
    }));
  });
}

// The files these lines cover that the backup passes over, like an old copy, a package, a phone file or what a link leads to.
// None of them goes by itself, but the same bytes under another name would. `stop` is told which line can't be gone through and why.
function passedOver(files, lines, stop) {
  const found = [],
    done = new Set(),
    others = new Set(files.filter(({ why }) => !why).map(({ name }) => fold(name))),
    unseen = files.filter(({ why }) => why),
    roots = PARTS_HERE().map(({ tree }) => fs.realpathSync.native(tree));
  const walk = (name, at) => {
    const about = lines.filter((line) => touches(line, name)),
      covered = about.some((line) => covers(line, name));
    if (!about.length) return;
    // A package manager links to other projects of the backup, which aren't in this folder.
    const isPackage = /\/node_modules\//.test(name) && !about.some((line) => covers(name, line));
    try {
      const stat = entry(at);
      if (stat?.isSymbolicLink()) {
        const target = linkTarget(at),
          real = backupName(target),
          // Nothing there goes by its own name either, like the folder of packages that projects share.
          isUnseen = real && unseen.some(({ name: one }) => covers(one, real)),
          out = real && about.find((line) => !lines.some((one) => covers(one, throughLink(line, name, real))));
        if (!real || isUnseen) walk(name, target);
        else if (out && !isPackage) stop(out, LINKS_BACK);
      } else if (stat?.isDirectory()) {
        const real = fs.realpathSync.native(at);
        if (roots.some((root) => relativeTo(real, root) !== undefined))
          return (
            isPackage ||
            stop(about[0], "links to a folder with a whole backup folder in it; remove the link or the line")
          );
        // Links can lead around in a circle, or many times to one folder.
        const key = JSON.stringify([real, about]);
        if (covered && done.has(key)) return;
        if (covered) done.add(key);
        for (const one of fs.readdirSync(at)) walk(`${name}/${one}`, path.join(at, one));
      } else if (stat?.isFile() && covered && !others.has(fold(name))) found.push({ name, at, passed: true });
    } catch (error) {
      // Gone since, or a link to itself, which holds nothing.
      if (!error.code) throw error;
      if (!["ENOENT", "ELOOP"].includes(error.code)) stop(about[0], "has a folder or a link that can't be read");
    }
  };
  for (const { name, at, why } of files)
    if (why && why !== "can't be read" && !(why === "over 50 MB" && isTooBig(name, Infinity))) walk(name, at);
  // A line can cover more than the backup ever looks in, like `state/hq`.
  for (const line of lines) if (isAbove(line)) walk(line, onDisk(line));
  return found;
}
const isAbove = (line) =>
  line.startsWith("memory/")
    ? line.split("/").length === 2
    : STATE.some((root) => covers(line, `state/${root}`) && !covers(`state/${root}`, line));
const onDisk = (line) =>
  path.join(PARTS.find(({ branch }) => line.startsWith(`${branch}/`)).tree, line.slice(line.indexOf("/")));
// A file over the limit never goes, and neither can a copy of it, but for a picture, which is packed tighter first.
const isTooBig = (name, size) => size > MAX_BYTES && !/\.png$/i.test(name);
const LINKS_BACK = "links into a backup folder; list the real path instead or remove the link";
// Where a line leads once the link at `name` is followed to `real`.
const throughLink = (line, name, real) => real + (covers(name, line) ? line.slice(name.length) : "");

function linkTarget(at) {
  try {
    return fs.realpathSync.native(at);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return path.resolve(path.dirname(at), fs.readlinkSync(at));
  }
}
// A local drive and a share can still spell the same folder differently
// after realpath. Compare the folders themselves, in both directions.
function relativeTo(root, target) {
  const folder = fs.statSync(root, { bigint: true, throwIfNoEntry: false });
  if (!folder?.isDirectory()) return;
  let file = "";
  for (let at = target; ; at = path.dirname(at)) {
    const stat = fs.statSync(at, { bigint: true, throwIfNoEntry: false });
    if (stat && stat.dev === folder.dev && stat.ino === folder.ino) return file;
    if (path.dirname(at) === at) return;
    file = file ? `${path.basename(at)}/${file}` : path.basename(at);
  }
}
function backupName(target) {
  for (const { tree, branch } of PARTS_HERE()) {
    const file = relativeTo(fs.realpathSync.native(tree), target);
    if (file === undefined) continue;
    if (branch !== "state" || !file || STATE.some((root) => touches(root, file)))
      return file ? `${branch}/${file}` : branch;
  }
}

// Keep removed lines until a whole send has succeeded with them absent.
// A preview, a crash or a rejected push cannot spend that extra send.
function checkLeftOut({ preview = false } = {}) {
  const before = mustRead(MATCHED) ?? [],
    known = mustRead(LEFT_OUT_IDS) ?? {},
    numbers = new Map(),
    requested = leftOut(before.length || Object.keys(known).length || mustRead(CHECKED)?.hadList, numbers),
    delayed = mustRead(LAST)?.removed ?? [],
    removed = Object.keys(known).filter((line) => !requested.includes(line) && !delayed.includes(line)),
    lines = [...requested, ...removed],
    rules = rulesNow(),
    files = listedFiles(lines),
    guarded = [...lines, "docs/phone"],
    links = [];
  if (!lines.length) {
    const at = path.join(PARTS[0].tree, "phone");
    if (entry(at)?.isSymbolicLink()) files.push({ name: "docs/phone", at, why: "a link" });
  }
  const whichLine = (line) =>
    numbers.has(line)
      ? `left-out line ${numbers.get(line)}`
      : line === "docs/phone"
        ? "the phone folder"
        : "a line taken off the left-out list";
  for (const { name, at, why } of files) {
    if (why !== "a link" || !guarded.some((line) => touches(line, name))) continue;
    let target;
    try {
      target = linkTarget(at);
    } catch (error) {
      if (["ELOOP", "ENOENT"].includes(error.code)) continue; // One to itself, or nothing at all.
      throw error;
    }
    const real = backupName(target);
    if (phone(name) && PARTS_HERE().some(({ tree }) => relativeTo(target, fs.realpathSync.native(tree)) !== undefined))
      throw new Error(`the phone folder ${LINKS_BACK}, so nothing was sent`);
    for (const line of guarded) {
      if (!real || !touches(line, name)) continue;
      const resolved = throughLink(line, name, real);
      if (requested.some((current) => covers(current, resolved))) continue;
      throw new Error(`${whichLine(line)} ${LINKS_BACK}, so nothing was sent`);
    }
    links.push([name, target, real]);
  }
  const stop = (line, what) => {
    throw new Error(`${whichLine(line)} ${what}, so nothing was sent`);
  };
  const passed = passedOver(files, requested, stop),
    // What's known of a line that was taken off still holds for its last send, so nothing in there can stop that one.
    gone = [...new Set([...removed, ...Object.keys(known)])].filter((line) => !requested.includes(line));
  if (gone.length)
    for (const one of passedOver(files, gone, () => {}))
      if (!requested.some((line) => covers(line, one.name))) passed.push(one);
  for (const one of passed) files.push(one); // A folder of packages can have too many for one call.
  const matched = lines.filter(
      (line) => before.includes(line) || Object.hasOwn(known, line) || files.some(({ name }) => covers(line, name)),
    ),
    wrong = lines.find((line) => !matched.includes(line));
  if (wrong) throw new Error(`left-out line ${numbers.get(wrong)} needs a new path, so nothing was sent`);
  // By the line that says so, so taking it off the list lets the file go.
  const alike = idsOfPictures(),
    ids = Object.fromEntries(lines.map((line) => [line, new Set(known[line])]));
  if (before.some((line) => !Array.isArray(known[line])))
    throw new Error("the earlier list of left-out copies is incomplete, so nothing was sent");
  // A line written another way, like a folder in place of a file in it, still knows what the old one did, but for what is
  // there under its own name and on no line now.
  for (const [old, of] of Object.entries(known).filter(([line]) => !lines.includes(line)))
    for (const line of lines.filter((line) => touches(line, old))) {
      const free = files.filter(({ name }) => covers(old, name) && !lines.some((line) => covers(line, name)));
      for (const id of of) ids[line].add(id);
      for (const { at, why } of free)
        try {
          const stat = entry(at);
          if (why || !stat?.isFile() || isTooBig(at, stat.size)) continue;
          ids[line].delete(noteId(stat));
          for (const id of alike(blobId(fs.readFileSync(at)))) ids[line].delete(id);
        } catch {}
    }
  const sources = [];
  const unread = (line) => new Error(`${whichLine(line)} has a file that can't be read, so nothing was sent`);
  for (const { name, at, why, passed } of files) {
    // Asked only when needed, since there are thousands of files.
    const listed = () => [...requested, ...lines].find((line) => touches(line, name));
    if (why === "can't be read" && listed()) throw unread(listed());
    if (why || !lines.length) continue;
    const note = /\.m(?:d|arkdown)$/i.test(name);
    if (!note && !lines.some((line) => covers(line, name))) continue;
    let stat, matches, key, bytes;
    try {
      stat = entry(at);
      if (!stat?.isFile()) {
        if (passed) continue; // A lock or a log can go at any time.
        throw new Error("a file changed during the check");
      }
      if (isTooBig(name, stat.size)) continue;
      key = note && noteId(stat);
      matches = lines.filter((line) => covers(line, name) || (key && ids[line].has(key)));
      if (!matches.length) continue;
      bytes = fs.readFileSync(at);
    } catch (error) {
      if (!error.code) throw error;
      const line = matches?.[0] ?? listed();
      if (passed && (error.code === "ENOENT" || !requested.includes(line))) continue;
      throw line ? unread(line) : error;
    }
    const id = blobId(bytes);
    // One that's written all day, like a log, can't stop every send. A copy of what it says by then is found before the push.
    if (note && (!passed || listed())) sources.push([name, id]);
    for (const line of matches) {
      if (key) ids[line].add(key);
      if (bytes.length) ids[line].add(id);
    }
  }
  if (!preview) {
    const checked = mustRead(CHECKED);
    save(CHECKED, {
      ...checked,
      hadList: Boolean(checked?.hadList || lines.length),
      hadWords: Boolean(checked?.hadWords || fs.existsSync(WORDS)),
    });
    // A full disk between the writes must leave IDs for every line in
    // matched.json, even when one line was replaced with another.
    const next = Object.fromEntries(Object.entries(ids).map(([line, of]) => [line, [...of]]));
    save(LEFT_OUT_IDS, { ...known, ...next });
    save(MATCHED, matched);
    if (Object.keys(known).some((line) => !(line in next))) save(LEFT_OUT_IDS, next);
  }
  const copies = copiesOf(ids, alike),
    snapshot = hash(
      JSON.stringify([requested, removed, sources.sort(), rules.id, rules.requested, mustRead(ALLOWED), links.sort()]),
    );
  return { copies, lines, snapshot, rules, removed };
}
function copiesOf(ids, alike) {
  return new Map(
    Object.entries(ids).flatMap(([line, of]) =>
      [...of]
        .filter((id) => /^[0-9a-f]{40}$/.test(id))
        .flatMap(alike)
        .map((id) => [id, `copy:${encodeURIComponent(fold(line))}`]),
    ),
  );
}
// A packed picture has another id than it had, so what is known of one id holds for all that picture has had.
function idsOfPictures() {
  const kin = new Map();
  for (const [now, were] of Object.entries(mustRead(WAS) ?? {})) {
    const all = new Set([now, ...were].flatMap((id) => [id, ...(kin.get(id) ?? [])]));
    for (const id of all) kin.set(id, all);
  }
  return (id) => [...(kin.get(id) ?? [id])];
}
// Again once the files are staged, since one can be packed after the list was gone through. Its new id is written down before it changes.
function addPacked(copies) {
  const alike = idsOfPictures();
  for (const [id, why] of [...copies]) for (const one of alike(id)) copies.set(one, why);
}

// Every file of a part by its path in it, and what can't go as { file, why }. Links aren't followed, since they lead out of the folder.
function filesOf(part) {
  const files = [],
    kept = [];
  const walk = (folder) => {
    let inside;
    try {
      inside = fs.readdirSync(path.join(part.tree, folder), { withFileTypes: true });
    } catch (err) {
      if (!folder) throw err; // With nothing to go by, every file would count as deleted.
      // This folder was present in its parent listing. Even ENOENT now
      // means the walk didn't establish what was inside it.
      kept.push({ file: folder, why: "can't be read" });
      return;
    }
    for (const one of inside) {
      const file = folder ? `${folder}/${one.name}` : one.name;
      if (file === ".git" || one.name === ".DS_Store") continue;
      // GitHub runs what's in a .github folder, beside these private notes.
      const never = one.name === "node_modules" || one.name === ".git" || file === ".github";
      if (one.isSymbolicLink()) kept.push({ file, why: "a link" });
      else if (phone(`${part.branch}/${file}`)) kept.push({ file, why: "generated phone files", quiet: true });
      else if (never || (part.branch === "state" && NOT_STATE.test(file))) {
        kept.push({
          file,
          why: never ? "a git folder, GitHub's own or installed packages" : "a log, a lock or an old copy",
          quiet: true,
        });
        continue;
      } else if (one.isDirectory()) walk(file);
      else {
        let size = 0;
        try {
          size = fs.statSync(path.join(part.tree, file)).size;
        } catch (err) {
          if (err.code !== "ENOENT") {
            kept.push({ file, why: "can't be read" });
            continue;
          }
        }
        if (size > MAX_BYTES) kept.push({ file, why: "over 50 MB" });
        else files.push(file);
      }
    }
  };
  if (part.branch === "docs") walk("");
  else if (part.branch === "state")
    for (const name of STATE) {
      if (name.includes("/") && entry(path.join(part.tree, name.split("/")[0]))?.isSymbolicLink()) {
        kept.push({ file: name, why: "a link" });
        continue;
      }
      const stat = fs.lstatSync(path.join(part.tree, name), { throwIfNoEntry: false });
      if (stat?.isSymbolicLink()) kept.push({ file: name, why: "a link" });
      else if (stat?.isDirectory()) walk(name);
      else if (stat) files.push(name);
    }
  else
    for (const project of fs.readdirSync(part.tree, { withFileTypes: true })) {
      if (project.isSymbolicLink()) {
        kept.push({ file: project.name, why: "a link", quiet: true });
        continue;
      }
      const file = `${project.name}/memory`,
        stat = project.isDirectory() && fs.lstatSync(path.join(part.tree, file), { throwIfNoEntry: false });
      if (stat && stat.isSymbolicLink()) kept.push({ file, why: "a link" });
      else if (stat && stat.isDirectory()) walk(file);
    }
  return { files, kept };
}

// The pictures of the docs that stay here because nothing says what they are. Only PNGs, which is what a tool draws: a photo is a JPEG.
function sparesIn(docs, files, isOut) {
  const texts = [];
  for (const part of PARTS_HERE().filter(({ branch }) => branch !== "memory"))
    for (const file of part === docs ? files : filesOf(part).files) {
      if (PICTURE.test(file) || (part === docs && isOut(file))) continue;
      try {
        const text = fs.readFileSync(path.join(part.tree, file), "utf8");
        if (!(/\.mjs$/.test(file) && /\brows\s*:/.test(text) && /\bimg\s*:/.test(text))) texts.push(text); // A sheet's spec.
      } catch {}
    }
  const isNamed = namer(texts),
    all = new Set(files);
  const isLight = (file) => {
    if (!/-light\.png$/i.test(file) || !all.has(file.replace(/-light(\.png)$/i, "$1"))) return false;
    try {
      return isLightCopy(fs.readFileSync(path.join(docs.tree, file)));
    } catch {
      return false;
    }
  };
  // Home shows those in a card folder by where they are.
  return new Set(
    files.filter(
      (file) => /\.png$/i.test(file) && !/(?:^|\/)card\/[^/]+$/.test(file) && (!isNamed(file) || isLight(file)),
    ),
  );
}

// Whether a file is still there. Its folder says so even for one that can't be opened, like one named `nul` on Windows.
const isListed = (file) => {
  try {
    return fs.readdirSync(path.dirname(file)).includes(path.basename(file));
  } catch {
    return false;
  }
};

// Puts files in the next commit, and gives back those git can't read, which would keep all the others out too.
function stage(part, files) {
  if (!files.length) return [];
  try {
    git(part, ["update-index", "--add", "--replace", "-z", "--stdin"], { input: files.join("\0") });
    return [];
  } catch (err) {
    if (files.length === 1) return isListed(path.join(part.tree, files[0])) ? files : [];
    if (err.code) throw err; // Git itself is missing or was stopped.
    const half = files.length >> 1;
    return [...stage(part, files.slice(0, half)), ...stage(part, files.slice(half))];
  }
}

// Commits the files as they are now, but for what is left out or held back. Nothing is written in their own folder. A
// preview does all of it but the commit. Gives back what would change on GitHub, what goes in all, and what stays here.
async function commit(part, policy, { preview = false, startOver = false } = {}) {
  if (!entry(path.join(part.dir, "HEAD")))
    run("git", ["init", "--quiet", "--template=", "--bare", "--initial-branch=main", part.dir]);
  if (!entry(madeOn(part))) fs.writeFileSync(madeOn(part), idHere(), { flag: "wx" });
  // Every byte as it is, whatever a .gitattributes among the docs says.
  fs.mkdirSync(path.join(part.dir, "info"), { recursive: true });
  fs.writeFileSync(path.join(part.dir, "info", "attributes"), "* -text -filter -ident -working-tree-encoding\n");

  const { copies, lines } = policy,
    decide = (file, facts) => decision({ name: `${part.branch}/${file}`, ...facts }, policy),
    isOut = (file) => decide(file).action === "hold";
  const rules = { ...policy.rules, exclusions: lines },
    main = mainOf(part),
    { files, kept } = filesOf(part),
    here = [...files, ...kept.map(({ file }) => file)],
    spares = part.branch === "docs" ? sparesIn(part, files, isOut) : new Set(),
    had = new Map((main ? blobsIn(part, ["ls-tree", "-r", main], IN_TREE) : []).map((blob) => [blob.file, blob])),
    isUnpacked =
      part.branch === "docs" ? notPacked({ sent: new Set([...had.values()].map(({ id }) => id)) }) : () => false,
    // GitHub keeps the version of these that it had.
    waiting = new Set(files.filter((file) => !isOut(file) && !spares.has(file) && isUnpacked(file))),
    choice = (file) => decide(file, { spare: spares.has(file), waiting: waiting.has(file) }),
    wanted = files.filter((file) => choice(file).action === "send"),
    isLog = (file) => part.strict && LOG.test(file);
  // Staging may have been interrupted or only a preview. An unreadable
  // file may keep the remote version, never the contents of that index.
  git(part, ["read-tree", main || "--empty"]);
  const bad = new Set(
      stage(
        part,
        wanted.filter((file) => !isLog(file)),
      ),
    ),
    judge = judgeOf(part, rules, policy);
  addPacked(copies);
  let log = {
    texts: new Map(),
    kept: [],
    work: new Set(),
    workReports: new Set(),
    noNewReports: new Set(),
    news: new Set(),
  };
  if (part.strict) {
    log = await logWithout(part, main, wanted.filter(isLog), { rules, judge });
    for (const file of log.bad) bad.add(file);
    addTexts(part, log.texts);
  }
  const inIndex = list(git(part, ["ls-files", "-z"])),
    has = new Set(inIndex);
  // Git passes over a name it won't take, like `nul`, and calls that a success.
  for (const file of wanted)
    if (bad.has(file) || (!has.has(file) && isListed(path.join(part.tree, file))))
      kept.push({ file, why: "can't be read" });
  // What is gone goes. What only can't be read now keeps the version it had.
  const there = new Set(here),
    unread = kept.filter(({ why }) => why === "can't be read").map(({ file }) => `${file}/`);
  const gone = (file) =>
    choice(file).action === "hold" || !(there.has(file) || unread.some((folder) => file.startsWith(folder)));
  const goes = inIndex.filter(gone);
  if (goes.length) git(part, ["update-index", "--force-remove", "-z", "--stdin"], { input: goes.join("\0") });
  kept.push(...log.kept, ...(await holdBack(part, main, { judge, log, decide, wanted })));
  for (const file of spares) kept.push({ file, spare: true, quiet: true });
  for (const file of waiting) kept.push({ file, waiting: true, quiet: true });
  const stays = kept
    .filter(({ file }) => !isOut(file) || phone(`${part.branch}/${file}`))
    .map((one) => ({
      ...one,
      quiet: one.quiet || copies.has(one.id),
      name: `${part.branch}/${one.file}`,
      ...decide(one.file, one),
    }));
  // What must stay here and was sent before is in the older commits too, until somebody has the copy start over from this one.
  const again = startOver,
    old = main && !again ? sentBefore(part, main, { rules, copies, isOut, log }) : [],
    changed = staged(part);
  const done = {
    old,
    stays,
    changed: changed.map(({ file }) => file),
    files: list(git(part, ["ls-files", "-z"])),
    out: here.filter((file) => isOut(file) && !phone(`${part.branch}/${file}`)),
    spares: spares.size,
    waiting: waiting.size,
  };
  if (preview) return done;
  report(part, stays, old);
  let next = main;
  if (changed.length || again) {
    const tree = git(part, ["write-tree"]).trim();
    next = git(part, [
      "commit-tree",
      tree,
      ...(main && !again ? ["-p", main] : []),
      "-m",
      `${changed.length} file${changed.length === 1 ? "" : "s"} changed`,
    ]).trim();
    // Until all below is written down, nothing says that what was sent has been looked through by these rules.
    save(CHECKED, { ...mustRead(CHECKED), [part.branch]: null });
  }
  // A failed final scan must not leave a commit on main that the next send
  // would include as history. Keep the tree unreachable until then.
  done.publish = () => {
    if (next !== main) git(part, ["update-ref", "refs/heads/main", next, main || "0".repeat(next.length)]);
    if (mainOf(part) !== next) throw new Error(`the ${part.branch} backup changed during the check`);
    return next;
  };
  judge.save();
  if (part.strict) {
    log.saveSeen();
    saveHeld(log);
  }
  // One that starts over has none of it only once it's on GitHub, and `sendNow` says so then.
  if (!again) save(STILL, { ...mustRead(STILL), [part.branch]: old });
  save(CHECKED, { ...mustRead(CHECKED), [part.branch]: rules.id });
  return done;
}
// Puts the log's days, as they go, in the next commit.
function addTexts(part, texts) {
  const had = new Map(blobsIn(part, ["ls-files", "--stage"], STAGED).map(({ file, id }) => [file, id])),
    lines = [];
  for (const [file, text] of texts) {
    const bytes = Buffer.from(text),
      id = blobId(bytes);
    if (had.get(file) === id) continue;
    git(part, ["hash-object", "-w", "--stdin"], { input: bytes });
    lines.push(`100644 ${id}\t${file}\0`);
  }
  // A folder by a day's name in the last commit would be in its way.
  if (lines.length) git(part, ["update-index", "--add", "--replace", "-z", "--index-info"], { input: lines.join("") });
}
const ref = "refs/heads/main";
const sentRef = "refs/sent/main";
const mainOf = (part, name = ref) => {
  // Older Git has no show-ref --exists. A broken loose ref can be
  // omitted by for-each-ref, so verify it even when the listing is empty.
  if (!entry(path.join(part.dir, name)) && !git(part, ["for-each-ref", "--format=%(refname)", name]).trim()) return "";
  const id = git(part, ["rev-parse", "--verify", `${name}^{commit}`]).trim();
  if (!/^[0-9a-f]{40}$/.test(id)) throw new Error(`couldn't check the ${part.branch} branch`);
  return id;
};
// What git's --raw output says changed, as { id, file }, with no id for a file that is gone.
function changesIn(raw) {
  const fields = list(raw),
    changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [, , , id, did] = fields[i].trim().split(" ");
    changes.push({ id: did === "D" ? "" : id, file: fields[i + 1] });
  }
  return changes;
}
const RAW = ["--raw", "--no-renames", "--no-abbrev", "-z"];
const staged = (part) => changesIn(git(part, ["diff", "--cached", ...RAW]));
const history = (part, main) => changesIn(git(part, ["log", "--format=", ...RAW, main]));

const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|bmp|heic|tiff?|pdf|ttf|otf|woff2?|mp4|webm|mov)$/i;
const hash = (text) => createHash("sha256").update(text).digest("hex");

// The work words, each with a key of its own, and an id that changes when they do or when what looks for them does. A list
// that's gone stops the send, since without it everything would go, and so does one that can't be understood.
function rulesNow() {
  const checked = mustRead(CHECKED);
  let bytes = Buffer.alloc(0);
  try {
    bytes = fs.readFileSync(WORDS);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
    if (checked?.hadWords)
      throw new Error("the list of work words is gone, so nothing was sent; an empty one says it's meant to be");
  }
  if (!isText(bytes)) throw new Error("the list of work words isn't plain text, so nothing was sent");
  const requested = bytes
    .toString("utf8")
    .split(/\r?\n/)
    .map((line) => line.trim().normalize("NFC"))
    .filter((line) => line && !line.startsWith("#"));
  const removed = (checked?.workWords ?? []).filter((line) => !requested.includes(line)),
    lines = [...new Set([...requested, ...removed])];
  const words = lines.map((line, at) => {
    const pattern = /^\/(.+)\/$/.exec(line)?.[1],
      phrase = line.split(/[\s_-]+/).map((word) => word.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")),
      // A number right beside a word is no part of it, like a second version's, but one beside a number is. Beside a sign,
      // like the one of an address, anything can stand.
      edge = (at, look) => {
        const own = line.at(at);
        return /\p{N}/u.test(own) ? `(?${look}[\\p{L}\\p{N}])` : /\p{L}/u.test(own) ? `(?${look}\\p{L})` : "";
      };
    try {
      const re = new RegExp(
        pattern ?? `${edge(0, "<!")}${phrase.join("[^\\p{L}\\p{N}]{0,8}")}${edge(-1, "!")}`,
        "gimu",
      );
      if (!re.test("")) return re;
    } catch {}
    throw new Error(`line ${at + 1} of the list of work words isn't a pattern that works, so nothing was sent`);
  });
  const code = ["./leak-check.mjs", "./docs-backup.mjs"].map((file) =>
    hash(fs.readFileSync(new URL(file, import.meta.url))),
  );
  return { words, requested, removed, lines, id: hash([...lines, ...code].join("\n")) };
}

// A text the ways a word can be hidden in it: as it is, with what JSON or a shell escaped as it was, since `\n` before a word
// hides where the word starts, and with what an address or a terminal's colors put around it undone.
function waysToRead(text) {
  const asIs = text.replaceAll("\0", "").normalize("NFC"),
    plain = asIs
      .replace(/\\+u([0-9a-f]{4})/gi, (_, code) => String.fromCharCode(Number.parseInt(code, 16)))
      .replace(/\\+[nrt]/g, "\n")
      .replace(/\\+(["'/\\])/g, "$1"),
    bare = decoded(plain)
      // oxlint-disable-next-line no-control-regex -- the codes are what it looks for
      .replace(/\u001b\[[\d;?]*[a-z]/gi, "")
      .replace(/&#?\w+;/g, " ");
  return [...new Set([asIs, plain, bare])];
}
const decoded = (text) =>
  text.replace(/(?:%[0-9a-f]{2})+/gi, (code) => {
    try {
      return decodeURIComponent(code);
    } catch {
      return code;
    }
  });
const WORK = "about work";
// The work words in a text, also where a name joins them with capitals only, like theirAppName.
const wordsIn = (text, { words }) => {
  const ways = waysToRead(text),
    apart = ways.at(-1).replace(/(\p{Ll}|\p{N})(?=\p{Lu})|(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1$2 ");
  return [...new Set([...ways, apart])].flatMap((one) =>
    words.flatMap((re) =>
      [...one.matchAll(re)].map((m) => ({
        kind: WORK,
        line: one.slice(0, m.index).split("\n").length,
        why: `word:${encodeURIComponent(m[0].toWellFormed())}`,
      })),
    ),
  );
};

// What in a text keeps it here: a secret, a work word, and in a strict part whatever leak-check takes for an employer's.
// It only lists the hosts it doesn't know so that a person can look, and here nobody does.
async function hitsIn(part, text, rules) {
  return [
    ...waysToRead(text)
      .flatMap((one) => scanText(one, ""))
      .filter(
        ({ kind }) =>
          SECRET_KINDS.has(kind) ||
          (part.strict && !["unlisted URL host", "lowercase ticket", "GitHub project"].includes(kind)),
      )
      .map(({ kind, line, match }) => ({
        kind,
        line,
        why: `${SECRET_KINDS.has(kind) ? "hit" : "like"}:${hash(match)}`,
        secret: SECRET_KINDS.has(kind),
      })),
    ...wordsIn(text, rules),
  ];
}
// Names belong to paths, not Git blobs: two names can share the same
// contents. Keep their decisions separate, including exact approvals.
function ticketsIn(file) {
  if (!/[-%\\]/.test(file)) return [];
  return waysToRead(file)
    .flatMap((name) => scanText(name.replace(/[-_](?=[A-Z][A-Z0-9]{1,9}-\d)/g, " "), ""))
    .filter(({ kind }) => kind === "ticket id")
    .map(({ match }) => ({ kind: "ticket id in the path", why: `like:path:${hash(match)}` }));
}
const idOf = (why) => why.slice(why.indexOf(":") + 1);
// Earlier approvals named only a match (sometimes just a key header).
// Those can't establish which file or version was checked.
const approval = (name, id, why) => hash(JSON.stringify([name, id, why]));
const notAllowed = (hits, name, id) => {
  const allowed = json(ALLOWED) ?? [];
  return hits.filter(({ why }) => isWork(why) || !allowed.includes(approval(name, id, why)));
};
// Whether what keeps something here says it's about work: a word, or a file on the left-out list, by its name or as a copy.
const isWork = (why) => /^(?:word|out|copy):/.test(why);
// Whether it's about the whole entry. A ticket's number may be work's, and a secret is only in the way.
const isOfEntry = (why) => isWork(why) || why.startsWith("like:");
// Whether what was remembered still counts, by the lists as they are now, however a line on them was put before.
const counts = (why, rules) =>
  why.startsWith("word:")
    ? wordsIn(decodeURIComponent(idOf(why)), rules).length > 0
    : why.startsWith("like:")
      ? true // Without the original file an exact approval can't be verified.
      : rules.exclusions.some((line) => touches(line, decodeURIComponent(idOf(why))));

// What was found in each blob, so each is looked through once for each set of rules, and what must stay here because of it.
function judgeOf(part, rules, policy) {
  const file = at(`seen-${part.branch}.json`),
    before = json(file),
    known = new Map(before?.rules === rules.id ? Object.entries(before.hits) : []),
    used = new Map(),
    names = new Map();
  return {
    tickets(file) {
      if (!names.has(file)) names.set(file, ticketsIn(file));
      return names.get(file);
    },
    // Looks through these blobs, but for pictures.
    async look(blobs) {
      for (const { id } of blobs) if (known.has(id)) used.set(id, known.get(id));
      const fresh = new Map();
      for (const blob of blobs) if (blob.id && !used.has(blob.id) && !PICTURE.test(blob.file)) fresh.set(blob.id, blob);
      for (const { id, bytes } of bytesOf(part, [...fresh.values()]))
        used.set(
          id,
          part.strict && !isText(bytes)
            ? [{ kind: "not a text, so it can't be checked", why: "like:not a text" }]
            : await hitsIn(part, bytes.toString("utf8"), rules),
        );
    },
    hits({ id, file }) {
      return notAllowed([...this.tickets(file), ...(used.get(id) ?? [])], `${part.branch}/${file}`, id);
    },
    // Why a file must stay here even where GitHub has it already, or nothing.
    work({ id, file }) {
      const found = [...wordsIn(file, rules), ...this.hits({ id, file }).filter(({ why }) => isWork(why))];
      const choice = decision(
        { name: `${part.branch}/${file}`, id, work: found.length && `${WORK}, line ${found[0].line}` },
        policy,
      );
      if (choice.action === "hold")
        return {
          why: choice.why,
          keys: policy.copies.has(id) ? [policy.copies.get(id)] : found.map(({ why }) => why),
        };
      return null;
    },
    save: () => save(file, { rules: rules.id, hits: Object.fromEntries(used) }),
  };
}

// A Windows short name can outlive the original. Only a known Git revision
// explains a tilde and digit safely, and not when it's part of a path.
const shortPath =
  /(?<!(?:^|[\s"'`([{])(?:HEAD|@|[a-fA-F0-9]{7,40}|main|origin\/main))~\d|~\d+(?:\/|\\(?!")|\.[\p{L}\p{N}])/u;

// The log says `docs/nav/plan.md` of a doc, and of the others what comes
// after the folder their part is in.
function outNames(exclusions) {
  const names = exclusions.map((line) => ({
    name: fold(line).replace(/^(?:memory|state)\//, ""),
    why: `out:${encodeURIComponent(fold(line))}`,
  }));
  return (text, raw = text) => {
    // An escaped newline can also spell the start of a Windows folder
    // named "notes". Check both readings for full names, even with a short one.
    const ways = [...new Set([raw, text, decoded(raw), decoded(text)])].map((one) => fold(one.replace(/\\+/g, "/")));
    const held = names
      .filter(({ name }) =>
        ways.some(
          (way) =>
            way.includes(name) &&
            way
              .split(name)
              .slice(1)
              .some((after) => !/^[\p{L}\p{N}_-]/u.test(after)),
        ),
      )
      .map(({ why }) => why);
    if (names.length && (shortPath.test(text) || shortPath.test(decoded(text)))) held.push("like:short path");
    return held;
  };
}

// The log's days without what must stay here. A line with a secret in it stays by itself. What's about work takes its whole
// entry along: the entry can be several lines, over several days, and its report is a file of its own. A ticket's number does
// the same to what GitHub doesn't have of the entry yet. The files themselves are only read.
async function logWithout(part, main, files, { rules, judge }) {
  const seen = json(LOG_SEEN),
    known = seen?.rules === rules.id ? seen.days : {},
    days = {},
    bad = [],
    logs = [];
  const index = new Map(blobsIn(part, ["ls-files", "--stage"], STAGED).map((blob) => [blob.file, blob])),
    reportsIn = [...index.values()].filter(({ file }) => file.startsWith(REPORTS)),
    outIn = outNames(rules.exclusions);
  await judge.look(reportsIn);
  const read = new Set(reportsIn.map(({ file }) => file)),
    texts = new Map([...bytesOf(part, reportsIn)].map(({ file, bytes }) => [file, bytes.toString("utf8")]));
  // The lines GitHub has of each day.
  const had = new Map();
  for (const { file, bytes } of bytesOf(
    part,
    (main ? blobsIn(part, ["ls-tree", "-r", main], IN_TREE) : []).filter(({ file }) => LOG.test(file)),
  ))
    had.set(file, new Set(bytes.toString("utf8").split("\n")));
  // Each reason goes with the file that gave it: `word:<what was found>\t<file>`.
  const from = (file, whys) => whys.map((why) => `${why}\t${file}`);
  const ofReport = (name) => {
    const file = `${REPORTS}${name}`,
      blob = index.get(file);
    // The list first, since the copy may still have the report as it was before it was listed.
    const line = rules.exclusions.find((line) => covers(line, `${part.branch}/${file}`));
    if (line) return from(file, [`out:${encodeURIComponent(fold(line))}`]);
    if (blob) {
      const found = judge.hits(blob).map(({ why }) => why);
      return from(file, [...(judge.work(blob)?.keys ?? []), ...found.filter(isOfEntry), ...outIn(texts.get(file))]);
    }
    // One that's here and isn't in the copy can't have been looked at, so its entry waits for it.
    return fs.existsSync(path.join(part.tree, file)) ? ["later"] : [];
  };
  let waits = false;
  for (const file of files) {
    let bytes, size, mtimeMs;
    try {
      ({ size, mtimeMs } = fs.statSync(path.join(part.tree, file)));
      bytes = fs.readFileSync(path.join(part.tree, file));
    } catch (err) {
      if (err.code === "ENOENT") continue;
      bad.push(file);
      // Unless it's as it was when it was last looked through, nobody knows what it says of the entries on other days, so
      // those wait too.
      const was = known[file];
      if (was) days[file] = was;
      if (!was || was.size !== size || was.mtimeMs !== mtimeMs) waits = true;
      continue;
    }
    read.add(file);
    const text = bytes.toString("utf8"),
      key = hash(bytes),
      lines = text.split("\n").map((line) => {
        try {
          return { line, entry: (line.trim() && JSON.parse(line)) || {}, whys: [] };
        } catch {
          return { line, entry: {}, whys: ["cut off"] }; // By a full disk, or it's being written now.
        }
      });
    // A day that's over doesn't change, so it's looked through once for each set of rules.
    let hits = known[file]?.key === key ? known[file].hits : null;
    if (!hits) {
      hits = [];
      for (const [at, { line }] of lines.entries())
        if (line.trim()) hits.push(...(await hitsIn(part, line, rules)).map((hit) => ({ ...hit, at })));
    }
    days[file] = { key, size, mtimeMs, hits };
    const name = `${part.branch}/${file}`,
      id = blobId(bytes),
      pathHits = notAllowed(judge.tickets(file), name, id),
      reasons = from(
        file,
        pathHits.map(({ why }) => why),
      ),
      found = notAllowed(hits, name, id);
    for (const { at, why } of found) lines[at].whys.push(...from(file, [why]));
    for (const { line, entry, whys } of lines) {
      // A JSON newline before HEAD~1 isn't a path separator. A literal
      // Windows separator is doubled, including before a name like nav~1.
      const text = line.replace(/\\(\\|[nrt])/g, (_, code) => (code === "\\" ? "\\" : " "));
      whys.push(...from(file, outIn(text, line)), ...reasons);
      if (entry.by === "docs-backup" && entry.kind === "wrong" && !entry.report) whys.push("own"); // It names what stays here.
      if (entry.report) whys.push(...ofReport(entry.report));
    }
    logs.push({ file, lines, found, heldByName: pathHits.length > 0 });
  }

  // What kept an entry here is remembered only for when the file that said so is gone or can't be read, and only while it's
  // still on a list.
  const held = mustRead(HELD) ?? { ids: {}, reports: {} },
    still = (all) =>
      new Map(
        Object.entries(all)
          .map(([name, whys]) => [
            name,
            new Set(
              whys.filter((one) => {
                const [why, file] = one.split("\t");
                return !read.has(file) && counts(why, rules);
              }),
            ),
          ])
          .filter(([, whys]) => whys.size),
      ),
    ids = still(held.ids),
    reports = still(held.reports);
  // One line says it for its whole entry and its report, and a report for every entry it's of.
  const add = (to, name, whys) => {
    if (!name || !whys.length) return false;
    const has = to.get(name) ?? to.set(name, new Set()).get(name),
      before = has.size;
    for (const why of whys) has.add(why);
    return has.size > before;
  };
  for (let more = true; more;) {
    more = false;
    for (const { lines } of logs)
      for (const one of lines) {
        const tied = new Set([
          ...one.whys.filter(isOfEntry),
          ...(ids.get(one.entry.id) ?? []),
          ...(reports.get(one.entry.report) ?? []),
        ]);
        one.tied = [...tied];
        if (add(ids, one.entry.id, one.tied)) more = true;
        if (add(reports, one.entry.report, one.tied)) more = true;
      }
  }
  for (const { file, lines } of logs)
    for (const one of lines)
      one.stays =
        one.whys.length > 0 || one.tied.some(isWork) || (one.tied.length > 0 && !had.get(file)?.has(one.line));
  const some = (all, test) => new Set([...all].filter(([, whys]) => [...whys].some(test)).map(([name]) => name)),
    work = some(ids, isWork);
  return {
    bad,
    held: { ids, reports },
    // Of these, GitHub is to have nothing, and of the reports with a ticket nothing new.
    work,
    workReports: some(reports, isWork),
    noNewReports: some(reports, isOfEntry),
    waits,
    saveSeen: () => save(LOG_SEEN, { rules: rules.id, days }),
    // Only what wasn't known before to be about work can be in what was sent.
    news: new Set([...work].filter((id) => !held.ids[id]?.some(isWork))),
    texts: new Map(
      waits
        ? []
        : logs
            .filter(({ heldByName }) => !heldByName)
            .map(({ file, lines }) => [
              file,
              lines
                .filter(({ stays }) => !stays)
                .map(({ line }) => line)
                .join("\n"),
            ]),
    ),
    kept: logs
      .map(({ file, lines, found }) => ({
        file,
        secret: found.find((hit) => hit.secret)?.why,
        kinds: [...new Set(found.map(({ kind }) => kind))].sort(),
        short: lines.some(({ stays, tied }) => stays && tied.some((why) => why.startsWith("like:short path\t"))),
        count: lines.filter(({ stays }) => stays).length,
        of: lines.filter(({ line }) => line.trim()).length,
      }))
      .filter(({ count }) => count)
      .map(({ file, secret, kinds, short, count, of }) => {
        if (short) kinds.push("Windows short path");
        return {
          file,
          secret,
          why: `${count} of its ${of} lines${kinds.length ? `: ${kinds.join(", ")}` : ""}`,
          quiet: !secret && !short,
        };
      }),
  };
}
const saveHeld = ({ held: { ids, reports } }) => {
  const all = (some) => Object.fromEntries([...some].map(([name, whys]) => [name, [...whys]]));
  save(HELD, { ids: all(ids), reports: all(reports) });
};

const STAGED = /^(?<mode>\S+) (?<id>\S+) \S+\t(?<file>[^]+)$/,
  IN_TREE = /^(?<mode>\S+) \S+ (?<id>\S+)\t(?<file>[^]+)$/;
const blobsIn = (part, args, line) => list(git(part, [...args, "-z"])).map((one) => line.exec(one).groups);
function damagedObject(error) {
  const match = /[/\\](docs|memory|state)\.git[/\\]objects[/\\]([a-f0-9]{2})[/\\]([a-f0-9]{38})\b/.exec(
    String(error.stderr),
  );
  if (match) return damaged(match[1], match[2] + match[3]);
}
function damaged(branch, id) {
  return new Error(
    `${branch}.git can't read object ${id}. With the backup off, move any damaged loose file objects/${id.slice(0, 2)}/${id.slice(2)} aside in that Git folder. There, run git fetch --refetch --no-tags https://github.com/OWNER/REPO.git refs/heads/${branch} using the original private repo, then git fsck --full before retrying`,
  );
}
// Git can reuse a damaged loose object by name after a power cut. Only
// replace zeros, and only with bytes that reproduce its exact object ID.
function repairStaged(part, staged, wanted) {
  if (!staged.length) return;
  const checked = git(part, ["cat-file", "--batch-check"], { input: staged.map(({ id }) => id).join("\n") }).split(
    "\n",
  );
  const repaired = new Set();
  for (const [i, { file, id }] of staged.entries()) {
    if (checked[i]?.startsWith(`${id} blob `) || repaired.has(id)) continue;
    const object = path.join(part.dir, "objects", id.slice(0, 2), id.slice(2)),
      source = path.join(part.tree, file),
      loose = entry(object);
    if (
      !wanted.includes(file) ||
      !entry(source)?.isFile() ||
      (loose && (!loose.isFile() || !fs.readFileSync(object).every((byte) => byte === 0)))
    )
      throw damaged(part.branch, id);
    const bytes = fs.readFileSync(source);
    if (blobId(bytes) !== id) throw damaged(part.branch, id);
    if (loose) fs.renameSync(object, path.join(part.dir, "empty-object"));
    git(part, ["hash-object", "-w", "--stdin"], { input: bytes });
    repaired.add(id);
  }
}
// The history can be much bigger than a single Git reply. Ask for sizes
// first and keep each read to about one maximum-sized file.
function* bytesOf(part, blobs) {
  if (!blobs.length) return;
  const headers = git(part, ["cat-file", "--batch-check"], { input: blobs.map(({ id }) => id).join("\n") }).split("\n");
  let start = 0,
    bytes = 0;
  for (const [i, { id }] of blobs.entries()) {
    const [actual, type, length] = headers[i]?.split(" ") ?? [],
      size = Number(length);
    if (actual !== id || type !== "blob" || !Number.isSafeInteger(size) || size < 0) throw damaged(part.branch, id);
    if (i > start && bytes + size > MAX_BYTES) {
      yield* readBatch(part, blobs.slice(start, i));
      start = i;
      bytes = 0;
    }
    bytes += size + headers[i].length + 2;
  }
  yield* readBatch(part, blobs.slice(start));
}
function* readBatch(part, blobs) {
  const all = git(part, ["cat-file", "--batch"], { input: blobs.map(({ id }) => id).join("\n"), encoding: "buffer" });
  let from = 0;
  for (const { id, file } of blobs) {
    const end = all.indexOf(10, from),
      [actual, type, length] = all.toString("latin1", from, end).split(" "),
      size = Number(length);
    if (actual !== id || type !== "blob" || !Number.isSafeInteger(size) || end + size + 1 >= all.length)
      throw damaged(part.branch, id);
    from = end + 1 + size + 1;
    yield { id, file, bytes: all.subarray(end + 1, from - 1) };
  }
}
const isText = (bytes) => {
  try {
    return !new TextDecoder("utf-8", { fatal: true }).decode(bytes).includes("\0");
  } catch {
    return false;
  }
};
// Whether a day of the log, as git has it, holds a line of one of these entries.
const holdsEntry = (bytes, ids) =>
  bytes
    .toString("utf8")
    .split("\n")
    .some((line) => {
      try {
        return ids.has(JSON.parse(line).id);
      } catch {
        return false;
      }
    });

// The files that hold what must stay here in what was sent before, by the names they had.
function sentBefore(part, main, { rules, copies, isOut, log }) {
  const sent = history(part, main),
    isReport = (file) => part.strict && file.startsWith(REPORTS) && log.workReports.has(path.basename(file)),
    old = new Set(
      sent.filter(({ id, file }) => isOut(file) || copies.has(id) || isReport(file)).map(({ file }) => file),
    ),
    once = [
      ...new Map(
        sent.filter(({ id, file }) => id && !PICTURE.test(file)).map((blob) => [`${blob.id} ${blob.file}`, blob]),
      ).values(),
    ];
  // With other rules, after a send that failed, or while something is still in there, what went is looked at again.
  const anew = mustRead(CHECKED)?.[part.branch] !== rules.id || mustRead(STILL)?.[part.branch]?.length > 0,
    entries = anew ? log.work : log.news;
  if (entries.size)
    for (const { file, bytes } of bytesOf(
      part,
      once.filter(({ file }) => LOG.test(file)),
    ))
      if (holdsEntry(bytes, entries)) old.add(file);
  if (anew) {
    for (const { file } of sent) if (!old.has(file) && wordsIn(file, rules).length) old.add(file);
    const paths = new Map();
    for (const { id, file } of once) {
      if (!paths.has(id)) paths.set(id, []);
      paths.get(id).push(file);
    }
    for (const { id, bytes } of bytesOf(
      part,
      Array.from(paths.keys(), (id) => ({ id })),
    ))
      if (wordsIn(bytes.toString("utf8"), rules).length) for (const file of paths.get(id)) old.add(file);
  }
  return [...old].sort();
}

// Takes what must stay here back out of the next commit. What's about work goes from it whether it changed or not. Of
// anything else GitHub keeps the version it had, and the file is looked at again next time, so it goes once what kept it
// here is out of it.
async function holdBack(part, main, { judge, log, decide, wanted }) {
  const next = blobsIn(part, ["ls-files", "--stage"], STAGED).filter(({ file }) => !log.texts.has(file)), // Those were gone through.
    had = new Map((main ? blobsIn(part, ["ls-tree", "-r", main], IN_TREE) : []).map((blob) => [blob.file, blob])),
    found = [];
  repairStaged(part, next, wanted);
  await judge.look(next);
  await judge.look([...had.values()]);
  const isReport = (file) => part.strict && file.startsWith(REPORTS),
    ofEntry = new Set();
  // A day that couldn't be read now is the version it had.
  for (const { file, bytes } of bytesOf(
    part,
    next.filter(({ file }) => part.strict && LOG.test(file)),
  ))
    if (holdsEntry(bytes, log.work)) ofEntry.add(file);
  const work = (blob) => {
    if (isReport(blob.file) && log.workReports.has(path.basename(blob.file)))
      return "the report of a line that stays here";
    if (ofEntry.has(blob.file)) return "it has a line that stays here, and can't be read now";
    return judge.work(blob)?.why;
  };
  for (const blob of next) {
    const { id, file } = blob,
      // Nobody is told of what never went, since that's as it should be. What stops being saved is news.
      quiet = part.strict && !had.has(file) && !STATE.includes(file) && !judge.tickets(file).length,
      why = work(blob);
    if (why) found.push({ file, id, work: why, quiet });
    else if (had.get(file)?.id !== id) {
      const hits = judge.hits(blob),
        hit = hits.find(({ secret }) => secret) ?? hits[0];
      if (isReport(file) && log.noNewReports.has(path.basename(file)) && !hit)
        found.push({ file, why: "the report of a line that stays here", quiet });
      else if (log.waits && (LOG.test(file) || isReport(file)))
        found.push({ file, why: "it waits for a day of the log that can't be read", quiet });
      else if (part.strict && PICTURE.test(file)) found.push({ file, why: "a picture, which can't be checked", quiet });
      else if (hit)
        found.push({
          file,
          why: hit.line ? `${hit.kind}, line ${hit.line}` : hit.kind,
          ...(hit.secret ? { secret: hit.why } : { quiet }),
        });
    }
  }
  if (!found.length) return found;
  git(part, ["update-index", "--force-remove", "-z", "--stdin"], { input: found.map(({ file }) => file).join("\0") });
  const back = found
    .filter((one) => decide(one.file, one).action === "previous")
    .map(({ file }) => had.get(file))
    .filter((blob) => blob && !work(blob));
  if (back.length)
    git(part, ["update-index", "-z", "--index-info"], {
      input: back.map(({ mode, id, file }) => `${mode} ${id}\t${file}\0`).join(""),
    });
  return found;
}

// Writes down what stays off GitHub without being asked to, and puts what's new of it in the Activity log, once, but for a
// `quiet` one, which stays as it should and is only in `status`. `old` is what the older days on GitHub still have of it.
function report(part, kept, old) {
  const before = json(KEPT) ?? [],
    same = (why) => why.replace(/\d+/g, ""), // The same thing on another line, or on more of them, is no news.
    news = kept.filter(
      (one) =>
        !one.quiet &&
        !before.some((was) => was.name === one.name && same(was.why) === same(one.why) && was.secret === one.secret),
    ),
    secret = news.find((one) => one.secret),
    known = mustRead(STILL)?.[part.branch] ?? [],
    oldNews = old.filter((file) => !known.includes(file)),
    // The first few by name.
    named = (names) =>
      `${names.slice(0, 8).join(", ")}${names.length > 8 ? ` and ${names.length - 8} more, which \`docs-backup status\` lists` : ""}`,
    more = [
      news.length && `${named(news.map(({ name, why }) => `${name} (${why})`))}. The rest is sent.`,
      secret &&
        `If ${secret.name} holds a real secret, change it and take it out of the file. If it doesn't, \`docs-backup allow ${secret.name}\` sends the file.`,
      oldNews.length &&
        `The older days on GitHub still have files that stay here now. See \`docs-backup status\` for their names. ${takesOut(part.branch)}`,
    ].filter(Boolean);
  if (more.length)
    tell(
      !news.length
        ? "What stays off GitHub now is still in its older days there"
        : news.length === 1
          ? "A file stays out of the copy on GitHub"
          : `${news.length} files stay out of the copy on GitHub`,
      more.join(" "),
    );
  save(KEPT, [
    ...before.filter(({ name }) => !name.startsWith(`${part.branch}/`)),
    ...kept.map(({ name, why, secret, id, work, spare, waiting }) => ({ name, why, secret, id, work, spare, waiting })),
  ]);
}

const takesOut = (branch) =>
  `\`docs-backup start-over ${branch}\` takes that out, and drops every older day of ${branch} with it, which can't be undone.`;

function push(part, repo, main, there = "", startOver = false, snapshot) {
  mustBePrivate(repo);
  const url = urlOf(repo),
    branch = `refs/heads/${part.branch}`;
  // It can only replace what this computer sent, and only when it's told to start over does it leave out what's there.
  if (there && there !== main && !startOver)
    try {
      git(part, ["merge-base", "--is-ancestor", there, main]);
    } catch {
      throw new Error(
        `the copy of ${part.branch} here doesn't have its older days on GitHub, so they were left alone; \`docs-backup start-over ${part.branch}\` drops them`,
      );
    }
  const tree = blobsIn(part, ["ls-tree", "-r", main], IN_TREE);
  if (there !== main) {
    // A network request or a previous branch's upload can take minutes.
    // Check the actual commit against the list as it stands after that wait.
    const checked = checkLeftOut({ preview: true });
    if (checked.snapshot !== snapshot) throw new Error("the backup rules changed during the send");
    for (const { file, id } of tree)
      if (decision({ name: `${part.branch}/${file}`, id }, checked).action === "hold")
        throw new Error(`a file that is left out is still in the copy of ${part.branch}, so that branch wasn't sent`);
    if (mustRead(ON)?.repo !== repo) throw elsewhere("the backup was switched off during the send");
    git(
      part,
      [...SIGN_IN, "push", "--quiet", "--no-verify", `--force-with-lease=${branch}:${there}`, url, `${main}:${branch}`],
      { timeout: PUSH_MS },
    );
  }
  return tree.length;
}

// One line in the Activity log. Given an id it changes that entry.
function tell(title, more, id) {
  try {
    return run(
      process.execPath,
      [
        fileURLToPath(new URL("./activity.mjs", import.meta.url)),
        "add",
        "wrong",
        title,
        "--more",
        more,
        "--by",
        "docs-backup",
        ...(id ? ["--id", id] : []),
      ],
      { env: process.env },
    ).trim();
  } catch {
    return "";
  }
}

// Only under backup.turn. A Git child can outlive its sender.
function clearExpired(file, message) {
  const stat = entry(file);
  if (!stat) return;
  if (!stat.isFile() || !(Math.abs(Date.now() - stat.mtimeMs) > STALE_MS)) throw new Error(message);
  fs.unlinkSync(file);
}

// One at a time, since they share the git folders.
async function alone(work, onFailure) {
  let release;
  try {
    release = hold(at("backup.turn"), { reportUnavailable: true });
    if (!release) throw new Error("the backup is busy");
    clearExpired(LEGACY_LOCK, "an earlier backup still has a lock");
    await work();
  } catch (error) {
    // Only null means another sender has the turn. Opening the lock can itself fail.
    if (release !== null) onFailure?.(error);
    throw error;
  } finally {
    release?.();
  }
}

// What was switched on, for this computer.
function onHere() {
  const on = mustRead(ON);
  if (!on) {
    console.log("docs-backup is off on this computer, so nothing was sent.");
    return null;
  }
  const id = idHere();
  if (on.machine !== id) throw elsewhere("it was switched on for another computer, so nothing was sent from this one");
  mustBeMine(id, true);
  return on;
}
const PARTS_HERE = () =>
  PARTS.filter(({ tree }) => {
    let here = os.homedir();
    for (const name of path.relative(here, tree).split(path.sep)) {
      here = path.join(here, name);
      const stat = entry(here);
      if (!stat) return false;
      if (!stat.isDirectory()) throw new Error("a backup folder is a link or isn't a directory");
    }
    return true;
  });
function mustHaveDocs() {
  if (!fs.existsSync(PARTS[0].tree)) throw new Error("there is no ~/docs to send");
}
function writableParts() {
  const parts = PARTS_HERE();
  for (const part of parts)
    for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock", `${sentRef}.lock`])
      clearExpired(path.join(part.dir, name), `check ${part.branch}.git/${name} before sending again`);
  return parts;
}

async function preview() {
  await alone(async () => {
    if (!onHere()) return;
    mustHaveDocs();
    const copies = checkLeftOut({ preview: true });
    const parts = writableParts();
    if (!parts.includes(PARTS[1])) console.log(missingMemory);
    for (const part of parts) {
      const { old, stays, changed, files, out, spares, waiting } = await commit(part, copies, { preview: true });
      console.log(
        `${part.branch}: ${files.length} files on GitHub after the next send, ${changed.length} of them new, changed or deleted`,
      );
      for (const file of changed) console.log(`  goes: ${part.branch}/${file}`);
      if (spares) console.log(`  stays: ${sparesSay(spares)}`);
      if (waiting) console.log(`  waits: ${waitingSay(waiting)}`);
      for (const file of out) console.log(`  stays: ${part.branch}/${file} (on the left-out list)`);
      for (const { name, why } of stays) console.log(`  stays: ${name} (${why})`);
      for (const file of old) console.log(`  still in the older days: ${part.branch}/${file}`);
    }
  });
}

const sparesSay = (n) => `${n} picture${n === 1 ? "" : "s"} no doc or log names, or that can be drawn again`;
const waitingSay = (n) => `${n} new picture${n === 1 ? "" : "s"} until packed, three days at most`;
const missingMemory = "The memory folder is missing, so its backup was left alone";
const says = ({ docs = 0, memory = 0, state = 0, memoryMissing }) =>
  `${docs} docs files, ${memoryMissing ? "" : `${memory} memory notes, `}and ${state} files of the activity log and HQ's notes${memoryMissing ? `. ${missingMemory}` : ""}`;

async function send(startOver) {
  if (!entry(HERE)) return onHere();
  await alone(() => sendNow(startOver), failedSend);
}
// A power loss can leave an empty or zero-filled loose ref. Take
// Git's own writer lock and check again before exposing any packed ref.
function recoverEmptyRef(part, name, there) {
  const loose = path.join(part.dir, name),
    empty = () => {
      const stat = entry(loose);
      return stat?.isFile() && fs.readFileSync(loose).every((byte) => byte === 0);
    };
  if (empty()) {
    if (there) git(part, ["cat-file", "-e", `${there}^{commit}`]);
    const lock = `${loose}.lock`;
    fs.writeFileSync(lock, "", { flag: "wx" });
    try {
      if (empty()) fs.renameSync(loose, path.join(part.dir, name === sentRef ? "empty-sent" : "empty-main"));
    } finally {
      fs.unlinkSync(lock);
    }
  }
}
// Has a copy go on from what GitHub has: one whose own branch is lost or half written, and one that was starting over when it was cut off,
// which would leave the older days out. What GitHub has from anywhere else isn't here, and `push` leaves that alone.
function goOnFrom(part, there = "") {
  if (!entry(path.join(part.dir, "HEAD"))) return;
  recoverEmptyRef(part, ref, there);
  const main = mainOf(part);
  if (there === main) return;
  // A local commit that never arrived may contain something excluded
  // since then. Build on the confirmed remote tip, even if it is absent.
  if (there) git(part, ["cat-file", "-e", `${there}^{commit}`]);
  // Refuse a damaged commit graph before moving either tip. Both
  // ancestry results are safe to rebuild, a failed lookup isn't.
  if (there && main)
    try {
      git(part, ["merge-base", "--is-ancestor", there, main]);
    } catch (error) {
      if (error.status !== 1) throw error;
    }
  save(CHECKED, { ...mustRead(CHECKED), [part.branch]: null });
  // Keep just the last displaced local tip until the rebuilt send succeeds.
  if (main) git(part, ["update-ref", "refs/recovery/unsent", main]);
  if (there) git(part, ["update-ref", ref, there, main || "0".repeat(there.length)]);
  else git(part, ["update-ref", "-d", ref, main]);
  return main;
}
// Keep a durable root for every confirmed history. A local main can
// instead be an unsent commit, so it cannot tell us what reached GitHub.
function confirmedParts(parts, heads, startOver) {
  const last = mustRead(LAST),
    missing = [];
  for (const part of parts) {
    const there = heads[part.branch];
    if (there) recoverEmptyRef(part, sentRef, there);
    const previous = entry(path.join(part.dir, "HEAD")) ? mainOf(part, sentRef) : "";
    part.confirmed = previous;
    if (there === previous) continue;
    if (there && previous) {
      try {
        git(part, ["merge-base", "--is-ancestor", previous, there]);
      } catch (error) {
        if (error.status !== 1) throw error;
        missing.push(part);
        continue;
      }
    }
    if (there) {
      git(part, ["update-ref", sentRef, there, previous || "0".repeat(40)]);
      part.confirmed = there;
    } else if (previous || Object.hasOwn(last ?? {}, part.branch)) missing.push(part);
  }
  if (!missing.length) return parts;
  if (missing.some(({ branch }) => branch === startOver)) return parts.filter(({ branch }) => branch === startOver);
  const { branch } = missing[0];
  throw new Error(
    `GitHub no longer has the confirmed history of ${branch}. It's kept here. Only \`docs-backup start-over ${branch}\` begins again without those older days`,
  );
}
async function sendNow(startOver) {
  const on = onHere();
  if (!on) return;
  const { repo } = on;
  fs.writeFileSync(TRIED, "");
  const size = mustBePrivate(repo);
  mustHaveDocs();
  const available = writableParts();
  if (startOver && !available.some(({ branch }) => branch === startOver))
    throw new Error(`the ${startOver} folder is missing, so nothing was sent`);
  const copies = checkLeftOut(),
    heads = headsOn(repo),
    parts = confirmedParts(available, heads, startOver),
    counts = {};
  if (!available.includes(PARTS[1])) {
    counts.memoryMissing = true;
    // The presence of a count is also evidence that this branch existed.
    const last = mustRead(LAST);
    if (Object.hasOwn(last ?? {}, "memory")) counts.memory = last.memory;
  }
  const recovery = parts.map((part) => [part, goOnFrom(part, heads[part.branch])]);
  // All of them before the first goes, so one that can't be checked stops the others too.
  const pending = [];
  for (const part of parts) {
    const { spares, waiting, publish } = await commit(part, copies, { startOver: part.branch === startOver });
    pending.push({ part, publish });
    if (spares) counts.spares = spares;
    if (waiting) counts.waiting = waiting;
  }
  if (checkLeftOut({ preview: true }).snapshot !== copies.snapshot)
    throw new Error("the backup rules changed, so nothing was sent");
  // Remember only rules that completed the scan. Keep removed words through
  // any partial send, before even the first branch can be published.
  save(CHECKED, { ...mustRead(CHECKED), workWords: copies.rules.lines });
  const ready = pending.map(({ part, publish }) => ({ part, main: publish() }));
  let failed = null; // One that can't go now doesn't hold up the others.
  for (const { part, main } of ready) {
    if (!main) continue;
    if (mustRead(ON)?.repo !== repo) throw elsewhere("the backup was switched off during the send");
    try {
      counts[part.branch] = push(part, repo, main, heads[part.branch], part.branch === startOver, copies.snapshot);
      if (main !== part.confirmed) git(part, ["update-ref", sentRef, main, part.confirmed || "0".repeat(40)]);
      if (part.branch === startOver) save(STILL, { ...mustRead(STILL), [startOver]: [] });
    } catch (err) {
      if (err.elsewhere) throw err;
      failed ??= err;
      continue;
    }
    try {
      git(part, ["-c", "gc.autoDetach=false", "gc", "--quiet", "--auto"], { timeout: PUSH_MS });
    } catch {} // Only tidying, which the next one makes up for.
  }
  if (failed) throw failed;
  for (const [part, previous] of recovery)
    if (previous) git(part, ["update-ref", "-d", "refs/recovery/unsent", previous]);
  // A single-branch restart can't release removed exclusions or replace
  // the last evidence of other branches sent before refs/sent existed.
  if (parts.length !== available.length) {
    console.log(`The copy of ${startOver} started over, without its older days. The other branches were left alone.`);
    return;
  }
  save(LAST, { at: new Date().toISOString(), size, ...counts, removed: copies.removed });
  const removed = copies.removed.length + copies.rules.removed.length;
  if (removed) {
    tell(
      `${removed} backup exclusion${removed === 1 ? " was" : "s were"} removed`,
      "This send still used the old exclusions. Restore any you want to keep before the next send.",
    );
    if (copies.rules.removed.length) save(CHECKED, { ...mustRead(CHECKED), workWords: copies.rules.requested });
  }
  if (size < MUCH_KB) fs.rmSync(BIG, { force: true });
  else if (!fs.existsSync(BIG)) {
    tell(
      `The copy of your docs on GitHub is at ${gigabytes(size)}`,
      `GitHub asks for a repo under 10 GB, and nearly all of it is older days of pictures. ${takesOut("docs")}`,
    );
    fs.writeFileSync(BIG, "");
  }
  const trouble = json(TROUBLE);
  if (trouble)
    tell(
      "The daily copy of your docs reached GitHub again",
      `It had failed since ${new Date(trouble.since).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: ${trouble.why}`,
      trouble.id,
    );
  fs.rmSync(TROUBLE, { force: true });
  console.log(
    `Sent to ${repo}: ${says(counts)}.${startOver ? ` The copy of ${startOver} started over, without its older days.` : ""}`,
  );
  for (const name of copies.removed) console.log(`  ${name} (removed from the list, held until the next send)`);
}

function failedSend(err) {
  const why = whyOf(err),
    trouble = json(TROUBLE);
  // Told once, however often it fails until one goes through, and `status` has the last reason.
  if (trouble) save(TROUBLE, { ...trouble, why });
  else if (!err.elsewhere && !fs.existsSync(TROUBLE))
    save(TROUBLE, {
      since: new Date().toISOString(),
      why,
      id: tell(
        "The daily copy of your docs didn't reach GitHub",
        `${why}. Nothing is lost here, and it tries again in two hours or more, once nobody is at the computer.`,
      ),
    });
}

// Why it failed, for the terminal and the Activity log. Only what's written in this file goes as it is: the system's errors and
// Git's can name any file here, a left-out one too.
function whyOf(err) {
  const broken = damagedObject(err);
  if (broken) return broken.message;
  if (err.code === "ETIMEDOUT") return "GitHub took too long";
  if (err.command && err.code === "ENOENT") return `${path.basename(err.command)} is missing`;
  if (err.asksGitHub) {
    const lines = ((err.stderr && String(err.stderr)) || err.message).trim().split("\n");
    // A push that's refused says where it was going first.
    return withoutFiles(lines.find((line) => /^\s*(?:fatal|error|remote|!)\b|^\s*!/.test(line)) ?? lines[0])
      .trim()
      .replace(/[.:]$/, "");
  }
  if (err.command)
    return `${path.basename(err.command)} failed on this computer (${err.code ?? err.status ?? err.signal})`;
  return plainWhy(err);
}
// A name is a quoted word, or one with a slash or an ending. GitHub's own address, a branch and `HTTP/2` aren't.
const withoutFiles = (text) =>
  /[\\/"`]|(?<!\w)'|'(?!\w)|\.[a-z]\w*/i.test(
    text.replace(/['"(]*(?:https:\/\/)?(?:[\w-]+\.)*github\.com\S*|\brefs\/heads\/\w+|\bHTTP\/\d|\bi\/o\b/gi, ""),
  )
    ? "it was refused, and the answer isn't shown since it may name a file"
    : text;

function isMine(on) {
  try {
    return Boolean(on) && on.machine === thisComputer();
  } catch {
    return false;
  }
}
const gigabytes = (kb) => `${(kb / 1024 / 1024).toFixed(1)} GB`;
function status() {
  const on = json(ON),
    last = json(LAST),
    unpacked = json(FAILED),
    trouble = json(TROUBLE),
    when = (at) => new Date(at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
    mine = isMine(on),
    unconfirmed = mine && !trouble && entry(TRIED)?.mtimeMs > (entry(LAST)?.mtimeMs ?? 0),
    numbers = new Map(),
    lines = mine || !on ? leftOut(false, numbers) : [],
    here = listedFiles(lines),
    // One in a place the backup passes over is only looked up, since going through it is for the send.
    missing = lines.filter(
      (line) =>
        !(isAbove(line) && fs.existsSync(onDisk(line))) &&
        !here.some(
          ({ name, at, why }) =>
            (why !== "a link" && covers(line, name)) ||
            (why && covers(name, line) && fs.existsSync(path.join(at, line.slice(name.length)))),
        ),
    ),
    copies = mine && lines.length ? copiesOf(json(LEFT_OUT_IDS) ?? {}, (id) => id) : new Map(),
    names = mine
      ? [
          ...lines.filter((line) => !missing.includes(line)),
          ...(last?.removed ?? [])
            .filter((line) => !lines.includes(line))
            .map((name) => `${name} (removed from the list, held until the next send)`),
          ...(json(KEPT) ?? []).map((item) => `${item.name} (${decision(item, { lines, copies }).why})`),
        ]
      : [];
  console.log(
    [
      !on
        ? "Off on this computer."
        : mine
          ? `On: sends to ${on.repo} once a day.`
          : "Off on this computer: it isn't the one it was switched on for, or can't say which it is.",
      last && `Last saved ${when(last.at)}: ${says(last)}.`,
      last?.size && `GitHub had ${gigabytes(last.size)} of it before that.`,
      last?.spares && `Only here: ${sparesSay(last.spares)}.`,
      last?.waiting && `Not sent yet: ${waitingSay(last.waiting)}.`,
      unpacked && `Its pictures weren't packed on ${when(unpacked.at)}: ${unpacked.why}.`,
      trouble && `Failing since ${when(trouble.since)}: ${trouble.why}.`,
      unconfirmed && "The latest send hasn't confirmed which changes reached GitHub.",
      ...missing.map((line) => `Left-out line ${numbers.get(line)} needs a new path.`),
      names.length > 0 && `${names.length} stay${names.length === 1 ? "s" : ""} off GitHub:`,
    ]
      .filter(Boolean)
      .join(" "),
  );
  for (const name of names) console.log(`  ${name}`);
  for (const [branch, files] of Object.entries((mine && json(STILL)) || {}).filter(([, files]) => files.length)) {
    console.log(`${files.length} of them still in the older days of ${branch} on GitHub. ${takesOut(branch)}`);
    for (const file of files) console.log(`  ${branch}/${file}`);
  }
}

async function allow(name) {
  const part = PARTS_HERE().find(({ branch }) => name.startsWith(`${branch}/`)),
    file = name.slice(name.indexOf("/") + 1);
  if (!part || !filesOf(part).files.includes(file))
    throw new Error("name the file as `docs-backup status` does, like docs/nav/plan.md");
  const bytes = fs.readFileSync(path.join(part.tree, file)),
    id = blobId(bytes),
    hits = [...ticketsIn(file), ...(await hitsIn(part, bytes.toString("utf8"), rulesNow()))],
    held = notAllowed(hits, name, id),
    secrets = held.filter(({ secret }) => secret),
    // Never something it doesn't name, and never more than one sort at once: a secret first, as the Activity log says.
    fine = secrets.length ? secrets : held.filter(({ why }) => !isWork(why)),
    rest = held.filter((hit) => !fine.includes(hit)),
    say = (some) => [...new Set(some.map(({ kind, line }) => (line ? `${kind} on line ${line}` : kind)))].join(", ");
  if (fine.length)
    save(ALLOWED, [...new Set([...(mustRead(ALLOWED) ?? []), ...fine.map(({ why }) => approval(name, id, why))])]);
  console.log(
    [
      fine.length ? `Allowed only in this version of ${name}: ${say(fine)}.` : "",
      rest.length
        ? `It still stays here: ${say(rest)}.${rest.every(({ why }) => isWork(why)) ? " A word on your list of work words can't be allowed, only taken off the list." : " Run it again to allow that too."}`
        : fine.length
          ? "It goes with the next send."
          : `Nothing in ${name} looks like a secret.`,
    ]
      .filter(Boolean)
      .join(" "),
  );
}

async function main([command, repo, ...rest]) {
  if (command === "on" && /^[\w.-]+\/[\w.-]+$/.test(repo ?? "") && !rest.length) {
    const id = idHere();
    mustBeMine(id, json(ON)?.machine === id);
    mustBePrivate(repo);
    headsOn(repo);
    fs.mkdirSync(HERE, { recursive: true });
    save(ON, { repo, machine: id, since: new Date().toISOString() });
    console.log(
      `On: this computer sends its docs, its memory notes, its activity log and HQ's notes to ${repo} once a day.`,
    );
  } else if (command === "off" && repo === undefined) {
    fs.rmSync(ON, { force: true });
    console.log("Off on this computer. What was sent stays on GitHub.");
  } else if (command === "send" && repo === undefined) await send();
  else if (command === "preview" && repo === undefined) await preview();
  else if (command === "status" && repo === undefined) status();
  else if (command === "start-over" && PARTS.some(({ branch }) => branch === repo) && !rest.length) await send(repo);
  else if (command === "allow" && repo && !rest.length) await allow(repo.replaceAll("\\", "/"));
  else {
    console.error(
      "usage: docs-backup on <owner/repo> | off | preview | send | status | allow <file> | start-over <docs|memory|state>",
    );
    process.exitCode = 64;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    const args = process.argv.slice(2);
    if (["on", "allow"].includes(args[0])) await alone(() => main(args));
    else await main(args);
  } catch (err) {
    console.error(`docs-backup: ${whyOf(err)}`);
    process.exitCode = 1;
  }
}
