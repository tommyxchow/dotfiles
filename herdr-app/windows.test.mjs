// Tests for windows.mjs and fresh-home.mjs, with no window. Run: node --test herdr-app/windows.test.mjs
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs, { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tempFolder } from "./test/temp-folder.mjs";
import { inUse, lending } from "./windows.mjs";

const here = dirname(fileURLToPath(import.meta.url));

// A PC whose clock and open windows the test sets.
function pc() {
  const it = { now: Date.now(), up: new Set(), at: tempFolder("windows") };
  it.lent = lending({
    at: it.at,
    now: () => it.now,
    alive: ({ dir, state }) => it.up.has(dir) || state === "closing",
  });
  // Someone who comes for a window: what comes back is one look at whether it's their turn.
  it.comes = (name, more = {}) => {
    it.now += 1;
    const who = { id: name, since: it.now, name, why: more.why, linux: more.linux };
    return () => {
      const got = it.lent.tryFor(who, (turn) => `${name}-${turn}`, more);
      if (got) it.up.add(got.dir);
      return got?.turn ?? null;
    };
  };
  return it;
}
const FOR = { why: "nothing else may draw in it" };

test("two have a window at once, the next waits, and the one who came first gets the one that's closed", () => {
  const { lent, up, comes } = pc();
  assert.deepEqual([comes("a")(), comes("b")()], ["1", "2"]);
  const c = comes("c"),
    d = comes("d");
  assert.deepEqual([c(), d()], [null, null]);
  assert.match(lent.says(), /in use: a for .*, b for .*\. In line: c for .*, d for /);
  up.delete("a-1");
  assert.equal(d(), null, "c was first");
  assert.equal(c(), "1");
  assert.equal(d(), null);
});

test("one that says why it needs its own gets the third and only that, so nobody who only looks waits for it", () => {
  const { comes } = pc();
  assert.equal(comes("timing", FOR)(), "3");
  const next = comes("timing too", FOR);
  assert.equal(next(), null);
  assert.deepEqual([comes("a")(), comes("b")(), comes("c")()], ["1", "2", null]);
  assert.equal(next(), null);
});

test("one that can go to the Linux does, and takes one on Windows only when nobody who can't waits for it", () => {
  const { up, comes } = pc(),
    linux = { linux: true };
  assert.deepEqual(
    ["a", "b", "c"].map((name) => comes(name, linux)()),
    ["L1", "L2", "L3"],
  );
  assert.deepEqual([comes("d", linux)(), comes("e")()], ["1", "2"]);
  const f = comes("f"),
    g = comes("g", linux),
    only = comes("h", { linux: "only" });
  assert.deepEqual([f(), g(), only()], [null, null, null]);
  up.delete("e-2");
  assert.equal(g(), null, "f came first");
  assert.equal(f(), "2");
  up.delete("c-L3");
  assert.equal(only(), null, "g came first");
  assert.equal(g(), "L3", "with nobody before it who can use that one");
  up.delete("d-1");
  assert.equal(only(), null);
});

test("a window in the Linux is free two minutes after it was last used, and not while a program has it", () => {
  const dir = tempFolder("windows"),
    now = Date.now(),
    isInUse = (more) => inUse({ dir, at: now - 121_000, state: "open", linux: true, ...more }, now, now - 3_600_000);
  assert.equal(isInUse(), false);
  assert.equal(isInUse({ at: now - 60_000 }), true);
  assert.equal(isInUse({ holder: process.pid }), true);
  writeFileSync(join(dir, "used"), "");
  assert.equal(isInUse(), true);
});

test("one in line that was stopped holds up nobody, and one that was only held up keeps its place", () => {
  const it = pc(),
    [, , stopped, slow, last] = ["a", "b", "stopped", "slow", "last"].map((name) => {
      const look = it.comes(name);
      look();
      return look;
    });
  it.up.delete("b-2");
  assert.equal(last(), null);
  it.now += 40_000;
  assert.equal(slow(), "2");
  it.up.delete("a-1");
  assert.equal(stopped(), "1", "it was there after all, and came before the last");
});

