// The copies of a doc's pictures that the page draws. Run: node --test herdr-app/mods/tc-docs/doc-pictures.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { host, loadMod } from "../../test/fake-host.mjs";
import { KEY, open, settle } from "../../test/doc-page.mjs";
import { slow } from "../../test/fake-modules/fs-at-once.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import { picture } from "../../stress.mjs";
import { imageSize } from "../../shared/markdown.js";
import { smallName } from "./picture-size.js";
import { patience } from "../../test/patience.mjs";

// Only now, since it takes a shared file, which fake-host.mjs finds for it.
const { ready, tidy } = await import("./doc-pictures.mjs");

const slash = (path) => path.replaceAll("\\", "/");
const folderOf = () => {
  const root = slash(tempFolder("doc-pictures-"));
  mkdirSync(`${root}/docs`);
  return { root, folder: `${root}/ready`, at: (name) => `${root}/docs/${name}` };
};
const lightOf = (width, height) => {
  const bytes = Buffer.from(picture(width, height, 2)),
    note = Buffer.from('herdr\0\0\0\0\0{"theme":"light"}'),
    long = Buffer.alloc(4);
  long.writeUInt32BE(note.length);
  return Buffer.concat([bytes.subarray(0, 33), long, Buffer.from("iTXt"), note, Buffer.alloc(4), bytes.subarray(33)]);
};
// Stands in for the system's own program, and says what it was asked.
const maker = (made = [], fails = () => false) => ({
  made,
  start: () => ({
    async make(job) {
      made.push(job);
      if (fails(job)) throw new Error("it can't read that one");
      for (const file of [job.to, job.small]) if (file) writeFileSync(file, "a copy");
    },
    end() {},
  }),
});
const run = async (ask, using = maker()) => {
  const answers = [];
  await ready(ask, async (answer) => void answers.push(structuredClone(answer)), using.start);
  return { answers, last: answers.at(-1), made: using.made };
};

test("every size is said before the first copy is made, and a picture that's hardly too wide is drawn as it is", async () => {
  const { folder, at } = folderOf();
  writeFileSync(at("big.png"), picture(3840, 2160, 1));
  writeFileSync(at("fits.png"), picture(1200, 700, 1));
  const { answers, last, made } = await run({
    folder,
    room: 1000,
    pictures: [at("big.png"), at("fits.png"), at("no.png")],
  });
  assert.deepEqual(
    answers[0].seen.map(({ size, gone }) => gone ?? size.width),
    [3840, 1200, true],
  );
  assert.equal(answers[0].seen[0].name, null);
  const [big, fits] = last.seen;
  assert.ok(existsSync(join(folder, big.name)) && existsSync(join(folder, big.small)));
  assert.deepEqual(readFileSync(join(folder, fits.name)), readFileSync(at("fits.png")));
  assert.deepEqual([last.left, last.over], [0, true]);
  const again = await run({ folder, room: 1000, pictures: [at("big.png"), at("fits.png")] });
  assert.equal(made.length, 2);
  assert.equal(again.made.length, 0, "what's there isn't made again");
  assert.equal(again.answers[0].seen[0].name, big.name);
});

test("a picture that's drawn again gets a copy of its own, and its light copy comes with it", async () => {
  const { folder, at } = folderOf();
  writeFileSync(at("page.png"), picture(3840, 2160, 1));
  writeFileSync(at("page-light.png"), lightOf(3840, 2160));
  const ask = { folder, room: 1000, pictures: [at("page.png")] },
    [first] = (await run(ask)).last.seen;
  assert.ok(first.light.name && first.light.name !== first.name);
  writeFileSync(at("page.png"), picture(3840, 2160, 3));
  utimesSync(at("page.png"), new Date(), new Date(Date.now() + 5000));
  const [next] = (await run(ask)).last.seen;
  assert.notEqual(next.name, first.name);
  assert.equal(next.light.name, first.light.name);
  writeFileSync(at("page-light.png"), lightOf(3840, 2400));
  assert.equal((await run(ask)).last.seen[0].light, undefined, "one of another size is of an older drawing");
});

