// Which finished work folders may go, and that nothing else does. All on made-up repos in a temp folder.
// Run: node --test plugins/tc/skills/cleanup/finished-folders.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, rmSync, utimesSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { look, move } from "./finished-folders.mjs";
import { HOUR, all, made, write } from "./finished-folders.fixture.mjs";

test("work that isn't on the default branch stays", async () => {
  const it = made(),
    path = it.folder("half", { landed: false });
  assert.match(await it.why(path), /1 commit .*isn't on main/);
  it.land("half");
  assert.equal(await it.why(path), null);
  // One landed only on this computer's main isn't on GitHub's.
  const local = it.folder("local", { landed: false });
  it.git(it.main, "merge", "-q", "--no-ff", "-m", "here only", "local");
  assert.match(await it.why(local), /isn't on main/);
});

test("a merged pull request counts at its own tip only", async () => {
  const it = made(),
    path = it.folder("squash", { landed: false });
  write(join(it.main, "squash.txt"));
  it.git(it.main, "add", "-A");
  it.git(it.main, "commit", "-qm", "squash (#1)");
  const merge = it.git(it.main, "rev-parse", "HEAD"),
    tip = it.git(path, "rev-parse", "HEAD");
  it.prs.squash = { tip, merge };
  assert.match(await it.why(path), /isn't on main/, "its merge isn't on GitHub's main yet");
  it.git(it.main, "push", "-q", "origin", "main");
  assert.equal(await it.why(path), null);
  write(join(path, "later.txt"));
  it.git(path, "add", "-A");
  it.git(path, "commit", "-qm", "later");
  assert.match(await it.why(path), /aren't on main/, "a commit after the merge");
});

test("a merged pull request's folder stays while another branch is built on it", async () => {
  const it = made(),
    path = it.folder("under", { landed: false }),
    tip = it.git(path, "rev-parse", "HEAD");
  it.folder("over", { landed: false, from: "under" });
  write(join(it.main, "under.txt"));
  it.git(it.main, "add", "-A");
  it.git(it.main, "commit", "-qm", "under (#1)");
  it.git(it.main, "push", "-q", "origin", "main");
  it.prs.under = { tip, merge: it.git(it.main, "rev-parse", "HEAD") };
  assert.match(await it.why(path), /over is built on it/);
  // Also when the lower branch was rewritten since, which leaves the upper one on its old commit.
  it.git(path, "commit", "-q", "--amend", "-m", "again");
  it.prs.under.tip = it.git(path, "rev-parse", "HEAD");
  assert.match(await it.why(path), /over is built on it/);
});

test("a lookup that fails keeps the folder", async () => {
  const it = made(),
    path = it.folder("half", { landed: false });
  it.world.merged = async () => {
    throw new Error("no answer");
  };
  assert.match(await it.why(path), /GitHub didn't answer/);
  it.world.terminals = async () => {
    throw new Error("no answer");
  };
  await assert.rejects(look(it.main, it.world), /terminals/);
});

test("anything not committed stays", async () => {
  const cases = {
    changed: (path) => write(join(path, "a.txt"), "other\n"),
    staged: (path, it) => (write(join(path, "b.txt")), it.git(path, "add", "b.txt")),
    untracked: (path) => write(join(path, "deep/er/b.txt")),
    deleted: (path) => rmSync(join(path, "a.txt")),
    // Git says nothing of a change to a file it was told to skip.
    hidden: (path, it) => {
      it.git(path, "update-index", "--skip-worktree", "a.txt");
      write(join(path, "a.txt"), "other\n");
    },
    assumed: (path, it) => {
      it.git(path, "update-index", "--assume-unchanged", "a.txt");
      write(join(path, "a.txt"), "other\n");
    },
    "a repo of its own": (path, it) => {
      mkdirSync(join(path, "inner"));
      it.git(join(path, "inner"), "init", "-q");
      write(join(path, "inner/kept.txt"));
    },
    "a rebase half done": (path, it) => mkdirSync(join(it.git(path, "rev-parse", "--git-dir"), "rebase-merge")),
  };
  const it = made(),
    at = Object.fromEntries(Object.keys(cases).map((name) => [name, it.folder(name.replaceAll(" ", "-"))])),
    before = {};
  for (const [name, change] of Object.entries(cases)) {
    change(at[name], it);
    before[name] = all(at[name]);
  }
  const found = await it.look();
  for (const name of Object.keys(cases)) assert.ok(found(at[name]), `${name} has to stay, and say why`);
  await move(it.main, it.world);
  for (const name of Object.keys(cases)) assert.deepEqual(all(at[name]), before[name], name);
});

test("a folder with a submodule stays", async () => {
  const it = made(),
    path = it.folder("done", { landed: false });
  mkdirSync(join(path, "sub"));
  it.git(path, "update-index", "--add", "--cacheinfo", `160000,${it.git(path, "rev-parse", "HEAD")},sub`);
  it.git(path, "commit", "-qm", "sub");
  it.land("done");
  assert.match(await it.why(path), /submodule/);
});

test("an ignored file that can't be made again stays, and is named", async () => {
  const cases = {
    "local.db": "local.db",
    ".env.local": ".env.local",
    "out/house.png": "out/",
    "notes.txt": "notes.txt",
    ".wrangler/state/d1.sqlite": ".wrangler/",
    // Inside a folder that can be made again.
    ".next/standalone/.env": ".next/standalone/.env",
    "build/data/app.sqlite3": "build/data/app.sqlite3",
    "build/walk.mp4": "build/walk.mp4",
    "build/upload.jks": "build/upload.jks",
    // What a released build's crashes are read with, which a new build may not match.
    "build/app/outputs/mapping.txt": "build/app/outputs/mapping.txt",
    "build/Runner.xcarchive/Info.plist": "build/Runner.xcarchive",
    "build/saved/.git/HEAD": "build/saved/.git",
    "node_modules/mine/.git/HEAD": "node_modules/mine/.git",
  };
  const it = made(),
    at = Object.keys(cases).map((file, i) => [file, it.folder(`folder-${i}`)]);
  for (const [file, path] of at) write(join(path, file));
  const found = await it.look();
  for (const [file, path] of at) assert.ok(found(path)?.includes(cases[file]), `${file}: ${found(path)}`);
  await move(it.main, it.world);
  for (const [file, path] of at) assert.ok(existsSync(join(path, file)), file);
});

test("a package's own fixtures don't hold a folder", async () => {
  const it = made(),
    path = it.folder("done");
  write(join(path, "node_modules/dotenv/tests/.env"));
  write(join(path, "node_modules/tls/test/key.pem"));
  assert.equal(await it.why(path), null);
});

test("a stash made on its branch keeps it, and one made elsewhere doesn't", async () => {
  const it = made(),
    path = it.folder("done"),
    other = it.folder("other");
  write(join(path, "a.txt"), "stashed\n");
  it.git(path, "stash");
  assert.match(await it.why(path), /stash/);
  assert.equal(await it.why(other), null);
  // One Git makes by itself names no branch, so where it was made tells.
  it.git(path, "stash", "drop");
  write(join(path, "a.txt"), "stashed\n");
  it.git(it.main, "stash", "store", "-m", "autostash", it.git(path, "stash", "create"));
  it.git(path, "checkout", "-q", "--", "a.txt");
  assert.match(await it.why(path), /stash/);
});

test("a locked folder, one in a terminal, one just used and one asked to be kept all stay", async () => {
  const it = made(),
    [locked, open, busy, asked, inside] = ["locked", "open", "busy", "asked", "inside"].map((name) => it.folder(name));
  it.git(it.main, "worktree", "lock", "--reason", "mine", locked);
  // Windows gives a terminal's folder with either slash, and in any case.
  const cwd = join(open, "src");
  it.open = [
    {
      name: "builder",
      folders: ["C:\\elsewhere", process.platform === "win32" ? cwd.toUpperCase() : cwd],
    },
  ];
  const chat = join(it.home, ".claude2/projects", busy.replace(/[^A-Za-z0-9]/g, "-"), "a.jsonl");
  write(chat);
  utimesSync(chat, it.now / 1000 - 60, it.now / 1000 - 60);
  write(join(it.home, ".local/state/hq/kept-branches"), "asked paused, on their word\n");
  it.world.here = join(inside, "src");
  assert.match(await it.why(locked), /locked: mine/);
  assert.match(await it.why(open), /builder/);
  assert.match(await it.why(busy), /used .* ago/);
  assert.match(await it.why(asked), /paused, on their word/);
  assert.match(await it.why(inside), /this session/);
  await move(it.main, it.world);
  for (const path of [locked, open, busy, asked, inside]) assert.ok(existsSync(path));
});

test("a folder Git did something in lately stays", async () => {
  const it = made(),
    path = it.folder("done");
  it.now = Date.now() + HOUR - 60_000;
  assert.match(await it.why(path), /used .* ago/);
  it.now += 60_000;
  assert.equal(await it.why(path), null);
});

test("a folder with another work folder inside it stays", async () => {
  const it = made(),
    path = it.folder("done"),
    inner = join(path, "build", "inner");
  it.git(it.main, "worktree", "add", "-q", "-b", "inner", inner);
  assert.match(await it.why(path), /another work folder is inside it/);
});

test("only the named folders move when some are named", async () => {
  const it = made(),
    [one, two] = [it.folder("one"), it.folder("two")];
  assert.equal(await move(it.main, it.world, [one]), 0);
  assert.ok(!existsSync(one) && existsSync(two));
  assert.equal(await move(it.main, it.world, [join(it.home, "nothing")]), 1);
  assert.ok(existsSync(two));
});

test("nothing moves when GitHub's main can't be read", async () => {
  const it = made(),
    path = it.folder("done");
  it.git(it.main, "remote", "set-url", "origin", join(it.home, "gone.git"));
  await assert.rejects(move(it.main, it.world), /origin/);
  assert.ok(existsSync(path));
});

test("a branch asked to be kept stays by any of the names the list gives it", async () => {
  const it = made(),
    list = join(it.home, ".local/state/hq/kept-branches"),
    [dashed, short, plain] = ["tommy/pass-words", "tommy/wall", "tommy/other"].map((name) => it.folder(name));
  write(list, "tommy-pass-words only on this PC\r\nwall paused\r\n");
  const found = await it.look();
  assert.match(found(dashed), /only on this PC/);
  assert.match(found(short), /paused/);
  assert.equal(found(plain), null);
  // A list that's there and can't be read says nothing of who asked.
  rmSync(list);
  mkdirSync(list);
  await assert.rejects(it.look(), /kept-branches/);
});

test("a ref of the folder's own keeps it", async () => {
  const it = made(),
    path = it.folder("done");
  it.git(path, "update-ref", "refs/worktree/saved", "HEAD");
  assert.match(await it.why(path), /refs\/worktree\/saved/);
});

test("a terminal opened while others move is seen before the next one does", async () => {
  const it = made(),
    [one, two] = [it.folder("one"), it.folder("two")];
  it.world.terminals = async () => (existsSync(one) ? [] : [{ name: "late", folders: [two] }]);
  await move(it.main, it.world);
  assert.ok(!existsSync(one) && existsSync(two));
});

test("a folder in it that can't be read keeps it", async () => {
  const it = made(),
    path = it.folder("done"),
    shut = join(path, "shut"),
    windows = process.platform === "win32",
    everyone = "*S-1-1-0";
  write(join(shut, "mine.txt"));
  if (windows) execFileSync("icacls", [shut, "/deny", `${everyone}:(RD)`], { stdio: "ignore" });
  else chmodSync(shut, 0);
  try {
    // An account that may read everything, as GitHub's on Windows, finds the file in it.
    let open = true;
    try {
      readdirSync(shut);
    } catch {
      open = false;
    }
    assert.match((await it.why(path)) ?? "", open ? /not committed: shut/ : /can't be checked/);
  } finally {
    if (windows) execFileSync("icacls", [shut, "/remove:d", everyone], { stdio: "ignore" });
    else chmodSync(shut, 0o755);
  }
});

test("a terminal that closes while others move only keeps the folder that was next", async () => {
  const it = made(),
    [one, two] = [it.folder("one"), it.folder("two")];
  let asked = 0;
  it.world.terminals = async () => {
    if (++asked === 2) throw new Error("no such terminal");
    return [];
  };
  assert.equal(await move(it.main, it.world), 1);
  assert.ok(existsSync(one) && !existsSync(two));
  assert.match(it.said.join("\n"), /no such terminal/);
});