test("nobody gets a window that's still being closed, and an unused one stays with whoever just took it up", () => {
  const { lent, up, comes } = pc();
  comes("a", { bed: true, owner: "me" })();
  comes("b")();
  const c = comes("c");
  lent.closing("a-1");
  up.delete("a-1");
  assert.equal(c(), null);
  assert.equal(lent.mine("me", process.pid), null, "nor is it used again");
  lent.give("a-1");
  assert.equal(c(), "1");
  const its = pc();
  its.comes("a", { bed: true, owner: "me" })();
  assert.equal(its.lent.mine("me", process.pid).dir, "a-1");
  assert.equal(its.lent.closing("a-1", true), false);
  assert.deepEqual(its.lent.mine("me", process.pid), { busy: true });
});

test("opening a window again waits while the last one there is still being closed", () => {
  const { lent, comes, up } = pc();
  comes("a")();
  lent.closing("a-1");
  assert.equal(lent.again("a-1"), "wait");
  up.delete("a-1");
  lent.give("a-1");
  assert.equal(lent.again("a-1"), false, "then it takes its turn like any other");
});

test("a session's own idle window is nobody else's and none of its other calls' from the moment it's to go", () => {
  const { lent, comes, up } = pc();
  comes("a", { bed: true, owner: "me" })();
  assert.deepEqual(lent.spare("me"), ["a-1"]);
  up.delete("a-1");
  assert.equal(comes("b")(), "2");
  assert.equal(lent.mine("me", process.pid), null);
  assert.deepEqual(lent.spare("me"), []);
});

test("a window that's closed is given back, unless its program goes on and opens it again", () => {
  const { lent, comes } = pc();
  comes("a", { holder: process.pid })();
  lent.give("a-1");
  assert.equal(lent.turns().length, 1);
  assert.equal(lent.again("a-1"), true);
  lent.give("a-1", true);
  assert.equal(lent.turns().length, 0);
  assert.equal(lent.again("a-1"), false);
});

test("one that's opening has two minutes, and a window whose program is gone or that everyone forgot is free", () => {
  const dir = tempFolder("windows"),
    now = Date.now(),
    turn = (more) => ({ dir, at: now - 10_000, state: "open", holder: null, ...more }),
    started = now - 3_600_000,
    early = started + 1000,
    isInUse = (it) => inUse(it, now, started),
    gone = spawnSync(process.execPath, ["-e", ""]).pid;
  assert.equal(isInUse(turn({ holder: gone })), true, "what a stopped program started can still be opening it");
  assert.equal(isInUse(turn({ holder: gone, at: now - 190_000 })), false);
  assert.equal(isInUse(turn({ holder: process.pid, at: early })), true, "however long it takes");
  assert.equal(isInUse(turn({ holder: process.pid, at: 1 })), false, "but not from before the PC started");
  assert.equal(isInUse(turn({ holder: gone, state: "closed" })), false);
  writeFileSync(join(dir, "app.pid"), `win ${process.pid} 1`);
  assert.equal(isInUse(turn({ at: now - 190_000 })), true);
  assert.equal(isInUse(turn({ at: early })), false, "another program has its number by now");
  writeFileSync(join(dir, "looked"), "");
  assert.equal(isInUse(turn({ at: early })), true, "one that's looked after is there, however old");
});

test("the window of a program that was stopped is closed by whoever waits next, once, and a session's own isn't", () => {
  const at = tempFolder("windows"),
    lent = lending({ at, alive: () => true }),
    ask = (id, more) => lent.tryFor({ id, since: id, why: more.why, name: "a" }, () => join(at, `w${id}`), more),
    gone = spawnSync(process.execPath, ["-e", ""]).pid;
  ask(1, { why: "timing", holder: gone });
  ask(2, { holder: gone, bed: true });
  ask(3, { holder: process.pid });
  assert.deepEqual(lent.orphans(), [], "one that's still opening would come up after it was closed");
  for (const id of [1, 2, 3]) {
    mkdirSync(join(at, `w${id}`));
    writeFileSync(join(at, `w${id}`, "app.pid"), `win ${process.pid} 1`);
  }
  lent.letGo(join(at, "w1"));
  assert.deepEqual(lent.orphans(), [], "one that was left open on purpose stays");
  lent.hold(join(at, "w1"), process.pid);
  assert.deepEqual(lent.orphans(), [], "and so while the next run has it");
  lent.hold(join(at, "w1"), gone);
  assert.deepEqual(lent.orphans(join(at, "w3")), [], "each window asks only of itself");
  assert.deepEqual(lent.orphans(join(at, "w1")), [join(at, "w1")]);
  assert.deepEqual(lent.orphans(), [], "the next one that looks leaves it to the first");
});