test("one that can't be made smaller is drawn whole, and the rest still come", async () => {
  const { folder, at } = folderOf();
  for (const name of ["a.png", "b.png"]) writeFileSync(at(name), picture(3840, 2160, 1));
  const { last } = await run(
    { folder, room: 1000, pictures: [at("a.png"), at("b.png")] },
    maker([], ({ from }) => from.endsWith("a.png")),
  );
  const [a, b] = last.seen;
  assert.deepEqual(readFileSync(join(folder, a.name)), readFileSync(at("a.png")));
  assert.ok(b.small);
});

// An answer can go out at any moment, and the page gives up on a picture that failed and has no name in it. This was a few of 72 on a computer
// where nothing makes them smaller (2026-12-31).
test("no answer says a picture failed while its whole file is still on its way", async () => {
  const { folder, at } = folderOf(),
    pictures = Array.from({ length: 24 }, (_, i) => at(`p-${i}.png`));
  const bytes = picture(2560, 1440, 1);
  for (const path of pictures) writeFileSync(path, bytes);
  const { answers } = await run(
    { folder, room: 1000, pictures },
    maker([], () => true),
  );
  assert.equal(answers.flatMap(({ seen }) => seen).filter(({ name, failed }) => failed && !name).length, 0);
  assert.ok(answers.at(-1).seen.every(({ name, failed }) => name && failed));
});

test("what nobody opened for longest goes first when there's too much, and a picture that's gone takes its copy along", async () => {
  const { folder, at } = folderOf(),
    DAY = 86_400_000,
    now = Date.now();
  mkdirSync(folder);
  const one = (letter, daysAgo, isThere = true) => {
    const id = letter.repeat(16),
      path = at(`${letter}.png`);
    writeFileSync(join(folder, `${id}-1280.jpg`), Buffer.alloc(1000));
    if (isThere) writeFileSync(path, "a picture");
    return { id, path, used: now - daysAgo * DAY };
  };
  const known = [one("a", 0), one("b", 9), one("c", 5), one("d", 3, false), one("e", 0, false)];
  writeFileSync(join(folder, "known.json"), "{}");
  assert.deepEqual(await tidy(folder, known, 3000, now), ["d".repeat(16), "b".repeat(16)].sort().reverse());
  assert.deepEqual(
    readdirSync(folder).sort(),
    ["a", "c", "e"].map((letter) => `${letter.repeat(16)}-1280.jpg`).concat("known.json"),
  );
  for (const { path } of known.slice(0, 3)) assert.ok(existsSync(path), "the pictures themselves are never touched");
});

