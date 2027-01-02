// Which parts of a doc a save left as they were, and where they are now.
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod } from "../../test/fake-host.mjs";

const { parseDoc } = await loadMod("tc-docs/docs.js"),
  { partsReady, sameParts } = await loadMod("tc-docs/same-parts.js");
const doc = (text) => ({ key: "a", ...parseDoc({ key: "a" }, `# A\n\n${text}\n`) }),
  // As "words: at, or at? where it's only taken for that one".
  after = (was, now) => {
    const next = doc(now);
    return sameParts(doc(was), next).map(
      ({ at, same }, i) => `${next.blocks[i].text.split("\n")[0].slice(0, 12)}: ${at}${same ? "" : "?"}`,
    );
  };

test("parts that moved are found where they are now, a new one is none, and a reworded one is taken for the one it was", () => {
  assert.deepEqual(after("One.\n\nTwo.\n\nThree.", "New.\n\nOne.\n\nTwo, reworded.\n\nThree."), [
    "New.: -1?",
    "One.: 0?", // It was the summary, and now it's under it.
    "Two, reworde: 1?",
    "Three.: 2",
  ]);
  // Three is the summary now and One was, so neither is drawn as it was.
  assert.deepEqual(after("One.\n\nTwo.\n\nThree.", "Three.\n\nOne."), ["Three.: 2?", "One.: 0?"]);
  const under = (text) => `Top.\n\n${text}`;
  assert.deepEqual(after(under("One.\n\nTwo."), under("Two.\n\nOne.")), ["Top.: 0", "Two.: 2", "One.: 1"]);
});

test("of several that say the same each keeps its own turn, since a comment can be on one of them", () => {
  assert.deepEqual(after("Same.\n\nOne.\n\nSame.\n\nTwo.", "Same.\n\nOne.\n\nNew.\n\nSame.\n\nTwo."), [
    "Same.: 0",
    "One.: 1",
    "New.: -1?",
    "Same.: 2",
    "Two.: 3",
  ]);
});

test("a part whose neighbor changes the room it has isn't the same, though it says the same", () => {
  // Items of one list are closer together than paragraphs.
  assert.deepEqual(after("Words.\n\n- One.\n- Two.", "- None.\n- One.\n- Two."), [
    "- None.: 0?",
    "- One.: 1?",
    "- Two.: 2",
  ]);
});

test("nor is a choice of a question that has one more, or a question that now comes after another", () => {
  const ask = (n, ...choices) =>
    `### Question ${n}: Which?\n\n${choices.map((c) => `- **${c}.** Take ${c}.`).join("\n")}`;
  const same = (was, now) => sameParts(doc(was), doc(now)).map(({ same }) => same);
  assert.deepEqual(same(ask(1, "A", "B"), ask(1, "A", "B")), [true, true, true]);
  assert.deepEqual(same(ask(1, "A", "B"), ask(1, "A", "B", "C")), [true, false, false, false]);
  assert.deepEqual(same(ask(2, "A", "B"), `${ask(1, "A", "B")}\n\n${ask(2, "A", "B")}`).slice(3)[0], false);
});

test("a group of pictures is the same only while all of its pictures are", () => {
  const same = (was, now) => sameParts(doc(was), doc(now)).map(({ same }) => same),
    some = (...names) => names.map((name) => `![${name}](${name}.png)`).join("\n");
  assert.deepEqual(same(some("a", "b"), `Words.\n\n${some("a", "b")}`).slice(1), [true, true]);
  assert.deepEqual(same(some("a", "b"), some("a", "b", "c")), [false, false, false]);
});

test("with a save's parts made ready ahead, taking it in reads none of them again", async () => {
  const { anchorOf, placeOf } = await import("./comment-store.js"),
    many = Array.from({ length: 80 }, (_, i) => `Part ${i} says this.`);
  let reads = 0;
  const counted = (words) => {
    const one = doc(words);
    for (const block of one.blocks) {
      const { text } = block;
      Object.defineProperty(block, "text", { enumerable: true, get: () => (reads++, text) });
    }
    return one;
  };
  const was = counted(many.join("\n\n")),
    now = counted(["New.", ...many].join("\n\n"));
  await partsReady(was, now, async () => {});
  assert.ok(reads >= 160, "both docs were read ahead");
  reads = 0;
  assert.equal(sameParts(was, now)[41].at, 40);
  assert.equal(placeOf(now, anchorOf(was, 40)).index, 41);
  assert.ok(reads < 10, `${reads} parts were read again`);
});
