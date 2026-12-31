import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import {
  opens,
  inWindow,
  becomes,
  stillDown,
  notes,
  stopsAt,
  isSomewhere,
  restarts,
  secondInbox,
} from "./last-key.mjs";

test("words you changed while the answer before them is on its way don't come back when Herdr stopped the first of them", () =>
  inWindow(
    async (it, page) => {
      await opens(it, page, "question 10", "side");
      await it.type("w1");
      await it.enter();
      await it.pass(500);
      await opens(it, page, "question 11", "side");
      const { answering } = page.by.side.view.inbox,
        { waits } = answering;
      becomes(it, "w2");
      // Right after it's written down, and before anything else.
      let down = null;
      Object.defineProperty(answering, "down", {
        configurable: true,
        get: () => down,
        set: (value) => {
          Object.defineProperty(answering, "down", { value: down, writable: true, configurable: true });
          if (value) throw new Error(STOPPED);
        },
      });
      await it.pass(700);
      assert.equal(waits, answering.waits);
      assert.deepEqual(
        stillDown().map(({ words }) => words),
        ["w2"],
      );
      becomes(it, "w3");
      await it.pass(1000);
      assert.deepEqual(
        stillDown().map(({ words }) => words),
        ["w3"],
      );
      await restarts(it);
      await it.pass(60_000);
      assert.ok(isSomewhere(page, "w3") && !notes().join().includes("w2"), String(notes()));
    },
    { message: () => "never" },
  ));
for (const [place, key] of [
  ["request 1", "tc.asks.words"],
  ["question 10", "tc.words.typed"],
])
  test(`words typed on Home for ${place} are saved with no other key after Herdr stopped the save before`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, place, "docs");
      stopsAt((one) => one === key);
      await it.type("w1");
      await it.pass(3000);
      assert.equal(host.refuseShared, undefined, "it was stopped once");
      await restarts(it);
      assert.ok(isSomewhere(page, "w1"));
    }));
// As Docs starts over, with docs that can't be read, as here none ever are, or with you on another page by the time it has.
for (const place of ["request 1", "question 10"])
  for (const isElsewhere of [false, true])
    test(`words typed on Home for ${place} as Docs starts over are kept, ${isElsewhere ? "though you go to another page" : "with no docs to read"}`, () =>
      inWindow(async (it, page) => {
        const { docs } = page.by;
        await opens(it, page, place, "docs");
        await it.type("w1");
        await it.pass(1500);
        await it.starts();
        await it.pass(20);
        assert.ok(await it.type("w2"));
        if (isElsewhere) {
          docs.view.show("activity", docs.cx, true);
          it.keyboard.box.blur();
        }
        await it.pass(12_000);
        await restarts(it);
        assert.ok(isSomewhere(page, "w2"));
      }));
// With two windows both sidebars start alike, and both go on with what you were typing. The obvious fix, that only one of them has it, loses words
// where that one is hidden or closes, so the cases below go together. Tried on 12/26 and taken out again.
const TWO_START_ALIKE = "both windows go on with the words you were typing as the sidebar starts over";
// Until the given time the board takes that long to read, and nothing is found to answer.
const slowBoard = (it, ms) => {
  const read = host.state.readTextFile,
    until = it.now + ms;
  host.state.readTextFile = async (path) => {
    if (path.endsWith("/board.md") && it.now < until) await new Promise((done) => it.after(until - it.now, done));
    return read(path);
  };
};
for (const isTwo of [false, true])
  test(
    `words typed on while the sidebar starts over are kept once, ${isTwo ? "with two windows" : "with one"}`,
    {
      todo: isTwo && TWO_START_ALIKE,
    },
    () =>
      inWindow(async (it, page) => {
        if (isTwo) await secondInbox(it);
        await it.pass(2500);
        for (const late of [300, 800]) {
          await opens(it, page, "question 10", "side");
          becomes(it, "Ship");
          await it.pass(1500);
          slowBoard(it, late);
          await it.starts();
          await it.pass(20); // The first letter comes once the window is drawn with the new copy.
          for (const letter of " today after all") {
            becomes(it, it.keyboard.box.value() + letter);
            await it.pass(90);
          }
          await it.pass(3000);
          assert.deepEqual(notes(), ["Ship today after all"], `${late} ms`);
        }
      }),
  );
// Minimized, a window isn't drawn and its sidebar's looks do nothing.
const hides = (panel) => {
  const { render } = panel,
    { inbox } = panel.view;
  Object.assign(panel, { render: () => null });
  Object.assign(inbox, { tick() {}, closeIfLeft() {} });
  return () => {
    Object.assign(panel, { render, isDirty: true });
    delete inbox.tick;
    delete inbox.closeIfLeft;
  };
};
for (const place of ["question 10", "request 1"])
  for (const how of ["is hidden", "closes"])
    test(
      `words typed for ${place} as the sidebars start over are kept, though the other window ${how}`,
      {
        todo: place === "request 1" && TWO_START_ALIKE,
      },
      () =>
        inWindow(async (it, page) => {
          const other = await secondInbox(it);
          await it.pass(2500);
          await opens(it, page, place, "side");
          becomes(it, "w1");
          await it.pass(1500);
          slowBoard(it, 600);
          await it.starts();
          if (how === "is hidden") hides(other);
          await it.pass(20);
          await it.type("w2");
          await it.pass(100);
          if (how === "closes") it.closes(other);
          await it.pass(5000);
          await restarts(it);
          assert.ok(isSomewhere(page, "w2"));
        }),
    );