// The program as it's installed: the files beside it, and what it takes from herdr-app/shared in a folder of its own.
function installed() {
  const to = tempFolder("doc-pictures-installed-"),
    here = dirname(fileURLToPath(import.meta.url));
  mkdirSync(join(to, "shared"));
  for (const name of ["doc-pictures.mjs", "clip.mjs", "clip-size.js", "picture-size.js", "picture-id.mjs"])
    copyFileSync(join(here, name), join(to, name));
  copyFileSync(join(here, "../../shared/markdown.js"), join(to, "shared/markdown.js"));
  return join(to, "doc-pictures.mjs");
}
// The page's own files and programs are real from here on, on a screen with `fine` pixels for each of Herdr's: 1 on most, 2 on a Mac, whatever
// this runs on. Comes back with the pictures each run of the helper is asked for.
function realProgram(fine) {
  const list = host.state.exec,
    helper = installed(),
    asked = [];
  // Herdr writes one only over what it's said to hold, and with null only where there is none.
  host.state.writeTextFile = async (path, words, expected) => {
    if ((existsSync(path) ? readFileSync(path, "utf8") : null) !== expected) throw new Error("The file changed");
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, words);
  };
  host.state.exec = async (program, args, ...more) => {
    if (!`${args?.[0]}`.endsWith("doc-pictures.mjs")) return list(program, args, ...more);
    const ask = args[1].endsWith(".json") && JSON.parse(readFileSync(args[1], "utf8"));
    asked.push(ask ? ask.pictures : []);
    if (ask && fine) writeFileSync(args[1], JSON.stringify({ ...ask, fine }));
    return new Promise((done) =>
      execFile(process.execPath, [helper, ...args.slice(1)], (error, stdout, stderr) =>
        done({ code: error ? 1 : 0, stdout, stderr }),
      ),
    );
  };
  return asked;
}
// Tommy's doc of 72 pictures, most of them 4K and twelve over the 8 MB Herdr writes (2026-12-30), and the page with the real program.
test("a doc of 72 pictures shows every one, reads none of them itself, and has them all at its next first draw", async () => {
  const { at } = folderOf(),
    lines = ["# Many pictures", "", "Verdict: good, nothing for you", ""],
    big = picture(2560, 1440, 1),
    over = Buffer.concat([big, Buffer.alloc((8 << 20) + 1)]); // What follows the end of a PNG isn't read.
  for (let i = 0; i < 72; i++) {
    writeFileSync(at(`p-${i}.png`), i % 9 ? big : over);
    lines.push(`Words ${i}.`, "", `![Picture ${i}](${at(`p-${i}.png`)})`, "");
  }
  const page = await open({ body: lines.join("\n") }),
    { docs, cx } = page,
    asked = realProgram(1); // On a Mac's own screen these would be drawn whole.
  cx.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  docs.images.clear();
  docs.pictureJobs.clear();
  docs.render(cx);
  const doc = docs.doc(),
    all = () => doc.blocks.filter(({ kind }) => kind === "image").map(({ src }) => docs.images.get(`${KEY}|${src}`));
  for (const waits = patience(); !all().every((one) => one?.path) && waits();) await settle(5);
  const home = host.state.appHome,
    shown = all();
  assert.equal(shown.filter((one) => one?.path && existsSync(`${home}/${one.path}`)).length, 72);
  assert.ok(shown.every(({ size }) => size.width === 2560));
  assert.equal(existsSync(`${home}/docs-images`), false, "none went through the panel");
  // One run does them all, or on a slow computer, where it stops after 15 seconds, the next does only what's left.
  assert.equal(asked[0].length, 72);
  for (const [i, { length }] of asked.entries())
    assert.ok(
      !i || length < asked[i - 1].length,
      `run ${i + 1} asked again for what was done: ${asked.map((a) => a.length)}`,
    );
  if (process.platform !== "linux")
    for (const { path } of shown) {
      const { width } = imageSize(readFileSync(`${home}/${path}`));
      assert.ok(width < 2560 && existsSync(`${home}/${smallName(path)}`), `${path} is ${width} wide`);
    }
  // Another start: what was kept is all there is.
  const kept = `${home}/docs-ready/known.json`;
  for (const waits = patience(); !existsSync(kept) && waits();) await settle(5);
  const was = globalThis.tcDocPictures;
  globalThis.tcDocPictures = undefined;
  try {
    const { recallPictures, readyPicture } = await loadMod("tc-docs/doc-pictures.js");
    await recallPictures(cx);
    const next = doc.blocks.filter(({ kind }) => kind === "image").map(({ src }) => readyPicture(src));
    assert.deepEqual(
      next.map(({ path, size }) => [path, size]),
      shown.map(({ path, size }) => [path, size]),
    );
  } finally {
    globalThis.tcDocPictures = was;
  }
});

test("choosing a tab photo doesn't open the page", async () => {
  const { photoOf } = await loadMod("tc-docs/doc-photo.js");
  const page = {
    path: "/fake/docs/page.md",
    pictureSources: ["one.png", "two.jpg"],
    get blocks() {
      return assert.fail("looking for a tab photo opened a closed page");
    },
  };
  assert.equal(
    photoOf(page, () => null),
    null,
  );
});

