// The worst moments for what you've typed, like Herdr closing right after a key, one case at a time, where any-order.test.mjs comes by them once in
// hundreds of rounds or not at all.
import assert from "node:assert/strict";
import { test } from "node:test";
import { STOPPED, Window, heldIn, random, wordsIn } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { begins } from "./your-words.mjs";

// Opens the question `place` in `panel` with the keyboard in its box.
const opens = async (it, { by }, place, panel) => {
  if (!by.boxOf(place, by[panel])) {
    await it.press(by.about(place, by[panel]).find(({ id, on }) => on.on_click && by.ROWS.test(id)));
    await it.pass(500);
  }
  await it.press(by.boxOf(place, by[panel]));
  await it.pass(100);
};
const inWindow = async (does, more = {}) => {
  const it = new Window(random(1));
  try {
    await does(it, await begins(it, { calm: true, ...more }));
    assert.deepEqual(it.errors, []);
  } finally {
    delete host.refuseShared;
    it.close();
  }
};
// What's in the box now, as if you had changed it to that.
const becomes = (it, words) => {
  const { box, panel } = it.keyboard;
  box.set_value(words);
  box.set_selected_range({ start: words.length, end: words.length });
  it.tells(box, "change", panel);
};
// What's written down for the sidebar and not taken yet (shared/written-down.js).
const stillDown = () => host.state.shared["tc.words.typed"] ?? [];
// The notes the Inbox keeps, whichever question they're for.
const notes = () =>
  Object.values(host.state.shared["tc.side.answers"].said).flatMap(({ note }) => (note ? [note] : []));
// Herdr stops what runs too long on a busy computer. Here that's as `at(key, value)` is about to be saved, once, and then all goes on.
const stopsAt = (at) => {
  host.refuseShared = (key) => {
    if (!at(key)) return;
    delete host.refuseShared;
    throw new Error(STOPPED);
  };
};
const isSomewhere = ({ by, kept }, word) =>
  by.got.some(({ text }) => text.includes(word)) || heldIn(kept(), word).length > 0;
const restarts = async (it) => {
  await it.starts({ restart: true });
  await it.pass(4000);
};

for (const ms of [0, 20, 400])
  test(`words sent with Enter on Home as the sidebar starts over are still there when Herdr closes ${ms} ms later`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, "question 10", "docs");
      await it.type("w1");
      await it.starts();
      await it.enter();
      await it.pass(ms);
      await restarts(it);
      assert.ok(isSomewhere(page, "w1"));
    }));
test("words typed while the answer before them is on its way are still there when Herdr closes meanwhile", () =>
  inWindow(
    async (it, page) => {
      await opens(it, page, "question 10", "side");
      await it.type("w1");
      await it.enter();
      await it.pass(500);
      await opens(it, page, "question 11", "side");
      await it.type("w2");
      await it.pass(1000);
      await restarts(it);
      assert.ok(isSomewhere(page, "w2"));
    },
    { message: () => "never" },
  ));
test("a key that comes as HQ closes, before its question is off the screen, is kept with what you typed before it", () =>
  inWindow(async (it, { by, kept }) => {
    await opens(it, { by }, "question 10", "side");
    await it.type("w1");
    await it.pass(1000);
    const { terminals } = host.state,
      { box } = it.keyboard,
      { own } = by.side.view.inbox;
    host.state.terminals = terminals.filter(({ address }) => address !== "hq");
    for (let n = 0; n < 500 && own.input === box; n++) await it.pass(10);
    assert.notEqual(own.input, box, "its box is gone");
    it.keyboard = { box, panel: by.side };
    await it.type("w2");
    await it.pass(1000);
    assert.ok(isSomewhere({ by, kept: () => ({ ...kept(), boxes: null }) }, "w2"));
    await it.type("w3");
    host.state.terminals = terminals;
    await it.pass(4000);
    if (!by.boxOf("question 10", by.side)) await opens(it, { by }, "question 10", "side");
    assert.match(wordsIn(by.boxOf("question 10", by.side)), /w1 w2/);
  }));