test("a window that's handed on is the new program's, whatever was decided about the old one", () => {
  let now = Date.now();
  const at = tempFolder("windows"),
    dir = join(at, "w1"),
    lent = lending({ at, alive: () => true, now: () => now }),
    gone = spawnSync(process.execPath, ["-e", ""]).pid,
    held = () => lent.turns()[0];
  lent.tryFor({ id: 1, since: 1, name: "a" }, () => dir, { holder: gone });
  mkdirSync(dir);
  writeFileSync(join(dir, "app.pid"), `win ${process.pid} 1`);
  assert.deepEqual(lent.orphans(dir), [dir]);
  assert.equal(lent.hold(dir, process.pid), "wait", "it's being closed");
  now += 60_000;
  assert.deepEqual(lent.orphans(dir), []);
  now += 130_000;
  assert.deepEqual(lent.orphans(dir), [dir], "a close that never got done is tried again");
  now += 190_000;
  assert.equal(lent.hold(dir, process.pid), true);
  assert.equal(held().heldAt, now, "its two hours start over");
  assert.equal(lent.closing(dir, false, true), false, "its last script was stopped, and this one has it now");
  assert.equal(held().state, "open");
  assert.equal(lent.again(dir, gone), true);
  assert.equal(held().holder, process.pid, "a step of the one that has it changes nothing");
  lent.hold(dir, gone);
  assert.equal(lent.again(dir), true);
  assert.equal(held().holder, null, "opened again by hand");
  assert.equal(lent.closing(dir, false, true), false, "the stopped script cannot close a window reopened by hand");
  assert.equal(held().state, "open");
  lent.hold(dir, gone);
  assert.equal(lent.closing(dir, false, true), true);
});

test("a file cut off as the PC went down, or a lock left by a stopped program, stops nobody", () => {
  const { lent, comes, at } = pc();
  writeFileSync(join(at, "lent.json"), "");
  mkdirSync(join(at, "lock"));
  utimesSync(join(at, "lock"), 1, 1);
  assert.equal(comes("a")(), "1");
  assert.equal(lent.turns().length, 1);
});

test("a file that can't be read just then isn't taken for an empty one", () => {
  const { lent, comes, at } = pc();
  comes("a")();
  const file = join(at, "lent.json"),
    was = readFileSync(file);
  rmSync(file);
  mkdirSync(file); // Reading it fails with something other than "not there".
  assert.throws(() => lent.turns());
  rmSync(file, { recursive: true });
  writeFileSync(file, was);
  assert.equal(lent.turns().length, 1);
  assert.equal(existsSync(join(at, "lock")), false);
});

