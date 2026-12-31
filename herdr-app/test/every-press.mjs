// Every button and key that's there beside words of yours in the Inbox and on Home, each pressed with a key right before it, one before the next
// draw, and one after. The buttons are found on the drawn panels, so a new one is tried as well. Whatever takes your words out of the box, as
// sending or dropping them does, has to close it in that same step (`closeBoxes`), or the key that follows brings them back or goes along.
//
// Three test files run it, one for each panel and one for the board: every window has a copy of the code of its own, which Node never lets go, and they're a hundred.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Window, Words, heldIn, random, wordsIn } from "./any-order.mjs";
import { ASKS, begins } from "./your-words.mjs";
import { PATIENCE } from "./patience.mjs";

const TAKEN = /^(send-|keep-|needs-question .*-send$|(request|asked)-\d-(did|later|dropped|drop|done)$|enter$)/,
  PUTS_BACK = /^words-back-/;

// A window with "w1" in the box of `place`. Before that "w9" was dropped there, or both questions were picked.
async function writing(place, panel, before = null, more = {}, putBack = false) {
  let back;
  const it = new Window(random(7)),
    { by, kept } = await begins(it, { calm: true, home: panel === "docs", ...more }),
    its = by[panel],
    own = () => by.about(place, its).find(({ id, on }) => on.on_click && id.startsWith("own-")),
    // The activity log arrives in real time. Date.now follows the window's simulated clock.
    until = async (ready, deadline) => {
      let found = await ready();
      while (!found && performance.now() < deadline) {
        await new Promise((done) => setTimeout(done, 15));
        await it.pass(100);
        found = await ready();
      }
      return found;
    },
    opens = async (deadline) => {
      const row = () => by.about(place, its).find(({ id, on }) => on.on_click && by.ROWS.test(id));
      const part = await until(() => own() || row(), deadline);
      if (part && by.ROWS.test(part.id) && (await it.press(part))) await until(own, deadline);
      await it.pass(400);
    },
    types = async (word, afterDrop = false) => {
      const deadline = performance.now() + PATIENCE;
      await opens(deadline);
      const box = await until(async () => {
        const target = own();
        if (!target || !(await it.press(target))) return null;
        await it.pass(40);
        if (afterDrop) {
          back = by.about(place, its).find(({ id, on }) => on.on_click && PUTS_BACK.test(id))?.id;
          if (!back) return null;
        }
        return it.type(word); // Null, with nothing typed, until the keyboard is in it.
      }, deadline);
      assert.ok(box, `${place} has a box to type in`);
      // Put my note back disappears on a draw with fresh words. Type both keys while it's still on screen.
      if (!afterDrop || !putBack) await it.pass(700);
    };
  if (before === "picked")
    for (const id of ["question-row-11", "choice-11-b", "question-row-10", "choice-10-b"]) {
      assert.ok(await until(() => it.press(id), performance.now() + PATIENCE), `${id} is there to pick`);
      await it.pass(400);
    }
  if (before === "dropped") {
    await types("w9");
    await it.key("escape");
    await it.pass(700);
  }
  await types("w1", before === "dropped");
  const typed = () =>
    Words.in(
      by
        .about(place, its)
        .map((part) => wordsIn(part, true))
        .join(" "),
    );
  assert.ok(typed().includes("w1"));
  return { it, by, kept, its, opens, typed, back, until };
}
// What's there to press, by its id. The box itself is where the keys go.
const controls = ({ by, its, it, back }, place) => [
  "enter",
  "escape",
  ...new Set(
    [...by.about(place, its), ...it.all(({ id }) => id === "send-all", its)]
      .filter(({ id, on }) => on.on_click && !id.startsWith("own-"))
      .map(({ id }) => id)
      .concat(back ? [back] : []),
  ),
];

