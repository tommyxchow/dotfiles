import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { noteIn } from "../tc-docs/close-up.mjs";
import { openPng } from "../tc-docs/png.mjs";
import { pngOf } from "../../test/png-of.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { MOST, UNSAID_MS, drop, errorsIn, freeOf, nameAt, sectionOf, stillsIn, take, takenAt } from "./still.mjs";

const NOW = new Date(2026, 11, 31, 14, 41, 5).getTime();
function place() {
  const home = tempFolder("still-");
  const folder = join(home, "stills"),
    ask = {
      app: join(home, "app"),
      home,
      folder,
      view: { width: 20, height: 10 },
      parts: [{ cap: "the sidebar (herdr-app/mods/tc-side)", box: [0, 0, 5, 10] }],
      title: "the doc",
      facts: ["window 20 × 10", "OLED, dark"],
      said: [],
    };
  mkdirSync(ask.app);
  const shoot = async (file) => writeFileSync(file, pngOf(40, 20));
  return {
    ask,
    folder,
    doc: () => readFileSync(join(folder, "stills.md"), "utf8"),
    take: (more = {}, now = NOW, by = shoot) => take({ ...ask, ...more }, { now, shoot: by }),
  };
}

test("a still goes on top of the doc, with its facts and which part of the window is where", async () => {
  const at = place();
  const first = await at.take();
  const { src } = await at.take({ title: "a [link](x) | <b>" }, NOW + 60_000);
  const both = stillsIn(at.doc());
  assert.deepEqual(
    both.map((one) => one.src),
    [src, first.src],
  );
  assert.match(
    at.doc(),
    /## Dec 31 at 2:42pm, a link x b\n\n!\[Taken Dec 31 at 2:42:05pm\. Window 20 × 10\. OLED, dark\]\(still-20261231-144205\.png\)/,
  );
  const bytes = readFileSync(join(at.folder, src));
  // At two pixels for each of the window's.
  assert.deepEqual(noteIn(bytes).panels, [{ cap: "the sidebar (herdr-app/mods/tc-side)", box: [0, 0, 10, 20] }]);
  assert.ok(openPng(bytes), "it's still a picture");
});

const went = (name, { isNeeded = false, isRecent = false } = {}) => [name, isNeeded, isRecent];

test("each still goes by what was said of it, and by its age only when nothing was", () => {
  const src = nameAt(NOW),
    title = "Dec 31 at 2:41pm, Home",
    stays = (said, later = 0) => !freeOf([{ src, title }], said, NOW + later).length,
    year = 365 * 86_400_000;
  assert.deepEqual(
    [UNSAID_MS - 1, UNSAID_MS].map((ms) => stays([], ms)),
    [true, false],
  );
  for (const name of [src, title]) {
    assert.ok(stays([went(name, { isRecent: true })], year), name);
    assert.ok(!stays([went(name)]), name);
  }
  for (const name of [src, title, "a heading it had before", null])
    assert.ok(stays([went(name, { isNeeded: true })], year), `${name}`);
  assert.ok(!stays([went("a heading it had before", { isRecent: true })], UNSAID_MS));
  assert.ok(!stays([went(nameAt(1), { isNeeded: true })], UNSAID_MS), "one whose file has gone holds no other");
});

test("past the most there are the oldest go, and never one that's needed", () => {
  const stills = Array.from({ length: 3 * MOST }, (_, i) => ({ src: nameAt(NOW - i * 1000), title: `${i}` })),
    said = (needs) => stills.map(({ src }, i) => went(src, { isRecent: true, isNeeded: needs(i) }));
  assert.deepEqual(
    freeOf(
      stills,
      said(() => false),
      NOW,
    ),
    stills.slice(MOST),
  );
  // Half of them needed takes no room from the rest.
  assert.deepEqual(
    freeOf(
      stills,
      said((i) => i % 2 === 0),
      NOW,
    ),
    stills.filter((_, i) => i % 2).slice(MOST),
  );
});

test("only what was free at both looks goes, with its file", async () => {
  const at = place(),
    long = NOW - 30 * 86_400_000,
    taken = [];
  for (const i of [0, 1, 2, 3]) taken.push((await at.take({}, long + i * 60_000)).src);
  const [old, waits, since, loose] = taken,
    files = () => readdirSync(at.folder).filter((name) => name !== "stills.md");
  writeFileSync(join(at.folder, "mine.png"), "");
  // One its doc no longer has, as where another program held its file.
  const parts = stillsIn(at.doc()).filter((one) => one.src !== loose);
  writeFileSync(join(at.folder, "stills.md"), parts.map(({ part }) => part).join("\n"));
  const said = [went(waits, { isNeeded: true }), went(old), went(nameAt(1))],
    { src, free, gone } = await at.take({ said });
  assert.deepEqual(free.sort(), [old, since, loose].sort());
  assert.deepEqual(gone, [nameAt(1)], "a comment that's over and whose file isn't there");
  assert.deepEqual(files().sort(), ["mine.png", src, ...taken].sort(), "taking one deletes none");
  const go = (now) => drop({ folder: at.folder, free, said: now }, { now: NOW });
  assert.deepEqual(await go([...said, went(null, { isNeeded: true })]), { gone: [] });
  assert.equal(files().length, 6);
  const { title } = stillsIn(at.doc()).find((one) => one.src === since);
  assert.deepEqual(
    await go([...said, went(title, { isNeeded: true })]),
    { gone: [] },
    "a heading can be another's too",
  );
  assert.ok((await go([...said, went(since, { isNeeded: true })])).gone.includes(old));
  assert.deepEqual(files().sort(), ["mine.png", src, waits, since].sort());
  assert.deepEqual(
    stillsIn(at.doc()).map((one) => one.src),
    [src, since, waits],
  );
});

