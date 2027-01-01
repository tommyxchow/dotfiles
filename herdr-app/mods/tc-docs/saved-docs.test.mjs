// What a start takes from the last one, and that it's never a doc as it no longer is.
// Run: node --test herdr-app/mods/tc-docs/saved-docs.test.mjs

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { host, loadMod } from "../../test/fake-host.mjs";
import { outside } from "../../test/fake-modules/fs-at-once.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { APART, READERS } from "./own-code.js";
import { patience } from "../../test/patience.mjs";

const here = dirname(fileURLToPath(import.meta.url)),
  PLANS = "/fake/home/.claude/plans",
  OLD = 1_700_000_000_000;
const settle = () => new Promise((resolve) => setImmediate(resolve));
await loadMod("tc-docs/main.js"); // So the loader knows what `herdr` is.

// Each start has a saved-docs.js of its own, with nothing in it from the one before.
registerHooks({
  resolve(name, from, next) {
    const start = /\?start=\d+$/.exec(from.parentURL ?? "");
    const found = next(name, from);
    return start && name === "./saved-docs.js" ? { ...found, url: found.url + start[0] } : found;
  },
});

// A home whose docs are `files`, { name: { text, at } }, with the panel's own code installed in it.
let starts = 0;
function machine(files) {
  const pc = {}, // `failsOn` is a file that can't be read for now, and `stops` has Herdr end in the middle of a write.
    home = tempFolder("saved-docs-"),
    code = join(home, "mods/tc-docs");
  mkdirSync(join(code, "shared"), { recursive: true });
  for (const name of READERS) writeFileSync(join(code, name), `// ${name}\n`);
  host.reset({
    appHome: home,
    window: { platform: "macos", visible: true },
    readTextFile: async (path) => {
      if (path.startsWith(PLANS)) return files[path.slice(PLANS.length + 1)]?.text ?? null;
      if (pc.failsOn && path.endsWith(pc.failsOn)) throw new Error("The file is in use.");
      return existsSync(path) ? readFileSync(path, "utf8") : null;
    },
    // Herdr puts the new file in the old one's place in one step, so one that's stopped changes nothing.
    writeTextFile: async (path, text, expected) => {
      if (pc.stops) return new Promise(() => {});
      if (expected !== (existsSync(path) ? readFileSync(path, "utf8") : null)) throw new Error("It changed.");
      writeFileSync(path, text);
    },
    exec: async () => ({
      code: 0,
      stdout: Object.entries(files)
        .map(([name, { text, at }]) => `${at} ${text.length} ${PLANS}/${name}`)
        .join("\n"),
      stderr: "",
    }),
  });
  const saved = join(home, "docs-saved");
  Object.assign(pc, {
    code,
    saved,
    // Herdr started again: the panel's code as new, with nothing in memory.
    async start() {
      const store = await import(`./store.js?start=${++starts}`);
      store.holdDocs();
      return { store, docs: await store.loadDocs(settle) };
    },
    async save(store) {
      let left = true;
      for (let now = Date.now() + 10_000; left; now += 60_000) {
        left = store.saveRead(now);
        await settle();
      }
      for (const waits = patience(); !readdirSync(saved).includes("made-by.txt") && waits();) await settle();
    },
    // Whether the file of what you've read has this doc's lines.
    wasRead(key) {
      try {
        return Boolean(JSON.parse(readFileSync(join(home, "docs-read.json"), "utf8"))[key]?.lines);
      } catch {
        return false; // None yet, or it's being written.
      }
    },
    // Marks a saved title, so a doc that comes from there can be told from one that was read.
    mark(title) {
      for (const name of readdirSync(saved)) {
        const file = join(saved, name),
          text = readFileSync(file, "utf8");
        writeFileSync(file, text.replaceAll(`"title":"${title}"`, `"title":"${title} (saved)"`));
      }
    },
  });
  return pc;
}
const titles = (docs) =>
  docs
    .map(({ title, blocks }) => {
      assert.ok(Array.isArray(blocks), title);
      return title;
    })
    .sort();

