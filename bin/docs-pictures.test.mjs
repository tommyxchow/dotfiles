// Tests for docs-pictures, each on a throwaway docs folder. Run: node --test bin/docs-pictures.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { noteIn } from "../herdr-app/mods/tc-docs/close-up.mjs";
import { pixelsOf } from "../herdr-app/mods/tc-docs/png.mjs";
import { tempFolder } from "../herdr-app/test/temp-folder.mjs";
import { withNote } from "../plugins/tc/skills/uat/picture.mjs";
import { chunk, clear, photo, shades } from "./docs-pictures.fixture.mjs";
import { blobId, namer, notPacked, packJob, packPng, shrinkPictures } from "./docs-pictures.mjs";

test("a packed picture has every pixel it had, and what was written in it", async () => {
  const note = { panels: [{ cap: "After", box: [0, 0, 9, 9] }], marks: [] };
  for (const bytes of [photo(300, 200, shades), photo(300, 200, clear), photo(301, 90, shades, { color: 2 })]) {
    const marked = withNote(bytes, note),
      packed = await packPng(marked);
    assert.ok(packed.length < marked.length / 2, `${packed.length} of ${marked.length}`);
    assert.deepEqual(pixelsOf(packed), pixelsOf(marked));
    assert.deepEqual(noteIn(packed), note);
  }
});

test("a picture that moves, one it can't read and one that's packed already are left alone", async () => {
  const good = photo(300, 200, shades);
  assert.equal(await packPng(photo(300, 200, shades, { extra: [chunk("acTL", Buffer.alloc(8))] })), null);
  assert.equal(await packPng(good.subarray(0, 5000)), null);
  assert.equal(await packPng(Buffer.concat([good, Buffer.from("more")])), null);
  assert.equal(await packPng(Buffer.from("not a picture")), null);
  assert.equal(await packPng(await packPng(good)), null);
});

const HOUR = 3600_000;
function folder(t) {
  const dir = tempFolder("docs-pictures-"),
    docs = path.join(dir, "docs"),
    state = path.join(dir, "state");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }));
  const at = (file) => path.join(docs, file);
  return {
    at,
    state,
    put(file, bytes, age = HOUR) {
      fs.mkdirSync(path.dirname(at(file)), { recursive: true });
      fs.writeFileSync(at(file), bytes);
      const then = new Date(Date.now() - age);
      fs.utimesSync(at(file), then, then);
    },
    shrink: (options) => shrinkPictures({ docs, state, ...options }),
  };
}

test("pictures in the docs shrink under the name and time they had, and one just saved waits", async (t) => {
  const f = folder(t),
    bytes = photo(300, 200, shades);
  f.put("nav/a.png", bytes);
  f.put("nav/new.png", bytes, 0);
  f.put("nav/plan.md", "![a](a.png)");
  f.put("nav/node_modules/b.png", bytes);
  const { mtimeMs } = fs.statSync(f.at("nav/a.png"));
  const { count, saved } = await f.shrink();
  const now = fs.readFileSync(f.at("nav/a.png"));
  assert.equal(count, 1);
  assert.equal(saved, bytes.length - now.length);
  assert.deepEqual(pixelsOf(now), pixelsOf(bytes));
  assert.ok(Math.abs(fs.statSync(f.at("nav/a.png")).mtimeMs - mtimeMs) < 5);
  for (const file of ["nav/new.png", "nav/node_modules/b.png"]) assert.deepEqual(fs.readFileSync(f.at(file)), bytes);
  assert.equal((await f.shrink()).looked, 0, "one it has seen isn't opened again");
  // Under a name it knows, another picture.
  f.put("nav/a.png", photo(200, 300, shades), HOUR / 2);
  assert.equal((await f.shrink()).count, 1);
});

test("one that's saved again while it's being packed keeps what was saved", async (t) => {
  const f = folder(t),
    newer = photo(100, 300, shades);
  f.put("nav/a.png", photo(300, 200, shades));
  await f.shrink({ before: () => f.put("nav/a.png", newer, 0) });
  assert.deepEqual(fs.readFileSync(f.at("nav/a.png")), newer);
  assert.deepEqual(fs.readdirSync(f.at("nav")), ["a.png"]);
});

