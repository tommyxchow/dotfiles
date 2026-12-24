#!/usr/bin/env node
// docs-backup: a second copy of ~/docs and of Claude Code's memory notes, in one private GitHub repo.
//
//   docs-backup on <owner/repo>   switches it on for this computer, once GitHub says the repo is private
//   docs-backup off               switches it off here; what was sent stays on GitHub
//   docs-backup send              sends what's new now
//   docs-backup status            where it goes, when it last saved, and what stays off GitHub
//   docs-backup allow <file>      what looks like a secret in this file isn't one, so send it: docs/nav/plan.md
//
// It's off on every computer until `on` is run there, since these dotfiles are on machines whose docs must
// never leave them. `on` writes down which computer it was run on, so a home folder copied to another one
// sends nothing from there.
//
// docs-history's hook starts `send` in the background at the end of a turn, once a day. Each send adds one
// commit of the files as they are then to a git folder of its own, and pushes it: ~/docs to the branch `docs`,
// and ~/.claude/projects/*/memory to `memory`. It doesn't send docs-history's commits, since those name every
// file and session, and the daily trim writes them again, which would send every picture again.
//
// To get them back on a new computer, before its installer runs:
//   git clone -c core.autocrlf=false -c core.longpaths=true -b docs https://github.com/<owner/repo> ~/docs && rm -rf ~/docs/.git
//   the same with `-b memory` into an empty folder, then copy the folders in it into ~/.claude/projects
//
// ~/.local/state/docs-backup/left-out names what never goes, a file or a folder a line: `docs/nav/plan.md` or
// `memory/<project>/memory/<note>.md`. One that was sent before goes from GitHub's history too, by starting that
// branch over, which drops its older days and sends every file in it again.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.join(os.homedir(), ".local", "state", "docs-backup");
const at = (name) => path.join(HERE, name);
const ON = at("on.json"),
  TRIED = at("tried"),
  LAST = at("last.json"),
  TROUBLE = at("trouble.json"),
  LOCK = at("lock");
const LEFT_OUT = at("left-out"),
  ALLOWED = at("allowed.json"),
  KEPT = at("kept-out.json"),
  MATCHED = at("matched.json");

// The two folders, and the branch each goes to.
const PARTS = [
  { branch: "docs", dir: at("docs.git"), tree: path.join(os.homedir(), "docs") },
  { branch: "memory", dir: at("memory.git"), tree: path.join(os.homedir(), ".claude", "projects") },
];
const MAX_BYTES = 50 * 1024 * 1024; // GitHub warns over this, and refuses a push with a file over twice it.

const DAY_MS = 24 * 60 * 60_000;
const AGAIN_MS = 2 * 60 * 60_000; // After one that failed.
const PUSH_MS = 40 * 60_000; // The first holds every picture.
const STALE_MS = 2 * PUSH_MS + 10 * 60_000; // No send takes as long, so its lock is a killed one's.

// The tests' stand-in for GitHub: a folder with a gh.mjs and the repos.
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
  "core.longpaths": "true",
  "core.quotePath": "false",
  "user.name": "docs-backup",
  "user.email": "docs-backup@localhost",
}).flatMap(([key, value]) => ["-c", `${key}=${value}`]);

const run = (command, args, { input = "", encoding = "utf8", timeout = 5 * 60_000, ...options } = {}) =>
  execFileSync(command, args, {
    input: Buffer.from(input),
    encoding,
    timeout,
    windowsHide: true,
    maxBuffer: 1024 * 1024 * 1024,
    env: ENV,
    stdio: ["pipe", "pipe", "pipe"],
    ...options,
  });
