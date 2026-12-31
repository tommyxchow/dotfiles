// What a doc said when you read it, through everything that can happen to it: Herdr or its page closing at any moment, a file that can't be
// read or written, a rename, a delete. On real files, with Herdr's own way of writing them: one that's there is replaced in one step, and a
// new one is written right where it goes.
// Run: node --test herdr-app/mods/tc-docs/old-texts.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import disk from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { host, loadMod } from "../../test/fake-host.mjs";
import { gate } from "../../test/fake-modules/fs-at-once.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { patience } from "../../test/patience.mjs";

await loadMod("tc-docs/main.js"); // So the loader knows what `herdr` is.
const { lineKeys } = await import("./docs.js"),
  { keepOld, loadOld, newId, oldPieces, tidyOld } = await import("./old-texts.js"),
  real = Date.now,
  MINUTE = 60_000,
  HERDRS = ".herdr-app-write-";
const turn = () => new Promise((done) => setImmediate(done)),
  priceIn = (text) => /\$(\d+)/.exec(text)?.[1];

// A computer with docs on it. `closesIn` is how many calls from now the page closes in the middle of one, and `fails` which don't work.
let starts = 0;
function machine(t) {
  const home = tempFolder("old-texts-").replaceAll("\\", "/"),
    app = `${home}/app`,
    were = join(app, "docs-were"),
    docs = `${home}/docs`,
    times = new Map(),
    versions = new Map(), // The price in each version, by what its lines are short for.
    pc = { life: 0, calls: 0, closesIn: Infinity, fails: () => false, clock: 0, saved: 1_700_000_000_000 };
  for (const dir of [app, docs]) mkdirSync(dir, { recursive: true });
  t.mock.method(Date, "now", () => real() + pc.clock);
  const never = () => new Promise(() => {});
  // A call of a page that has closed never comes back, and the one it closed in did its work, half of it or nothing.
  const through = async (name, args, work, half = () => {}) => {
    const { life } = pc;
    await turn();
    if (life !== pc.life) return never();
    pc.calls++;
    if (pc.closesIn-- <= 0) {
      try {
        [() => {}, half, work][pc.calls % 3]();
      } catch {}
      pc.life++;
      pc.closesIn = Infinity;
      return never();
    }
    if (pc.fails(name, args[0])) throw new Error("The file is in use.");
    const did = work();
    await turn();
    return life === pc.life ? did : never();
  };
  t.mock.method(gate, "through", (name, args, work) => through(name, args, work));
  // The folders of the docs are looked in through shared/where.js, which has Node's own.
  t.mock.method(disk, "readdir", (path) => through("readdir", [path], () => readdirSync(path)));
  syncBuiltinESMExports();
  t.after(() => {
    t.mock.reset();
    syncBuiltinESMExports();
  });
  const read = (path) => (existsSync(path) ? readFileSync(path, "utf8") : null);
  host.reset({
    home,
    appHome: app,
    window: { platform: "macos", visible: true },
    readTextFile: (path) => through("read", [path], () => read(path)),
    writeTextFile: (path, text, expected) => {
      const own = join(path, "..", `${HERDRS}${Date.now()}000000`);
      return through(
        "write",
        [path],
        () => {
          if (read(path) !== expected) throw new Error("It changed.");
          if (expected == null) return writeFileSync(path, text);
          writeFileSync(own, text);
          renameSync(own, path);
        },
        () => writeFileSync(expected == null ? path : own, text.slice(0, text.length / 2)),
      );
    },
    exec: async () => ({
      code: 0,
      stdout: pc.unlisted
        ? ""
        : readdirSync(docs)
            .map((name) => `${times.get(name)} ${read(join(docs, name)).length} ${docs}/${name}`)
            .join("\n"),
      stderr: "",
    }),
  });
  return Object.assign(pc, {
    were,
    docs,
    files: () => (existsSync(were) ? readdirSync(were).filter((name) => name.endsWith(".json")) : []),
    // Every file is whole, or has nothing in it.
    whole() {
      for (const name of pc.files()) {
        const text = readFileSync(join(were, name), "utf8");
        if (text) assert.ok(JSON.parse(text).pieces.length, name);
      }
    },
    edit(name, price, text = null) {
      const costs = ["# Costs", `It costs $${price} a month.`, "The desk pays for it.", "It stays so."].join("\n\n");
      writeFileSync(join(docs, name), text ?? `${costs}\n`);
      times.set(name, (pc.saved += 2000));
    },
    rename(from, to) {
      renameSync(join(docs, from), join(docs, to));
      times.set(to, times.get(from));
    },
    remove: (name) => unlinkSync(join(docs, name)),
    // A page that opens: its code as new, and with `herdr` nothing in memory either.
    async start(herdr = true) {
      if (herdr) for (const name of ["read-lines", "old-texts"]) delete globalThis[Symbol.for(`tc-docs.${name}`)];
      pc.store = await import(`./store.js?old=${++starts}`);
      pc.all = [];
      await pc.list();
    },
    // The list of docs comes, however the last page closed.
    async list() {
      const { life } = pc;
      let came = null;
      pc.store.loadDocs(turn).then((all) => (came = all));
      for (const waits = patience(); !came && life === pc.life;) {
        assert.ok(waits(), "the list of docs never came");
        await turn();
      }
      if (life !== pc.life) return;
      pc.all = came;
      for (const doc of came) versions.set(lineKeys(`${doc.body}\n${doc.news}`), priceIn(doc.body));
      await pc.quiet();
    },
    doc: (name) => pc.all.find(({ key }) => key === `~/docs/${name}`),
    async quiet(turns = 50) {
      const { life } = pc;
      for (let i = 0; i < turns && life === pc.life; i++) await turn();
    },
    // The page's clock goes on, for what waits.
    async later(ms = 4000) {
      pc.clock += ms;
      pc.store.saveNext();
      await pc.quiet();
    },
    open: (name) => pc.store.recallMarks(pc.doc(name), turn),
    async reads(name) {
      pc.store.markOpened(pc.doc(name));
      pc.store.markRead(pc.doc(name));
      await pc.quiet();
    },
    records: () => Object.values(globalThis[Symbol.for("tc-docs.read-lines")].lines),
    record: (name) => globalThis[Symbol.for("tc-docs.read-lines")].lines[`~/docs/${name}`],
    // What the page says stood there before the price, or null.
    said: (name) =>
      pc.store
        .marks(pc.doc(name))
        .was?.marks.flat()
        .find((mark) => mark?.was)?.was ?? null,
    // The price in the words that are kept of the last version read, which has to be the version its record is of.
    async knows(name) {
      const { lines, text } = pc.record(name) ?? {};
      if (lines == null) return undefined;
      await Promise.race([loadOld([text]), pc.quiet()]);
      const pieces = oldPieces(text);
      if (!pieces) return null;
      const price = priceIn(pieces.map((piece) => piece.text).join("\n"));
      assert.equal(price, versions.get(lines) ?? price, `${name} has another version's words`);
      return Number(price);
    },
  });
}