test("it writes down which picture each one was, before the picture changes", async (t) => {
  const f = folder(t),
    bytes = photo(300, 200, shades);
  f.put("nav/a.png", bytes);
  const was = () => JSON.parse(fs.readFileSync(path.join(f.state, "was.json"), "utf8"));
  await f.shrink({ before: () => assert.equal(Object.values(was())[0][0], blobId(bytes)) });
  assert.deepEqual(was(), { [blobId(fs.readFileSync(f.at("nav/a.png")))]: [blobId(bytes)] });
});

test("what a Mac adds to a screenshot goes, and one with something it doesn't know is left alone", async () => {
  const packed = await packPng(
    photo(300, 200, shades, { extra: [chunk("iDOT", Buffer.alloc(28)), chunk("abCd", Buffer.alloc(3))] }),
  );
  assert.equal(packed.includes("iDOT"), false);
  assert.ok(packed.includes("abCd"));
  assert.equal(await packPng(photo(300, 200, shades, { extra: [chunk("caBX", Buffer.alloc(3))] })), null);
});

test("two pictures that end up the same are both known by what they were", async (t) => {
  const f = folder(t),
    both = [photo(300, 200, shades), photo(300, 200, shades, { color: 2 })];
  both.forEach((bytes, i) => f.put(`nav/${i}.png`, bytes));
  await f.shrink();
  const was = Object.values(JSON.parse(fs.readFileSync(path.join(f.state, "was.json"), "utf8")));
  assert.deepEqual(
    was.map((ids) => ids.sort()),
    [both.map(blobId).sort()],
  );
});

test("one that can't be written waits for the next run, and no picture ends up in another's place", async (t) => {
  const f = folder(t),
    all = Array.from({ length: 12 }, (_, n) => photo(200, 100, (x, y) => shades(x + n * 5, y))),
    shows = () => all.map((_, n) => pixelsOf(fs.readFileSync(f.at(`nav/${n}.png`))).hash);
  all.forEach((bytes, n) => f.put(`nav/${n}.png`, bytes));
  let left = 1;
  const put = (file, bytes) => {
    if (left-- === 1) throw new Error("EBUSY");
    fs.writeFileSync(file, bytes);
  };
  const runs = await Promise.all([f.shrink({ put }), f.shrink()]);
  assert.deepEqual(
    runs.map(({ count }) => count).sort((a, b) => a - b),
    [1, 11],
  );
  assert.deepEqual(
    shows(),
    all.map((bytes) => pixelsOf(bytes).hash),
  );
  assert.deepEqual(fs.readdirSync(f.state).sort(), ["seen.json", "was.json"]);
});

test("a lock that a killed run left doesn't stop the next", async (t) => {
  const f = folder(t),
    lock = path.join(f.state, "lock");
  fs.mkdirSync(f.state, { recursive: true });
  for (const [i, by] of ["", String(process.pid)].entries()) {
    f.put(`nav/${i}.png`, photo(300, 200 + i, shades));
    fs.writeFileSync(lock, by);
    fs.utimesSync(lock, new Date(0), new Date(0));
    assert.equal((await f.shrink()).count, 1);
  }
});

test("a run whose place was taken writes nothing more", async (t) => {
  const f = folder(t),
    bytes = photo(300, 200, shades);
  f.put("nav/a.png", bytes);
  const put = (file, packed) => {
    fs.writeFileSync(file, packed);
    fs.writeFileSync(path.join(f.state, "lock"), "another");
  };
  await assert.rejects(f.shrink({ put }), /another run took over/);
  assert.deepEqual(fs.readFileSync(f.at("nav/a.png")), bytes);
  assert.equal(fs.existsSync(path.join(f.state, "was.json")), false);
  assert.equal(fs.readFileSync(path.join(f.state, "lock"), "utf8"), "another");
});

