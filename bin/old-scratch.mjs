// old-scratch: what Claude's sessions left in Temp goes once nothing in it was touched for 14 days (Tommy's yes, 2026-12-31).
// disk-care.mjs runs it before the daily count, and `disk-care scratch` only says what would go.
//
// Only what holds the space and nobody writes by hand goes: pictures, films, fonts, compiled files, and what a session's commands printed.
// Everything else stays, whatever it is: every text, script, patch, archive and database, repos and packages whole, browser profiles, and
// links, which are never followed. OpenCode's folders stay too: they have any name, so nobody can say for sure that no chat means one.
// docs/decisions.md says what reviews found before this was cut down to that.
//
// A session's folder is looked at as one. All of it stays with a new file anywhere in it, when a recent or open chat has it or names it, when
// any session of OpenCode, a program, a doc, an HQ note or a memory does. What can't be read or told stays, and chats are never touched.
//
// A folder with Blender's work in it, or whose own chat mentions it, stays whole too, since a picture can take hours there. So does one whose
// chat Claude Code has deleted by now, as nothing says any more what made it.
//
// Before anything in a folder is deleted, all of it is set aside under another name. Windows refuses that while a program works in it or
// has a file in it open, though not when it only loaded a library from there. From then on nobody can write in it, and its name says what it
// was, so a run that's cut off is put right by the next.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { inUse } from "../plugins/tc/skills/cleanup/finished-folders.mjs";
import { replaceFile } from "./replace-file.mjs";

export const DAYS = 14;
const DAY = 864e5,
  HOUR = 36e5,
  MB = 2 ** 20,
  // Of paths and sizes, for some 40,000 lines. With the one before it, twice that.
  LOG_MB = 5,
  // How old an answer to "is anyone using this" may be. Asking takes a second or two.
  FRESH_MS = 15_000,
  WINDOWS = process.platform === "win32",
  GOING = ".disk-care-going-",
  // What came back to a name that was taken by then. No doc finds it under this one, so it stays.
  ASIDE = "set-aside-";
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}",
  IS_UUID = new RegExp(`^${UUID}$`, "i"),
  // How a chat says which folder is its own, and what a folder's name looks like in one. A link can have %5C before an id,
  // and a path can begin with one.
  OWN = new RegExp(`Scratchpad directory: [^"]{1,400}?[\\\\/](\\d{12}|${UUID})[\\\\/]+scratchpad`, "i"),
  NAMES = [/\d{12}/g, new RegExp(`[\\\\/CF]${UUID}`, "g"), /-[0-9a-f]{12}[\\/]/g];

// What goes. Never a kind that can hold what somebody made some other way, like an archive, an .svg or a .pdf.
const KINDS = new Set(
  (
    "png jpg jpeg gif webp avif bmp ico tif tiff exr tx hdr ktx2 mp4 webm mov mkv " +
    "ttf otf woff woff2 exe dll so dylib node wasm lib pdb rlib rmeta dill dex class pyc"
  ).split(" "),
);
// A patch or a script a command printed, also inside JSON.
const BY_HAND =
  /diff --git |\*\*\* (Begin|Update|Add) |@@ -\d|\+\+\+ \S|From [0-9a-f]{40} |Index: \S|#! ?\/|-----BEGIN |SQLite format 3|\d[acd]\d+(,\d+)?(\r|\\+r)?(\n|\\+n)[<>] /;
// A sign-in a command printed: a name with a value, or a value that says what it is.
const SECRET = [
  /(token|secret|passw(or)?d|passkey|cookie|api[_-]?key|authorization|credential)\w*[\\"']*\s*[:=]\s*([[{]|[\\"']*[^\s\\"']{8})/i,
  /\b(sk[-_]|gh[a-z]_|github_pat_|npm_|xox[a-z]-|AKIA|AIza|eyJ)[\w-]{12}|:\/\/[^\/\s:@"]+:[^@\s\/]+@|Bearer \S{8}|Netscape HTTP Cookie/,
];
const PROFILE = new Set(
    ["login data", "web data", "local state", "cookies", "logins.json", "key4.db", "cookies.sqlite"], // Files.
  ),
  PROFILE_FOLDERS = new Set(["local storage", "session storage", "indexeddb", "leveldb", ".auth"]);
