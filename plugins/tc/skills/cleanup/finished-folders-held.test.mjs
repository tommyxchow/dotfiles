// That a finished folder is held whole, comes back as it was, and is deleted without touching anything outside it.
// Run: node --test plugins/tc/skills/cleanup/finished-folders-held.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, utimesSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DAYS, back, empty, held, look, move, LOG_DAYS } from "./finished-folders.mjs";
import { DAY, all, made, place, write } from "./finished-folders.fixture.mjs";

test("a finished folder goes to the holding place whole, and comes back as it was", async () => {
  const it = made(),
    path = it.folder("done");
  write(join(path, "node_modules/react/index.js"));
  write(join(path, ".next/cache/page.js"));
  write(join(path, "app.tsbuildinfo"));
  const before = all(path);
  assert.equal(await it.why(path), null);
  assert.ok(existsSync(path), "looking moves nothing");

  assert.equal(await move(it.main, it.world), 0);
  assert.ok(!existsSync(path));
  assert.deepEqual(all(place(it, "done")), before);
  assert.match(it.said.join("\n"), /--back app\/done/);

  assert.equal(await back("app/done", it.world), 0);
  assert.deepEqual(all(path), before);
  assert.equal(it.git(path, "status", "--porcelain"), "");
  assert.equal(it.git(path, "branch", "--show-current"), "done");
  assert.ok(!it.git(it.main, "worktree", "list", "--porcelain").includes("locked"));
  assert.equal((await held(it.world)).length, 0);
});

test("the holding place empties after its days, and only then", async () => {
  const it = made(),
    path = it.folder("done"),
    tip = it.git(path, "rev-parse", "HEAD");
  write(join(path, "node_modules/react/index.js"));
  await move(it.main, it.world);
  it.now += DAYS * DAY - 1000;
  assert.equal(await empty(it.world), 0);
  assert.ok(existsSync(place(it, "done")), "a second too early");
  it.now += 1000;
  it.said.length = 0;
  assert.equal(await empty(it.world), 0);
  assert.ok(!existsSync(place(it, "done")));
  assert.ok(!it.git(it.main, "worktree", "list").includes("done"));
  // Its branch is all on main, so it goes with the folder, and the way to get it back is said.
  assert.equal(it.git(it.main, "branch", "--list", "done"), "");
  assert.ok(it.said.join("\n").includes(`git branch done ${tip}`));
});

test("a link out of the folder is never followed, there and back or at the end", async () => {
  const it = made(),
    path = it.folder("done"),
    outside = join(it.home, "outside");
  write(join(outside, "precious.txt"), "keep me\n");
  write(join(outside, "deep/also.txt"), "me too\n");
  // One that isn't ignored is new work, so the links sit where installs put them.
  mkdirSync(join(path, "node_modules/.bin"), { recursive: true });
  symlinkSync(outside, join(path, "node_modules/outside"), "junction");
  symlinkSync(outside, join(path, "node_modules/.bin/outside"), "junction");
  const safe = () => {
    assert.equal(readFileSync(join(outside, "precious.txt"), "utf8"), "keep me\n");
    assert.equal(readFileSync(join(outside, "deep/also.txt"), "utf8"), "me too\n");
  };
  assert.equal(await it.why(path), null);
  assert.equal(await move(it.main, it.world), 0);
  safe();
  it.now += DAYS * DAY;
  assert.equal(await empty(it.world), 0);
  assert.ok(!existsSync(place(it, "done")));
  safe();
});

test("an ignored folder that is itself a link out goes as a link", async () => {
  const it = made(),
    path = it.folder("done"),
    outside = join(it.home, "shared");
  write(join(outside, "react/index.js"));
  symlinkSync(outside, join(path, "node_modules"), "junction");
  assert.equal(await it.why(path), null);
  await move(it.main, it.world);
  it.now += DAYS * DAY;
  await empty(it.world);
  assert.ok(!existsSync(place(it, "done")));
  assert.ok(existsSync(join(outside, "react/index.js")));
});