test("a letter typed and taken back on Home while the sidebar starts over doesn't hold what you change in the Inbox after it", () =>
  inWindow(async (it, page) => {
    const { by } = page,
      read = host.state.readTextFile,
      until = it.now + 5000;
    host.state.readTextFile = async (path) => {
      if (path.endsWith("/board.md") && it.now < until) await new Promise((done) => it.after(until - it.now, done));
      return read(path);
    };
    await it.starts();
    await it.pass(800);
    await opens(it, page, "question 10", "docs");
    becomes(it, "w1");
    await it.pass(1200);
    becomes(it, "w1x");
    await it.pass(50);
    becomes(it, "w1");
    await it.pass(1200);
    assert.equal(stillDown().length, 1, "the sidebar hasn't looked yet");
    await it.pass(4000);
    assert.deepEqual([stillDown(), notes()], [[], ["w1"]]);
    await opens(it, page, "question 10", "side");
    becomes(it, "w2");
    await it.pass(1500);
    assert.deepEqual(notes(), ["w2"]);
    assert.match(wordsIn(by.boxOf("question 10", by.docs)), /^w2\b/);
  }));
test("words written down by another copy of Home a moment before are kept beside yours", () =>
  inWindow(async (it, page) => {
    const { by } = page,
      { inbox } = by.side.view;
    await opens(it, page, "question 10", "docs");
    host.state.copies = true;
    const { typing } = by.docs.view.home,
      ask = typing.asks.find(({ name }) => /10/.test(name));
    inbox.fromHome = () => {};
    typing.kept(ask); // Its copy of the list has nothing in it, and lasts a while.
    host.state.shared["tc.words.typed"] = [
      {
        box: `home ${ask.name}`,
        id: ask.name,
        key: ask.id,
        words: "w1",
        had: "",
        read: null,
        ask: ask.ask,
        at: it.now,
      },
    ];
    await it.type("w2");
    await it.pass(1000);
    delete inbox.fromHome;
    await it.pass(1000);
    assert.deepEqual(notes(), ["w1\nw2"]);
  }));
// What the Inbox has of its answers: what each says, and all you wrote and haven't sent.
const kept = () => host.state.shared["tc.side.answers"];
const secondInbox = (it) =>
  it.add(async (cx, load) => {
    const { default: Side } = await load("mods/tc-side/main.js"),
      side = new Side();
    side.init(null, cx);
    return side;
  });
test("words from Home are still there when Herdr stops the sidebar halfway through keeping them, and their question goes", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "docs");
    await it.type("w1");
    stopsAt((key) => key === "tc.words.typed" && notes().includes("w1")); // They're kept, and still on the list.
    await it.pass(2000);
    assert.equal(host.refuseShared, undefined, "it was stopped");
    assert.deepEqual([stillDown(), kept().wrote.map(({ note }) => note)], [[], ["w1"]]);
    const read = host.state.readTextFile;
    host.state.readTextFile = async (path) =>
      path.endsWith("/board.md") ? "## Needs you\n- 11. hq: which font (a, pick: serif / b: sans).\n" : read(path);
    await restarts(it);
    await restarts(it);
    assert.ok(isSomewhere(page, "w1"));
  }));
for (const next of ["the same sidebar", "the other window's", "one that just started over"])
  test(`words the sidebar was stopped with before it took them off the list aren't added a second time by ${next}`, () =>
    inWindow(async (it, page) => {
      const { by } = page,
        { inbox } = by.side.view,
        other = next.includes("other") && (await secondInbox(it));
      await it.pass(2500);
      await opens(it, page, "question 10", "docs");
      const ask = by.docs.view.home.typing.asks.find(({ name }) => /10/.test(name));
      inbox.answering.note(
        inbox
          .answers()
          .groups.flatMap(({ asks }) => asks)
          .find(({ boardKey }) => /10/.test(boardKey)),
        "A x",
      );
      const its = { box: `home ${ask.name}`, id: ask.name, key: ask.id, read: null, ask: ask.ask };
      host.state.shared["tc.words.typed"] = [{ ...its, words: "A y", had: "A", at: it.now }];
      stopsAt((key) => key === "tc.words.typed" && notes().includes("A x\ny"));
      if (other) other.view.inbox.fromHome = () => {};
      for (let n = 0; n < 40 && host.refuseShared; n++) await it.pass(20);
      assert.equal(host.refuseShared, undefined, "it was stopped");
      if (other) {
        delete other.view.inbox.fromHome;
        inbox.fromHome = () => {};
      }
      if (next.includes("started")) await it.starts();
      await it.pass(3000);
      assert.deepEqual([stillDown(), notes()], [[], ["A x\ny"]]);
    }));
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