const ASKS = `---
wide: true
---
# Pick a font

Verdict: needs you: answer 1

**TL;DR**

- **Two fonts.** One is wider.

## 1. Which font?

![Both](both.png)

- **a. The first.** Recommended: it's quicker to read.
- **b. The last.** It has more letters.

| A | B |
|---|---|
| 1 | 2 |
`;

test("a start takes each doc as it was read last time, whole", async () => {
  const pc = machine({
    "asks.md": { text: ASKS, at: OLD },
    "notes.md": { text: "# Notes\n\n**Worth knowing:** a thing.\n\nWords “quoted” → 日本 🎉 é.\n", at: OLD },
  });
  const first = await pc.start();
  const { aboutOf } = await import("./about.js"),
    { questionsIn, missedSome } = await import("./questions.js"),
    { worthToSave } = await import("./reads.js");
  const said = (doc) => ({
    doc: { ...doc },
    about: aboutOf(doc),
    missed: missedSome(doc),
    worth: worthToSave(doc),
    questions: questionsIn(doc).map((q) => ({
      ...q,
      options: q.options.map((o) => ({
        ...o,
        label: { text: o.label.text, range: o.label.range(6, 12) },
        body: { text: o.body.text, range: o.body.range(20, 60) },
      })),
    })),
  });
  const was = first.docs.map(said);
  assert.equal(was[0].questions[0].options.length, 2);
  await pc.save(first.store);
  const { store, docs } = await pc.start();
  store.holdDocs(performance.now() + 2000); // Its next second, which copies the long parts.
  assert.deepEqual(docs.map(said), was);
  pc.mark("Pick a font");
  assert.deepEqual(titles((await pc.start()).docs), ["Notes", "Pick a font (saved)"]);
});

test("indexing a saved doc finds its headings without expanding all the blocks of every closed page", async () => {
  const pc = machine({
    "house.md": { text: "# House\n\n## Skylight\n\n" + "![Photo](a.png)\n\n".repeat(72), at: OLD },
  });
  await pc.save((await pc.start()).store);
  const { store, docs } = await pc.start();
  const [doc] = docs;
  let opened = 0;
  await store.readyWords(
    [
      new Proxy(doc, {
        get(target, key) {
          if (key === "blocks") opened++;
          return target[key];
        },
      }),
    ],
    settle,
  );
  assert.equal(opened, 0);
  const { wordsIn } = await import("./search-docs.js");
  assert.equal(wordsIn(doc, "").heads, "Skylight");
  assert.equal(doc.blocks.filter(({ kind }) => kind === "image").length, 72);
});

test("closed pages keep the source once, then restore the same blocks for every reader", async () => {
  const paragraph = "This paragraph is in the source, including the emoji 🥐 and quotes “here”.",
    files = {
      "one.md": {
        text: `# Bakery\n\n${paragraph}\n\n${paragraph}\n\nA<!-- note -->B\n\n![Tray](tray.png)\n\n## Tomorrow\n`,
        at: OLD,
      },
    },
    pc = machine(files),
    { parseDoc } = await import("./docs.js"),
    expected = parseDoc("one.md", files["one.md"].text).blocks;
  for (let i = 0; i < 2; i++) {
    const { store, docs } = await pc.start();
    await store.readyWords(docs, settle);
    await pc.save(store);
    const page = docs[0];
    assert.deepEqual(page.pictureSources, ["tray.png"]);
    assert.ok(Object.getOwnPropertyDescriptor(page, "blocks").get, "the closed page still fits in its saved form");
    assert.deepEqual(page.blocks, expected);
    assert.equal(page.blocks, page.blocks, "marks and selections use the same blocks");
    const part = readdirSync(pc.saved).find((name) => /^\d+\.txt$/.test(name));
    assert.doesNotMatch(readFileSync(join(pc.saved, part), "utf8").split("\0")[4], /This paragraph/);
  }
});

