// Clears a repo's finished work folders (its linked Git worktrees), in two steps, so a mistake can be taken back.
//
//   node finished-folders.mjs <repo>                      looks only: which folders may go, and why each other one stays
//   node finished-folders.mjs <repo> --move [<folder>...] moves the ones that may go to the holding place, or only those named
//   node finished-folders.mjs --held                      what is in the holding place
//   node finished-folders.mjs --back <app/name>           puts one back where it was
//   node finished-folders.mjs --empty                     deletes for good what has been held for DAYS
//
// A folder goes only when all of this holds, and anything it can't find out keeps the folder:
//   - its last commit is on GitHub's default branch, or is the exact tip of a pull request whose merge is
//   - nothing in it is uncommitted, hidden from Git, stashed or halfway through a rebase or merge
//     (a commit only its own log has doesn't keep it: that's saved under a ref for LOG_DAYS as the folder is deleted)
//   - no terminal, program or session works in it, nobody locked it, and nobody asked to keep its branch
//   - every ignored file in it can be made again (REMADE), so a database, an env file, a video, a key or anything unknown stays
// The holding place is ~/.herdr/held, on the same drive, so a move is one rename and either happens or doesn't. The folder is still a
// Git worktree there, locked, and is checked by the same rules again before it's deleted. No link out of a folder is ever followed.
import { execFile } from "node:child_process";
import {
  chmodSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmdirSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hold, replaceFile } from "../../../../bin/replace-file.mjs";

const DAY = 864e5,
  HOUR = 36e5,
  WINDOWS = process.platform === "win32";
// How long a folder is held before it's deleted for good. A guess: long enough to miss something in a week's work.
export const DAYS = 7;
// How long commits only a folder's log had are kept. Git's own logs drop such a one after 30 days, and keep the rest for 90.
export const LOG_DAYS = 90;
const KEPT = "refs/finished-folders";

// What a command makes again, by its path in the repo. Only what real folders held: what isn't here stays and is named, and is added
// once it has turned up. Never a name that can also hold something made by hand, like `out`, `assets` or `.claude`.
const REMADE = [
  /(^|\/)node_modules$/,
  /(^|\/)\.(next|open-next|turbo|dart_tool|gradle)$/,
  // These two put a .gitignore of their own in it, so Git names what is inside.
  /(^|\/)\.(ruff_cache|pytest_cache)(\/|$)/,
  /(^|\/)__pycache__$/,
  /(^|\/)(build|dist|coverage)$/,
  /\.(pyc|tsbuildinfo)$/,
  /(^|\/)(next-env\.d\.ts|\.DS_Store)$/,
  // Flutter's, written by each build.
  /(^|\/)\.flutter-plugins(-dependencies)?$/,
  /(^|\/)GeneratedPluginRegistrant\.(java|h|m|swift)$/,
  /(^|\/)(ios|macos)\/Flutter\/(ephemeral|Generated\.xcconfig|flutter_export_environment\.sh)$/,
  // This repo's own, written by its type check and by a mod's load.
  /^herdr-app\/types$/,
  /^herdr-app\/mods\/[^/]+\/(gpui-kit\.d\.ts|jsconfig\.json)$/,
  /^plugins\/doc-links\/(\.claude-plugin\/types|tsconfig\.json)$/,
];
// What nobody can make again, wherever it sits. A package's own files come with it, so inside node_modules only a repo counts.
// A released build's crashes are read with its mapping.txt or .xcarchive, which a new build may not match.
const PRECIOUS =
  /^(\.env(\..+)?|\.dev\.vars(\..+)?|.+\.(db|db3|sqlite|sqlite3|mdb|dump|sql|pem|key|p12|pfx|jks|keystore|kdbx|mp4|mov|mkv|webm|wav|mp3|blend|psd)|mapping\.txt|.+\.xcarchive)$/i;
// Git's marks of something begun and not finished.
const HALFWAY = [
  "rebase-merge",
  "rebase-apply",
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "BISECT_LOG",
  "sequencer",
];

const slashes = (path) => path.replaceAll("\\", "/").replace(/\/+$/, "");
// As the system compares two paths. Git Bash writes C:\x as /c/x.
const plain = (path) => {
  const it = slashes(WINDOWS ? path.replace(/^\/([a-z])(?=\/|$)/i, "$1:") : path);
  return process.platform === "linux" ? it : it.toLowerCase();
};
const within = (path, folder) => plain(path) === plain(folder) || plain(path).startsWith(`${plain(folder)}/`);
const names = (list, most = 3) =>
  list.slice(0, most).join(", ") + (list.length > most ? ` and ${list.length - most} more` : "");
