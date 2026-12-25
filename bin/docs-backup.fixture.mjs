// What the docs-backup*.test.mjs files share: a throwaway home folder, with a folder standing in for GitHub. The tests are in three
// files so that they run side by side, since each one starts Node and Git many times over.
//   docs-backup.test.mjs         docs and memory notes, switching it on and off, and what a send says
//   docs-backup-state.test.mjs   the activity log, HQ's notes and the retro's trend
//   docs-backup-later.test.mjs   what changes after it was sent
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { dayOf } from "../herdr-app/shared/activity.js";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";

export const at = (name) => fileURLToPath(new URL(name, import.meta.url));
export const BACKUP = at("./docs-backup.mjs"),
  HISTORY = at("./docs-history.mjs");
// No sample hooks in the repos made here: they were a fifth of the files written, and Windows scans each one.
process.env.GIT_TEMPLATE_DIR = "";
export const PROJECT = "C--Users-me-app";
// Made up, and put together here so that no scanner takes this file for one that holds a key.
export const KEY = ["ghp", "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8"].join("_");

// GitHub's own folder, and a home folder that docs-history and docs-backup's `on` have set up. The real commands make it once for
// each test file and each test gets a copy, since they start 20 programs, which was half of what a short test took.
let ready;
function readyMade() {
  if (ready) return ready;
  const dir = tempFolder("docs-backup-"),
    env = homeIn(dir),
    init = spawnSync(process.execPath, [HISTORY, "init"], { encoding: "utf8", env });
  assert.equal(init.status, 0, init.stdout + init.stderr);
  execFileSync("git", [
    "init",
    "--quiet",
    "--bare",
    "--initial-branch=docs",
    path.join(dir, "github", "me", "copy.git"),
  ]);
  standIn(dir, "true");
  const on = spawnSync(process.execPath, [BACKUP, "on", "me/copy"], { encoding: "utf8", env });
  assert.deepEqual(
    [on.status, on.stdout + on.stderr],
    [0, "On: this computer sends its docs, its memory notes, its activity log and HQ's notes to me/copy once a day.\n"],
  );
  return (ready = dir);
}
const homeIn = (dir) => ({
  ...process.env,
  HOME: path.join(dir, "home"),
  USERPROFILE: path.join(dir, "home"),
  HC_TERMINAL_ID: "",
  DOCS_BACKUP_TEST: path.join(dir, "github"),
});
// What answers for `gh`. It writes down that it was asked.
const standIn = (dir, says) =>
  fs.writeFileSync(
    path.join(dir, "github", "gh.cjs"),
    `module.exports = (args) => {
  require("node:fs").appendFileSync(require("node:path").join(__dirname, "asked"), args.join(" ") + "\\n");
  return ${JSON.stringify(says)};
};\n`,
  );

export function computer(
  t,
  { on = true, docs = { "nav/plan.md": "one\n" }, notes = { "MEMORY.md": "- a note\n" } } = {},
) {
  const dir = tempFolder("docs-backup-");
  t.after(() => {
    for (const file of holders.keys()) unreadable(file, false);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  });
  const github = path.join(dir, "github"),
    remote = path.join(github, "me", "copy.git"),
    state = path.join(dir, "home", ".local", "state"),
    env = homeIn(dir);
  fs.cpSync(readyMade(), dir, { recursive: true });
  // The one thing in there that names where it is, in Git's own spelling.
  const points = fs.realpathSync.native(path.join(state, "docs-history")).replaceAll("\\", "/");
  const pointer = path.join(dir, "home", "docs", ".git");
  fs.rmSync(pointer); // Git hides it on Windows, which lets nobody write over it.
  fs.writeFileSync(pointer, `gitdir: ${points}\n`);
  if (!on)
    for (const made of [path.join(state, "docs-backup"), path.join(github, "asked")])
      fs.rmSync(made, { recursive: true });
  const put = (file, text) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  };
  const c = {
    env,
    remote,
    docs: path.join(dir, "home", "docs"),
    state: (file) => path.join(state, "docs-backup", file),
    put: (file, text) => put(path.join(state, file), text),
    words: (...lines) => put(path.join(state, "docs-backup", "work-words"), `${lines.join("\n")}\n`),
    everything: () => c.git("cat-file", "--batch-all-objects", "--batch", "--buffer"),
    doc: (file, text) => put(path.join(dir, "home", "docs", file), text),
    note: (file, text, project = PROJECT) =>
      put(path.join(dir, "home", ".claude", "projects", project, "memory", file), text),
    noteFile: (file) => path.join(dir, "home", ".claude", "projects", PROJECT, "memory", file),
    github: (says) => standIn(dir, says),
    asked: () => fs.existsSync(path.join(github, "asked")),
    run: (...args) => {
      const r = spawnSync(process.execPath, [BACKUP, ...args], { encoding: "utf8", env });
      return { code: r.status, out: r.stdout + r.stderr };
    },
    turn: () =>
      assert.equal(
        spawnSync(process.execPath, [HISTORY, "hook"], { input: JSON.stringify({ session_id: "s" }), env }).status,
        0,
      ),
    git: (...args) =>
      execFileSync("git", ["--git-dir", remote, ...args], {
        encoding: "utf8",
        env,
        stdio: ["ignore", "pipe", "pipe"],
      }).trim(),
    // With the options the header's command has, on a computer set as Git for Windows sets it.
    clone: (branch, to) => {
      const [, options] = /git clone (-c .+ -c \S+) -b docs /.exec(fs.readFileSync(BACKUP, "utf8")),
        settings = path.join(dir, "gitconfig");
      fs.writeFileSync(settings, "[core]\n\tautocrlf = true\n");
      execFileSync("git", ["clone", "--quiet", ...options.split(" "), "-b", branch, remote, to], {
        env: { ...env, GIT_CONFIG_GLOBAL: settings },
      });
    },
    heads: () => c.git("for-each-ref", "--format=%(refname:short)").split("\n").filter(Boolean),
    files: (branch) => c.git("ls-tree", "-r", "--name-only", branch).split("\n").filter(Boolean),
    log: () => {
      const folder = path.join(state, "activity");
      return fs.existsSync(folder)
        ? fs
            .readdirSync(folder)
            .filter((name) => name.endsWith(".jsonl"))
            .flatMap((name) =>
              fs
                .readFileSync(path.join(folder, name), "utf8")
                .split("\n")
                .filter(Boolean)
                .map((line) => JSON.parse(line)),
            )
        : [];
    },
  };
  for (const [file, text] of Object.entries(docs)) c.doc(file, text);
  for (const [file, text] of Object.entries(notes)) c.note(file, text);
  put(path.join(dir, "home", ".claude", "projects", PROJECT, "session.jsonl"), "a transcript\n");
  return c;
}
export const until = async (seen, what) => {
  for (const end = Date.now() + 60_000; !seen(); await new Promise((done) => setTimeout(done, 100)))
    assert.ok(Date.now() < end, what);
};
export const sent = (c) => {
  const r = c.run("send");
  assert.equal(r.code, 0, `${r.code}: ${r.out}`);
  assert.match(r.out, /^Sent to /m);
  return r.out;
};
// What nobody but a person asks for: GitHub's older days of a branch go.
export const startedOver = (c, branch) => {
  const r = c.run("start-over", branch);
  assert.equal(r.code, 0, r.out);
  assert.match(r.out, new RegExp(`The copy of ${branch} started over, without its older days\\.`));
  assert.equal(c.git("rev-list", "--count", branch), "1");
};
// Which files `status` says are still in the older days there.
export const stillThere = (c) => {
  const [, ...after] = c.run("status").out.split(/^.* still in the older days of .*$/m);
  return [...after.join("").matchAll(/^ {2}(.+)$/gm)].map(([, file]) => file);
};