for (const newline of ["\r\n", "\n"])
  test(`packing wrapped paragraphs doesn't scan the rest of the file for each miss (${JSON.stringify(newline)})`, async () => {
    const { closedDoc } = await import("./saved-docs.js"),
      { parseDoc } = await import("./docs.js"),
      parts = Array.from({ length: 100 }, (_, i) =>
        [
          `A long paragraph with a line break ${i}`,
          `and a second line ${newline === "\n" ? "<!-- hidden -->" : ""}ending here.`,
        ].join(newline),
      ),
      text = ["# Wrapped", ...parts].join(newline + newline),
      doc = { ...parseDoc("wrapped.md", text), path: `${PLANS}/wrapped.md`, key: "wrapped.md" },
      expected = doc.blocks;
    let misses = 0;
    class Counted extends String {
      indexOf(words, from) {
        const at = super.indexOf(words, from);
        if (at < 0) misses++;
        return at;
      }
    }
    const page = closedDoc(doc, new Counted(text));
    assert.deepEqual(page.blocks, expected);
    assert.ok(misses <= (newline === "\r\n" ? 0 : 2), `${misses} searches through the rest of the file`);
  });

test("checking for changed lines leaves closed pages packed on both starts", async (t) => {
  const pc = machine({ "garden.md": { text: "# Garden\n\nThe pear tree.\n", at: OLD } });
  const parse = t.mock.method(JSON, "parse");
  for (let i = 0; i < 2; i++) {
    const {
      store,
      docs: [page],
    } = await pc.start();
    parse.mock.resetCalls();
    assert.match(page.body, /The pear tree/);
    assert.equal(parse.mock.calls.length, 0, "reading the body didn't unpack the blocks");
    await pc.save(store);
    assert.equal(page.blocks[0].text, "The pear tree.");
  }
});