test("what was read is what stood there before, also after a restart, and there are two files at most", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  for (const [was, next] of [
    [null, 65],
    ["$40", 80],
    ["$65", 90],
  ]) {
    await pc.open("a.md");
    assert.equal(pc.said("a.md"), was);
    await pc.reads("a.md");
    assert.equal(pc.said("a.md"), was, "the marks stay while it's on screen");
    pc.edit("a.md", next);
    await pc.start();
  }
  assert.equal(pc.said("a.md"), "$80", "known before it's opened");
  await pc.reads("a.md");
  assert.equal(pc.files().length, 2);
  pc.whole();
});

test("docs marked read at the same moment each have their words kept", async (t) => {
  const pc = machine(t);
  for (const [i, name] of NAMES.entries()) pc.edit(name, 10 + i);
  await pc.start();
  for (const name of NAMES) pc.store.markOpened(pc.doc(name));
  for (const name of NAMES) pc.store.markRead(pc.doc(name));
  await pc.quiet();
  assert.equal(pc.files().filter((name) => readFileSync(join(pc.were, name), "utf8")).length, NAMES.length);
});

test("a doc marked unread or opened again keeps the words its marks go by", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  await pc.reads("a.md");
  pc.edit("a.md", 65);
  await pc.list();
  await pc.reads("a.md");
  pc.store.markUnread(pc.doc("a.md"));
  await pc.quiet();
  assert.equal(pc.said("a.md"), "$40");
  pc.edit("a.md", 80);
  await pc.start();
  assert.equal(pc.said("a.md"), "$40");
  await pc.reads("a.md");
  pc.store.forgetMarks(pc.doc("a.md"));
  await pc.quiet();
  assert.equal(pc.said("a.md"), null);
  pc.store.markUnread(pc.doc("a.md"));
  assert.equal(pc.store.areReady(pc.doc("a.md")), false, "a page sees that they go by another version now");
  await pc.open("a.md");
  assert.equal(pc.said("a.md"), "$40");
  await pc.later();
  assert.equal(pc.files().length, 1);
});