test("how large each picture is stays known for a doc nobody opened, with no copy made and no second look", async () => {
  const { at } = folderOf(),
    sizes = [
      [1600, 900],
      [900, 1600],
    ];
  sizes.forEach(([width, height], i) => writeFileSync(at(`p-${i}.png`), picture(width, height, i)));
  await open({});
  const asked = realProgram(),
    was = globalThis.tcDocPictures,
    rest = (ms = 1) => new Promise((done) => setTimeout(done, ms)),
    docs = [
      {
        key: "a",
        path: at("a.md"),
        pictureSources: [0, 1, 2].map((i) => `p-${i}.png`),
        get blocks() {
          return assert.fail("learning picture sizes opened a closed page");
        },
      },
    ];
  globalThis.tcDocPictures = undefined;
  try {
    const { learnSizes, recallPictures } = await loadMod("tc-docs/doc-pictures.js");
    await recallPictures({});
    await learnSizes(docs, rest);
    await learnSizes(docs, rest);
    assert.equal(asked.length, 1, "one that isn't there is asked for once too");
    assert.deepEqual(
      readdirSync(`${host.state.appHome}/docs-ready`).filter((name) => /\.(?:png|jpg)$/.test(name)),
      [],
    );
    globalThis.tcDocPictures = undefined;
    const next = await loadMod("tc-docs/doc-pictures.js");
    await next.recallPictures({});
    assert.deepEqual(
      [0, 1, 2].map((i) => next.readyPicture(at(`p-${i}.png`))),
      [...sizes.map(([width, height]) => ({ size: { width, height }, loading: true, slow: false })), null],
    );
  } finally {
    globalThis.tcDocPictures = was;
  }
});

test("an enlarged picture is the whole file, and nothing changes which copy a mark made before it says it's on", async (t) => {
  const { at } = folderOf();
  writeFileSync(at("page.png"), picture(2560, 1440, 1));
  const page = await open({ body: `# Plan\n\nVerdict: good, nothing for you.\n\n![The page](${at("page.png")})\n` }),
    { docs, cx, type } = page,
    doc = docs.doc(),
    index = doc.blocks.findIndex(({ kind }) => kind === "image"),
    id = `${KEY}|${doc.blocks[index].src}`,
    size = { width: 2560, height: 1440 },
    shown = { path: "docs-ready/a-1280.jpg", size };
  docs.images.set(id, { hash: doc.hash, ...shown });
  // Its first copy fails, as while the file is being saved.
  const whole = readFileSync(at("page.png")),
    clock = Date.now;
  rmSync(at("page.png"));
  docs.openImage({ ...shown, alt: "The page" }, null, { doc, blocks: doc.blocks, index });
  docs.readImage(docs.zoomed, cx);
  for (const by = clock() + 20_000; !docs.wholes.get(shown.path)?.again && clock() < by;) await settle();
  assert.ok(docs.wholes.get(shown.path).again, "it failed");
  writeFileSync(at("page.png"), whole);
  Date.now = () => clock() + 5000;
  t.after(() => (Date.now = clock));
  docs.readImage(docs.zoomed, cx);
  assert.equal(docs.zoomed.dark, shown.path, "the page's copy is up at once");
  docs.zoomed.wear({ background: "#100f0f", foreground: "#e6e4d9" });
  docs.comments.pin(doc, index, docs.seenOn(docs.zoomed, { doc, index }, { x: 5, y: 5 }));
  type("Here");
  const said = () => JSON.stringify([docs.comments.box, host.state.shared["tc.docs.comments"]]),
    was = said();
  assert.equal(docs.comments.box.on.spot.file, "a-1280.jpg");
  for (const waits = patience(); !docs.wholes.get(shown.path)?.path && waits();) await settle();
  docs.readImage(docs.zoomed, cx);
  const { dark, under } = docs.zoomed;
  assert.deepEqual(readFileSync(`${host.state.appHome}/${dark}`), readFileSync(at("page.png")));
  assert.equal(under.path, shown.path);
  docs.zoomed.wear({ background: "#100f0f", foreground: "#e6e4d9" });
  assert.equal(said(), was);
  assert.equal(docs.seenOn(docs.zoomed, { doc, index }, { x: 5, y: 5 }).file, dark.split("/").at(-1));
});

