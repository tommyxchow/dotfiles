// Made-up repos with work folders, for the two suites of finished-folders.mjs.
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { tempFolder } from "../../../../herdr-app/test/temp-folder.mjs";
import { look } from "./finished-folders.mjs";

export const DAY = 864e5,
  HOUR = 36e5;

export function write(path, text = "x\n") {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

// A repo with a remote, and a home folder of its own, copied from the first one since Git takes a second to make it. Every folder made
// here was last used a day ago.
export function made() {
  // The real path, as Git says it: on GitHub the temp folder goes by a short one, like RUNNER~1.
  const home = realpathSync.native(tempFolder("finished-")),
    main = join(home, "Developer", "app"),
    origin = join(home, "origin.git"),
    git = (at, ...args) =>
      execFileSync("git", args, {
        cwd: at,
        encoding: "utf8",
        env: { ...process.env, GIT_CONFIG_GLOBAL: join(home, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      }).trim();
  write(
    join(home, "gitconfig"),
    "[user]\n\tname = A\n\temail = a@example.com\n[init]\n\tdefaultBranch = main\n[core]\n\tlongpaths = true\n\tautocrlf = false\n",
  );
  if (made.first) {
    cpSync(made.first, home, { recursive: true });
    git(main, "remote", "set-url", "origin", origin);
  } else {
    git(home, "init", "-q", "--bare", origin);
    git(home, "init", "-q", main);
    write(
      join(main, ".gitignore"),
      "node_modules\n.next/\nbuild/\n*.db\n.env*\nout/\nnotes.txt\n*.tsbuildinfo\n.wrangler/\n",
    );
    write(join(main, "a.txt"));
    git(main, "add", "-A");
    git(main, "commit", "-qm", "first");
    git(main, "remote", "add", "origin", origin);
    git(main, "push", "-q", "-u", "origin", "main");
    git(main, "remote", "set-head", "origin", "main");
    made.first = tempFolder("finished-first-");
    cpSync(home, made.first, { recursive: true });
  }
  const it = {
    home,
    main,
    git,
    said: [],
    now: Date.now() + DAY,
    prs: {},
    open: [],
    used: [],
    // A folder on a branch of its own with one commit, which is on main when it landed.
    folder(name, { landed = true, from = "main", branch = name } = {}) {
      const path = join(home, ".herdr", "worktrees", "app", name);
      git(main, "worktree", "add", "-q", "-b", branch, path, from);
      write(join(path, `${basename(name)}.txt`), `${++made.n}\n`);
      git(path, "add", "-A");
      git(path, "commit", "-qm", name);
      if (landed) it.land(branch);
      return path;
    },
    land(name) {
      git(main, "merge", "-q", "--no-ff", "-m", `land ${name}`, name);
      git(main, "push", "-q", "origin", "main");
    },
  };
  it.world = {
    home,
    here: main,
    env: { GIT_CONFIG_GLOBAL: join(home, "gitconfig"), GIT_CONFIG_NOSYSTEM: "1" },
    now: () => it.now,
    say: (line) => it.said.push(line),
    terminals: async () => it.open,
    merged: async (branch, tip) => (it.prs[branch]?.tip === tip ? it.prs[branch].merge : null),
    inUse: async () => it.used,
  };
  // What the look says of a folder: null when it may go, else why it stays.
  it.look = async () => {
    const found = await look(main, it.world);
    return (path) => found.find((one) => one.path === path.replaceAll("\\", "/")).stays;
  };
  it.why = async (path) => (await it.look())(path);
  return it;
}
made.n = 0;
// Every file under a folder, to see that nothing was lost.
export const all = (at) =>
  readdirSync(at, { recursive: true, withFileTypes: true })
    .filter((one) => one.isFile())
    .map((one) => join(one.parentPath, one.name).slice(at.length))
    .sort();
export const place = (it, name) => join(it.home, ".herdr", "held", "app", name);
