// What a Send of comments has to keep doing, however a comment is drawn or answered: they wait until you press Send, all of them go in one
// message to the doc's session, and its words, lines and pictures are the ones here.

import { test } from "node:test";
import assert from "node:assert/strict";
import { loadMod, text } from "../../test/fake-host.mjs";
import { ASKS, DIR, KEY, kept, open } from "../../test/doc-page.mjs";

// The whole of what the session gets for the five comments below, in the order of the doc and not of the writing.
const BATCH = `My comments on "Plan", from Docs (${DIR}/plan.md):

Comment 1: on the paragraph in "One"
   > First part.
   Why first?

Comment 2: on the paragraph in "One"
   > Second part.
   Drop it.
   And say why.

Comment 3: on the table in "Two"
   > | a | b |
   > |---|---|
   > | 1 | 2 |
   Add a row for it's "own" $HOME.

Comment 4: on one spot of the image in "Two"
   > Picture: ${DIR}/page.png
   > Spot: 1200, 300 of 2000 × 1000 px, in the panel "After"
   > Caption: The page
   > Close-up, the spot ringed in orange: /fake/close-ups/a.png
   Too close to the edge

Comment 5: on the whole doc
   Shorter, all of it.`;
async function writeFive(page) {
  await page.write("| a", `Add a row for it's "own" $HOME.`);
  await page.write("First", "Why first?");
  page.docs.comments.open(page.docs.doc(), -2);
  page.type("Shorter, all of it.");
  page.docs.comments.add(page.docs.doc());
  page.pin(
    "![The page]",
    { x: 1200, y: 300, of: [2000, 1000], src: "page.png", file: "page.png" },
    "Too close to the edge",
  );
  await page.start("Second", "Drop it.\nAnd say why."); // Still in its box.
}

test("comments wait unsent whatever goes on around them, and only a press of Send sends any", async () => {
  const page = await open();
  await writeFive(page);
  await page.pass();
  await page.pass();
  const again = await page.page();
  await again.pass();
  assert.deepEqual([page.sent, page.copied], [[], []]);
  assert.equal(kept().list.concat(kept().drafts).length, 5, "and all of them are still here");
  assert.ok(kept().list.every((c) => !c.sent));
  assert.match(text(again.at("answer-bar")), /^5 unsent comments/);
});

test("one press of Send sends all of them as one message to the doc's session, word for word", async () => {
  const page = await open();
  await writeFive(page);
  await page.click("answers-send");
  assert.equal(page.sent.length, 1);
  const [[verb, to, words]] = page.sent;
  assert.deepEqual([verb, to], ["send", "t22"]);
  assert.equal(words.slice(0, BATCH.length), BATCH);
  assert.ok(kept().list.length === 5 && kept().list.every((c) => c.sent && c.to === "t22"), "each says it went");
  await page.pass();
  assert.equal(page.sent.length, 1, "and none of it goes again by itself");
});

test("comments beside answers go in the answers' own message", async () => {
  const page = await open({ body: ASKS, from: { address: "t14", name: "hq" } }),
    { questionsIn } = await loadMod("tc-docs/questions.js"),
    [q] = questionsIn(page.docs.doc());
  await page.click(`choice-${q.key}-b`);
  await page.write("Which way", "Is there a third?");
  assert.deepEqual(page.sent, []);
  await page.click("answers-send");
  assert.equal(page.sent.length, 1);
  const says = `20b\n\nAnswered in Docs, on "Plan".\n\nApart from those answers, my comments on parts of that doc (${DIR}/plan.md):\n\nComment 1: on the heading\n   > 20. Which way?\n   Is there a third?`;
  assert.deepEqual([page.sent[0][1], page.sent[0][2].slice(0, says.length)], ["t14", says]);
});

test("a Send that fails says so and keeps every word, and the next one sends the same message", async () => {
  const page = await open({ fails: 1 });
  await writeFive(page);
  await page.click("answers-send");
  assert.deepEqual(page.sent, []);
  assert.match(
    text(page.at(`float-${KEY}-in`)).replace(/\s/g, " "),
    /Couldn't send to Nav flicker: .*Your comments are still here\..*5 unsent comments/s,
  );
  assert.deepEqual(
    kept()
      .list.map((c) => c.text)
      .sort(),
    [
      `Add a row for it's "own" $HOME.`,
      "Drop it.\nAnd say why.",
      "Shorter, all of it.",
      "Too close to the edge",
      "Why first?",
    ],
  );
  await page.click("answers-send");
  assert.equal(page.sent.length, 1);
  assert.equal(page.sent[0][2].slice(0, BATCH.length), BATCH);
});
