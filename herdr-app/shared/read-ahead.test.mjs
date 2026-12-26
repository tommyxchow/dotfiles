import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";

const { tendPieces } = await loadMod("../shared/read-ahead.js");
const NOW = 1_800_000_000_000;

// A disk with an ask of `of`, and the panels on screen, each with a way to read its pieces.
function screen(of, panels) {
  const disk = { "panel-pieces-ask.json": JSON.stringify({ at: NOW, of }) },
    said = [],
    read = [];
  host.reset({
    readTextFile: async (path) => disk[path.split("/").at(-1)] ?? null,
    writeTextFile: async (path, text) => {
      disk[path.split("/").at(-1)] = text;
      const { done, on } = JSON.parse(text);
      said.push(done ? on : on.length);
    },
  });
  const way = (mod, names, answers = async (name) => name) => ({
    names,
    read: (name) => (read.push(`${mod} ${name}`), answers(name)),
  });
  globalThis.tcPieces = {
    made: new Map(Object.values(panels).flatMap(({ names }) => names.map((name) => [name, name]))),
    of: Object.fromEntries(Object.entries(panels).map(([mod, { names, answers }]) => [mod, way(mod, names, answers)])),
  };
  return { all: globalThis.tcPieces, disk, said, read };
}
const cx = { sleep: async () => {} };

test("an update's new pieces are read for each panel on screen, once, and what's there already isn't read again", async () => {
  const { all, said, read } = screen(
    { "tc-side": ["s1.js", "s2.js", "s3.js"], "tc-files": ["f1.js"] },
    { "tc-side": { names: ["s1.js"] } },
  );
  await tendPieces(cx, NOW + 1000);
  assert.deepEqual(read, ["tc-side s2.js", "tc-side s3.js"], "Files isn't open, so nothing is read for it");
  assert.deepEqual(said, [0, 1, ["tc-side"]], "the installer hears that it began, and which panels are ready");
  await tendPieces(cx, NOW + 3000);
  assert.equal(read.length, 2, "one ask is done once");
  assert.deepEqual([...all.made.keys()], ["s1.js", "s2.js", "s3.js"], "and what's read stays for the update");
});

test("a panel that's closed or can't be read doesn't hold up the others", async () => {
  const { all, said } = screen(
    { "tc-docs": ["d1.js", "d2.js"], "tc-tabs": ["t1.js"], "tc-pane": ["p1.js"] },
    {
      "tc-docs": { names: [], answers: () => new Promise(() => {}) },
      "tc-tabs": { names: [], answers: async () => Promise.reject(new Error("gone")) },
      "tc-pane": { names: [] },
    },
  );
  await tendPieces(cx, NOW + 1000);
  assert.deepEqual([...all.made.keys()], ["p1.js"]);
  assert.deepEqual(said, [0, 1, ["tc-pane"]]);
  assert.deepEqual(Object.keys(all.of), ["tc-pane"], "and isn't asked again before it opens");
});

test("the sidebar is read first, since it's always on screen and the installer may not wait for all", async () => {
  const { read } = screen(
    { "tc-docs": ["d1.js"], "tc-side": ["s1.js"] },
    { "tc-docs": { names: [] }, "tc-side": { names: [] } },
  );
  await tendPieces(cx, NOW + 1000);
  assert.deepEqual(read, ["tc-side s1.js", "tc-docs d1.js"]);
});

test("pieces no panel uses go two minutes after the last update was read, and an old ask isn't done", async () => {
  const { all, read } = screen({ "tc-side": ["new.js"] }, { "tc-side": { names: ["s1.js"] } });
  all.made.set("before.js", 1);
  all.readAt = NOW;
  await tendPieces(cx, NOW + 60_000);
  assert.deepEqual(read, [], "the install that asked gave up by then");
  assert.ok(all.made.has("before.js"), "the update it's for may still go in");
  await tendPieces(cx, NOW + 121_000);
  assert.deepEqual([...all.made.keys()], ["s1.js"]);
});

test("with the panels in one file each there's nothing to do", async () => {
  screen({}, {});
  delete globalThis.tcPieces;
  await tendPieces(cx, NOW);
});