// What HQ and the activity log keep, with the kinds of file beside them that stay here.
// The days are recent ones, since the log lets go of old ones. Counted from noon, since a day can be 23 or 25 hours long.
const noon = new Date().setHours(12, 0, 0, 0);
export const [DAY, NEXT_DAY, LAST_DAY] = [3, 2, 1].map((ago) => dayOf(noon - ago * 24 * 60 * 60_000));
export const line = (one) => `\n${JSON.stringify(one)}\n`;
export function history(c) {
  c.put(`activity/${DAY}.jsonl`, line({ id: "a", title: "one", report: "a.md" }) + line({ id: "b", title: "two" }));
  c.put("activity/reports/a.md", "the whole of one\n");
  c.put("hq/board.md", "# Board\n");
  c.put("hq/notes/deep/plan.txt", "a note\n");
  c.put("hq/closes/seen/nav.md", "a close\n");
  c.put("hq/closes-archive/nav.md", "an old close\n");
  c.put("retro/trend.md", "- a day\n");
  for (const file of [
    "hq/board-before-trim.md",
    "hq/notes/board-before-trim.md",
    "hq/notes/memory-backup-1/x.md",
    "hq/watch.json",
    "hq/keep-awake.log",
    "hq/closes/x.lock",
    "retro/overkill.jsonl",
    "gh/hosts.yml",
  ])
    c.put(file, "stays\n");
}
export const HISTORY_FILES = [
  `activity/${DAY}.jsonl`,
  "activity/reports/a.md",
  "hq/board.md",
  "hq/closes-archive/nav.md",
  "hq/closes/seen/nav.md",
  "hq/notes/deep/plan.txt",
  "retro/trend.md",
];

// Only the backup itself writes in the log of the days after those, which are two when a test runs past midnight.
export const isOwnLog = (name) => /^\d.*\.jsonl$/.test(name) && name > `${LAST_DAY}.jsonl`;
export const historyOf = (c) => c.files("state").filter((file) => !isOwnLog(path.posix.relative("activity", file)));

export const day = (...entries) => entries.map(line).join("");
export const lastOf = (c, file) => c.git("show", `state:${file}`);

// On Windows another program holds the file for itself, since an administrator, as GitHub's runner is, reads one whose rights
// say no. It locks the bytes too: GitHub's runner still read a file that was only opened for itself.
export const holders = new Map();
export function unreadable(file, yes = true) {
  if (process.platform !== "win32") return fs.chmodSync(file, yes ? 0 : 0o644);
  if (yes) {
    const said = path.join(tempFolder("held-"), "said"),
      out = fs.openSync(said, "w");
    holders.set(file, {
      said,
      child: spawn(
        "powershell.exe",
        [
          "-NoProfile",
          "-Command",
          "for (;;) { try { $held = [IO.File]::Open($env:HELD, 'Open', 'Read', 'None'); $held.Lock(0, [long]::MaxValue); break } catch { $_.Exception.Message; [Threading.Thread]::Sleep(200) } }; 'held'; [Threading.Thread]::Sleep(300000)",
        ],
        { env: { ...process.env, HELD: file }, stdio: ["ignore", out, out], windowsHide: true },
      ),
    });
    fs.closeSync(out);
  } else holders.get(file).child.kill();
  const reads = () => {
    try {
      fs.readFileSync(file);
      return true;
    } catch {
      return false;
    }
  };
  for (const end = Date.now() + 30_000; reads() === yes;) {
    assert.ok(
      Date.now() < end,
      `${file} should ${yes ? "not " : ""}be readable by now: ${fs.readFileSync(holders.get(file).said, "utf8").slice(-600)}`,
    );
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
  }
  if (!yes) holders.delete(file);
}