test("two at once take turns", async (t) => {
  const f = folder(t);
  for (const name of ["a", "b", "c"]) f.put(`nav/${name}.png`, photo(300, 200, shades));
  const both = await Promise.all([f.shrink(), f.shrink()]);
  assert.deepEqual(both.map(({ count }) => count).sort(), [0, 3]);
});

const DAY = 24 * HOUR;

test("stopping leaves the rest for the next run", async (t) => {
  const f = folder(t);
  for (let i = 0; i < 5; i++) f.put(`nav/${i}.png`, photo(300, 200 + i, shades));
  let written = 0;
  const put = (file, bytes) => {
    written++;
    fs.writeFileSync(file, bytes);
  };
  const { count, left } = await f.shrink({ atOnce: 1, put, stop: () => written === 2 });
  assert.deepEqual([count, left], [2, 3]);
  const rest = await f.shrink();
  assert.deepEqual([rest.count, rest.left], [3, 0]);
});

test("the daily packing is due again a day after it got through, and not when it had to stop", async (t) => {
  const f = folder(t),
    job = packJob({ docs: f.at(""), state: f.state }),
    inADay = () => assert.ok(job.due() > Date.now() + DAY - HOUR);
  f.put("nav/a.png", photo(300, 200, shades));
  assert.equal(job.due(), Infinity);
  fs.writeFileSync(path.join(f.state, "due"), "5");
  assert.equal(job.skip(), false);
  await job.run({ isLate: false, stop: () => true });
  assert.equal(job.due(), 5);
  await job.run({ isLate: false, stop: () => false });
  inADay();
  fs.writeFileSync(path.join(f.state, "due"), "5");
  assert.equal(job.skip(), true, "nothing new to pack");
  inADay();
});

test("a packing that fails says why and waits two hours, and a broken list of what it's been through doesn't stop it", async (t) => {
  const f = folder(t),
    due = path.join(f.state, "due"),
    failed = path.join(f.state, "failed.json"),
    how = { isLate: false, stop: () => false };
  f.put("nav/a.png", photo(300, 200, shades));
  fs.mkdirSync(f.state, { recursive: true });
  fs.writeFileSync(due, "5");
  const bad = packJob({ docs: f.at(""), state: f.state, around: () => Promise.reject(new Error("no save")) });
  await assert.rejects(bad.run(how), /no save/);
  assert.ok(bad.due() > Date.now() + HOUR && bad.due() < Date.now() + 3 * HOUR);
  assert.equal(JSON.parse(fs.readFileSync(failed, "utf8")).why, "no save");
  fs.writeFileSync(path.join(f.state, "seen.json"), "{");
  const job = packJob({ docs: f.at(""), state: f.state });
  assert.equal(notPacked({ docs: f.at(""), state: f.state })("nav/a.png"), true);
  assert.equal(job.skip(), false);
  await job.run(how);
  assert.equal(fs.existsSync(failed), false);
  assert.equal(job.skip(), true);
});

test("a new picture counts as not packed until it's been through, or for three days", async (t) => {
  const f = folder(t),
    ask = () => notPacked({ docs: f.at(""), state: f.state });
  f.put("nav/a.png", photo(300, 200, shades));
  f.put("nav/old.png", photo(300, 200, shades), 4 * DAY);
  f.put("nav/small.png", Buffer.from("small"));
  assert.deepEqual(["nav/a.png", "nav/old.png", "nav/small.png", "nav/gone.png"].map(ask()), [
    true,
    false,
    false,
    false,
  ]);
  await f.shrink();
  assert.equal(ask()("nav/a.png"), false);
});

test("a picture is found however a text names it", () => {
  const isNamed = namer([
    '![a](pictures/One.png) <img src="two%20words.png"> `C:\\docs\\nav\\three.PNG` see four.png, not six.jpg',
    "It's in `nav/a five (2).png`.",
  ]);
  for (const name of ["one.png", "nav/two words.png", "Three.png", "four.png", "nav/a five (2).png"])
    assert.ok(isNamed(name), name);
  for (const name of ["ne.png", "nav/six.png", "a six (2).png"]) assert.ok(!isNamed(name), name);
});