test("a page whose reading of what was kept is cut off goes on without it, and the next one reads it again", async () => {
  await open({});
  const was = globalThis.tcDocPictures,
    cx = { timer: { after: (_ms, fn) => setImmediate(fn) } };
  globalThis.tcDocPictures = undefined;
  try {
    const { recallPictures, readyPicture } = await loadMod("tc-docs/doc-pictures.js");
    slow.read = () => new Promise(() => {});
    await recallPictures(cx);
    assert.equal(readyPicture("C:/a.png"), null);
    const size = { width: 9, height: 9 };
    slow.read = async () =>
      JSON.stringify({ room: 1, pictures: [["C:/a.png", { id: "a", size, name: null, used: 1 }]] });
    await recallPictures({ timer: { after() {} } });
    assert.deepEqual(readyPicture("C:/a.png").size, size);
  } finally {
    slow.read = null;
    globalThis.tcDocPictures = was;
  }
});

test("a picture of which only a part is shown gets a copy with enough of that part", async () => {
  const { folder, at } = folderOf();
  writeFileSync(at("sheet.png"), picture(3840, 2160, 1));
  const nameWith = async (scale, fine) => {
    const ask = { folder, room: 960, pictures: [at("sheet.png")], scales: { [at("sheet.png")]: scale }, fine };
    return (await run(ask)).last.seen[0].name;
  };
  assert.match(await nameWith(0.75, 1), /-2880\./);
  assert.match(await nameWith(0.35, 2), /-2880\./);
  assert.match(await nameWith(0.75, 2), /^[0-9a-f]{16}\.png$/, "a finer screen needs all of it");
});

test("a link that was just made isn't tidied away, however old its picture is", async () => {
  const { folder, at } = folderOf(),
    old = new Date(Date.now() - 5 * 86_400_000);
  writeFileSync(at("a.svg"), "<svg/>");
  utimesSync(at("a.svg"), old, old);
  const { last } = await run({ folder, room: 1000, pictures: [at("a.svg")] });
  assert.deepEqual(await tidy(folder, []), []);
  assert.ok(existsSync(join(folder, last.seen[0].name)));
});

test("a pane that gets wider has its doc's pictures made again, as Today does for a part of one, and what was there stays up", async () => {
  const { at } = folderOf();
  writeFileSync(at("page.png"), picture(3840, 2160, 1));
  const page = await open({ body: `# Plan\n\nVerdict: good, nothing for you.\n\n![The page](${at("page.png")})\n` }),
    { docs, cx } = page,
    helper = realProgram(),
    doc = docs.doc(),
    block = doc.blocks.find(({ kind }) => kind === "image"),
    id = `${KEY}|${block.src}`,
    comes = async (is) => {
      for (const waits = patience(); !is(docs.images.get(id)) && waits();) await settle(5);
      return docs.images.get(id);
    },
    ends = async () => {
      for (const waits = patience(); !docs.pictureJobs.get(KEY)?.over && waits();) await settle(5);
    };
  cx.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  let room = 600;
  docs.pictureRoom = () => room;
  docs.images.clear();
  docs.pictureJobs.clear();
  docs.imageOf(block, doc, cx);
  const first = await comes((one) => one?.path);
  await ends();
  docs.picturesLate(cx);
  assert.equal(docs.imageOf(block, doc, cx).reading, undefined, "nothing is asked for again as long as it's as wide");
  room = 1200;
  docs.picturesLate(cx);
  docs.picturesLate(cx); // Once it has stayed so for a look.
  assert.equal(docs.imageOf(block, doc, cx).path, first.path);
  if (process.platform === "linux") return; // Nothing makes smaller ones there.
  const wider = await comes((one) => one?.path !== first.path);
  await ends();
  docs.imageOf({ src: block.src, scale: 0.6 }, doc, cx);
  const part = await comes((one) => one?.path !== wider.path),
    widths = [first, wider, part].map(({ path }) => imageSize(readFileSync(`${host.state.appHome}/${path}`)).width);
  assert.ok(widths[0] < widths[1] && widths[1] < widths[2], widths.join());
  await ends();
  for (const scale of [0.6, 0.5, 0.1]) docs.imageOf({ src: block.src, scale }, doc, cx);
  assert.equal(docs.pictureJobs.get(KEY).over, true, "and not again for less");
  assert.equal(helper.length, 3);
  // In the middle of a save there's no file, and what's up is no worse than it was.
  rmSync(at("page.png"));
  room = 2600;
  docs.picturesLate(cx);
  docs.picturesLate(cx);
  docs.imageOf(block, doc, cx);
  await ends();
  assert.equal(docs.images.get(id).path, part.path);
});