for (const trouble of ["write", "rename", "takeover"])
  test(`a failed queue save leaves the last queue and removes only its scratch file: ${trouble}`, (t) => {
    const { at, comes } = pc();
    comes("a")();
    const file = join(at, "lent.json"),
      lock = join(at, "lock"),
      saved = readFileSync(file);
    writeFileSync(`${file}.other`, "someone else's");
    const write = fs.writeFileSync;
    if (trouble === "takeover") {
      const mkdir = fs.mkdirSync;
      t.mock.method(fs, "mkdirSync", (...args) => {
        if (args[0] === lock && existsSync(lock)) throw Error("lost the lock");
        return mkdir(...args);
      });
    }
    t.mock.method(fs, trouble === "write" ? "writeFileSync" : "renameSync", (...args) => {
      if (trouble === "write") write(args[0], "partial");
      if (trouble === "takeover") utimesSync(lock, 1, 1);
      throw Object.assign(Error("save failed"), { code: trouble === "write" ? "ENOSPC" : "EBUSY" });
    });
    syncBuiltinESMExports();
    try {
      assert.throws(comes("b"), /save failed|lost the lock/);
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
    assert.deepEqual(readFileSync(file), saved);
    assert.equal(existsSync(lock), trouble === "takeover");
    assert.equal(readFileSync(`${file}.other`, "utf8"), "someone else's");
    assert.deepEqual(
      readdirSync(at).filter((name) => name.startsWith("lent.json.")),
      ["lent.json.other"],
    );
  });

test("a call that's done leaves its session the window that's open, and gives back one that isn't", () => {
  const lent = lending({ at: tempFolder("windows") }),
    dir = tempFolder("windows"),
    take = () =>
      lent.tryFor({ id: "a", since: 1, name: "a" }, () => dir, { holder: process.pid, bed: true, owner: "me" });
  take();
  writeFileSync(join(dir, "app.pid"), `win ${process.pid} 1`);
  lent.letGo(dir);
  assert.equal(lent.turns().length, 1);
  assert.equal(lent.mine("me", process.pid).dir, dir);
  rmSync(join(dir, "app.pid"));
  lent.letGo(dir);
  assert.equal(lent.turns().length, 0);
});

test("eight programs that ask at the same moment get two windows between them", async () => {
  const at = tempFolder("windows"),
    ask = `import { inUse, lending } from ${JSON.stringify(pathToFileURL(join(here, "windows.mjs")).href)};
      const id = process.argv[1], got = lending({ alive: () => true }).tryFor({ id, since: 1, name: id }, (turn) => id + turn);
      console.log(got ? got.turn : "none");`,
    said = await Promise.all(
      Array.from(
        { length: 8 },
        (_, i) =>
          new Promise((done, fail) =>
            execFile(
              process.execPath,
              ["--input-type=module", "-e", ask, `s${i}`],
              { env: { ...process.env, TRY_LINE: at }, encoding: "utf8" },
              (error, out) => (error ? fail(error) : done(out.trim())),
            ),
          ),
      ),
    );
  assert.deepEqual(
    said
      .filter((one) => one !== "none")
      .sort()
      .slice(0, 2),
    said.filter((one) => one !== "none").sort(),
  );
  assert.equal(new Set(said.filter((one) => one !== "none")).size, said.filter((one) => one !== "none").length);
});

test("a shared window's home keeps nothing of the last session's", () => {
  const root = tempFolder("windows"),
    put = (file, text) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    },
    fresh = (home) =>
      spawnSync(process.execPath, [join(here, "fresh-home.mjs"), join(root, "own"), join(root, home)]).status;
  put("own/mods/a/main.js", "main's");
  put("own/settings.json", "mine");
  put("own/docs-read.json", "what I read");
  for (const [file, text] of [
    ["mods/a/main.js", "a branch's"],
    ["mods/a/new.js", "a branch's"],
    ["mods/try-safe/main.js", ""],
    ["settings.json", "dark"],
    ["shared.json", "left"],
    ["layouts/theirs.json", "left"],
  ])
    put(`bed-1/home/${file}`, text);
  utimesSync(join(root, "own/settings.json"), 1, 1); // It's as long as theirs, so only its time tells them apart.
  assert.equal(fresh("bed-1/home"), 0);
  const home = join(root, "bed-1/home");
  assert.deepEqual(
    readdirSync(home, { recursive: true })
      .map((name) => name.replaceAll("\\", "/"))
      .sort(),
    ["mods", "mods/a", "mods/a/main.js", "settings.json"],
  );
  assert.equal(readFileSync(join(home, "mods/a/main.js"), "utf8"), "main's");
  assert.equal(readFileSync(join(home, "settings.json"), "utf8"), "mine");
  put("elsewhere/home/kept", "");
  assert.equal(fresh("elsewhere/home"), 2);
  assert.ok(existsSync(join(root, "elsewhere/home/kept")), "and it touches no other folder");
});

test("the copy a window has of this, to give its turn back as it closes by itself, has all it needs beside it", () => {
  const at = tempFolder("windows"),
    safe = /^make_safe\(\) \{\n(.*)\n\}/m.exec(readFileSync(join(here, "try.sh"), "utf8"))[1],
    files = [...safe.matchAll(/"\$here\/([\w-]+\.(?:mjs|sh))"/g)].map(([, file]) => file);
  assert.ok(files.includes("windows.mjs"));
  for (const file of files) writeFileSync(join(at, file), readFileSync(join(here, file)));
  const said = spawnSync(process.execPath, [join(at, "windows.mjs"), "closing", join(at, "w")], {
    env: { ...process.env, TRY_LINE: join(at, "line") },
    encoding: "utf8",
  });
  assert.equal(said.status, 0, said.stderr);
});