test("a doc that still says what you read gets its words kept, when it was read before there were any", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  await pc.reads("a.md");
  rmSync(pc.were, { recursive: true });
  const path = join(pc.were, "../docs-read.json"),
    lines = JSON.parse(readFileSync(path, "utf8"));
  for (const one of Object.values(lines)) delete one.text;
  writeFileSync(path, JSON.stringify(lines));
  await pc.start();
  await pc.open("a.md");
  await pc.quiet();
  pc.edit("a.md", 65);
  await pc.start();
  assert.equal(pc.said("a.md"), "$40");
});

test("a renamed doc has its words, there and back, and another doc on an old path has none", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  pc.edit("b.md", 7);
  await pc.start();
  await pc.reads("a.md");
  pc.rename("a.md", "old.md");
  await pc.list();
  assert.equal(await pc.knows("old.md"), 40);
  pc.rename("old.md", "a.md");
  await pc.start();
  await pc.later(2 * MINUTE);
  assert.equal(await pc.knows("a.md"), 40);
  pc.rename("a.md", "old.md");
  await pc.list();
  pc.rename("b.md", "a.md"); // It was never read.
  await pc.start();
  assert.equal(await pc.knows("a.md"), null, "not the words of the one that was there");
  assert.equal(pc.store.marks(pc.doc("a.md")).was, undefined);
  pc.edit("old.md", 65);
  await pc.list();
  assert.equal(pc.said("old.md"), "$40");
});

test("the words of a deleted doc go a minute later, and of one that's only not listed never", async (t) => {
  const pc = machine(t);
  for (const name of ["a.md", "b.md"]) pc.edit(name, 40);
  await pc.start();
  for (const name of ["a.md", "b.md"]) await pc.reads(name);
  assert.equal(pc.files().length, 2);
  pc.unlisted = true;
  await pc.list();
  for (let i = 0; i < 3; i++) await pc.later(2 * MINUTE);
  assert.equal(pc.files().length, 2, "a list that comes up short");
  renameSync(pc.docs, `${pc.docs}-off`);
  await pc.list();
  for (let i = 0; i < 3; i++) await pc.later(2 * MINUTE);
  assert.equal(pc.files().length, 2, "a folder that's away");
  renameSync(`${pc.docs}-off`, pc.docs);
  pc.unlisted = false;

  pc.remove("a.md");
  await pc.list();
  assert.equal(pc.files().length, 2, "it can be on its way back");
  pc.edit("a.md", 65);
  await pc.list();
  assert.equal(pc.said("a.md"), "$40");
  pc.remove("a.md");
  await pc.list();
  await pc.later(2 * MINUTE);
  assert.equal(pc.files().length, 1);
  assert.equal(await pc.knows("b.md"), 40);
});

test("a file that isn't whole or isn't what it should be is as none, and what Herdr left of a write goes", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  await pc.reads("a.md");
  pc.edit("a.md", 65);
  const [name] = pc.files(),
    path = join(pc.were, name);
  for (const text of [
    "",
    '{"pieces":[{"ki',
    "null",
    '{"pieces":7}',
    '{"pieces":[null]}',
    '{"pieces":[{"kind":"text","text":7}]}',
  ]) {
    writeFileSync(path, text);
    await pc.start();
    await pc.open("a.md");
    assert.equal(pc.store.marks(pc.doc("a.md")).was, undefined, text);
    assert.equal(pc.store.marks(pc.doc("a.md")).parts, 1, "marked by the keys, as without any words");
  }
  const left = join(pc.were, `${HERDRS}${Date.now()}000000`);
  writeFileSync(left, "half");
  await pc.list();
  assert.ok(existsSync(left), "it can still be on its way");
  pc.clock += 2 * MINUTE;
  await pc.list();
  assert.ok(!existsSync(left));
  writeFileSync(join(pc.were, "../../a.json"), '{"pieces":[]}');
  assert.equal(await loadOld(["../../a"]), false, "nothing outside the folder is ever asked for");
});

test("a read or a write that fails is made up for", async (t) => {
  const pc = machine(t),
    failing = (what, where) => (name, path) => name === what && path.includes(where),
    fine = () => false;
  pc.edit("a.md", 40);
  await pc.start();
  pc.fails = failing("write", "docs-were");
  await pc.reads("a.md");
  pc.fails = fine;
  await pc.later(2 * MINUTE);
  pc.edit("a.md", 65);
  pc.fails = failing("read", "docs-were");
  await pc.start();
  assert.equal(pc.said("a.md"), null);
  pc.fails = fine;
  assert.equal(await pc.open("a.md"), true);
  assert.equal(pc.said("a.md"), "$40");

  pc.fails = failing("write", "docs-read");
  for (const next of [80, 90]) {
    await pc.reads("a.md");
    pc.edit("a.md", next);
    await pc.list();
  }
  pc.fails = fine;
  await pc.start();
  assert.equal(await pc.knows("a.md"), 40, "nothing went that the record on disk still names");
});