test("reading ahead from the old list and saving unchanged text leave closed pages packed", async (t) => {
  const files = { "page.md": { at: OLD, text: "# Garden\n\n![Gate](gate.jpg)\n\nPast the gate.\n" } },
    pc = machine(files);
  await pc.start();
  const {
    docs: [first],
    store,
  } = await pc.start();
  assert.deepEqual(first.pictureSources, ["gate.jpg"]);
  const parse = t.mock.method(JSON, "parse");
  files["page.md"].at += 10000;
  const [next] = await store.loadDocs(settle);
  await store.readyWords([next], settle);
  await pc.save(store);
  assert.equal(next.at, OLD + 10000);
  assert.equal(first.at, OLD);
  assert.equal(parse.mock.calls.filter(({ arguments: [text] }) => /^\{"blocks"/.test(text)).length, 0);
  assert.equal(first.blocks, next.blocks);
});

test("showing the last good page during a failed read leaves its blocks closed", async (t) => {
  const files = { "orchard.md": { at: OLD, text: "# Orchard\n\nFirst pear.\n" } },
    pc = machine(files),
    {
      store,
      docs: [first],
    } = await pc.start(),
    read = host.state.readTextFile;
  files["orchard.md"].at += 10000;
  t.mock.method(host.state, "readTextFile", async (path) => {
    if (path === first.path) throw new Error("File in use");
    return read(path);
  });
  const [stale] = await store.loadDocs(settle);
  assert.equal(stale.stale, true);
  assert.equal(typeof Object.getOwnPropertyDescriptor(stale, "blocks").get, "function");
  assert.equal(stale.blocks, first.blocks);
});

test("a file that's left the list releases its cached page while an open reader keeps its words", async () => {
  const files = { "gone.md": { at: OLD, text: "# Gone\n\nStill reading.\n" } },
    pc = machine(files),
    {
      docs: [first],
      store,
    } = await pc.start();
  const old = files["gone.md"];
  delete files["gone.md"];
  assert.deepEqual(await store.loadDocs(settle), []);
  files["gone.md"] = old;
  assert.equal(await store.stillAsRead(first), null);
  assert.match(first.body, /Still reading/);
});

test("a newer listing can still read a returning file after the older one releases its copy", async (t) => {
  const returning = { text: "# Returning\n\nStill here.", at: OLD },
    files = { "first.md": { text: "# First", at: OLD }, "back.md": returning },
    { store } = await machine(files).start(),
    read = host.state.readTextFile,
    waiting = [Promise.withResolvers(), Promise.withResolvers()],
    started = [Promise.withResolvers(), Promise.withResolvers()];
  let n = 0;
  t.mock.method(host.state, "readTextFile", async (path) => {
    if (path.endsWith("/first.md")) {
      started[n].resolve();
      await waiting[n++].promise;
    }
    return read(path);
  });
  files["first.md"].at += 10000;
  delete files["back.md"];
  const earlier = store.loadDocs(settle);
  await started[0].promise;
  files["back.md"] = returning;
  const later = store.loadDocs(settle);
  await started[1].promise;
  waiting[0].resolve();
  assert.deepEqual(titles(await earlier), ["First"]);
  waiting[1].resolve();
  assert.deepEqual(titles(await later), ["First", "Returning"]);
  assert.deepEqual(titles(store.lastDocs()), ["First", "Returning"]);
});

test("a page read before a removal cannot put the file back after the new list lands", async () => {
  const files = { "gone.md": { at: OLD, text: "# Gone\n\nStill reading.\n" } },
    pc = machine(files),
    {
      docs: [first],
      store,
    } = await pc.start(),
    pending = Promise.withResolvers(),
    started = Promise.withResolvers(),
    original = host.state.readTextFile;
  host.state.readTextFile = async (path) => {
    if (path !== first.path) return original(path);
    started.resolve();
    return pending.promise;
  };
  const read = store.readFresh(first.key, settle);
  await started.promise;
  const old = files["gone.md"];
  delete files["gone.md"];
  assert.deepEqual(await store.loadDocs(settle), []);
  pending.resolve(old.text);
  assert.equal((await read).title, "Gone");
  files["gone.md"] = old;
  host.state.readTextFile = original;
  assert.equal(await store.stillAsRead(first), null);
});

test("an indexed doc keeps one copy of its text and still gives the reader the exact body", async () => {
  const words = "A choice: 日本 “quoted” 🎉.\n".repeat(500),
    files = {
      "plan.md": { text: `---\nwide: true\n---\n# Plan\n\nVerdict: good, nothing for you\n\n${words}`, at: OLD },
      "other.md": { text: "# Other\r\nFirst<!-- hidden --> line\r\nSecond\r\n", at: OLD },
    },
    pc = machine(files);
  for (let i = 0; i < 2; i++) {
    const { docs, store } = await pc.start();
    await store.readyWords(docs, settle);
    const plan = docs.find((doc) => doc.title === "Plan"),
      other = docs.find((doc) => doc.title === "Other");
    assert.equal(plan.body, `\n\n\n\n${words}`);
    assert.equal(other.body, "\nFirst line\nSecond\n");
    assert.ok(Object.getOwnPropertyDescriptor(plan, "body").get, "no second full text on the doc");
    await pc.save(store);
    const long = readdirSync(pc.saved).flatMap((file) =>
      readFileSync(join(pc.saved, file), "utf8")
        .split("\0")
        .slice(2, -1)
        .filter((_, i) => i % 3 === 2),
    );
    assert.equal(
      long.join("").split("A choice:").length - 1,
      0,
      "both the body and the block borrow their exact words from the source",
    );
    if (!i) continue;
    files["plan.md"].text += "A later change.\n";
    const next = await store.loadDocs(settle);
    assert.equal(next.find((doc) => doc.title === "Plan").body, `\n\n\n\n${words}A later change.\n`);
    assert.equal(plan.body, `\n\n\n\n${words}`, "a reader still on the old version keeps its own words");
  }
});

test("a doc that changed while Herdr was closed is read again, even with the same time and size", async () => {
  const files = {
      "same.md": { text: "# Same\n\nVerdict: needs you: a\n", at: OLD },
      "edited.md": { text: "# Edited\n\nVerdict: needs you: abcde\n", at: OLD },
      "gone.md": { text: "# Gone\n", at: OLD },
    },
    was = files["edited.md"].text.length,
    pc = machine(files);
  await pc.save((await pc.start()).store);
  pc.mark("Same");
  pc.mark("Edited");
  files["edited.md"] = { text: "# Edited\n\nVerdict: good, abc defghi\n", at: OLD };
  assert.equal(files["edited.md"].text.length, was);
  delete files["gone.md"];
  files["new.md"] = { text: "# New\n", at: OLD };
  const { store, docs } = await pc.start();
  assert.deepEqual(titles(docs), ["Edited", "New", "Same (saved)"]);
  assert.equal(docs.find((doc) => doc.title === "Edited").verdict.kind, "good");
  await pc.save(store);
  pc.mark("New");
  assert.deepEqual(titles((await pc.start()).docs), ["Edited", "New (saved)", "Same (saved)"]);
});

test("a text asked for before the listing doesn't count once its file was saved since", async () => {
  for (const [was, now] of [
    [OLD, OLD + 60_000],
    [Date.now(), null], // The same second and the same size, so only how lately it was saved can tell.
  ]) {
    const files = { "one.md": { text: "# One\n", at: was } },
      pc = machine(files);
    await pc.save((await pc.start()).store);
    const { exec } = host.state;
    host.state.exec = async (...args) => {
      for (let i = 0; i < 20; i++) await settle();
      files["one.md"] = { text: "# Two\n", at: now ?? was };
      return exec(...args);
    };
    assert.deepEqual(titles((await pc.start()).docs), ["Two"]);
  }
});

test("other code, a file cut short and one that's gone only mean the docs are read again", async () => {
  const files = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`d${i}.md`, { text: `# Doc ${i}\n\nWords.\n`, at: OLD }]),
    ),
    all = Object.values(files)
      .map(({ text }) => text.slice(2, text.indexOf("\n")))
      .sort(),
    pc = machine(files);
  await pc.save((await pc.start()).store);
  const parts = readdirSync(pc.saved).filter((name) => /^\d+\.txt$/.test(name)),
    text = readFileSync(join(pc.saved, parts[0]), "utf8");
  assert.ok(parts.length > 4);
  for (const share of [0.3, 0.6, 0.99]) {
    writeFileSync(join(pc.saved, parts[0]), text.slice(0, Math.floor(text.length * share)));
    assert.deepEqual(titles((await pc.start()).docs), all);
  }
  unlinkSync(join(pc.saved, parts[1]));
  assert.deepEqual(titles((await pc.start()).docs), all);
  for (let i = 0; i < 40; i++) pc.mark(`Doc ${i}`);
  writeFileSync(join(pc.code, "docs.js"), "// It reads a title another way now.\n");
  const { store, docs } = await pc.start();
  assert.deepEqual(titles(docs), all);
  // Closed with one part saved, so the rest are still the old code's.
  const madeBy = join(pc.saved, "made-by.txt"),
    was = readFileSync(madeBy, "utf8");
  store.saveRead(Date.now() + 10_000);
  for (const waits = patience(); readFileSync(madeBy, "utf8") === was && waits();) await settle();
  await settle();
  assert.deepEqual(titles((await pc.start()).docs), all);
});