test("a picture saved again at another size isn't put over the page's copy, which is made again first", async () => {
  const { at } = folderOf();
  writeFileSync(at("page.png"), picture(1000, 1500, 1));
  const { docs, cx } = await open({
      body: `# Plan\n\nVerdict: good, nothing for you.\n\n![The page](${at("page.png")})\n`,
    }),
    doc = docs.doc(),
    index = doc.blocks.findIndex(({ kind }) => kind === "image"),
    id = `${KEY}|${doc.blocks[index].src}`,
    shown = { path: "docs-ready/b-960.png", size: { width: 3840, height: 2160 } };
  docs.images.set(id, { hash: doc.hash, ...shown });
  docs.openImage({ ...shown, alt: "The page" }, null, { doc, blocks: doc.blocks, index });
  docs.readImage(docs.zoomed, cx);
  for (const waits = patience(); !docs.wholes.get(shown.path)?.again && waits();) await settle();
  assert.equal(docs.wholes.get(shown.path).path, undefined);
  assert.notEqual(docs.images.get(id).hash, doc.hash, "the page's copy is asked for again");
});

test("copies aren't tidied before what was kept is read, since each would look like one nothing needs", async () => {
  await open({});
  const was = globalThis.tcDocPictures,
    asked = realProgram();
  globalThis.tcDocPictures = undefined;
  try {
    const { recallPictures, tidyPictures } = await loadMod("tc-docs/doc-pictures.js");
    const one = { id: "a".repeat(16), size: { width: 9, height: 9 }, name: "a.png", used: Date.now() };
    globalThis.tcDocPictures.known.set("C:/a.png", one);
    await tidyPictures(async () => {});
    assert.equal(asked.length, 0);
    await recallPictures({});
    await tidyPictures(async () => {});
    assert.equal(asked.length, 1);
    globalThis.tcDocPictures.tidied = false; // The next start, with the list of the last one still there.
    await tidyPictures(async () => {});
    assert.equal(asked.length, 2);
  } finally {
    globalThis.tcDocPictures = was;
  }
});

test("the Docs part in the sidebar has pictures made ahead too, so a doc saved while no Docs page is up opens with them", async (t) => {
  // As wide as that screen can show it.
  for (const [fine, wide] of [
    [1, 960],
    [2, 1920],
  ])
    await t.test(`with ${fine} pixel${fine > 1 ? "s" : ""} for each of Herdr's`, () => madeAhead(fine, wide));
});
async function madeAhead(fine, wide) {
  const { at } = folderOf();
  writeFileSync(at("page.png"), picture(3840, 2160, 1));
  const { row, cx } = await open({
      body: `# Plan\n\nVerdict: good, nothing for you.\n\n![The page](${at("page.png")})\n`,
    }),
    asked = realProgram(fine),
    { known, room } = globalThis.tcDocPictures;
  Object.assign(globalThis.tcDocPictures, { known: new Map(), sized: new Set(), read: true, tidied: true, room: 900 });
  Object.assign(globalThis.tcDocPicturesAhead, { did: new Map(), at: 0 });
  cx.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  try {
    await row.load(cx);
    row.docs = null; // As when the list is dropped while this waits.
    const one = () => globalThis.tcDocPictures.known.get(at("page.png"));
    for (const waits = patience(); !one()?.name && waits();) await settle(5);
    assert.ok(one()?.name, `${asked.length} programs`);
    if (process.platform !== "linux") assert.ok(one().name.includes(`-${wide}.`), one().name);
  } finally {
    Object.assign(globalThis.tcDocPictures, { known, room });
  }
}

