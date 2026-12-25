import { test } from "node:test";
import assert from "node:assert/strict";
import { host, loadMod } from "../test/fake-host.mjs";
import { noteFile, notesIn } from "./day-notes.js";

const NOW = new Date(2026, 11, 24, 23, 59).getTime();
const { addNote } = await loadMod("../shared/add-note.js");
// The files as Herdr keeps them: a write that goes by an older text is refused.
function disk(files = {}, before = () => {}) {
  host.reset({
    readTextFile: async (path) => files[path] ?? null,
    writeTextFile: async (path, text, was) => {
      before(files, path);
      if ((files[path] ?? null) !== was) throw new Error("stale");
      files[path] = text;
    },
  });
  return () =>
    Object.fromEntries(
      Object.entries(files).map(([path, text]) => [path.split("/").slice(-2).join("/"), notesIn(text)]),
    );
}

test("notes go in the file of their day one after the other, and one that's there already isn't written twice", async () => {
  const kept = disk();
  addNote("stood", { id: "t1-5", from: 5 }, NOW);
  addNote("stood", { id: "t2-5", from: 5 }, NOW);
  addNote("stood", { id: "t1-5", from: 5 }, NOW);
  await addNote("stood", { id: "t1-9", from: 9 }, NOW + 60_000);
  assert.deepEqual(kept(), {
    "stood/2026-12-24.jsonl": [
      { id: "t1-5", from: 5 },
      { id: "t2-5", from: 5 },
    ],
    "stood/2026-12-25.jsonl": [{ id: "t1-9", from: 9 }],
  });
});

test("where another window writes in between, both of theirs stay", async () => {
  let others = 1;
  const kept = disk({}, (files, path) => {
    if (others-- > 0) files[path] = `{"id":"theirs"}\n`;
  });
  await addNote("limits", { id: "ours" }, NOW);
  assert.deepEqual(
    Object.values(kept())[0].map(({ id }) => id),
    ["theirs", "ours"],
  );
});

test("one that can't be written is let go, and the next one still is", async () => {
  const kept = disk({}, (files, path) => {
    if (path.includes("limits")) throw new Error("no room");
  });
  addNote("limits", { id: "a" }, NOW);
  await addNote("stood", { id: "b" }, NOW);
  assert.deepEqual(kept(), { "stood/2026-12-24.jsonl": [{ id: "b" }] });
});

test("the file is where the program that reads it looks, also on Windows, and a line cut off is no note", () => {
  assert.equal(noteFile("C:\\Users\\sam", "stood", NOW), "C:/Users/sam/.local/state/analytics/stood/2026-12-24.jsonl");
  assert.deepEqual(notesIn('{"at":1}\n\n7\n{"at":'), [{ at: 1 }]);
});
