// A box that isn't back ten seconds after a start is given up on, and what you type then is still kept (`Standing` in shared/own-words.js).
// Keys at random around the tenth second, a millisecond or more apart, with one save in ten stopped before or after it. `SEED=<n>` does one round again,
// and `RUNS=30` does more, which is about what fits in memory: each start's copy of the code stays there.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED, Window, random } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { PLACES, becomes, isThere, isWords, kept, opens, startsWithout } from "./last-key.mjs";
import { begins } from "./your-words.mjs";

const FROM = Number(process.env.SEED ?? 1),
  ROUNDS = Number(process.env.RUNS ?? (process.env.SEED ? 1 : 12));
for (let seed = FROM; seed < FROM + ROUNDS; seed++)
  test(`all you type as a box is given up on is kept once, whatever Herdr stops (${seed})`, async () => {
    const [place, panel] = PLACES[seed % PLACES.length],
      it = new Window(random(seed * 7919));
    try {
      const { by } = await begins(it, { calm: true, home: panel === "docs" });
      await it.pass(2500);
      await opens(it, { by }, place, panel);
      let typed = "";
      const text = "ship the new menu today and tell them about it after all of that is done ".repeat(9),
        types = async (gaps, most) => {
          for (let i = 0; i < most && isThere(it); i++) {
            const now = it.keyboard.box.value(),
              goesBack = typed.length > 5 && it.chance(0.2),
              letter = text[typed.length];
            becomes(it, goesBack ? now.slice(0, -1) : now + letter);
            typed = goesBack ? typed.slice(0, -1) : typed + letter;
            await it.pass(it.some(gaps));
          }
        };
      await types([20, 60], 4 + Math.floor(it.roll() * 4));
      await it.pass(1500);
      const began = it.now,
        roll = random(seed + 5);
      await startsWithout(it, by, place, panel);
      host.refuseShared = host.afterShared = (key) => {
        if ((it.isTimer || it.isKey) && isWords(key) && roll() < 0.05) throw new Error(STOPPED);
      };
      await it.pass(3000);
      await types([30, 90], 3);
      await it.pass(Math.max(0, began + 9990 - Math.floor(it.roll() * 200) - it.now));
      await types([1, 2, 3, 5, 9, 16, 40], 400);
      const isHidden = isThere(it);
      delete host.refuseShared;
      delete host.afterShared;
      await it.pass(40_000);
      assert.deepEqual([kept(place).trim(), isHidden, it.errors], [typed.trim(), false, []]);
    } finally {
      delete host.refuseShared;
      delete host.afterShared;
      it.close();
    }
  });