test("a folder it may not read, which Herdr says at once and not as a promise, only means the docs are read again", async (t) => {
  const pc = machine({ "ask.md": { text: ASKS, at: OLD } });
  outside.is = true;
  t.after(() => (outside.is = false));
  assert.deepEqual(titles((await pc.start()).docs), ["Pick a font"]);
});

test("a doc that's saved again leaves the others in its file as the text they are", async (t) => {
  const files = Object.fromEntries(
      Array.from({ length: 40 }, (_, i) => [`n${i}.md`, { text: `# Doc ${i}\n\nWords “quoted” in ${i}.\n`, at: OLD }]),
    ),
    pc = machine(files);
  await pc.save((await pc.start()).store);
  // More docs than files, so one has two.
  const shared = readdirSync(pc.saved)
      .map((name) => [...readFileSync(join(pc.saved, name), "utf8").matchAll(/"path":"[^"]*\/(n\d+\.md)"/g)])
      .find((its) => its.length > 1),
    [changed, other] = shared.map(([, name]) => name);
  const { store } = await pc.start();
  Object.assign(files[changed], { text: "# Changed\n\nOther words.\n", at: OLD + 60 });
  await store.loadDocs(settle);
  const { parse } = JSON,
    apart = t.mock.method(JSON, "parse", (text, ...more) => parse(text, ...more));
  await pc.save(store);
  assert.deepEqual(
    apart.mock.calls.map(({ arguments: [text] }) => text).filter((text) => /^\{"blocks"/.test(text)),
    [],
  );
  const { docs } = await pc.start(),
    body = (name) => docs.find(({ path }) => path.endsWith(`/${name}`)).body;
  assert.match(body(changed), /Other words/);
  assert.match(body(other), new RegExp(`“quoted” in ${other.slice(1, -3)}\\.`));
});

test("a saved file that's damaged is left out, and written again", async () => {
  const files = { "asks.md": { text: ASKS, at: OLD } },
    pc = machine(files);
  await pc.save((await pc.start()).store);
  const [part] = readdirSync(pc.saved).filter((name) => /^\d+\.txt$/.test(name)),
    good = readFileSync(join(pc.saved, part), "utf8"),
    lost = (at) => good.slice(0, at) + good.slice(at + 1);
  for (const bad of [
    lost(good.indexOf('"title"')),
    lost(good.lastIndexOf('"blocks"') + 1),
    good.replace('"title"', "\0\0\0"),
    good + good.slice(-200),
  ]) {
    writeFileSync(join(pc.saved, part), bad);
    const { store, docs } = await pc.start();
    assert.deepEqual(titles(docs), ["Pick a font"]);
    await pc.save(store);
    assert.equal(readFileSync(join(pc.saved, part), "utf8"), good);
  }
});

test("old code that still runs as new code comes saves nothing under its name", async () => {
  const pc = machine({ "one.md": { text: "# One\n", at: OLD } }),
    { store } = await pc.start();
  store.saveRead(Date.now() + 1500); // Herdr has the new code running a second after it's there.
  await settle();
  assert.equal(existsSync(pc.saved), false);
});

test("a copy of the code whose files are newer by now saves nothing under their name", async () => {
  const pc = machine({ "one.md": { text: "# One\n", at: OLD } }),
    { store, docs } = await pc.start();
  store.holdDocs(performance.now() + 5000);
  writeFileSync(join(pc.code, "docs.js"), "// It reads a title another way now.\n");
  const { savedDocs, saveOne, forgetSaved } = await import(`./saved-docs.js?start=${starts}`);
  forgetSaved();
  assert.equal((await savedDocs()).size, 0);
  assert.equal(saveOne([{ doc: docs[0], text: "# One\n" }], Date.now() + 60_000), false);
});

test("with one of its files unread, nothing is saved, or a change in it would go unseen", async () => {
  const pc = machine({ "one.md": { text: "# One\n", at: OLD } });
  unlinkSync(join(pc.code, "docs.js"));
  const { store } = await pc.start();
  assert.equal(store.saveRead(Date.now() + 60_000), false);
});

test("what was saved last year is read again, since a title leaves out this year", async (t) => {
  const pc = machine({ "one.md": { text: "# One\n", at: OLD } });
  await pc.save((await pc.start()).store);
  pc.mark("One");
  const { getFullYear } = Date.prototype;
  t.after(() => (Date.prototype.getFullYear = getFullYear));
  Date.prototype.getFullYear = function () {
    return getFullYear.call(this) + 1;
  };
  assert.deepEqual(titles((await pc.start()).docs), ["One"]);
});

test("a second save in the same second, at the same size, is read however late the next look is", async (t) => {
  const { now } = Date,
    at = Math.floor(now() / 1000) * 1000,
    files = { "one.md": { text: "# Step 1\n", at } },
    { store, docs } = await machine(files).start();
  assert.deepEqual(titles(docs), ["Step 1"]);
  files["one.md"] = { text: "# Step 2\n", at };
  t.after(() => (Date.now = now));
  Date.now = () => now() + 60_000;
  assert.deepEqual(titles(await store.loadDocs(settle)), ["Step 2"]);
});

// A file these import and that isn't in READERS could change what's read of a doc, and the old reading would stay up.
test("all the code that reads a doc is known to the saved copy", () => {
  // What these say comes from Herdr's state and the clock, never from a doc's text alone.
  // And a change to the list itself changes what's read by it.
  // How the end of a line is drawn is never saved.
  const others = [...APART, "shared/pretty.js", "shared/carry-on.js", "own-code.js"];
  const at = (name) => join(here, name.startsWith("shared/") ? `../../${name}` : name);
  for (const name of READERS)
    for (const [, from] of readFileSync(at(name), "utf8").matchAll(/ from "\.\/([^"]+)";/g)) {
      const file = name.startsWith("shared/") ? `shared/${from}` : from;
      assert.ok(READERS.includes(file) || others.includes(file), `${name} reads by ${file}`);
    }
});

// A doc that's handed on keeps the name it had, and what you've read, what you answered and its tab go by that.
test("the code that names a doc is known to what's handed on", () => {
  const [, from] = / keyOf,[^;]* from "\.\/([^"]+)";/.exec(readFileSync(join(here, "store.js"), "utf8"));
  assert.ok(READERS.includes(from), `it's named by ${from}`);
});