test("what was made after the first save is kept too, or every copy would be made again at the next start", async () => {
  const { at } = folderOf(),
    paths = ["one.png", "two.png"].map(at);
  paths.forEach((path, i) => writeFileSync(path, picture(1600, 900, i)));
  await open({});
  realProgram();
  const was = globalThis.tcDocPictures,
    rest = (ms = 1) => new Promise((done) => setTimeout(done, ms));
  globalThis.tcDocPictures = undefined;
  try {
    const { readyPictures, recallPictures } = await loadMod("tc-docs/doc-pictures.js");
    await recallPictures({});
    for (const path of paths) await readyPictures([path], 900, rest, () => {});
    const { pictures } = JSON.parse(readFileSync(`${host.state.appHome}/docs-ready/known.json`, "utf8"));
    assert.deepEqual(
      paths.map((path) => [path, Boolean(new Map(pictures).get(path)?.name)]),
      paths.map((path) => [path, true]),
    );
  } finally {
    globalThis.tcDocPictures = was;
  }
});

test("two docs whose pictures are ready at about the same time are both in the list, though the first save is slow", async () => {
  const { at } = folderOf(),
    paths = ["one.png", "two.png"].map(at);
  paths.forEach((path, i) => writeFileSync(path, picture(1600, 900, i)));
  await open({});
  realProgram();
  const was = globalThis.tcDocPictures,
    rest = (ms = 1) => new Promise((done) => setTimeout(done, ms));
  globalThis.tcDocPictures = undefined;
  try {
    const { readyPictures, recallPictures } = await loadMod("tc-docs/doc-pictures.js");
    await recallPictures({});
    let go = null,
      saves = 0;
    slow.write = () => (saves++ ? null : new Promise((done) => (go = done)));
    const first = readyPictures([paths[0]], 900, rest, () => {});
    for (const waits = patience(); !go && waits();) await rest(5);
    await readyPictures([paths[1]], 900, rest, () => {});
    go();
    await first;
    const { pictures } = JSON.parse(readFileSync(`${host.state.appHome}/docs-ready/known.json`, "utf8"));
    assert.deepEqual(
      paths.filter((path) => new Map(pictures).get(path)?.name),
      paths,
    );
  } finally {
    slow.write = null;
    globalThis.tcDocPictures = was;
  }
});

test("a rest on a doc nobody opened here has its first picture made for its card, and a pointer passing by doesn't", async () => {
  const { at } = folderOf();
  for (const name of ["first.png", "second.png"]) writeFileSync(at(name), picture(3840, 2160, 1));
  const { docs, cx } = await open({ body: `# Nav\n\n![One](${at("first.png")})\n\n![Two](${at("second.png")})\n` });
  realProgram();
  const { known, room } = globalThis.tcDocPictures;
  Object.assign(globalThis.tcDocPictures, { known: new Map(), sized: new Set(), read: true, tidied: true, room: 900 });
  cx.sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  try {
    const [doc] = docs.docs,
      over = docs.hoveringDoc("doc-nav", doc),
      made = (name) => globalThis.tcDocPictures.known.get(at(name))?.name;
    over(true, cx);
    over(false, cx);
    await cx.sleep(300);
    assert.equal(made("first.png"), undefined);
    over(true, cx);
    for (const waits = patience(); !made("first.png") && waits();) await settle(5);
    assert.ok(made("first.png"));
    assert.equal(made("second.png"), undefined);
    assert.equal(docs.smallPicture(cx.theme(), "doc-nav", doc, 300)?.shows, 150);
  } finally {
    Object.assign(globalThis.tcDocPictures, { known, room });
  }
});