test(
  "words typed as the sidebars start over don't come back over newer ones once the hidden window shows again",
  {
    todo: TWO_START_ALIKE,
  },
  () =>
    inWindow(async (it, page) => {
      const other = await secondInbox(it);
      await it.pass(2500);
      await opens(it, page, "question 10", "side");
      becomes(it, "w1");
      await it.pass(1500);
      slowBoard(it, 600);
      await it.starts();
      const shows = hides(other);
      await it.pass(20);
      await it.type("w2");
      await it.pass(5000);
      if (!it.keyboard) await opens(it, page, "question 10", "side");
      becomes(it, "w3");
      await it.pass(9500);
      shows();
      it.isDirty = true;
      await it.pass(4000);
      assert.deepEqual(notes(), ["w3"]);
    }),
);
// With two windows, one of them behind. Herdr tells a box it lost the keyboard only in the one in front.
test("words typed in one window as another sends the answer before them are written down once, and stay changed on Home", () =>
  inWindow(
    async (it, page) => {
      const { by } = page,
        other = await secondInbox(it),
        both = { by: { ...by, other } };
      await it.pass(2500);
      await opens(it, both, "question 10", "other");
      await it.type("w1");
      await it.pass(1500);
      await opens(it, both, "question 11", "side");
      it.chance = () => false;
      await it.type("w2");
      await it.pass(300);
      await it.press(it.all(({ id, on }) => on.on_click && /^send-.*10/.test(id ?? ""), other)[0]);
      await it.pass(1500);
      assert.deepEqual([stillDown(), notes().includes("w2")], [[], true], "taken once, and not written down again");
      await opens(it, both, "question 11", "docs");
      becomes(it, "w3");
      await it.pass(1500);
      assert.ok(notes().includes("w3") && !notes().some((note) => note.includes("w2")), String(notes()));
      await it.pass(25_000);
      assert.ok(notes().includes("w3") && !notes().some((note) => note.includes("w2")), String(notes()));
    },
    { message: () => 20_000 },
  ));
// The last keys can reach a box that has just closed by itself, one after the other. By then another window's words can be there too.
for (const place of ["question 10", "request 1"])
  for (const panel of ["side", "docs"])
    for (const goesOn of [false, true, "at once"])
      test(`keys that reach a box closed by itself are kept once, beside another window's words${goesOn ? ` that go on too${goesOn === true ? "" : ` ${goesOn}`}` : ""}, for ${place} in ${panel}`, () =>
        inWindow(async (it, page) => {
          const { by } = page,
            { inbox } = by.side.view,
            [, number] = place.split(" "),
            isRequest = place.startsWith("request"),
            kept = () => (isRequest ? [host.state.shared["tc.asks.words"].drafts[number].words] : notes()),
            others = (words) => {
              const all = host.state.shared,
                its = all["tc.asks.words"];
              if (isRequest)
                host.state.shared = {
                  ...all,
                  "tc.asks.words": { ...its, drafts: { ...its.drafts, [number]: { words, at: it.now } } },
                };
              else
                inbox.answering.note(
                  inbox.answering
                    .now()
                    .flatMap(({ asks }) => asks)
                    .find(({ id }) => id === number),
                  words,
                );
            };
          await opens(it, page, place, panel);
          becomes(it, "Call them");
          await it.pass(2500);
          assert.deepEqual(kept(), ["Call them"]);
          const { box } = it.keyboard,
            words = panel === "side" ? { typing: inbox, notes: inbox.notes } : by.docs.view.home,
            { own } = isRequest ? words.notes : words.typing;
          assert.equal(own.input, box);
          own.close(true);
          others("Call them. Mon");
          await it.pass(panel === "side" ? 0 : 1000); // Home hears of it from the sidebar.
          for (const letters of ["x", "xy", "xyz"]) {
            box.set_value(`Call them ${letters}`);
            it.tells(box, "change", by[panel]);
            await it.pass(goesOn === true ? 1000 : 90);
            if (goesOn && letters === "x") {
              if (goesOn !== true) for (let i = 0; i < 100 && !kept()[0].endsWith("x"); i++) await it.pass(10);
              others(kept()[0].replace("Mon", "Mon, Tue")); // At once, Home hasn't heard of it by the next key.
            }
            if (goesOn === true) await it.pass(1000);
          }
          await it.pass(2500);
          assert.deepEqual(kept(), [`Call them. Mon${goesOn ? ", Tue" : ""}\nxyz`]);
        }));
test("a space that reaches a box closed by itself is kept too, and an Enter adds no line", () =>
  inWindow(async (it, page) => {
    for (const panel of ["side", "docs"]) {
      await opens(it, page, "request 1", panel);
      becomes(it, "Call");
      await it.pass(1500);
      const { box } = it.keyboard;
      (panel === "side" ? page.by.side.view.inbox : page.by.docs.view.home).notes.own.close(true);
      for (const [words, kept] of [
        ["Call ", "Call "],
        ["Call \n", "Call "],
      ]) {
        box.set_value(words);
        it.tells(box, "change", page.by[panel]);
        assert.equal(host.state.shared["tc.asks.words"].drafts[1].words, kept);
      }
      await it.pass(1500);
    }
  }));