test("what a page was writing as it closed is written by the next one's timers, with no new list", async (t) => {
  for (let calls = 0; calls < 10; calls++) {
    const pc = machine(t);
    pc.edit("a.md", 40);
    await pc.start();
    await pc.reads("a.md");
    rmSync(pc.were, { recursive: true }); // So opening it is the one thing that writes them again.
    await pc.start();
    pc.closesIn = calls;
    pc.open("a.md");
    await pc.quiet();
    pc.closesIn = Infinity;
    if (!pc.life) continue;
    if (!globalThis[Symbol.for("tc-docs.old-texts")].owed.size) continue; // It closed before it knew, or after it was done.
    for (let i = 0; i < 3; i++) await pc.later(2 * MINUTE);
    assert.equal(await pc.knows("a.md"), 40);
    assert.equal(
      pc.files().filter((name) => readFileSync(join(pc.were, name), "utf8")).length,
      1,
      `closed at ${calls}`,
    );
  }
});

test("a doc's record that couldn't be saved is saved a little later, so a restart has the right words", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  await pc.reads("a.md");
  pc.edit("a.md", 65);
  await pc.list();
  pc.fails = (name, path) => name === "write" && path.includes("docs-read");
  await pc.reads("a.md");
  pc.fails = () => false;
  for (let i = 0; i < 2; i++) await pc.later(2 * MINUTE);
  pc.edit("a.md", 80);
  await pc.start();
  assert.equal(pc.said("a.md"), "$65");
});

test("a version with the same lines in another place keeps words of its own", async (t) => {
  const pc = machine(t),
    text = (alpha, gamma) =>
      `# Now\n\n## Alpha\n\nThe status is ${alpha}.\n\n## Beta\n\nThe status is open.\n\n## Gamma\n\nThe status is ${gamma}.\n`;
  pc.edit("a.md", 1, text("done", "done"));
  await pc.start();
  await pc.reads("a.md");
  pc.edit("a.md", 1, text("done", "open"));
  await pc.list();
  await pc.reads("a.md");
  pc.edit("a.md", 1, text("stuck", "open"));
  await pc.list();
  const { gone, marks } = pc.store.marks(pc.doc("a.md")).was;
  assert.equal(gone.size, 0, "it was gone already in the version read last");
  assert.equal(marks.filter(Boolean).length, 1);
});

test("a doc whose name only changes its capitals has two files at most", async (t) => {
  const pc = machine(t);
  pc.edit("Plan.md", 10);
  await pc.start();
  await pc.reads("Plan.md");
  pc.edit("Plan.md", 20);
  await pc.list();
  await pc.reads("Plan.md");
  pc.rename("Plan.md", "plan.md");
  await pc.list();
  assert.equal(await pc.knows("plan.md"), 20);
  for (const price of [30, 40]) {
    pc.edit("plan.md", price);
    await pc.list();
    await pc.reads("plan.md");
  }
  for (let i = 0; i < 3; i++) await pc.later(2 * MINUTE);
  assert.equal(pc.files().length, 2);
});

test("a copy of the code with an older list doesn't call off what another saw", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 10);
  pc.edit("b.md", 11);
  await pc.start();
  await pc.reads("a.md");
  const { store: other, all } = pc;
  await pc.start(false);
  pc.remove("a.md");
  await pc.list();
  const b = all.find(({ key }) => key.endsWith("b.md"));
  other.markOpened(b);
  other.markRead(b);
  await pc.quiet();
  for (let i = 0; i < 3; i++) await pc.later(2 * MINUTE);
  assert.equal(pc.files().length, 1, "only b.md is left");
});

test("hundreds of docs are tidied without going through all of them for each file", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  const ids = Array.from({ length: 700 }, () => newId()),
    record = Object.fromEntries(ids.map((id, i) => [`~/docs/${i}.md`, { text: id }]));
  let looked = 0;
  const counted = new Proxy(record, { ownKeys: (all) => (looked++, Reflect.ownKeys(all)) });
  for (const id of ids) keepOld(id, [{ kind: "text", text: "One." }]);
  await tidyOld({ record: () => counted, isListed: () => true, isSaved: () => true });
  assert.equal(pc.files().length, 700);
  assert.ok(looked < 10, `went through every record ${looked} times`);
});