const git = (part, args, options) =>
  run("git", [...SETTINGS, ...args], {
    cwd: part.dir,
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
const save = (file, value) => fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const age = (file) => {
  try {
    return Date.now() - fs.statSync(file).mtimeMs;
  } catch {
    return Infinity;
  }
};

// Starts a send of its own when one is due. It runs at the end of every turn, so where it's off this is one look for a file.
export function startDaily() {
  if (!fs.existsSync(ON) || age(TRIED) < (fs.existsSync(TROUBLE) ? AGAIN_MS : DAY_MS)) return;
  fs.writeFileSync(TRIED, "");
  spawn(process.execPath, [fileURLToPath(import.meta.url), "send"], {
    cwd: HERE,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
  }).unref();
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
  if (!id) throw new Error("this computer's own id can't be read");
  return createHash("sha256").update(id[1]).digest("hex");
}

// Asked before every push, since a repo can be made public later, and of github.com, where the push goes.
function mustBePrivate(repo) {
  const args = ["api", "--hostname", "github.com", `repos/${repo}`, "--jq", ".private"];
  const says = (TEST ? run(process.execPath, [path.join(TEST, "gh.mjs"), ...args]) : run("gh", args)).trim();
  if (says !== "true") throw new Error(`GitHub doesn't say ${repo} is private, so nothing was sent to it`);
}
const urlOf = (repo) => (TEST ? path.join(TEST, `${repo}.git`) : `https://github.com/${repo}.git`);
const SIGN_IN = ["-c", "credential.helper=", "-c", "credential.helper=!gh auth git-credential"];

// The left-out list. A line that can't be understood stops the send, since passing over it would send that very file.
function leftOut() {
  let text;
  try {
    text = fs.readFileSync(LEFT_OUT, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return [];
    throw err;
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"))
    .map((line) => {
      const file = line.replaceAll("\\", "/").replace(/\/+$/, "");
      if (!/^(?:docs|memory)(?:\/(?!\.{0,2}(?:\/|$))[^/*?]+)+$/.test(file))
        throw new Error(
          `the left-out list has a line that isn't the name of a file or folder in docs/ or memory/, so nothing was sent: ${line}`,
        );
      return file;
    });
}
// Windows and macOS take a name in any case for the same file, and macOS can store an accent as a letter of its own.
const fold = (name) => name.normalize("NFC").toLowerCase();
const covers = (line, name) => fold(name) === fold(line) || fold(name).startsWith(`${fold(line)}/`);

// Stops a send over a line that names no file and never has, since a typo would send the very file it's about. One that
// did name a file is about one that is gone now.
function checkLeftOut() {
  const names = PARTS.filter(({ tree }) => fs.existsSync(tree)).flatMap((part) => {
    const { files, kept } = filesOf(part);
    return [...files, ...kept.map(({ file }) => file)].map((file) => `${part.branch}/${file}`);
  });
  const before = json(MATCHED) ?? [],
    matched = leftOut().filter((line) => before.includes(line) || names.some((name) => covers(line, name)));
  const wrong = leftOut().find((line) => !matched.includes(line));
  if (wrong) throw new Error(`the left-out list names ${wrong}, which isn't here, so nothing was sent`);
  save(MATCHED, matched);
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
      if (err.code !== "ENOENT") kept.push({ file: folder, why: "can't be read" });
      return;
    }
    for (const one of inside) {
      const file = folder ? `${folder}/${one.name}` : one.name;
      if (one.name === "node_modules" || one.name === ".git") continue;
      if (one.isSymbolicLink()) kept.push({ file, why: "a link" });
      else if (one.isDirectory()) walk(file);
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
  else
    for (const project of fs.readdirSync(part.tree, { withFileTypes: true })) {
      const file = `${project.name}/memory`,
        stat = project.isDirectory() && fs.lstatSync(path.join(part.tree, file), { throwIfNoEntry: false });
      if (stat && stat.isSymbolicLink()) kept.push({ file, why: "a link" });
      else if (stat && stat.isDirectory()) walk(file);
    }
  return { files, kept };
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

// Commits the files as they are now, but for what is left out or holds a secret. Nothing is written in their own folder.
async function commit(part) {
  if (!fs.existsSync(path.join(part.dir, "HEAD")))
    run("git", ["init", "--quiet", "--template=", "--bare", "--initial-branch=main", part.dir]);
  // No other send is running, so these are from one that was killed.
  for (const name of ["index.lock", "HEAD.lock", "packed-refs.lock", "refs/heads/main.lock"])
    fs.rmSync(path.join(part.dir, name), { force: true });
  // Every byte as it is, whatever a .gitattributes among the docs says.
  fs.mkdirSync(path.join(part.dir, "info"), { recursive: true });
  fs.writeFileSync(path.join(part.dir, "info", "attributes"), "* -text -filter -ident -working-tree-encoding\n");

  const lines = leftOut().filter((line) => line.startsWith(`${part.branch}/`)),
    isOut = (file) => lines.some((line) => covers(line, `${part.branch}/${file}`));
  const main = mainOf(part),
    { files, kept } = filesOf(part),
    here = [...files, ...kept.map(({ file }) => file)];
  const wanted = files.filter((file) => !isOut(file)),
    bad = new Set(stage(part, wanted)),
    inIndex = list(git(part, ["ls-files", "-z"])),
    has = new Set(inIndex);
  // Git passes over a name it won't take, like `nul`, and calls that a success.
  for (const file of wanted)
    if (bad.has(file) || (!has.has(file) && isListed(path.join(part.tree, file))))
      kept.push({ file, why: "can't be read" });
  // What is gone goes. What only can't be read now keeps the version it had.
  const there = new Set(here),
    unread = kept.filter(({ why }) => why === "can't be read").map(({ file }) => `${file}/`);
  const gone = (file) => isOut(file) || !(there.has(file) || unread.some((folder) => file.startsWith(folder)));
  git(part, ["update-index", "--force-remove", "-z", "--stdin"], { input: inIndex.filter(gone).join("\0") });
  kept.push(...(await holdSecrets(part, main)));
  report(
    part,
    kept.filter(({ file }) => !isOut(file)).map((one) => ({ ...one, name: `${part.branch}/${one.file}` })),
  );

  // One that was sent before and is left out now is in the older commits too, so the copy starts over from this one.
  const again = Boolean(main) && lines.length > 0 && everSent(part, main).some(isOut),
    changed = staged(part).length;
  if (!changed && !again) return;
  const tree = git(part, ["write-tree"]).trim();
  if (list(git(part, ["ls-tree", "-r", "-z", "--name-only", tree])).some(isOut))
    throw new Error(`a file that is left out is still in the copy of ${part.branch}, so nothing was sent`);
  const next = git(part, [
    "commit-tree",
    tree,
    ...(main && !again ? ["-p", main] : []),
    "-m",
    `${changed} file${changed === 1 ? "" : "s"} changed`,
  ]).trim();
  git(part, ["update-ref", "refs/heads/main", next, main || "0".repeat(next.length)]);
}
const mainOf = (part) => {
  try {
    return git(part, ["rev-parse", "--quiet", "--verify", "refs/heads/main"]).trim();
  } catch {
    return "";
  }
};
const everSent = (part, main) =>
  list(git(part, ["log", "--format=", "--name-only", "--no-renames", "-z", main])).map((file) =>
    file.replace(/^\n/, ""),
  );

// What the next commit changes, as { id, file }, with no id for a file that is gone.
function staged(part) {
  const fields = list(git(part, ["diff", "--cached", "--raw", "--no-renames", "--no-abbrev", "-z"])),
    changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [, , , id, did] = fields[i].split(" ");
    changes.push({ id: did === "D" ? "" : id, file: fields[i + 1] });
  }
  return changes;
}

const PICTURE = /\.(?:png|jpe?g|gif|webp|avif|bmp|heic|tiff?|pdf|ttf|otf|woff2?|mp4|webm|mov)$/i;
const hash = (text) => createHash("sha256").update(text).digest("hex");

// What in a text looks like a secret, but for what `allow` was told isn't one.
async function secretsIn(text) {
  const { SECRET_KINDS, scanText } = await import("./leak-check.mjs");
  const allowed = json(ALLOWED) ?? [];
  return scanText(text.replaceAll("\0", ""), "").filter(
    (hit) => SECRET_KINDS.has(hit.kind) && !allowed.includes(hash(hit.match)),
  );
}

// Takes a changed file with a secret in it back out of the next commit. GitHub keeps the version it had, and the file is
// looked at again next time, so it goes once the secret is out of it.
async function holdSecrets(part, main) {
  const changes = staged(part).filter(({ id, file }) => id && !PICTURE.test(file)),
    found = [];
  const all = git(part, ["cat-file", "--batch"], { input: changes.map(({ id }) => id).join("\n"), encoding: "buffer" });
  let from = 0;
  for (const { file } of changes) {
    const end = all.indexOf(10, from),
      size = Number(all.toString("latin1", from, end).split(" ")[2]);
    from = end + 1 + size + 1;
    const [hit] = await secretsIn(all.toString("utf8", end + 1, from - 1));
    if (hit) found.push({ file, why: `${hit.kind}, line ${hit.line}`, secret: hash(hit.match) });
  }
  if (!found.length) return found;
  const held = new Set(found.map(({ file }) => file)),
    fileIn = (line) => line.slice(line.indexOf("\t") + 1);
  git(part, ["update-index", "--force-remove", "-z", "--stdin"], { input: [...held].join("\0") });
  if (main)
    git(part, ["update-index", "-z", "--index-info"], {
      input: list(git(part, ["ls-tree", "-r", "-z", main]))
        .filter((line) => held.has(fileIn(line)))
        .map((line) => `${line}\0`)
        .join(""),
    });
  return found;
}

// Writes down what stays off GitHub without being asked to, and puts what's new of it in the Activity log, once.
function report(part, kept) {
  const before = json(KEPT) ?? [],
    news = kept.filter(
      (one) =>
        !before.some(
          (was) =>
            was.name === one.name && was.why.split(",")[0] === one.why.split(",")[0] && was.secret === one.secret,
        ),
    );
  const secret = news.find((one) => one.secret);
  if (news.length)
    tell(
      news.length === 1
        ? "A file stays out of the copy on GitHub"
        : `${news.length} files stay out of the copy on GitHub`,
      `${news
        .slice(0, 8)
        .map(({ name, why }) => `${name} (${why})`)
        .join(
          ", ",
        )}${news.length > 8 ? ` and ${news.length - 8} more, which \`docs-backup status\` lists` : ""}. The rest is sent.${secret ? ` If ${secret.name} holds a real secret, change it and take it out of the file. If it doesn't, \`docs-backup allow ${secret.name}\` sends the file.` : ""}`,
    );
  save(KEPT, [
    ...before.filter(({ name }) => !name.startsWith(`${part.branch}/`)),
    ...kept.map(({ name, why, secret }) => ({ name, why, secret })),
  ]);
}

function push(part, repo) {
  mustBePrivate(repo);
  const url = urlOf(repo),
    branch = `refs/heads/${part.branch}`,
    main = git(part, ["rev-parse", "main"]).trim();
  const there = git(part, [...SIGN_IN, "ls-remote", url, branch])
    .split("\t")[0]
    .trim();
  if (there && there !== main) {
    try {
      git(part, ["cat-file", "-e", there]);
    } catch {
      throw new Error(
        `the ${part.branch} branch on GitHub isn't from this computer, so it was left alone; each computer needs a repo of its own`,
      );
    }
  }
  // It can only replace what this computer sent, which it does when the copy started over.
  if (there !== main)
    git(
      part,
      [
        ...SIGN_IN,
        "push",
        "--quiet",
        "--no-verify",
        `--force-with-lease=${branch}:${there}`,
        url,
        `refs/heads/main:${branch}`,
      ],
      { timeout: PUSH_MS },
    );
  return list(git(part, ["ls-tree", "-r", "-z", "--name-only", "main"])).length;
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

async function send() {
  const on = json(ON);
  if (!on) {
    console.log("docs-backup is off on this computer, so nothing was sent.");
    return;
  }
  if (age(LOCK) > STALE_MS) fs.rmSync(LOCK, { force: true });
  try {
    fs.writeFileSync(LOCK, String(process.pid), { flag: "wx" });
  } catch {
    console.log("Another send is still running.");
    return;
  }
  try {
    fs.writeFileSync(TRIED, "");
    if (on.machine !== thisComputer())
      throw new Error("it was switched on for another computer, so nothing was sent from this one");
    mustBePrivate(on.repo);
    if (!fs.existsSync(PARTS[0].tree)) throw new Error("there is no ~/docs to send");
    checkLeftOut();
    const counts = {};
    for (const part of PARTS) {
      if (!fs.existsSync(part.tree)) continue;
      await commit(part);
      if (!mainOf(part)) continue;
      counts[part.branch] = push(part, on.repo);
      try {
        git(part, ["-c", "gc.autoDetach=false", "gc", "--quiet", "--auto"], { timeout: PUSH_MS });
      } catch {} // Only tidying, which the next one makes up for.
    }
    save(LAST, { at: new Date().toISOString(), ...counts });
    const trouble = json(TROUBLE);
    if (trouble)
      tell(
        "The daily copy of your docs reached GitHub again",
        `It had failed since ${new Date(trouble.since).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: ${trouble.why}`,
        trouble.id,
      );
    fs.rmSync(TROUBLE, { force: true });
    console.log(`Sent to ${on.repo}: ${counts.docs ?? 0} docs files and ${counts.memory ?? 0} memory notes.`);
  } catch (err) {
    const why = whyOf(err);
    // Told once, however often it fails until one goes through.
    if (!fs.existsSync(TROUBLE))
      save(TROUBLE, {
        since: new Date().toISOString(),
        why,
        id: tell(
          "The daily copy of your docs didn't reach GitHub",
          `${why}. Nothing is lost here, and it tries again every two hours that a session is used.`,
        ),
      });
    throw err;
  } finally {
    fs.rmSync(LOCK, { force: true });
  }
}

function whyOf(err) {
  if (err.code === "ENOENT" && err.syscall?.startsWith("spawn")) return `${err.path} is missing`;
  if (err.code === "ETIMEDOUT") return "GitHub took too long";
  return ((err.stderr && String(err.stderr)) || err.message).trim().split("\n")[0].replace(/[.:]$/, "");
}

function status() {
  const on = json(ON),
    last = json(LAST);
  console.log(on ? `On: sends to ${on.repo} once a day.` : "Off on this computer.");
  if (last)
    console.log(
      `Last saved ${new Date(last.at).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: ${last.docs ?? 0} docs files and ${last.memory ?? 0} memory notes.`,
    );
  const trouble = json(TROUBLE);
  if (trouble)
    console.log(
      `Failing since ${new Date(trouble.since).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}: ${trouble.why}`,
    );
  if (!on) return;
  for (const name of leftOut()) console.log(`  stays off GitHub: ${name}`);
  for (const { name, why } of json(KEPT) ?? []) console.log(`  stays off GitHub: ${name} (${why})`);
}

async function allow(name) {
  const part = PARTS.find(({ branch }) => name.startsWith(`${branch}/`));
  if (!part) throw new Error("name the file as `docs-backup status` does, like docs/nav/plan.md");
  const hits = await secretsIn(fs.readFileSync(path.join(part.tree, name.slice(part.branch.length + 1)), "utf8"));
  if (hits.length) save(ALLOWED, [...new Set([...(json(ALLOWED) ?? []), ...hits.map((hit) => hash(hit.match))])]);
  console.log(hits.length ? `${name} goes with the next send.` : `Nothing in ${name} looks like a secret.`);
}

async function main([command, repo, ...rest]) {
  if (command === "on" && /^[\w.-]+\/[\w.-]+$/.test(repo ?? "") && !rest.length) {
    mustBePrivate(repo);
    fs.mkdirSync(HERE, { recursive: true });
    save(ON, { repo, machine: thisComputer(), since: new Date().toISOString() });
    console.log(`On: this computer sends its docs and memory notes to ${repo} once a day.`);
  } else if (command === "off" && repo === undefined) {
    fs.rmSync(ON, { force: true });
    console.log("Off on this computer. What was sent stays on GitHub.");
  } else if (command === "send" && repo === undefined) await send();
  else if (command === "status" && repo === undefined) status();
  else if (command === "allow" && repo && !rest.length) await allow(repo.replaceAll("\\", "/"));
  else {
    console.error("usage: docs-backup on <owner/repo> | off | send | status | allow <file>");
    process.exitCode = 64;
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  try {
    await main(process.argv.slice(2));
  } catch (err) {
    console.error(`docs-backup: ${whyOf(err)}`);
    process.exitCode = 1;
  }
}