test("a path longer than Windows allows goes and is emptied", async () => {
  const it = made(),
    path = it.folder("done"),
    deep = join("node_modules", ...Array.from({ length: 9 }, (_, i) => `${i}`.repeat(40)));
  write(join(path, deep, "index.js"));
  assert.ok(join(path, deep).length > 300);
  assert.equal(await move(it.main, it.world), 0);
  assert.ok(existsSync(join(place(it, "done"), deep, "index.js")));
  it.now += DAYS * DAY;
  assert.equal(await empty(it.world), 0);
  assert.ok(!existsSync(place(it, "done")));
});

test("a folder a program works in stays whole", async () => {
  const it = made(),
    path = it.folder("done");
  write(join(path, "node_modules/react/index.js"));
  const before = all(path),
    child = spawn(
      process.execPath,
      ["-e", "require('fs').openSync('node_modules/react/index.js'); console.log('up'); setInterval(() => {}, 1e3)"],
      { cwd: path, stdio: ["ignore", "pipe", "inherit"] },
    );
  await new Promise((done) => child.stdout.once("data", done));
  delete it.world.inUse; // The real look at what runs.
  try {
    assert.equal(await move(it.main, it.world, [path]), 1);
    assert.deepEqual(all(path), before);
    assert.equal(it.git(path, "status", "--porcelain"), "");
    assert.match(it.said.join("\n"), /in use/);
  } finally {
    child.kill();
    await new Promise((done) =>
      child.exitCode === null && child.signalCode === null ? child.once("exit", done) : done(),
    );
  }
  assert.equal(await move(it.main, it.world), 0);
  assert.ok(existsSync(place(it, "done")));
});

test("a move that stopped halfway is picked up by the next run", async (t) => {
  const note = (it) => join(it.home, ".herdr/held/app/done.json");
  await t.test("after the folder moved, before Git heard", async () => {
    const it = made(),
      path = it.folder("done");
    await move(it.main, it.world);
    await back("app/done", it.world);
    // What a stop at that point leaves: the note, the folder at its new place, and Git still naming the old one.
    const tip = it.git(path, "rev-parse", "HEAD");
    const left = { repo: it.main, from: path, to: place(it, "done"), branch: "done", tip, at: it.now, state: "moving" };
    write(note(it), JSON.stringify(left));
    renameSync(path, place(it, "done"));
    assert.equal(await move(it.main, it.world), 0);
    assert.equal(it.git(place(it, "done"), "status", "--porcelain"), "");
    assert.equal((await held(it.world))[0].state, "held");
    assert.equal(await back("app/done", it.world), 0);
    assert.equal(it.git(path, "status", "--porcelain"), "");
  });
  await t.test("before anything moved", async () => {
    const it = made(),
      path = it.folder("done", { landed: false });
    const left = { repo: it.main, from: path, to: place(it, "done"), branch: "done", at: it.now, state: "moving" };
    write(note(it), JSON.stringify(left));
    await move(it.main, it.world);
    assert.ok(existsSync(path));
    assert.ok(!existsSync(note(it)));
  });
  await t.test("halfway through being emptied", async () => {
    const it = made(),
      path = it.folder("done");
    write(join(path, "node_modules/react/index.js"));
    await move(it.main, it.world);
    it.now += DAYS * DAY;
    const left = JSON.parse(readFileSync(note(it), "utf8"));
    write(note(it), JSON.stringify({ ...left, state: "emptying" }));
    rmSync(join(place(it, "done"), "a.txt"));
    assert.equal(await empty(it.world), 0);
    assert.ok(!existsSync(place(it, "done")));
    assert.ok(!existsSync(note(it)));
  });
});