// Blender's work: a script for it, or a chat with one in it or a command that ran it. It's loose, so that it rather keeps too much.
const BLENDER = /\bbpy\b|(?:[Bb]lender|BLENDER)[^\n]{0,200}?[\s"'](-b|-P|--background|--python)\b/;
const hasFile = (node) => (node.inside ?? []).some((one) => one.kind === "file" || hasFile(one));
const PACKAGES = new Set(["node_modules", "site-packages"]),
  REPOS = new Set([".git", ".jj", ".hg", ".svn"]);

// The number Claude Code gives a session's folder on Windows. Who.claude checks it against what the chats say.
export const folderOf = (id) =>
  String(createHash("sha256").update(id).digest().readBigUInt64BE() % 10n ** 12n).padStart(12, "0");

const lstat = (at) => {
  try {
    return fs.lstatSync(at, { throwIfNoEntry: false });
  } catch (error) {
    if (error.code !== "ENOTDIR") throw error; // A path that goes on after a file, which Windows calls not there.
  }
};
const listed = (at) => fs.readdirSync(at, { withFileTypes: true });
const slashes = (at) => at.replace(/[\\/]+/g, "/");
// As a disk that takes both for one compares names. On Linux it only keeps more.
const plain = (at) => slashes(at).normalize("NFC").toLowerCase();
const within = (at, top) => at === top || at.startsWith(top + path.sep);
const firstLine = (error) => error.message.split("\n")[0];

function run(command, args, env) {
  return new Promise((done, fail) => {
    const child = execFile(
      command,
      args,
      { cwd: os.homedir(), env: { ...process.env, ...env }, maxBuffer: 1 << 29, windowsHide: true, timeout: 180_000 },
      (error, out) => (error ? fail(error) : done(out)),
    );
    child.stdin?.end();
  });
}
// Goes through a file's text a part at a time, until `found` says so. A word can sit across two parts, so each starts with the end of the last.
function lookIn(file, found) {
  const fd = fs.openSync(file),
    part = Buffer.alloc(4 * MB);
  try {
    for (let last = "", n; (n = fs.readSync(fd, part, 0, part.length, null));) {
      // Without the colours and the zeros, as in `finder`.
      const text =
        last +
        part
          .latin1Slice(0, n)
          .replaceAll("\0", "")
          .replace(/(\x1b|\\u001b)\[[\d;]*m/g, "");
      if (found(text)) return true;
      last = text.slice(-1000);
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

// ---- which folders there are

// The folders that hold sessions' own ones.
// `mac` is where Claude keeps them on a Mac, which isn't in Temp. Only disk-care's own command gives it, so a test never gets near it.
export const macScratch = () => (process.platform === "darwin" ? `/private/tmp/claude-${process.getuid()}` : undefined);
function groupsOf(temp, mac) {
  const groups = [];
  for (const top of [path.join(temp, "claude"), ...(mac ? [mac] : [])]) {
    // With a repo around them they'd be parts of it, and nothing here asks for that.
    if (!lstat(top)?.isDirectory() || [path.dirname(top), top].some((at) => lstat(path.join(at, ".git")))) continue;
    for (const one of listed(top)) {
      const at = path.join(top, one.name),
        is = (name) => (one.name === "s" ? /^\d{12}$/ : IS_UUID).test(name);
      if (one.isDirectory() && !lstat(path.join(at, ".git"))) groups.push({ at, top, is });
    }
  }
  return groups;
}
// Each folder a session left. Anything else in there isn't a session's for sure.
const unitsOf = (groups) =>
  groups.flatMap(({ at, top, is }) =>
    listed(at)
      .filter((one) => one.isDirectory() && is(one.name))
      .map(({ name }) => ({ at: path.join(at, name), top, id: name.toLowerCase() })),
  );

// ---- who uses them

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== "ESRCH";
  }
};
// Every running program with what it was started with, also inside Linux on Windows. Elsewhere the files they have
// open too, which Windows itself guards.
async function runningPrograms() {
  const ps = "ps -axww -o args=";
  if (!WINDOWS) return [await run("sh", ["-c", ps]), ...(await inUse())].join("\n");
  const text = [
    await run("powershell", [
      ...["-NoProfile", "-NonInteractive", "-Command"],
      `[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process |
       ForEach-Object { '{0} <{1}> {2}' -f $_.CommandLine, $_.Name, $_.ExecutablePath }`,
    ]),
  ];
  if (text[0].length < 1000) throw new Error("the list of programs came back empty");
  // It fails by itself when Linux isn't there or isn't running, and asking this doesn't start it.
  const linux = await run("wsl", ["--list", "--running", "--quiet"], { WSL_UTF8: "1" }).catch((error) => {
    if (error.killed || /<(wslhost|wslrelay|vmmem\w*)(\.exe)?>/i.test(text[0])) throw error;
    return "";
  });
  for (const name of linux.split(/\r?\n/).filter(Boolean))
    text.push(
      await run("wsl", [
        ...["-d", name, "-u", "root", "--exec", "sh", "-c"],
        `${ps}; ls -l /proc/[0-9]*/cwd /proc/[0-9]*/fd 2>/dev/null; true`,
      ]),
    );
  return text.join("\n");
}

// Which folders a session or program uses. `fresh` asks again, and what doesn't change between two times isn't read twice.
class Who {
  constructor({ home, units, now, since, programs, fresh }) {
    Object.assign(this, { home, now, since, ask: programs, freshMs: fresh, asked: 0 });
    this.units = Map.groupBy(units, ({ id }) => id);
    this.find = finder(units);
    this.used = new Set(); // Every folder that a session names.
    this.chats = new Map(); // How far each of Claude's was read, and the folder it calls its own.
    this.sessions = new Map(); // When each of OpenCode's had last changed as it was read.
  }
  async fresh() {
    if (Date.now() - this.asked < this.freshMs) return;
    const asked = Date.now();
    this.programs = await this.ask();
    this.said = plain(this.programs);
    this.claude();
    this.openCode();
    this.asked = asked;
  }
  busy({ at, top, id }) {
    return this.used.has(at) || this.ids.has(id) || this.said.includes(plain(path.relative(path.dirname(top), at)));
  }

  // The ids and folder numbers of every chat that's recent or open, and the folders it or a helper of it names.
  claude() {
    this.ids = new Set();
    const add = (id) => this.ids.add(id.toLowerCase()).add(folderOf(id.toLowerCase()));
    const dirs = fs.readdirSync(this.home).filter((name) => name.startsWith(".claude"));
    for (const dir of dirs) {
      const open = path.join(this.home, dir, "sessions");
      for (const { name } of lstat(open) ? listed(open) : [])
        if (name.endsWith(".json")) {
          try {
            const { pid, sessionId } = JSON.parse(fs.readFileSync(path.join(open, name), "utf8"));
            if (alive(pid)) add(sessionId);
          } catch (error) {
            throw new Error(`${path.join(open, name)}: ${error.message}`);
          }
        }
    }
    for (const [id] of this.programs.matchAll(new RegExp(UUID, "gi"))) add(id);

    // A chat is a file, and a folder of the same name holds its helpers'. Two accounts can share one folder of them.
    const chats = new Map(),
      projects = dirs.map((dir) => path.join(this.home, dir, "projects")).filter((at) => lstat(at));
    for (const at of new Set(projects.map((one) => fs.realpathSync(one))))
      for (const project of listed(at)) {
        if (project.isFile()) continue;
        for (const { name } of listed(path.join(at, project.name))) {
          const id = name.replace(/\.jsonl$/, "").toLowerCase(),
            its = path.join(at, project.name, name);
          if (!IS_UUID.test(id)) continue;
          for (const file of name.endsWith(".jsonl") ? [its] : chatsIn(its))
            chats.set(id, (chats.get(id) ?? []).concat({ file, its: fs.statSync(file) }));
        }
      }
    this.files = chats;
    this.byFolder = new Map([...chats.keys()].flatMap((id) => [id, folderOf(id)].map((name) => [name, id])));
    const left = [...chats].filter(([id, files]) => {
      const last = Math.max(...files.map(({ its }) => its.mtimeMs));
      if (last > this.now + HOUR) throw new Error("a chat is newer than now, so the clock is wrong");
      return last > this.since || this.ids.has(id);
    });
    let told = 0,
      right = 0;
    const been = new Set();
    for (const [id, files] of left) {
      if (been.has(id)) continue;
      been.add(id);
      add(id);
      for (const { file, its } of files) {
        const own = this.readChat(file, its.size);
        if (!own) continue;
        told++;
        if (own === id || own === folderOf(id)) right++;
        // A fork goes on in the folder of the one it came from, and with what that one's helpers did.
        const from = this.byFolder.get(own);
        if (from) left.push([from, chats.get(from)]);
      }
    }
    for (const name of ["sessions", "archived_sessions"]) {
      const codex = path.join(this.home, ".codex", name);
      for (const file of lstat(codex) ? chatsIn(codex) : []) {
        const its = fs.statSync(file);
        if (its.mtimeMs > this.since) this.readChat(file, its.size);
      }
    }
    if (!right || right < told / 2) throw new Error("no recent chat says which folder is whose");
  }
  // Why all of it stays: Blender may have made it, where one picture can take hours, and nothing else has it.
  whyWhole({ at, id }, tree) {
    const isWork = (dir, node) =>
      (node.inside ?? []).some((one) => {
        const its = path.join(dir, one.name);
        if (one.kind !== "file") return isWork(its, one);
        return /\.blend\d*$/i.test(one.name) || (/\.py$/i.test(one.name) && lookIn(its, (text) => BLENDER.test(text)));
      });
    const its = this.byFolder.get(id),
      chat = this.files.get(its) ?? [];
    // A helper's chat can outlive the one that started it.
    if (!chat.some(({ file }) => path.basename(file) === `${its}.jsonl`))
      return hasFile(tree) ? "its chat is gone" : "";
    return isWork(at, tree) || chat.some(({ file }) => lookIn(file, (text) => BLENDER.test(text)))
      ? "made with Blender"
      : "";
  }
  // Reads on from where it was the last time, in whole lines, and gives the first folder the chat calls its own.
  readChat(file, size) {
    const was = this.chats.get(file) ?? { own: null, at: 0 };
    this.chats.set(file, was);
    if (was.at >= size) return was.own;
    const fd = fs.openSync(file);
    try {
      for (let part = Buffer.allocUnsafe(4 * MB), n; (n = fs.readSync(fd, part, 0, part.length, was.at));) {
        const end = part.subarray(0, n).lastIndexOf(10) + 1;
        // A picture makes a line longer than this.
        if (!end && n === part.length) {
          part = Buffer.allocUnsafe(2 * part.length);
          continue;
        }
        const text = part.latin1Slice(0, end || n);
        was.own ??= OWN.exec(text)?.[1].toLowerCase() ?? null;
        this.readLines(text);
        if (!end) break; // The last line can still be half written, so it's read again.
        was.at += end;
      }
    } finally {
      fs.closeSync(fd);
    }
    return was.own;
  }
  // Marks what these lines of a chat name as used, but for what a command only showed: a list of old folders uses none of them.
  readLines(text) {
    const been = new Set();
    // One at a time, which is much quicker than both in one. There can be 30 GB of chats.
    for (const names of NAMES)
      for (const { 0: name, index } of text.matchAll(names)) {
        // The last one finds an id by its end, which is six times quicker than by all of it.
        const id = name[0] === "-" ? text.slice(index - 23, index + 13) : name.replace(/^[^0-9a-f]/, ""),
          units = this.units.get(id);
        if (!units || units.every(({ at }) => this.used.has(at))) continue;
        const from = text.lastIndexOf("\n", index) + 1;
        if (been.has(from)) continue;
        been.add(from);
        const to = text.indexOf("\n", index),
          line = text.slice(from, to < 0 ? undefined : to);
        let says = line;
        try {
          const one = JSON.parse(line),
            parts = one.message?.content;
          // What Tommy picked in a question's box, or typed while turning a command down, comes back as a result too.
          if (!one.toolUseResult?.answers) {
            delete one.toolUseResult;
            if (Array.isArray(parts))
              one.message.content = parts.filter(
                (part) =>
                  part.type !== "tool_result" ||
                  (part.is_error && JSON.stringify(part).includes("The user doesn't want")),
              );
          }
          says = JSON.stringify(one);
        } catch {
          /* Half a line: all of it counts. */
        }
        for (const { at } of this.find(says)) this.used.add(at);
      }
  }

  // The folders any session of OpenCode's names, however old. It doesn't say which ones are open, and few name one of Claude's.
  openCode() {
    const store = path.join(this.home, ".local/share/opencode/opencode.db");
    if (!lstat(store)) return;
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite"),
      db = new DatabaseSync(store, { readOnly: true }),
      use = (words) => {
        for (const { at } of this.find(words)) this.used.add(at);
      };
    try {
      // What was sent and waits for its turn. An older OpenCode has no such table.
      if (db.prepare("select name from sqlite_master where name = 'session_inbox'").get())
        for (const { payload } of db.prepare("select payload from session_inbox").all()) use(String(payload));
      for (const one of db.prepare("select * from session_v2").all()) {
        // A step under way can be there before the session's own time moves, so what changed lately is read again.
        if (this.sessions.get(one.id) === one.time_updated && one.time_updated < this.now - DAY) continue;
        use(JSON.stringify(one));
        for (const table of ["session_message", "session_part"])
          for (const { data } of db.prepare(`select data from ${table} where session_id = ?`).iterate(one.id))
            use(String(data));
        this.sessions.set(one.id, one.time_updated);
      }
    } finally {
      db.close();
    }
  }
}
const chatsIn = (at) =>
  listed(at).flatMap((one) => {
    const its = path.join(at, one.name);
    return one.isDirectory() ? chatsIn(its) : one.name.endsWith(".jsonl") ? [its] : [];
  });

// ---- what words name

// Gives a function that finds these folders in a text. Windows writes some text with a zero after each letter.
function finder(units) {
  const byId = Map.groupBy(units, ({ id }) => id),
    names = new RegExp(
      `(?<!\\d)\\d{12}(?!\\d)|(?<=[\\\\/]|%5c|%2f)${UUID}(?!\\.jsonl)|${UUID}(?=[\\\\/]|%5c|%2f)`,
      "g",
    );
  return function* (text) {
    for (const [name] of text.replaceAll("\0", "").toLowerCase().matchAll(names)) yield* byId.get(name) ?? [];
  };
}

// Which of these folders a doc, an HQ note or a memory names, and which one does. All of such a folder stays: the words can go on with
// another picture in it by its bare name, and a page in it needs what's around it. `fresh` reads only what changed since.
class Named {
  constructor({ home, units, fresh }) {
    Object.assign(this, {
      home,
      find: finder(units),
      freshMs: fresh,
      named: new Map(),
      read: 0,
      entries: new Map(),
    });
  }
  fresh(final = false) {
    if (!final && Date.now() - this.read < this.freshMs) return;
    const began = Date.now(),
      left = [path.join(this.home, "docs"), path.join(this.home, ".local/state/hq")],
      been = new Set();
    for (const dir of fs.readdirSync(this.home).filter((name) => name.startsWith(".claude"))) {
      const projects = path.join(this.home, dir, "projects");
      if (lstat(projects)) left.push(...fs.readdirSync(projects).map((name) => path.join(projects, name, "memory")));
    }
    while (left.length) {
      const at = left.pop();
      // A directory's time covers arrivals and renames, not edits inside an existing file.
      // Check each entry's metadata again, resolving only links and listing only changed directories.
      const entry = fs.lstatSync(at, { bigint: true, throwIfNoEntry: false });
      if (!entry) continue;
      const real = entry.isSymbolicLink() ? fs.realpathSync(at) : at;
      if (been.has(real)) continue;
      been.add(real);
      const its = entry.isSymbolicLink() ? fs.statSync(real, { bigint: true }) : entry;
      const stamp = `${its.dev}:${its.ino}:${its.mode}:${its.size}:${its.mtimeNs}:${its.ctimeNs}`;
      const prior = this.entries.get(real);
      if (its.isDirectory()) {
        const children =
          prior?.stamp === stamp
            ? prior.children
            : listed(real)
                .filter(({ name }) => ![".git", "node_modules"].includes(name))
                .map(({ name }) => path.join(real, name));
        this.entries.set(real, { stamp, children });
        for (const child of children) left.push(child);
        continue;
      }
      const kind = path.extname(real).slice(1).toLowerCase();
      // A .tsv is a list of paths that may go, and a log is what a program said.
      if (KINDS.has(kind) || ["tsv", "log", "pdf", "zip"].includes(kind)) continue;
      if (prior?.stamp === stamp) continue;
      this.entries.set(real, { stamp });
      for (const unit of this.find(fs.readFileSync(real, "utf8"))) this.named.set(unit.at, `named in ${real}`);
    }
    this.read = began;
  }
  why({ at }) {
    return this.named.get(at);
  }
}

// ---- what's in it

class Young extends Error {}
// Everything in a folder with its size and times, and never past a link. Anything touched since then ends it, and what can't be read is marked.
function read(at, since, drive) {
  const its = fs.lstatSync(at),
    // Each new clone of a repo is another name for its files, which changes this time in every older clone.
    changed = its.nlink > 1 && its.isFile() ? 0 : its.ctimeMs,
    last = Math.max(its.mtimeMs, changed, its.birthtimeMs),
    node = { name: path.basename(at), size: its.size, time: its.mtimeMs, changed, bytes: 0, files: 0 };
  if (last > since) throw new Young();
  if (its.isSymbolicLink()) return { ...node, kind: "link" };
  if (drive !== undefined && its.dev !== drive) return { ...node, kind: "odd" }; // Another one, opened in here.
  if (its.isFile()) return { ...node, kind: "file", bytes: its.size, files: 1 };
  let names;
  try {
    names = its.isDirectory() && listed(at);
  } catch {
    /* Marked below. */
  }
  if (!names) return { ...node, kind: "odd" };
  node.kind = "folder";
  // Files first, since a new one ends it soonest.
  node.inside = names
    .sort((a, b) => a.isDirectory() - b.isDirectory())
    .map(({ name }) => {
      try {
        return read(path.join(at, name), since, its.dev);
      } catch (error) {
        if (error instanceof Young) throw error;
        return { name, kind: "odd", bytes: 0, files: 0 };
      }
    });
  for (const one of node.inside) {
    node.bytes += one.bytes;
    node.files += one.files;
  }
  return node;
}
const same = (was, is, top = true) =>
  was.kind === is.kind &&
  was.size === is.size &&
  was.time === is.time &&
  (top || !was.changed || was.changed === is.changed) && // Setting it aside changes only its own.
  was.inside?.length === is.inside?.length &&
  (was.inside ?? []).every((one, i) => one.name === is.inside[i].name && same(one, is.inside[i], false));

const isDatabase = (at, { name }) => /-(wal|shm|journal)$/.test(name) || head(at).startsWith("SQLite format 3");
function head(file) {
  const fd = fs.openSync(file),
    text = Buffer.alloc(8192);
  try {
    return text.latin1Slice(0, fs.readSync(fd, text, 0, text.length, 0));
  } finally {
    fs.closeSync(fd);
  }
}
// Whether its first part is only text, whatever its name says. No picture or program gets that far without a control character.
const isText = (at) => !/[\x01-\x08\x0e-\x1a\x1c-\x1f]/.test(head(at).replaceAll("\0", ""));

// Sorts one folder into what may go, as the topmost folders that go whole, and what stays with why.
function sort(unit, tree) {
  const go = [],
    stays = [];
  const whyFile = (at, { name, size }) => {
    // What a command of a session printed, by the only place Claude puts that.
    if (/^tasks[\\/][\w-]+\.output$/.test(path.relative(unit.at, at))) {
      const holds = size && lookIn(at, (text) => BY_HAND.test(text) || SECRET.some((one) => one.test(text)));
      return holds && "printed a patch, a script or a sign-in";
    }
    if (!KINDS.has(path.extname(name).slice(1).toLowerCase())) return "not a kind that goes";
    if (isDatabase(at, { name })) return "a database, which can hold sign-ins";
    return isText(at) && "text, whatever its name says";
  };
  const whyFolder = ({ name, inside }) => {
    const files = new Set(),
      folders = new Set();
    for (const one of inside) (one.kind === "folder" ? folders : files).add(one.name.toLowerCase());
    const has = (one) => files.has(one) || folders.has(one);
    if (REPOS.has(name.toLowerCase()) || [...REPOS].some(has) || (has("head") && (has("objects") || has("refs"))))
      return "a repo";
    if (PACKAGES.has(name.toLowerCase())) return "packages";
    if (name.startsWith(ASIDE)) return "was set aside when another took its name";
    if (
      [...PROFILE].some(has) ||
      [...PROFILE_FOLDERS].some((one) => folders.has(one) || name.toLowerCase() === one) ||
      inside.some((one) => one.name === "Network" && one.inside?.some((its) => its.name === "Cookies"))
    )
      return "a browser's profile";
  };
  const goes = (at, node) => {
    let why;
    try {
      if (node.kind === "link") why = "a link";
      else if (node.kind === "odd") why = "can't be read";
      else why = node.kind === "file" ? whyFile(at, node) : whyFolder(node);
    } catch {
      why = "can't be read";
    }
    if (why) {
      stays.push({ at, bytes: node.bytes, why });
      return false;
    }
    if (node.kind === "file") return true;
    const may = node.inside.filter((one) => goes(path.join(at, one.name), one));
    if (may.length === node.inside.length) return true;
    for (const one of may) go.push({ at: path.join(at, one.name), node: one });
    return false;
  };
  if (goes(unit.at, tree)) go.push({ at: unit.at, node: tree });
  return { go, stays };
}

// ---- deleting

// Deletes only what was looked at, a file at a time, so anything that turned up since is still there.
function wipe(at, node) {
  const its = fs.lstatSync(at);
  if (node.kind === "folder") {
    if (!its.isDirectory()) throw new Error("it changed");
    for (const one of node.inside) wipe(path.join(at, one.name), one);
    return fs.rmdirSync(at);
  }
  if (!its.isFile() || its.size !== node.size || its.mtimeMs !== node.time) throw new Error("it changed");
  fs.unlinkSync(at);
}
// Gives what was set aside its name back. When there's a new one by now, it goes in there, or beside it when that's a file.
async function putBack(aside) {
  const from = path.join(path.dirname(aside), path.basename(aside).slice(GOING.length));
  let to = from;
  for (let n = 1; lstat(to); n++)
    to = lstat(from).isDirectory() ? path.join(from, `${ASIDE}${n}`) : `${from}.${ASIDE}${n}`;
  for (let left = 20; ; left--)
    try {
      return fs.renameSync(aside, to);
    } catch (error) {
      // An antivirus can hold a file for a moment.
      if (!left) throw new Error(`${aside} can't get its name back: ${firstLine(error)}`);
      await new Promise((done) => setTimeout(done, 250));
    }
}
class Stuck extends Error {}
async function remove(unit, tree, go, { log, now }) {
  for (let up = unit.at; up !== unit.top; up = path.dirname(up)) {
    if (!within(up, unit.top) || lstat(up).isSymbolicLink()) throw new Error("it's behind a link");
  }
  const aside = path.join(path.dirname(unit.at), GOING + path.basename(unit.at)),
    gone = [];
  if (lstat(aside)) throw new Error("another one of that name is set aside");
  fs.renameSync(unit.at, aside);
  let failed;
  try {
    if (!same(tree, read(aside, Infinity))) throw new Error("it changed");
    for (const { at, node } of go) {
      log(`${node.bytes}\t${node.files}\t${at}`); // First, so nothing goes without a line.
      try {
        wipe(path.join(aside, path.relative(unit.at, at)), node);
      } catch (error) {
        log(`some of it is left: ${firstLine(error)}\t\t${at}`);
        throw error;
      }
      gone.push({ at, bytes: node.bytes, files: node.files });
    }
  } catch (error) {
    failed = error;
  }
  if (lstat(aside))
    await putBack(aside).catch((error) => {
      throw new Stuck(error.message);
    });
  return { gone, failed };
}

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return {}; // Not there, or cut off by a full disk: then it only looks again.
  }
};

// Looks at every session's folder, and with `really` deletes what may go. Gives { go, stays, stopped }: `stopped` is why it couldn't do all.
// `programs`, `before`, `fresh` and `days` are for a test or a try.
export async function oldScratch({
  home,
  temp,
  mac,
  now = Date.now(),
  days = DAYS,
  until = Infinity,
  really = false,
  programs = runningPrograms,
  before,
  fresh = FRESH_MS,
}) {
  const since = now - days * DAY,
    state = path.join(home, ".local/state/disk-care"),
    looks = path.join(state, "looked.json"),
    record = path.join(state, "deleted.log"),
    result = { go: [], stays: [], stopped: "" },
    stop = (why) => (result.stopped ||= why),
    tooLong = "it ran out of time, and goes on the next day";
  const log = (line) => {
    try {
      fs.mkdirSync(state, { recursive: true });
      if (lstat(record)?.size >= LOG_MB * MB) replaceFile(record, `${record}.old`);
      fs.appendFileSync(record, `${new Date(now).toISOString()}\t${line}\n`);
    } catch (error) {
      throw new Stuck(`nothing goes without a line in ${record}: ${firstLine(error)}`);
    }
  };
  const groups = groupsOf(temp, mac);
  if (really)
    try {
      // What a run that was cut off had set aside is looked at again like any other.
      for (const { at, is } of groups)
        for (const { name } of listed(at))
          if (name.startsWith(GOING) && name !== GOING && is(name.slice(GOING.length)))
            await putBack(path.join(at, name));
    } catch (error) {
      stop(error.message);
      return result;
    }
  const units = unitsOf(groups),
    // When each was last looked through, for those where something had to stay, so the same ones aren't read every day.
    looked = really ? readJson(looks) : {};
  const old = (unit) => {
    try {
      return read(unit.at, since);
    } catch {
      return null; // Touched since, or gone.
    }
  };
  // Half the time at most goes to finding them, or a big pile would take all of it each day and nothing would go.
  const half = Date.now() + (until - Date.now()) / 2,
    list = [];
  for (const unit of units) {
    if (Date.now() > half) {
      stop(tooLong);
      break;
    }
    if (!(looked[unit.at] > since) && old(unit)) list.push(unit);
  }
  if (!list.length) return result;

  const who = new Who({ home, units: list, now, since, programs, fresh }),
    named = new Named({ home, units: list, fresh });
  let failures = 0;
  // Everything that can change while this runs, asked again before each one.
  const lately = async () => {
    named.fresh(); // First, since the chats can push all else out of the disk's cache.
    await who.fresh();
  };
  try {
    for (const unit of list) {
      await lately(); // The first time takes minutes, so the time is looked at after it.
      if (Date.now() > until) {
        stop(tooLong);
        break;
      }
      const tree = !who.busy(unit) && old(unit);
      if (!tree) continue;
      let found;
      try {
        found = named.why(unit)
          ? { go: [], stays: [{ at: unit.at, bytes: tree.bytes, why: named.why(unit) }] }
          : sort(unit, tree);
        const why = found.go.length && who.whyWhole(unit, tree);
        if (why) found = { go: [], stays: [{ at: unit.at, bytes: tree.bytes, why }] };
      } catch {
        continue; // One that's going away right now holds up none of the others.
      }
      const { go, stays } = found;
      let failed;
      if (really && go.length) {
        before?.(unit.at);
        await who.fresh();
        named.fresh(true);
        if (who.busy(unit) || named.why(unit)) {
          result.stays.push({ at: unit.at, bytes: tree.bytes, why: named.why(unit) || "in use" });
          continue;
        }
        try {
          const done = await remove(unit, tree, go, { log, now });
          result.go.push(...done.gone);
          failed = done.failed;
        } catch (error) {
          if (error instanceof Stuck) throw error;
          failed = error;
        }
        if (failed instanceof Stuck) throw failed;
        if (failed) failures++;
        if (failed) stays.push({ at: unit.at, bytes: tree.bytes, why: `in use, or it changed: ${firstLine(failed)}` });
      } else result.go.push(...go.map(({ at, node }) => ({ at, bytes: node.bytes, files: node.files })));
      result.stays.push(...stays);
      if (stays.length && !failed) looked[unit.at] = now;
    }
  } catch (error) {
    stop(firstLine(error));
  }
  // One is a program that's in it. When it's all of them, something else is wrong.
  if (failures > 2 && !result.go.length) stop(`none of ${failures} folders could be deleted`);
  if (really) {
    fs.mkdirSync(state, { recursive: true });
    const kept = Object.entries(looked).filter(([at]) => lstat(at));
    fs.writeFileSync(`${looks}.next`, JSON.stringify(Object.fromEntries(kept)));
    replaceFile(`${looks}.next`, looks);
  }
  return result;
}