test("after an hour hand-written notes stay but extra generated facts can go", async () => {
  const at = place(),
    facts = ["window details ".repeat(35)],
    a = await at.take(),
    b = await at.take({ facts }, NOW + 1000),
    c = await at.take({ facts }, NOW + 2000),
    now = NOW + UNSAID_MS + 3000;
  const add = (text) => writeFileSync(join(at.folder, "stills.md"), text);
  add(`${at.doc()}\nA note before the next press.\n`);
  const { free } = await at.take({}, now, async (file) => {
    writeFileSync(file, pngOf(40, 20));
    add(at.doc().replace(`](${b.src})`, `](${b.src})\n\nAnother note during capture.`));
  });
  add(at.doc().replace(`](${a.src})`, `](${a.src})\n\nAnd while cleanup waits.`));
  await drop({ folder: at.folder, free, said: [] }, { now });
  assert.match(at.doc(), /A note before the next press/);
  assert.match(at.doc(), /Another note during capture/);
  assert.match(at.doc(), /And while cleanup waits/);
  assert.deepEqual(
    [a, b, c].map(({ src }) => existsSync(join(at.folder, src))),
    [true, true, false],
  );
});

test("a picture added by hand is never treated as an empty capture", async () => {
  const at = place(),
    now = NOW + UNSAID_MS;
  await at.take();
  const src = "still-reference.png";
  writeFileSync(join(at.folder, src), "mine");
  writeFileSync(join(at.folder, "stills.md"), `${at.doc()}\n## Reference\n\n![Mine](${src})\n`);
  const { free } = await at.take({}, now);
  assert.ok(!free.includes(src));
  await drop({ folder: at.folder, free, said: [] }, { now });
  assert.ok(at.doc().includes(src));
  assert.equal(readFileSync(join(at.folder, src), "utf8"), "mine");
});

test("words added inside a picture caption survive the hour", async () => {
  const at = place(),
    { src } = await at.take(),
    now = NOW + UNSAID_MS;
  writeFileSync(join(at.folder, "stills.md"), at.doc().replace(`](${src})`, `, check this label](${src})`));
  const { free } = await at.take({}, now);
  await drop({ folder: at.folder, free, said: [] }, { now });
  assert.match(at.doc(), /check this label/);
  assert.ok(existsSync(join(at.folder, src)));
});

test("with no picture from Herdr nothing changes", async () => {
  const at = place();
  await at.take();
  const before = at.doc();
  await assert.rejects(
    at.take({}, NOW + 365 * 86_400_000, async () => {
      throw new Error("no window");
    }),
    /no window/,
  );
  assert.equal(at.doc(), before);
  assert.equal(readdirSync(at.folder).length, 2);
  assert.ok(!existsSync(join(at.folder, "stills.md.new")));
});

test("the file's name is in what a comment keeps of its picture, however much there is to say", () => {
  const src = nameAt(NOW),
    text = sectionOf({ src, at: NOW, title: "x".repeat(300), facts: ["y".repeat(200), "z".repeat(900)] }),
    picture = text.split("\n").find((line) => line.startsWith("!["));
  assert.ok(picture.slice(0, 400).includes(`](${src})`));
  assert.equal(text.split("Z").length, 2);
  assert.ok(text.includes(`Z${"z".repeat(899)}`), "and the rest is under it");
});

test("what a still says of itself stands there once: in its caption, and only what has no room there under it", () => {
  const facts = Array.from({ length: 6 }, (_, i) => `fact ${i} ${"x".repeat(70)}`),
    text = sectionOf({ src: nameAt(NOW), at: NOW, title: "Home", facts }),
    [, , picture, , under] = text.split("\n");
  for (const fact of facts) assert.equal(text.toLowerCase().split(fact).length, 2, fact);
  assert.match(picture, /fact 2 x+\]/i, "never cut inside one");
  assert.match(under, /^Fact 3/);
  assert.equal(sectionOf({ src: nameAt(NOW), at: NOW, title: "Home", facts: facts.slice(0, 2) }).split("\n").length, 4);
});

test("only errors of the last minute are told, the newest first", () => {
  const line = (ago, panel) =>
    JSON.stringify({ last: new Date(NOW - ago).toISOString(), panel, says: "it broke", trace: [] });
  assert.deepEqual(errorsIn([line(70_000, "old"), line(30_000, "a"), line(5000, "b"), "{cut"].join("\n"), NOW), [
    "b: it broke",
    "a: it broke",
  ]);
});
