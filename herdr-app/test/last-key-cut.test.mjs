// The last keys for a box that went by itself, or wasn't back ten seconds after a start, where Herdr also stops a
// save (`Leftover` in shared/own-words.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import {
  PLACES,
  becomes,
  closes,
  draft,
  givenUp,
  inWindow,
  isThere,
  isWords,
  kept,
  opens,
  startsWithout,
  stopsNext,
} from "./last-key.mjs";

for (const [place, panel] of PLACES)
  for (const [how, next] of [
    ["refuseShared", "Ship today"],
    ["afterShared", "Ship today"],
    ["afterShared", "Shi"],
  ])
    test(`${JSON.stringify(next)} for ${place} in ${panel} is kept once where Herdr stops the save of a letter while its box is awaited (${how})`, () =>
      inWindow(async (it, { by }) => {
        let isStopped = false;
        const stops = () => {
          host[how] = (key) => {
            if (!isWords(key) || isStopped) return;
            isStopped = true;
            throw new Error(STOPPED);
          };
        };
        await opens(it, { by }, place, panel);
        becomes(it, "Ship");
        await it.pass(1500);
        await startsWithout(it, by, place, panel);
        await it.pass(5000);
        stops();
        becomes(it, "Ship to");
        await it.pass(5);
        assert.ok(isStopped);
        becomes(it, next);
        await it.pass(400);
        if (place === "request 1") await closes([place]); // A press has the words as they are by now, not as the save that was stopped had them.
        await it.pass(25_000);
        assert.equal(kept(place), next);
      }));

for (const how of ["refuseShared", "afterShared"])
  test(`the keyboard leaves the hidden box though Herdr stops every save for a while (${how})`, () =>
    inWindow(async (it, { by }) => {
      await givenUp(it, by, "request 1", "side");
      stopsNext(3, how);
      becomes(it, "Ship to");
      await it.pass(3000);
      assert.deepEqual([draft(), isThere(it)], ["Ship to", false]);
    }));

for (const [place, panel] of PLACES)
  test(`a letter you take back at once is gone for ${place} in ${panel}, though Herdr stopped its save right after it`, () =>
    inWindow(async (it, { by }) => {
      await givenUp(it, by, place, panel);
      stopsNext(1, "afterShared");
      becomes(it, "Ship to");
      await it.pass(1);
      becomes(it, "Ship t");
      await it.pass(35_000); // The sidebar takes what's written down only once it could read HQ's board.
      assert.equal(kept(place), "Ship t");
    }));

// By the net under its box (word-net.js), which holds the words and waits longer each time.
test("a save that never gets through is hardly tried any more", () =>
  inWindow(async (it, { by }) => {
    await givenUp(it, by, "request 1", "side");
    let tries = 0;
    host.refuseShared = (key) => {
      if (key !== "tc.asks.words") return;
      tries++;
      throw new Error(STOPPED);
    };
    becomes(it, "Ship to");
    await it.pass(30_000);
    assert.ok(tries > 5 && tries < 20, `${tries} tries`);
    tries = 0;
    await it.pass(30_000);
    assert.ok(tries <= 1, `${tries} tries`);
  }));