test("the words are compared before a draw and never in one", async (t) => {
  const pc = machine(t);
  pc.edit("a.md", 40);
  await pc.start();
  await pc.reads("a.md");
  pc.edit("a.md", 65);
  pc.fails = (name, path) => name === "read" && path.includes("docs-were");
  await pc.start();
  const doc = pc.doc("a.md"),
    first = pc.store.marks(doc);
  assert.equal(first.was, undefined);
  pc.fails = () => false;
  await loadOld([pc.record("a.md").text]);
  assert.equal(pc.store.marks(doc), first, "the words are here, and a draw still has what it had");
  assert.equal(await pc.store.recallMarks(doc, turn), true, "there's more to draw");
  assert.equal(pc.said("a.md"), "$40");
  assert.equal(await pc.store.recallMarks(doc, turn), false);
});

// The same numbers each time, so a run that fails can be run again.
const dice = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};
const idsOf = (record) => [record?.text, record?.beforeText].filter(Boolean);
const ACTS = "edit edit read read read unread again list rename new delete later start".split(" "),
  NAMES = ["a.md", "b.md", "c.md", "d.md"];
// What happens to a few docs in some order. `closes` is what does at random moments: nothing, the page, or all of Herdr. Gives the docs
// whose last version read has no words at the end.
async function lives(t, seed, closes) {
  const pc = machine(t),
    roll = dice(seed),
    pick = (list) => list[Math.floor(roll() * list.length)],
    gone = new Set(), // The versions no doc on disk had for a while, which are meant to go with the doc that did.
    names = () => readdirSync(pc.docs);
  let price = 10;
  for (const name of ["a.md", "b.md"]) pc.edit(name, price++);
  await pc.start();
  for (let step = 0; step < 30; step++) {
    if (closes && roll() < 0.4) pc.closesIn = Math.floor(roll() * 25);
    const { life } = pc,
      name = pick(names()),
      act = pick(ACTS),
      there = () => life === pc.life && Boolean(pc.doc(name));
    if (act === "edit") pc.edit(name, price++);
    else if (act === "new") pc.edit(pick(NAMES), price++);
    else if (act === "rename") pc.rename(name, pick(NAMES.filter((to) => to === name || !names().includes(to))));
    else if (act === "delete" && names().length > 1) pc.remove(name);
    else if (act === "later") await pc.later(pick([4000, 2 * MINUTE]));
    else if (act === "start") await pc.start();
    else if (act === "read" && there()) {
      await Promise.race([pc.open(name), pc.quiet()]);
      if (there()) await pc.reads(name);
    } else if (act === "unread" && there()) pc.store.markUnread(pc.doc(name));
    else if (act === "again" && there()) pc.store.forgetMarks(pc.doc(name));
    if (life === pc.life) await pc.list();
    pc.whole();
    // The page that comes after one that closed can close as it starts.
    for (let from = life; from !== pc.life; pc.whole()) {
      from = pc.life;
      await pc.start(closes === "herdr");
    }
    for (const one of names()) await pc.knows(one);
    const had = names().flatMap((one) => idsOf(pc.record(one)));
    for (const id of pc.records().flatMap(idsOf)) if (!had.includes(id)) gone.add(id);
  }
  pc.closesIn = Infinity;
  await pc.list();
  for (let i = 0; i < 4; i++) await pc.later(2 * MINUTE);
  await pc.start();
  for (let i = 0; i < 2; i++) await pc.later(2 * MINUTE);
  pc.whole();
  assert.ok(pc.files().length <= 2 * names().length, `run ${seed}: ${pc.files().length} files, ${names().length} docs`);
  const missing = [];
  // With no name for its words, it was marked unread back to what another doc said at its path, and those aren't its own.
  for (const one of names())
    if ((await pc.knows(one)) === null && pc.record(one).text && !gone.has(pc.record(one).text)) missing.push(one);
  return missing;
}
const RUNS = Number(process.env.OLD_TEXTS_RUNS ?? 30);
for (const [closes, what] of [
  [null, "nothing closes"],
  ["page", "its page closes at random moments"],
])
  test(`no version that was read is lost while ${what}`, async (t) => {
    for (let seed = 1; seed <= RUNS; seed++) assert.deepEqual(await lives(t, seed, closes), [], `run ${seed}`);
  });
test("when Herdr closes at random moments a version is whole or not there, and the list of docs always comes", async (t) => {
  for (let seed = 1; seed <= RUNS; seed++) await lives(t, seed, "herdr");
});