test("a held folder someone worked in is kept, by the same rules", async () => {
  const it = made();
  it.folder("done");
  it.folder("other");
  await move(it.main, it.world);
  write(join(place(it, "done"), "new.txt"));
  // Also one whose emptying had begun.
  const note = join(it.home, ".herdr/held/app/other.json");
  write(note, JSON.stringify({ ...JSON.parse(readFileSync(note, "utf8")), state: "emptying" }));
  write(join(place(it, "other"), "new.txt"));
  it.now += DAYS * DAY;
  assert.equal(await empty(it.world), 1);
  assert.ok(existsSync(join(place(it, "done"), "new.txt")));
  assert.ok(existsSync(join(place(it, "done"), "a.txt")));
  assert.ok(existsSync(join(place(it, "other"), "new.txt")));
  assert.ok(existsSync(join(place(it, "other"), "a.txt")));
  assert.match(it.said.join("\n"), /new\.txt/);
});

test("a branch that moved on, or that another folder has, isn't deleted with its old folder", async () => {
  const it = made();
  it.folder("done");
  await move(it.main, it.world);
  // Someone moves the branch on without a folder.
  const next = it.git(it.main, "commit-tree", "-p", "done", "-m", "next", "done^{tree}");
  it.git(it.main, "update-ref", "refs/heads/done", next);
  it.now += DAYS * DAY;
  await empty(it.world);
  assert.equal(it.git(it.main, "rev-parse", "done"), next);
});

test("a name already in the holding place gets one of its own", async () => {
  const it = made();
  it.folder("done");
  await move(it.main, it.world);
  it.git(it.main, "branch", "-m", "done", "first-done");
  it.folder("done");
  await move(it.main, it.world);
  assert.ok(existsSync(place(it, "done")) && existsSync(place(it, "done-2")));
  assert.equal((await held(it.world)).length, 2);
});

test("going back never overwrites a folder that's there now", async () => {
  const it = made(),
    path = it.folder("done");
  await move(it.main, it.world);
  write(join(path, "mine.txt"));
  assert.equal(await back("app/done", it.world), 1);
  assert.deepEqual(readdirSync(path), ["mine.txt"]);
  assert.ok(existsSync(place(it, "done")));
});