test("what you've read isn't forgotten when the list of it can't be read once", async () => {
  const files = { "one.md": { text: "# One\n\nFirst.\n", at: OLD }, "two.md": { text: "# Two\n\nFirst.\n", at: OLD } },
    pc = machine(files),
    again = async () => {
      delete globalThis[Symbol.for("tc-docs.read-lines")];
      return pc.start();
    },
    reads = async ({ store, docs }, title) => {
      const doc = docs.find((one) => one.title === title);
      store.markOpened(doc);
      store.markRead(doc);
      // Until it's on the disk, which can take a while on a busy computer.
      for (const waits = patience(); !pc.wasRead(doc.key) && waits();) await new Promise((done) => setTimeout(done, 5));
    };
  await reads(await again(), "One");
  pc.failsOn = "docs-read.json";
  const started = await again();
  pc.failsOn = null;
  await reads(started, "Two");
  for (const name of ["one.md", "two.md"]) files[name] = { text: files[name].text + "\nSecond.\n", at: OLD + 60_000 };
  const { store, docs } = await again();
  for (const doc of docs) assert.equal(store.marks(doc).parts, 1, `${doc.title} is marked where it changed`);
});

test("what you've read isn't forgotten when Herdr ends while the list of it is written", async () => {
  const files = { "one.md": { text: "# One\n\nFirst.\n", at: OLD } },
    pc = machine(files),
    reads = async ({ store, docs: [doc] }) => {
      store.markOpened(doc);
      store.markRead(doc);
      for (const waits = patience(); !pc.wasRead(doc.key) && waits();) await settle();
    },
    again = () => {
      delete globalThis[Symbol.for("tc-docs.read-lines")];
      return pc.start();
    };
  await reads(await again());
  pc.stops = true;
  files["one.md"] = { text: "# One\n\nFirst.\n\nSecond.\n", at: OLD + 60_000 };
  const { store, docs } = await again();
  store.markOpened(docs[0]);
  for (let i = 0; i < 20; i++) await settle();
  pc.stops = false;
  const next = await again();
  assert.equal(next.store.marks(next.docs[0]).parts, 1);
});

test("what you read stays known when the part in the sidebar and a page are on two copies of the code", async () => {
  const files = { "one.md": { text: "# One\n\nFirst.\n", at: OLD }, "two.md": { text: "# Two\n\nFirst.\n", at: OLD } },
    pc = machine(files),
    [row, page] = [await pc.start(), await pc.start()],
    reads = ({ store, docs }, title) => {
      const doc = docs.find((one) => one.title === title);
      store.markOpened(doc);
      store.markRead(doc);
    };
  reads(row, "One");
  reads(page, "Two");
  await settle();
  // Herdr starts again, and both docs have changed.
  delete globalThis[Symbol.for("tc-docs.read-lines")];
  for (const name of ["one.md", "two.md"]) files[name] = { text: files[name].text + "\nSecond.\n", at: OLD + 60_000 };
  const { store, docs } = await pc.start();
  for (const doc of docs) assert.equal(store.marks(doc).parts, 1, `${doc.title} is marked where it changed`);
});
