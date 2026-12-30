// Tests for groups.js, the pictures of one thing in the room of one. Run: node --test herdr-app/mods/tc-docs/groups.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { host, loadMod } from "../../test/fake-host.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";

const { Groups } = await loadMod("tc-docs/groups.js");
const { AskCopies } = await loadMod("../shared/ask-copies.js");
const { Thumbs } = await loadMod("../shared/thumbs.js");
const SIZE = { width: 2560, height: 1440 };

// Herdr ends a step that runs too long without a word, so what waits for it never hears: `ended` is how many of the helper's runs go that way.
function computer(ended) {
  const home = tempFolder("groups-").replace(/\\/g, "/"),
    timers = [];
  mkdirSync(`${home}/docs-images`);
  const it = { runs: 0, batches: [] };
  host.reset({
    appHome: home,
    exec: async (_node, [, jobs]) => {
      if (++it.runs <= ended) return new Promise(() => {});
      it.batches.push(JSON.parse(jobs).map(({ to }) => to.split("/").at(-1)));
      for (const { to } of JSON.parse(jobs)) writeFileSync(to, "small");
      return { code: 0, stdout: "", stderr: "" };
    },
  });
  it.cx = {
    notify() {},
    sleep: async () => {},
    spawn: (task) => void task(it.cx),
    timer: { after: (_ms, then) => timers.push(then) },
  };
  it.settles = async (done) => {
    for (let i = 0; i < 200 && !done(); i++) await new Promise((next) => setTimeout(next, 5));
  };
  it.late = () => timers.splice(0).forEach((then) => then(it.cx));
  return it;
}

test("small pictures come after a job that was ended on the way, and those of the next group too", async () => {
  const pc = computer(1),
    groups = new Groups(),
    of = (name) => groups.smallOf(`docs-images/${name}.png`, SIZE, pc.cx);
  assert.equal(of("a"), null);
  await pc.settles(() => pc.runs === 1);
  assert.equal(of("b"), null);
  pc.late();
  await pc.settles(() => of("a") && of("b"));
  assert.deepEqual([of("a"), of("b")], ["docs-images/a-small.png", "docs-images/b-small.png"]);
});

test("those of a job that was ended come before the rest of a long doc", async () => {
  const pc = computer(1),
    groups = new Groups(),
    of = (name) => groups.smallOf(`docs-images/${name}.png`, SIZE, pc.cx);
  of("first");
  await pc.settles(() => pc.runs === 1);
  for (let i = 0; i < 40; i++) of(`later-${i}`);
  pc.late();
  await pc.settles(() => pc.batches.flat().length === 41);
  assert.equal(pc.batches[0][0], "first-small.png");
});

test("one whose job is ended each time is drawn as it is", async () => {
  const pc = computer(Infinity),
    groups = new Groups(),
    of = () => groups.smallOf("docs-images/a.png", SIZE, pc.cx);
  of();
  for (const run of [1, 2]) {
    await pc.settles(() => pc.runs === run);
    assert.equal(of(), null);
    pc.late();
  }
  await pc.settles(of);
  assert.equal(of(), "docs-images/a.png");
});

test("an entry's thumbnail comes after a job that was ended on the way, and so does one asked for meanwhile", async () => {
  const pc = computer(1),
    thumbs = new Thumbs(),
    saved = (name) => ({ dark: { big: { image: `docs-images/${name}.png`, ...SIZE } }, light: null }),
    [one, other] = [saved("a"), saved("b")];
  void thumbs.cut(one, pc.cx);
  await pc.settles(() => pc.runs === 1);
  void thumbs.cut(other, pc.cx);
  pc.late();
  await pc.settles(() => one.dark.thumb && other.dark.thumb);
  assert.ok(one.dark.thumb && other.dark.thumb);
});

test("a question's picture whose copy was ended on the way is asked for again", async () => {
  const pc = computer(0),
    asks = [{ picture: { file: "/docs/a.png", at: 1 } }];
  let copies = 0;
  const all = new AskCopies(
    "docs-images",
    async () => (++copies === 1 ? new Promise(() => {}) : { path: "docs-images/a.png", size: SIZE }),
    { high: 9999, wide: 9999 },
  );
  all.ready(asks, pc.cx);
  await pc.settles(() => copies === 1);
  pc.late();
  await pc.settles(() => all.isGone(asks[0].picture));
  all.ready(asks, pc.cx);
  await pc.settles(() => all.known.get("/docs/a.png").path);
  assert.equal(all.known.get("/docs/a.png").path, "docs-images/a.png");
});
