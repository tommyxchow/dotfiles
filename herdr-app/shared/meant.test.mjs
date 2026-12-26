import assert from "node:assert/strict";
import { test } from "node:test";
import { isEarly, pressOf, pressedOn, saysEarly, stands, turnedDown } from "./meant.js";

const cx = { notify() {}, timer: { after() {} } };

// A hand at one spot, and what stands there: Windows counts each press within half a second of the last as one more, whatever is under it.
function spot(t) {
  let presses = 0,
    at = -Infinity;
  const passes = (ms) => t.mock.timers.tick(ms);
  passes(5000); // The test before is long over.
  return {
    passes,
    count() {
      presses = Date.now() - at < 500 ? presses + 1 : 1;
      at = Date.now();
      return { click_count: presses };
    },
  };
}
const clock = (t) => t.mock.timers.enable({ apis: ["Date"], now: 1_798_000_000_000 });

test("a Send that comes up where you picked goes once it was there to see, and a double or triple click sends nothing", (t) => {
  clock(t);
  for (const [gaps, went] of [
    [[300], "meant"],
    [[150], "early"],
    [[110, 110], "early early"],
    [[150, 200], "early meant"],
    [[300, 150, 150], "meant again again"],
  ]) {
    const { passes, count } = spot(t);
    pressedOn(count(), "send");
    stands("send", "a");
    const got = gaps.map((ms) => {
      passes(ms);
      stands("send", "a");
      return pressOf(count(), "send");
    });
    assert.equal(got.join(" "), went, String(gaps));
  }
});

test("a few quick presses on one Send never send what comes in its place", (t) => {
  clock(t);
  // Another row's Send that slid there, which was up all along, and one that goes on to the next question.
  for (const next of ["another", "send"]) {
    const { passes, count } = spot(t);
    stands("send", "one");
    stands("another", "two");
    passes(3000);
    assert.equal(pressOf(count(), "send"), "meant");
    stands(next, "two");
    for (const ms of [150, 250, 300]) {
      passes(ms);
      assert.equal(pressOf(count(), next), "early");
    }
    passes(520);
    assert.equal(pressOf(count(), next), "meant", "after a pause it's a new press");
  }
});

test("one that was turned down goes again only once what it says now was there to see", (t) => {
  clock(t);
  const { passes, count } = spot(t);
  stands("send", "b");
  passes(3000);
  assert.equal(pressOf(count(), "send"), "meant");
  turnedDown("send");
  stands("send", "a");
  passes(120);
  assert.equal(pressOf(count(), "send"), "early");
  passes(200);
  assert.equal(pressOf(count(), "send"), "meant");
});

test("a press that didn't count says so for a moment, also where the timer that ends it never comes", (t) => {
  clock(t);
  const { count, passes } = spot(t);
  pressedOn(count(), "send");
  stands("send", "a");
  pressOf(count(), "send");
  saysEarly("send", cx);
  assert.deepEqual([isEarly("send", "a"), isEarly("send", "b")], [true, false], "not once it stands for another");
  passes(2600);
  assert.equal(isEarly("send", "a"), false);
});

// Whatever changes under the pointer, and however fast you press: nothing goes that wasn't on screen long enough to read its few words, and
// nobody has to press for longer than it takes to see one.
test("at random, no press sends what you couldn't have seen, and one after a look always goes", (t) => {
  clock(t);
  for (let run = 1; run <= 400; run++) {
    let seed = run * 7919;
    const next = () => {
        seed = (Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9) | 0;
        return ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32;
      },
      any = (all) => all[Math.floor(next() * all.length)],
      { passes, count } = spot(t),
      log = [];
    let words = 0,
      here = { id: "send-1", says: "0" }, // Under the pointer.
      there = Date.now(), // Since when it's that.
      went = null,
      slid = false;
    const now = (id, says) => {
      here = { id, says };
      there = Date.now();
      stands(id, says);
    };
    stands("send-2", "slides");
    passes(1);
    now(here.id, here.says);
    for (let i = 0; i < 30; i++) {
      const what = any(["wait", "wait", "press", "press", "press", "pick", "changes", "slides", "draws"]);
      log.push(what);
      passes(1);
      if (what === "wait") passes(any([30, 90, 150, 290, 600, 900]));
      if (what === "draws") stands(here.id, here.says);
      if (what === "changes") now(here.id, String(++words));
      // One that slides away and back between two presses can't be told from one that stayed.
      if (what === "slides" && !slid) {
        slid = true;
        const id = here.id === "send-1" ? "send-2" : "send-1";
        now(id, id === "send-2" ? "slides" : String(words));
      }
      if (what === "pick") {
        const press = count();
        if (press.click_count > 1) continue; // A choice takes no second click.
        pressedOn(press, here.id);
        now(here.id, String(++words));
        went = null;
      }
      if (what !== "press") continue;
      slid = false;
      const press = count(),
        saw = Date.now() - there,
        isSame = went === `${here.id} ${here.says}`,
        got = pressOf(press, here.id);
      if (press.click_count > 1 && got === "meant") assert.ok(saw >= 280, `${run}: after ${saw} ms, ${log.join(" ")}`);
      if (press.click_count > 1 && got === "meant" && went)
        assert.ok(saw >= 800, `${run}: the next one after ${saw} ms, ${log.join(" ")}`);
      if (press.click_count === 1 || (saw >= 1000 && !isSame))
        assert.equal(got, "meant", `${run}: lost after ${saw} ms, ${log.join(" ")}`);
      if (press.click_count === 1) went = null;
      if (got === "meant") {
        if (next() < 0.3) {
          turnedDown(here.id);
          now(here.id, here.says); // Drawn again, with the reason.
        } else went = `${here.id} ${here.says}`;
      }
    }
  }
});