// Tests for every place in `panel`, "side" for the Inbox or "docs" for Home, or for your requests there `asBoard`.
export function everyPress(panel, { asBoard = false } = {}) {
  if (panel === "side")
    test("Escape and reopening let you put back both the earlier note and the words typed since", async (t) => {
      const { it, opens, typed, back, until } = await writing("again 41", panel, "dropped");
      t.after(() => it.close());
      for (const word of ["w2", "w3", "w4"]) await it.type(word);
      await it.key("escape");
      await it.pass(700);
      const deadline = performance.now() + PATIENCE;
      await opens(deadline);
      assert.ok(await until(() => it.press(back), deadline), back);
      await it.pass(700);
      assert.deepEqual([...new Set(typed())].sort(), ["w1", "w2", "w3", "w4", "w9"]);
    });
  for (const place of Object.keys(ASKS).filter((place) => !asBoard || place.startsWith("request")))
    if (panel === "side" || place !== "again 41")
      for (const before of [
        null,
        ...(place === "again 41" ? ["dropped"] : place === "question 10" && panel === "side" ? ["picked"] : []),
      ])
        test(`${place} ${panel === "side" ? "in the Inbox" : asBoard ? "on the board" : "on Home"}${before ? ` with ${before === "dropped" ? "words dropped" : "both picked"} before` : ""}: what takes your words closes the box`, async () => {
          const first = await writing(place, panel, before, { asBoard }),
            all = controls(first, place),
            took = [];
          first.it.close();
          for (const id of all) {
            const { it, by, kept, opens, typed } = await writing(place, panel, before, { asBoard }, PUTS_BACK.test(id)),
              says = `${place}, ${id}`;
            assert.ok(await it.type("w2"), `${says} took the key before the press`); // Not drawn yet as the press comes.
            if (id === "enter") await it.enter();
            else if (id === "escape") await it.key("escape");
            else assert.ok(await it.press(id), `${says} was there to press`);
            await it.type("w3"); // Nor is what the press did.
            await it.pass(20);
            const isIn = await it.type("w4");
            await it.pass(12_000);
            await opens(performance.now() + 500); // One that's answered can have nothing to open.
            const now = typed(),
              sent = by.got.map(({ text }) => text).join("\n"),
              isAnywhere = (word) => sent.includes(word) || heldIn({ ...kept(), boxes: null }, word).length > 0; // One in a closed box is gone.
            assert.deepEqual(it.errors, [], says);
            if (PUTS_BACK.test(id)) {
              assert.deepEqual(
                [...new Set(now)].sort(),
                ["w1", "w2", "w9"],
                `${says} puts them back beside what you typed since`,
              );
            } else if (sent.includes("w1") && now.includes("w1") && place === "again 41") {
              // An answer you can change shows what you sent, and only that.
              took.push(id);
              assert.ok(sent.includes("w1 w2") && now.includes("w2"), `${says} sent half of it`);
              assert.ok(!now.includes("w3") && !sent.includes("w3"), `${says} doesn't close the box`);
            } else if (now.includes("w1")) {
              // Just left there, so all of it is.
              assert.ok(now.includes("w2"), `${says} lost the key before it`);
              if (isIn) assert.ok(now.includes("w3"), `${says} lost the key after it`);
            } else {
              took.push(id);
              assert.ok(isAnywhere("w1") && isAnywhere("w2"), `${says} lost what it took`);
              assert.ok(!now.includes("w2"), `${says} left half of it in the box`);
              assert.ok(
                !now.includes("w3") && !sent.includes("w3"),
                `${says} doesn't close the box: a key after it still got in`,
              );
            }
            it.close();
          }
          if (before === "picked") assert.ok(took.includes("send-all"), all.join(", "));
          if (process.env.SAYS) console.log(`${place} ${panel}: ${all.join(", ")}\n   took: ${took.join(", ")}`);
          assert.deepEqual(
            all.filter((id) => TAKEN.test(id) && !took.includes(id)),
            [],
            "these take your words",
          );
        });
}