const count = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
// For a line to paste, since a branch or folder can have any name.
const quoted = (text) => (/^[\w./:~-]+$/.test(text) ? text : `'${text.replaceAll("'", "'\\''")}'`);
const lstat = (path) => lstatSync(path, { throwIfNoEntry: false });

function run(command, args, { env, warned, ...options } = {}) {
  // Set when a Git hook runs this, and then every command would answer for that repo.
  const { GIT_DIR, GIT_WORK_TREE, GIT_INDEX_FILE, ...own } = process.env;
  return new Promise((done, fail) => {
    const child = execFile(
      command,
      args,
      { maxBuffer: 1 << 28, windowsHide: true, timeout: 120_000, env: { ...own, ...env }, ...options },
      (error, out, said) => {
        if (error) return fail(Object.assign(new Error((said || error.message).trim()), { code: error.code }));
        warned?.(said);
        done(out);
      },
    );
    child.stdin?.end();
  });
}

// Everything it asks of the computer, so a test can answer instead.
function worldOf(given = {}) {
  const world = {
    home: homedir(),
    here: process.cwd(),
    env: {},
    now: Date.now,
    say: console.log,
    terminals,
    merged: null,
    inUse,
    ...given,
  };
  // Nothing it runs waits on a lock for a refresh, trusts a watcher's word for what changed, or stops at a long path.
  const git = (options, at, args) =>
    run(
      "git",
      ["-c", "core.longpaths=true", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", ...args],
      {
        ...options,
        cwd: at,
        env: { GIT_OPTIONAL_LOCKS: "0", GIT_ASK_YESNO: "false", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C", ...world.env },
      },
    );
  world.git = (at, ...args) => git({}, at, args);
  // For an answer that's only whole when Git had nothing to say about it, like a folder it couldn't read.
  world.whole = async (at, ...args) => {
    let said = "";
    const out = await git({ warned: (text) => (said = text) }, at, args);
    const why = said.split("\n").find((line) => line.trim() && !/ will be replaced by /.test(line));
    if (why) throw new Error(why);
    return out;
  };
  world.is = (at, ...args) =>
    world.git(at, ...args).then(
      () => true,
      (error) => {
        if (error.code === 1) return false;
        throw error;
      },
    );
  world.held = join(world.home, ".herdr", "held");
  return world;
}

// Every terminal of Herdr's, as { name, folders }: where it started and where it is now. Without Herdr there are none.
async function terminals() {
  let list;
  try {
    list = JSON.parse(await run("hc", ["ls", "--json"])).terminals;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return Promise.all(
    list.map(async ({ address, name, cwd }) => {
      const one = JSON.parse(await run("hc", ["get", address, "--json"]));
      return { name: name || address, folders: [cwd, one.cwd, one.foreground?.cwd].filter(Boolean) };
    }),
  );
}

// The folders and files programs have open. Windows needs none: it refuses to move a folder with anything open in it.
export async function inUse() {
  if (WINDOWS) return [];
  if (process.platform === "linux") {
    const found = [];
    const link = (path) => {
      try {
        found.push(readlinkSync(path));
      } catch {
        /* It ended, or is someone else's. */
      }
    };
    for (const pid of readdirSync("/proc").filter((name) => /^\d+$/.test(name))) {
      link(`/proc/${pid}/cwd`);
      try {
        for (const fd of readdirSync(`/proc/${pid}/fd`)) link(`/proc/${pid}/fd/${fd}`);
      } catch {
        /* The same. */
      }
    }
    return found;
  }
  // It says 1 when it couldn't read some, and still lists the rest.
  const out = await new Promise((done, fail) =>
    execFile(
      "lsof",
      ["-w", "-n", "-P", "-Fn", "-u", String(process.getuid())],
      { maxBuffer: 1 << 28 },
      (error, text) => (text ? done(text) : fail(error ?? new Error("lsof said nothing"))),
    ),
  );
  return out
    .split("\n")
    .filter((line) => line.startsWith("n/"))
    .map((line) => line.slice(1));
}

// The merge commit of the pull request that merged with exactly this commit as its last, or null.
async function mergedOnGitHub(at, branch, tip) {
  const out = await run(
    "gh",
    ["pr", "list", "--head", branch, "--state", "merged", "--json", "headRefOid,mergeCommit,isCrossRepository"],
    { cwd: at },
  );
  return JSON.parse(out).find((pr) => pr.headRefOid === tip && !pr.isCrossRepository)?.mergeCommit?.oid ?? null;
}

// Every work folder Git knows, the main checkout first.
async function folders(world, repo) {
  const out = await world.git(repo, "worktree", "list", "--porcelain", "-z");
  return out
    .split("\0\0")
    .filter(Boolean)
    .map((text, i) => {
      const said = Object.fromEntries(
        text.split("\0").map((line) => [line.split(" ", 1)[0], line.slice(line.indexOf(" ") + 1 || line.length)]),
      );
      return {
        path: slashes(said.worktree),
        head: said.HEAD,
        branch: said.branch?.replace("refs/heads/", "") ?? null,
        locked: said.locked,
        main: i === 0,
      };
    });
}

// What every folder of a repo is held against, asked once.
async function about(world, repo, { fresh }) {
  const list = await folders(world, repo),
    main = list[0].path,
    git = (...args) => world.git(main, ...args);
  const base = (
    await git("symbolic-ref", "refs/remotes/origin/HEAD").catch(() => {
      throw new Error(`${main} has no origin with a default branch, so nothing says what is finished`);
    })
  ).trim();
  const name = base.replace("refs/remotes/origin/", "");
  if (fresh) {
    // Only this one ref: a wider fetch could prune others.
    const remote = await git("ls-remote", "--symref", "origin", "HEAD").catch((error) => {
      throw new Error(`origin can't be read, so nothing moves: ${error.message}`);
    });
    if (!remote.startsWith(`ref: refs/heads/${name}\t`))
      throw new Error(`origin's default branch isn't ${name} any more. Run: git remote set-head origin --auto`);
    await git(
      ...["fetch", "-q", "--no-all", "--no-tags", "--no-prune", "--no-prune-tags", "--no-recurse-submodules"],
      ...["--no-auto-maintenance", "--refmap=", "origin", `refs/heads/${name}:${base}`],
    ).catch((error) => {
      throw new Error(`origin can't be fetched, so nothing moves: ${error.message}`);
    });
  }
  return { world, main, base, name, drive: lstatSync(world.home).dev, ...(await lately(world, main)) };
}

// What can change while a run over many goes on, so it's asked again right before each folder goes.
async function lately(world, main) {
  const [list, open, used, said] = await Promise.all([
    folders(world, main),
    world.terminals().catch((error) => {
      throw new Error(`the open terminals can't be read, so nothing moves: ${error.message}`);
    }),
    world.inUse(),
    // A stash made on a branch names it, but Git's own names none, so that one goes by the commit it was made on.
    world.git(main, "stash", "list", "--format=%gs%x00%P"),
  ]);
  const real = (path) => {
    try {
      return [path, realpathSync.native(path)];
    } catch {
      return [path];
    }
  };
  return {
    list,
    open: open.map((one) => ({ ...one, folders: one.folders.flatMap(real) })),
    used,
    stashes: said
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [subject, parents] = line.split("\0");
        return { branch: /^(?:WIP on|On) (.+?): /.exec(subject)?.[1] ?? null, on: parents.split(" ")[0] };
      }),
    asked: keepList(world),
  };
}

// The branches someone asked to keep, a line each: a name, then why. HQ's inbox-check.sh reads a name the same three ways: whole,
// with dashes for slashes, or only its last part.
function keepList(world) {
  let text = "";
  try {
    text = readFileSync(join(world.home, ".local/state/hq/kept-branches"), "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw new Error(`kept-branches can't be read, so nothing moves: ${error.message}`);
  }
  const list = text
    .split("\n")
    .map((line) => /^(\S+)\s*(.*)$/.exec(line.trim()))
    .filter(Boolean);
  return (branch) => {
    const found = list.find(([, name]) =>
      [branch.replaceAll("/", "-"), branch.split("/").at(-1)].includes(name.replaceAll("/", "-")),
    );
    return found ? found[2] || "asked to be kept" : null;
  };
}

// Null when its last commit is on the default branch, itself or as a merged pull request, else why it stays.
async function notLanded(repo, { head, branch }) {
  const { world, main, base, name } = repo,
    git = (...args) => world.git(main, ...args),
    on = (commit) => world.is(main, "merge-base", "--is-ancestor", commit, base);
  if (await on(head)) return null;
  const ahead = (await git("rev-list", "--count", `${base}..${head}`)).trim();
  const stays = `${count(Number(ahead), "commit")} of it isn't on ${name}`.replace(/s of it isn't/, "s of it aren't");
  if (!branch) return stays;
  let merge;
  try {
    merge = await (world.merged ?? ((...args) => mergedOnGitHub(main, ...args)))(branch, head);
  } catch (error) {
    return `${stays}, and GitHub didn't answer about its pull request: ${error.message.split("\n")[0]}`;
  }
  if (!merge || !(await on(merge).catch(() => false))) return stays;
  // A branch stacked on it needs this one's log to find where it began, also after an amend. Where it was made isn't its own.
  const ref = `refs/heads/${branch}`,
    log = (await git("reflog", "show", "--format=%H %gs", ref)).split("\n").filter(Boolean);
  for (const line of [head, ...log]) {
    const [commit] = line.split(" ");
    if (
      line.startsWith(`${commit} branch: Created from`) &&
      (await world.is(main, "merge-base", "--is-ancestor", commit, head))
    )
      continue;
    if (await on(commit)) continue;
    const others = (await git("for-each-ref", "--format=%(refname)", "--contains", commit, "refs/heads"))
      .split("\n")
      .filter((one) => one && one !== ref);
    if (others.length) return `${names(others.map((one) => one.replace("refs/heads/", "")))} is built on it`;
  }
  return null;
}

// What in an ignored folder that can be made again can't be, as its path, or null. Links are left alone.
function precious(path, rel) {
  const packages = /(^|\/)node_modules$/.test(rel),
    left = [[path, rel]];
  while (left.length) {
    const [at, name] = left.pop();
    for (const one of readdirSync(at, { withFileTypes: true })) {
      const its = `${name}/${one.name}`;
      if (one.name.toLowerCase() === ".git") return its;
      if (one.isSymbolicLink()) continue;
      if (!packages && PRECIOUS.test(one.name)) return its;
      if (one.isDirectory()) left.push([join(at, one.name), its]);
    }
  }
  return null;
}

// A folder's own log goes with it, and with that the only name of a commit nothing else has: a draft an amend replaced, or an idea tried
// aside. Which of them someone still wants can't be told, so all are kept under one ref, at a commit that has them as its parents. One that
// another ref has now is kept too, since that ref can go any day.
// Gives that ref, or null when there's nothing to keep.
async function keepItsLog({ world, main, base }, { path }, name) {
  const log = [...new Set((await world.git(path, "log", "-g", "--format=%H", "HEAD")).split("\n").filter(Boolean))],
    lost = new Set(),
    inside = new Set();
  // In parts, since Windows allows a command 32,000 letters.
  const part = (list, work) =>
    list.length ? work(list.slice(0, 400)).then(() => part(list.slice(400), work)) : Promise.resolve();
  await part(log, async (some) => {
    for (const line of (await world.git(path, "rev-list", "--parents", ...some, "--not", base)).split("\n")) {
      const [commit, ...parents] = line.split(" ");
      if (commit) lost.add(commit);
      for (const parent of parents) inside.add(parent);
    }
  });
  if (!lost.size) return null;
  const tree = (await world.git(main, "rev-parse", `${[...lost][0]}^{tree}`)).trim();
  let last = null;
  await part(
    [...lost].filter((commit) => !inside.has(commit)),
    async (some) => {
      const parents = [...(last ? [last] : []), ...some].flatMap((commit) => ["-p", commit]);
      last = (
        await world.git(
          main,
          ...[
            "-c",
            "user.name=finished-folders",
            "-c",
            "user.email=finished-folders@localhost",
            "-c",
            "commit.gpgsign=false",
          ],
          ...["commit-tree", tree, ...parents, "-m", `what only the log of ${path} had`],
        )
      ).trim();
    },
  );
  const ref = `${KEPT}/${last.slice(0, 12)}`;
  await world.git(main, "update-ref", "-m", `the log of ${name}`, ref, last);
  return ref;
}
async function dropOldLogs({ world, main }) {
  const list = (
    await world.git(main, "for-each-ref", "--format=%(refname) %(objectname) %(committerdate:unix)", KEPT)
  ).split("\n");
  for (const [ref, commit, at] of list.filter(Boolean).map((line) => line.split(" ")))
    if (world.now() - at * 1000 > LOG_DAYS * DAY) await world.git(main, "update-ref", "-d", ref, commit);
}

// Everything in it Git doesn't have, as why it stays, or null. What it looked at is left in `one.holds`, for deleting just that.
async function notSaved({ world }, one, emptying) {
  const { path } = one;
  const git = (...args) => world.git(path, ...args);
  const status = (
    await world.whole(
      path,
      "status",
      "--porcelain",
      "-z",
      "-uall",
      "--ignored=matching",
      "--ignore-submodules=none",
      "--no-renames",
    )
  )
    .split("\0")
    .filter(Boolean)
    .map((line) => ({ is: line.slice(0, 2), name: line.slice(3) }));
  // Halfway through being emptied, files are gone and nothing else has changed.
  const changed = status.filter(({ is }) => is !== "!!" && !(emptying && is === " D")).map(({ name }) => name);
  if (changed.length) return `${count(changed.length, "file")} not committed: ${names(changed)}`;
  const index = (await git("ls-files", "-s", "-v", "-z")).split("\0").filter(Boolean);
  // A small letter or an S: Git was told not to look, so it says nothing when they change.
  const hidden = index.filter((line) => /^([a-z]|S )/.test(line)).map((line) => line.split("\t")[1]);
  if (hidden.length) return `Git was told not to look at ${names(hidden)}`;
  if (index.some((line) => line.slice(2).startsWith("160000 "))) return "it holds a submodule";
  const ignored = status.filter(({ is }) => is === "!!").map(({ name }) => slashes(name));
  const unknown = ignored.filter((name) => !REMADE.some((one) => one.test(name)));
  if (unknown.length)
    return `ignored, and nothing says it can be made again: ${names(unknown.map((name) => (lstat(join(path, name))?.isDirectory() ? `${name}/` : name)))}`;
  for (const name of ignored) {
    if (!lstat(join(path, name))?.isDirectory()) continue;
    const found = precious(join(path, name), name);
    if (found) return `ignored, and can't be made again: ${found}`;
  }
  one.holds = { ignored, tracked: index.map((line) => line.slice(line.indexOf("\t") + 1)) };
  return null;
}

// How long ago a session or Git last did something in it.
async function lastUsed({ world }, path) {
  const times = [],
    time = (file) => times.push(lstat(file)?.mtimeMs ?? 0);
  // `gitdir` changes when it's moved, so one just put back isn't taken again.
  const own = slashes((await world.git(path, "rev-parse", "--absolute-git-dir")).trim());
  for (const name of ["HEAD", "index", "logs/HEAD", "gitdir"]) time(join(own, name));
  // A session with no terminal, like one of `claude -p`, only shows in its transcript, which grows with each step.
  const slug = path.replace(/[^A-Za-z0-9]/g, "-").toLowerCase();
  for (const kept of [".claude", ".claude2"].map((dir) => join(world.home, dir, "projects")))
    for (const project of existsSync(kept) ? readdirSync(kept) : []) {
      // Also one started in a folder of it. A sibling whose name begins the same only makes this one wait.
      if (project.toLowerCase() !== slug && !project.toLowerCase().startsWith(`${slug}-`)) continue;
      for (const file of readdirSync(join(kept, project), { recursive: true }))
        if (file.endsWith(".jsonl")) time(join(kept, project, file));
    }
  return { own, ago: world.now() - Math.max(...times) };
}

// Why a folder stays, or null when it may go. The cheap questions come first.
async function stays(repo, one, { holding = false, emptying = false } = {}) {
  const { world } = repo,
    { path } = one;
  try {
    if (one.main) return "it's the main checkout";
    const itself = lstat(path);
    if (!itself) return "its folder is gone, or on a drive that isn't there";
    if (!itself.isDirectory()) return "it's a link to a folder elsewhere";
    if (itself.dev !== repo.drive) return "it's on another drive than the holding place";
    if (one.locked !== undefined && !holding) return `locked${one.locked ? `: ${one.locked}` : ""}`;
    if (within(world.here, path)) return "this session works in it";
    if (repo.list.some((other) => other.path !== path && within(other.path, path)))
      return "another work folder is inside it";
    const asked = one.branch && repo.asked(one.branch);
    if (asked) return `asked to be kept: ${asked}`;
    const open = repo.open.filter(({ folders }) => folders.some((at) => within(at, path)));
    if (open.length) return `open in a terminal: ${names(open.map(({ name }) => name))}`;
    if (repo.used.some((at) => within(at, path))) return "in use by a program";
    const { own, ago } = await lastUsed(repo, path);
    if (ago < HOUR) return `used ${count(Math.max(0, Math.round(ago / 6e4)), "minute")} ago`;
    const half = HALFWAY.find((name) => existsSync(join(own, name)));
    if (half) return `something is halfway in it (${half})`;
    const unfinished = await notLanded(repo, one);
    if (unfinished) return unfinished;
    if (repo.stashes.length) {
      const been = new Set((await world.git(path, "log", "-g", "--format=%H", "HEAD").catch(() => "")).split("\n"));
      if (
        repo.stashes.some(({ branch, on }) =>
          branch && branch !== "(no branch)" ? branch === one.branch : been.has(on),
        )
      )
        return "a stash was made on it";
    }
    const refs = (await world.git(path, "for-each-ref", "--format=%(refname)", "refs/worktree"))
      .split("\n")
      .filter(Boolean);
    if (refs.length) return `Git keeps ${names(refs)} only for this folder`;
    return await notSaved(repo, one, emptying);
  } catch (error) {
    return `it can't be checked: ${error.message.split("\n")[0]}`;
  }
}

// ---- the holding place: <repo>/<name>, with what's needed to put it back in <name>.json beside it

const noteOf = (to) => `${to}.json`;
function keep(note) {
  const file = noteOf(note.to);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.next`, JSON.stringify(note, null, 2));
  replaceFile(`${file}.next`, file);
}
const drop = (note) => rmSync(noteOf(note.to), { force: true });
const lock = (world, note) =>
  world.git(
    note.repo,
    "worktree",
    "lock",
    "--reason",
    `held by finished-folders.mjs, back with --back ${note.name}`,
    note.to,
  );

// What is held, oldest first. One it can't make sense of comes as `broken` with why, and holds up none of the others.
// With `fix`, every move a stopped run left halfway is set right first, which only a run that's alone may do.
async function notes(world, { fix = false } = {}) {
  const found = [];
  for (const repo of existsSync(world.held) ? readdirSync(world.held, { withFileTypes: true }) : []) {
    if (!repo.isDirectory()) continue;
    for (const one of readdirSync(join(world.held, repo.name), { withFileTypes: true })) {
      if (!one.isFile() || !one.name.endsWith(".json")) continue;
      const to = join(world.held, repo.name, one.name.slice(0, -5)),
        name = `${repo.name}/${one.name.slice(0, -5)}`;
      try {
        // Where it is goes by where its note is, whatever the note says.
        const note = { ...JSON.parse(readFileSync(noteOf(to), "utf8")), name, to };
        const now = fix ? await setRight(world, note) : note;
        if (now) found.push(now);
      } catch (error) {
        found.push({ name, to, at: 0, state: "broken", why: error.message.split("\n").at(-1) });
      }
    }
  }
  return found.sort((a, b) => a.at - b.at);
}
async function setRight(world, note) {
  const [was, is] = [existsSync(note.from), existsSync(note.to)];
  // The next emptying goes on with it.
  if (note.state === "emptying") return note;
  if (!is) {
    if (!was) return { ...note, state: "missing" };
    // Never moved, or put back, and then Git may not have heard of it.
    await world.git(note.repo, "worktree", "repair", note.from);
    drop(note);
    return null;
  }
  if (note.state === "held") return note;
  // Git heard of the move or it didn't, and hearing it twice does no harm.
  await world.git(note.repo, "worktree", "repair", note.to);
  await lock(world, note).catch((error) => {
    if (!/already locked/.test(error.message)) throw error;
  });
  const now = { ...note, state: "held" };
  keep(now);
  return now;
}
export const held = (given) => notes(given?.git ? given : worldOf(given));

// One run at a time, since two could each see half of the other's move.
async function alone(world, work) {
  const free = hold(join(world.held, ".one-at-a-time"));
  if (!free) throw new Error("another run is moving or emptying folders right now");
  try {
    return await work();
  } finally {
    free();
  }
}

// Each of them with why it stays. Eight at a time: each is a few Git commands that mostly wait on the disk.
async function lookAt(repo, list) {
  const found = [],
    left = list.entries();
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (const [i, one] of left) found[i] = { ...one, stays: await stays(repo, one) };
    }),
  );
  return found;
}
const notHeld = ({ list, world }) => list.filter((one) => !one.main && !within(one.path, world.held));

export async function look(at, given) {
  const repo = await about(worldOf(given), at, { fresh: false });
  return Object.assign(await lookAt(repo, notHeld(repo)), { main: repo.main });
}

// Gives 1 when one that was named, or that could go, didn't.
export async function move(at, given, only = []) {
  const world = worldOf(given);
  return alone(world, async () => {
    await notes(world, { fix: true });
    const repo = await about(world, at, { fresh: true }),
      list = notHeld(repo);
    let failed = 0,
      moved = 0;
    const wanted = only.map((path) => {
      const one = list.find((other) => plain(other.path) === plain(resolve(path)));
      if (!one) {
        failed = 1;
        world.say(`stays: ${path}, no work folder of ${repo.main}`);
      }
      return one;
    });
    for (const { stays: before, ...seen } of await lookAt(repo, only.length ? wanted.filter(Boolean) : list)) {
      let one = seen,
        why = before;
      if (!why) {
        // Asked again right before its own move, since a run over many takes minutes.
        try {
          Object.assign(repo, await lately(world, repo.main));
          one = repo.list.find((other) => other.path === seen.path);
          why = one ? await stays(repo, one) : "it isn't there any more";
        } catch (error) {
          why = error.message.split("\n")[0];
          failed = 1;
        }
        one ??= seen;
        if (why && !only.length) world.say(`stays: ${one.path}, ${why}`);
      }
      if (why) {
        if (only.length) {
          failed = 1;
          world.say(`stays: ${one.path}, ${why}`);
        }
        continue;
      }
      const place = join(world.held, basename(repo.main)),
        first = basename(one.path);
      let name = first;
      for (let n = 2; lstat(join(place, name)) || lstat(noteOf(join(place, name))); n++) name = `${first}-${n}`;
      const note = {
        name: `${basename(repo.main)}/${name}`,
        repo: repo.main,
        from: one.path,
        to: join(place, name),
        branch: one.branch,
        tip: one.head,
        at: world.now(),
        state: "moving",
      };
      // The note comes first, so a stop at any point leaves word of where the folder is.
      keep(note);
      try {
        await world.git(repo.main, "worktree", "move", one.path, note.to);
      } catch (error) {
        failed = 1;
        // Git moves the folder first and writes its new place after, so only a folder that's still there is untouched.
        if (existsSync(one.path) && !existsSync(note.to)) drop(note);
        const busy = /denied|busy|in use|being used/i.test(error.message);
        world.say(`stays: ${one.path}, ${busy ? "in use by a program" : error.message.split("\n").at(-1)}`);
        continue;
      }
      await lock(world, note);
      keep({ ...note, state: "held" });
      moved++;
      world.say(`held: ${one.path}, back with: ${COMMAND} --back ${quoted(note.name)}`);
    }
    world.say(
      `${count(moved, "folder")} moved to ${slashes(world.held)}, deleted for good after ${count(DAYS, "day")}.`,
    );
    return failed;
  });
}

export async function back(name, given) {
  const world = worldOf(given);
  return alone(world, async () => {
    const note = (await notes(world, { fix: true })).find((one) => one.name === slashes(name));
    const no = (why) => (world.say(`stays held: ${name}, ${why}`), 1);
    if (!note) return no("nothing by that name is held");
    if (note.state === "broken") return no(note.why);
    if (note.state !== "held") return no(note.state === "missing" ? "its folder is gone" : "it's half deleted already");
    if (lstat(note.from)) return no(`something is at ${note.from} now`);
    mkdirSync(dirname(note.from), { recursive: true });
    await world.git(note.repo, "worktree", "unlock", note.to);
    keep({ ...note, state: "moving" });
    try {
      await world.git(note.repo, "worktree", "move", note.to, note.from);
    } catch (error) {
      return no(error.message.split("\n").at(-1));
    }
    drop(note);
    world.say(`back: ${note.from}. To keep it from going again: git worktree lock ${quoted(note.from)}`);
    return 0;
  });
}

// Deletes a file, or a link as a link, never what it leads to.
function deleteOne(at) {
  const mode = lstatSync(at);
  try {
    unlinkSync(at);
  } catch (error) {
    // Windows won't delete a file marked read-only.
    if (mode.isSymbolicLink() || !["EPERM", "EACCES"].includes(error.code)) throw error;
    chmodSync(at, 0o666);
    unlinkSync(at);
  }
}
function deleteFolder(path, drive) {
  if (lstatSync(path).dev !== drive) throw new Error(`${path} isn't on this drive`);
  for (const one of readdirSync(path, { withFileTypes: true })) {
    const at = join(path, one.name);
    if (one.isDirectory() && !one.isSymbolicLink()) deleteFolder(at, drive);
    else deleteOne(at);
  }
  rmdirSync(path);
}
// Deletes a work folder: only what was checked, so a file that turned up since stays. What Git ignores goes first, while the
// .gitignore that says so is still there, and the .git that names it to Git last, so a run that stops can go on from anywhere.
// It walks the folder itself and joins no path of Git's, since one could lead through a link.
function deleteChecked(path, drive, { ignored, tracked }) {
  if (lstatSync(path).dev !== drive) throw new Error(`${path} isn't on this drive`);
  // Git's own spelling of a name can differ from the disk's.
  const key = (name) => (process.platform === "linux" ? name : name.normalize("NFC").toLowerCase()),
    parents = new Set();
  for (const name of tracked) for (let up = dirname(name); up !== "."; up = dirname(up)) parents.add(key(up));
  const walk = (at, rel, known) => {
    for (const one of readdirSync(at, { withFileTypes: true })) {
      const its = `${rel}${one.name}`,
        there = join(at, one.name),
        folder = one.isDirectory() && !one.isSymbolicLink();
      if (its === ".git") continue;
      if (known.has(key(its))) folder ? deleteFolder(there, drive) : deleteOne(there);
      else if (folder) {
        walk(there, `${its}/`, known);
        if (known.last && !readdirSync(there).length) rmdirSync(there);
      } else if (known.last && one.isSymbolicLink() && parents.has(key(its))) deleteOne(there);
    }
  };
  // An ignored folder's own .gitignore, as pytest puts in its cache, goes after what only it says is ignored.
  const rules = (name) => basename(name) === ".gitignore";
  walk(path, "", new Set(ignored.filter((name) => !rules(name)).map(key)));
  walk(path, "", new Set(ignored.filter(rules).map(key)));
  walk(path, "", Object.assign(new Set(tracked.map(key)), { last: true }));
  const more = readdirSync(path).filter((name) => name !== ".git");
  if (more.length) throw new Error(`${names(more)} turned up while it was being deleted`);
  if (existsSync(join(path, ".git"))) deleteOne(join(path, ".git"));
  rmdirSync(path);
}

// Gives 1 when one that was due stayed.
export async function empty(given) {
  const world = worldOf(given);
  return alone(world, async () => {
    const repos = new Map();
    let failed = 0,
      gone = 0;
    const no = (note, why) => {
      failed = 1;
      world.say(`stays held: ${note.name}, ${why}`);
    };
    for (const note of await notes(world, { fix: true })) {
      if (note.state === "broken") {
        no(note, `${slashes(noteOf(note.to))} can't be followed: ${note.why}`);
        continue;
      }
      if (world.now() - note.at < DAYS * DAY) continue;
      if (note.state === "missing") {
        no(
          note,
          `its folder is gone from ${slashes(note.to)}, so look for it before you delete ${slashes(noteOf(note.to))}`,
        );
        continue;
      }
      let kept = null;
      try {
        if (!repos.has(note.repo)) {
          repos.set(note.repo, await about(world, note.repo, { fresh: true }));
          await dropOldLogs(repos.get(note.repo));
        }
        const repo = Object.assign(repos.get(note.repo), await lately(world, note.repo)),
          one = repo.list.find(
            (other) => plain(other.path) === plain(realpath(note.to)) || plain(other.path) === plain(note.to),
          );
        // Its .git goes last, so one that's empty had everything in it checked and deleted.
        if (note.state === "emptying" && existsSync(note.to) && !readdirSync(note.to).length) rmdirSync(note.to);
        if (existsSync(note.to)) {
          if (!one) {
            no(note, "Git doesn't know it as a work folder any more");
            continue;
          }
          const why = await stays(repo, one, { holding: true, emptying: note.state === "emptying" });
          if (why) {
            no(note, why);
            continue;
          }
          kept = await keepItsLog(repo, one, note.name);
          keep({ ...note, state: "emptying" });
          deleteChecked(note.to, repo.drive, one.holds);
        }
        if (one) {
          await world.git(note.repo, "worktree", "unlock", note.to).catch(() => {});
          await world.git(note.repo, "worktree", "remove", note.to);
        }
        drop(note);
        gone++;
        world.say(
          `deleted: ${note.name}${await branchToo(repo, note)}${kept ? `. Commits only its log had are kept ${LOG_DAYS} days: git log ${kept}` : ""}`,
        );
      } catch (error) {
        no(note, error.message.split("\n").at(-1));
      }
    }
    world.say(`${count(gone, "folder")} deleted for good.`);
    return failed;
  });
}
const realpath = (path) => {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
};

// A branch that is all on the default branch goes with its folder. A merged pull request's goes by the cleanup skill's own block.
async function branchToo({ world, main, base, name, asked }, { branch, tip }) {
  if (!branch || branch === name || asked(branch)) return "";
  const ref = `refs/heads/${branch}`;
  try {
    if (!(await world.is(main, "merge-base", "--is-ancestor", tip, base)))
      return `, its branch ${branch} is still there`;
    if ((await folders(world, main)).some((one) => one.branch === branch)) return "";
    // Only while it's still at the commit that was checked.
    await world.git(main, "update-ref", "-d", ref, tip);
    return `, and its branch, back with: git branch ${quoted(branch)} ${tip}`;
  } catch {
    return `, its branch ${branch} is still there`;
  }
}

const COMMAND = "node ~/.claude/skills/cleanup/finished-folders.mjs";

async function main([first, second, ...rest]) {
  if (first === "--held" && !second) {
    for (const one of await held())
      console.log(
        one.state === "broken"
          ? `${one.name}: its note can't be read, ${one.why}`
          : `${one.name}: ${one.state} since ${new Date(one.at).toISOString().slice(0, 16)}, was ${one.from}`,
      );
    return 0;
  }
  if (first === "--empty" && !second) return empty();
  if (first === "--back" && second && !rest.length) return back(second);
  if (first && !first.startsWith("-") && second === "--move") return move(resolve(first), {}, rest);
  if (!first || first.startsWith("-") || second) {
    console.error("usage: finished-folders.mjs <repo> [--move [<folder>...]] | --held | --back <name> | --empty");
    return 2;
  }
  const found = await look(resolve(first)),
    short = ({ path }) => path.split("/").slice(-1)[0],
    go = found.filter((one) => one.stays === null);
  console.log(`${count(found.length, "work folder")} of ${found.main}`);
  console.log(`\nMay go, ${go.length}: ${go.map(short).join(", ") || "none"}`);
  console.log(`\nStays, ${found.length - go.length}:`);
  for (const one of found) if (one.stays !== null) console.log(`- ${short(one)}: ${one.stays}`);
  return 0;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)))
  main(process.argv.slice(2)).then(
    (code) => (process.exitCode = code),
    (error) => {
      console.error(`finished-folders: ${error.message}`);
      process.exitCode = 1;
    },
  );