test("a delete a program holds up is finished by the next run", async () => {
  const it = made();
  write(join(it.folder("done"), "node_modules/react/index.js"));
  await move(it.main, it.world);
  it.now += DAYS * DAY;
  const child = spawn(process.execPath, ["-e", "console.log('up'); setInterval(() => {}, 1e3)"], {
    cwd: join(place(it, "done"), "node_modules/react"),
    stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise((done) => child.stdout.once("data", done));
  delete it.world.inUse;
  try {
    assert.equal(await empty(it.world), 1);
  } finally {
    child.kill();
    await new Promise((done) =>
      child.exitCode === null && child.signalCode === null ? child.once("exit", done) : done(),
    );
  }
  assert.equal(await empty(it.world), 0, it.said.join("\n"));
  assert.ok(!existsSync(place(it, "done")));
});

test("a delete that stopped at any point is finished, and Git forgets the folder", async (t) => {
  const stops = {
    "with only some of its own files left": (at) => ["a.txt", ".gitignore"].forEach((name) => rmSync(join(at, name))),
    "with only its .git left": (at) => ["a.txt", ".gitignore", "done.txt"].forEach((name) => rmSync(join(at, name))),
    "with nothing in it": (at) => ["a.txt", ".gitignore", "done.txt", ".git"].forEach((name) => rmSync(join(at, name))),
    "with the folder gone": (at) => rmSync(at, { recursive: true }),
  };
  for (const [name, stop] of Object.entries(stops))
    await t.test(name, async () => {
      const it = made(),
        note = join(it.home, ".herdr/held/app/done.json");
      it.folder("done");
      await move(it.main, it.world);
      it.now += DAYS * DAY;
      write(note, JSON.stringify({ ...JSON.parse(readFileSync(note, "utf8")), state: "emptying" }));
      stop(place(it, "done"));
      assert.equal(await empty(it.world), 0, it.said.join("\n"));
      assert.ok(!existsSync(place(it, "done")) && !existsSync(note));
      assert.ok(!it.git(it.main, "worktree", "list").includes("done"));
    });
});

test("going back that stopped after the folder moved leaves a folder Git knows", async () => {
  const it = made(),
    path = it.folder("done"),
    note = join(it.home, ".herdr/held/app/done.json");
  await move(it.main, it.world);
  it.git(it.main, "worktree", "unlock", place(it, "done"));
  write(note, JSON.stringify({ ...JSON.parse(readFileSync(note, "utf8")), state: "moving" }));
  renameSync(place(it, "done"), path);
  await empty(it.world);
  assert.ok(!existsSync(note));
  assert.ok(it.git(it.main, "worktree", "list").replaceAll("\\", "/").includes(path.replaceAll("\\", "/")));
  it.git(it.main, "worktree", "prune");
  assert.equal(it.git(path, "status", "--porcelain"), "");
});

test("listing what is held changes nothing, even halfway through someone's move", async () => {
  const it = made(),
    path = it.folder("done", { landed: false }),
    note = join(it.home, ".herdr/held/app/done.json"),
    text = JSON.stringify({ repo: it.main, from: path, to: place(it, "done"), at: it.now, state: "moving" });
  write(note, text);
  assert.equal((await held(it.world)).length, 1);
  assert.equal(readFileSync(note, "utf8"), text);
});

test("a note that can't be read, or whose repo is gone, is named and holds up nothing else", async () => {
  const it = made(),
    path = it.folder("done"),
    at = join(it.home, ".herdr/held/app");
  write(join(at, "cut.json"), "");
  write(
    join(at, "lost.json"),
    JSON.stringify({ repo: join(it.home, "nowhere"), from: join(it.home, "x"), at: 0, state: "moving" }),
  );
  write(join(at, "lost/kept.txt"));
  mkdirSync(join(at, "odd.json"));
  await move(it.main, it.world);
  assert.ok(!existsSync(path));
  it.now += DAYS * DAY;
  assert.equal(await empty(it.world), 1);
  assert.ok(!existsSync(place(it, "done")));
  assert.match(it.said.join("\n"), /cut\.json/);
  assert.match(it.said.join("\n"), /app\/lost/);
  assert.ok(existsSync(join(at, "cut.json")) && existsSync(join(at, "lost/kept.txt")));
});

test("the default branch is never deleted with a folder that had it", async () => {
  const it = made(),
    path = join(it.home, ".herdr/worktrees/app/m");
  it.git(it.main, "checkout", "-q", "-b", "side");
  it.git(it.main, "worktree", "add", "-q", path, "main");
  await move(it.main, it.world);
  it.now += DAYS * DAY;
  assert.equal(await empty(it.world), 0);
  assert.ok(!existsSync(place(it, "m")));
  assert.ok(it.git(it.main, "rev-parse", "refs/heads/main"));
});

test("a folder put back isn't taken again by the next run", async () => {
  const it = made(),
    path = it.folder("done"),
    own = it.git(path, "rev-parse", "--absolute-git-dir"),
    old = Date.now() / 1000 - 7200;
  for (const name of ["HEAD", "index", "logs/HEAD", "gitdir"]) utimesSync(join(own, name), old, old);
  it.now = Date.now() + 5000;
  assert.equal(await move(it.main, it.world), 0);
  await back("app/done", it.world);
  await move(it.main, it.world);
  assert.ok(existsSync(path));
});

test("the lines that undo it work for any name", async () => {
  const it = made(),
    path = it.folder("my folder", { branch: "a'$(x)&b" });
  await move(it.main, it.world);
  assert.ok(it.said.join("\n").includes("--back 'app/my folder'"));
  it.now += DAYS * DAY;
  await empty(it.world);
  assert.ok(!existsSync(path));
  assert.ok(it.said.join("\n").includes("git branch 'a'\\''$(x)&b' "), it.said.join("\n"));
});

// Random steps, so an order nobody thought of is tried too. A failure names its seed.
test("no commit a folder ever had is lost with it, whatever was done in it", async (t) => {
  for (const seed of [2, 7, 8])
    await t.test(`seed ${seed}`, async () => {
      let at = seed;
      const random = (n) => (at = (at * 48271) % 2147483647) % n;
      const it = made(),
        path = it.folder("done", { landed: false }),
        git = (...args) => it.git(path, ...args),
        had = new Set([git("rev-parse", "HEAD")]);
      const steps = {
        commit: (i) => (write(join(path, `${i}.txt`), String(i)), git("add", "-A"), git("commit", "-qm", `step ${i}`)),
        amend: (i) => git("commit", "-q", "--amend", "--allow-empty", "-m", `amended ${i}`),
        back: () => git("reset", "-q", "--hard", [...had][random(had.size)]),
        aside: () => git("checkout", "-q", "--detach", [...had][random(had.size)]),
        home: () => git("checkout", "-q", "done"),
        revert: () => git("revert", "--no-edit", "HEAD"),
      };
      const kinds = Object.keys(steps);
      for (let i = 0; i < 25; i++) {
        try {
          steps[kinds[random(kinds.length)]](i);
        } catch {
          it.git(path, "reset", "-q", "--hard"); // Nothing to revert, or it doesn't fit.
        }
        had.add(git("rev-parse", "HEAD"));
      }
      git("checkout", "-q", "done");
      it.land("done");
      assert.equal(await move(it.main, it.world), 0, it.said.join("\n"));
      it.now += DAYS * DAY;
      assert.equal(await empty(it.world), 0, it.said.join("\n"));
      assert.equal(it.git(it.main, "rev-list", ...had, "--not", "--all"), "");
      // And they go in the end, with Git's own rules for what has no name.
      const kept = it.git(it.main, "for-each-ref", "--format=%(refname)", "refs/finished-folders");
      assert.match(kept, /^\S+$/);
      assert.ok(it.said.join("\n").includes(`git log ${kept}`));
      it.folder("later");
      await move(it.main, it.world);
      it.now = Date.now() + (LOG_DAYS + 1) * DAY;
      await empty(it.world);
      assert.equal(it.git(it.main, "for-each-ref", "refs/finished-folders"), "");
    });
});

test("a delete that stops after any one file goes on, also in a cache with a .gitignore of its own", async () => {
  const it = made(),
    path = it.folder("done"),
    note = join(it.home, ".herdr/held/app/done.json");
  for (const name of [".gitignore", "README.md", "v/cache"]) write(join(path, ".pytest_cache", name), "*\n");
  await move(it.main, it.world);
  it.now += DAYS * DAY;
  const rm = fs.unlinkSync;
  let runs = 0;
  for (; existsSync(place(it, "done")) && runs < 20; runs++) {
    let left = 1;
    fs.unlinkSync = (at) => {
      if (String(at).includes(".herdr") && !left--) throw Object.assign(new Error("stopped"), { code: "EIO" });
      return rm(at);
    };
    syncBuiltinESMExports();
    try {
      await empty(it.world);
    } finally {
      fs.unlinkSync = rm;
      syncBuiltinESMExports();
    }
  }
  assert.ok(!existsSync(place(it, "done")) && !existsSync(note), it.said.join("\n"));
  assert.ok(runs > 5, "it did stop in between");
});

test("a commit is kept its days also when another ref had it as the folder went", async () => {
  const it = made(),
    path = it.folder("done");
  it.git(path, "checkout", "-q", "--detach");
  write(join(path, "idea.txt"));
  it.git(path, "add", "-A");
  it.git(path, "commit", "-qm", "an idea");
  const idea = it.git(path, "rev-parse", "HEAD");
  it.git(path, "checkout", "-q", "done");
  it.git(it.main, "update-ref", "refs/remotes/origin/try", idea);
  await move(it.main, it.world);
  it.now += DAYS * DAY;
  await empty(it.world);
  it.git(it.main, "update-ref", "-d", "refs/remotes/origin/try");
  assert.ok(it.git(it.main, "for-each-ref", "--contains", idea).includes("refs/finished-folders"));
});
