// What you type while a panel starts over goes to a box that stands in, and after ten seconds without the real one that goes (last-key.mjs). Every letter is
// kept at once where its box would have it (`Standing` in shared/own-words.js), whatever that waits for, and also where Herdr closes before either.
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  becomes,
  closes,
  docNotes,
  hides,
  inDoc,
  inWindow,
  isThere,
  opens,
  slowBoard,
  stillDown,
  stopsNext,
} from "./last-key.mjs";
import { host } from "./fake-host.mjs";

const AWAY = 13_000,
  TEXT = "the new menu today and tell them about it after all of that is done ".repeat(9),
  // A key every `ms`, till there's no box to type in or `most` are in. Gives all that was typed.
  typesOn = async (it, typed, most, ms = 60) => {
    for (const letter of TEXT.slice(0, most)) {
      if (!it.keyboard) break;
      becomes(it, it.keyboard.box.value() + letter);
      typed += letter;
      await it.pass(ms);
    }
    return typed;
  };
// Every way they're kept, each once: with their question, by themselves while that isn't asked, with a request, or for a sidebar that's still to take them.
const kept = () => {
  const { said, wrote } = host.state.shared["tc.side.answers"] ?? {},
    { drafts } = host.state.shared["tc.asks.words"] ?? {};
  return [
    ...new Set([
      ...[...Object.values(said ?? {}), ...(wrote ?? [])].map(({ note }) => note),
      ...[...Object.values(drafts ?? {}), ...stillDown()].map(({ words }) => words),
    ]),
  ].filter(Boolean);
};

for (const [name, place, panel, more] of [
  ["the Inbox", "question 10", "side", { home: false }],
  ["the Inbox", "request 1", "side", { home: false }],
  ["Home", "question 10", "docs", {}],
  ["the board", "request 1", "docs", { asBoard: true }],
])
  for (const isClosed of [false, true])
    test(`what you type for ${place} in ${name} is kept, though its box ${isClosed ? "isn't back yet as Herdr closes" : "never comes back"}`, () =>
      inWindow(async (it, page) => {
        await opens(it, page, place, panel);
        becomes(it, "Ship ");
        await it.pass(1500);
        const { readTextFile } = host.state,
          until = it.now + AWAY;
        // What it's about is gone from the board and the log, as far as anyone can read.
        host.state.readTextFile = async (path) =>
          it.now > until || !/\/board\.md$|\.jsonl$/.test(path)
            ? readTextFile(path)
            : path.endsWith(".md")
              ? "## Needs you\n\n## Workers\n"
              : "";
        for (const kept of [globalThis.tcTold?.by, globalThis.tcKept?.facts]) kept?.clear();
        await it.starts();
        await it.pass(20);
        const typed = await typesOn(it, "Ship ", isClosed ? 40 : TEXT.length);
        assert.ok(isClosed || (typed.length > 100 && typed.length < TEXT.length), `${typed.length} letters`);
        if (isClosed) await it.starts({ restart: true });
        await it.pass(20_000);
        assert.deepEqual(kept(), [typed]);
      }, more));

test("what you type in a doc's question box is kept once as Herdr closes before the box is back, and in no other box", () =>
  inDoc(async (it, { disk, docs }) => {
    disk.ms = 9000;
    await it.starts();
    await it.pass(20);
    const typed = await typesOn(it, "Ship ", 20);
    disk.ms = 20;
    await it.starts({ restart: true });
    await it.pass(20_000);
    docs.view.show(docs.view.docs[0].key, docs.cx);
    await it.pass(1000);
    assert.deepEqual(docNotes(), [typed]);
    assert.equal(docs.view.answers.notes.values().next().value.input.value(), typed);
  }));
// Nothing opens by itself for words from before, also where an update comes before they were seen to.
test("words from before Herdr closed are kept with their question, reworded meanwhile, and open nothing", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "side");
    becomes(it, "Ship ");
    await it.pass(1500);
    slowBoard(it, 5000);
    await it.starts();
    await it.pass(20);
    const typed = await typesOn(it, "Ship ", 10),
      { readTextFile } = host.state;
    host.state.readTextFile = async (path) => {
      const said = await readTextFile(path);
      return path.endsWith("/board.md") ? said.replace("menu look", "the menu's look") : said;
    };
    await it.starts({ restart: true });
    await it.pass(500);
    await it.starts();
    await it.pass(15_000);
    assert.deepEqual([kept(), it.keyboard], [[typed], null]);
    assert.equal(page.by.side.view.inbox.answering.opened, null);
  }));
// A letter for a box that a press closed is for nobody, also after a restart.
test("what comes for a box after its words were sent isn't back after a restart", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "request 1", "side");
    becomes(it, "Ship");
    await it.pass(1500);
    await it.starts();
    await it.pass(20);
    const { own } = page.by.side.view.inbox.notes;
    for (let i = 0; i < 3000 && !own.back; i++) await it.pass(1);
    own.closeFor(own.namesOf(own.at.ask));
    becomes(it, "Ship t");
    await it.starts({ restart: true });
    await it.pass(12_000);
    assert.deepEqual(kept(), ["Ship"]);
  }));
// It can be changed in the other places that have it while this one starts over, and then both stay.
for (const [name, place, panel] of [
  ["the Inbox", "question 10", "side"],
  ["Home", "request 1", "docs"],
])
  for (const isClosed of [false, true])
    test(`what you type for ${place} in ${name} is kept once beside what came from elsewhere ${isClosed ? "as Herdr was closed" : "meanwhile"}`, () =>
      inWindow(async (it, page) => {
        await opens(it, page, place, panel);
        becomes(it, "Ship ");
        await it.pass(1500);
        slowBoard(it, 3000);
        if (place === "request 1") it.slowDisk(3000);
        await it.starts();
        await it.pass(5);
        while (!it.keyboard) await it.pass(1);
        const key = place === "request 1" ? "tc.asks.words" : "tc.side.answers",
          now = JSON.stringify(host.state.shared[key]);
        host.state.shared[key] = JSON.parse(now.replaceAll('"Ship "', '"Ship it"'));
        becomes(it, `${it.keyboard.box.value()}today`);
        if (isClosed) await it.starts({ restart: true });
        await it.pass(12_000);
        assert.deepEqual(kept(), ["Ship it\ntoday"]);
      }));

// Sent from the Inbox while Docs still waited for its box, whose words were as they had been before.
test("an answer you sent doesn't come back as a draft, though the tab it was typed in closed right after an update", () =>
  inWindow(async (it, page) => {
    const { docs } = page.by;
    await opens(it, page, "request 1", "docs");
    becomes(it, "Ship");
    await it.pass(1500);
    it.slowDisk(5000);
    await it.starts();
    await it.pass(20);
    becomes(it, "Ship t");
    it.closes(docs);
    await it.pass(500);
    await closes(["request 1"]);
    host.state.shared["tc.asks.words"] = { drafts: {}, pressed: [] };
    await it.starts();
    await it.pass(15_000);
    assert.deepEqual(kept(), []);
  }));
for (const place of ["question 10", "request 1"])
  test(`what you typed for ${place} is kept though you clicked in another box and a second update came, with its first save stopped`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, place, "side");
      becomes(it, "Ship");
      await it.pass(1500);
      slowBoard(it, 1500);
      it.slowDisk(1500);
      await it.starts();
      await it.pass(20);
      const { box } = it.keyboard;
      stopsNext(1, "refuseShared");
      becomes(it, "Ship today");
      delete host.refuseShared; // A request's box is back already, and keeps nothing yet.
      box.blur();
      await it.starts();
      await it.pass(15_000);
      assert.deepEqual(kept(), ["Ship today"]);
    }));
test("what you type without a pause is kept all but its last two seconds as Herdr closes", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "side");
    const typed = await typesOn(it, "", 60, 100);
    await it.starts({ restart: true });
    await it.pass(3000);
    const [now] = kept();
    assert.ok(typed.startsWith(now) && now.length > 30, `${now} of ${typed}`);
  }));
// A note can be changed on Home while your Inbox box has just come back.
test("the keyboard stays in a box whose words are changed elsewhere in the second after an update", () =>
  inWindow(async (it, page) => {
    for (const panel of ["side", "docs"]) {
      await opens(it, page, "request 1", panel);
      becomes(it, "Ship");
      await it.pass(1500);
      await it.starts();
      for (let i = 0; i < 3000 && !isThere(it); i++) await it.pass(1);
      for (const ms of [0, 5, 20, 100, 400]) {
        host.state.shared["tc.asks.words"] = { drafts: { 1: { words: `Theirs ${panel} ${ms}`, at: 1 } }, pressed: [] };
        it.isDirty = true;
        await it.pass(ms + 40);
        assert.ok(isThere(it), `${panel} after ${ms}`);
      }
      it.keyboard.box.blur();
      await it.pass(1500);
    }
  }));
// The sidebar takes what was written down after ten seconds, though its window isn't drawn, and the box comes back only as it is.
test("what you type on is kept once though your window was minimized for a while as it started over", () =>
  inWindow(async (it, page) => {
    const { side } = page.by;
    await opens(it, page, "question 10", "side");
    becomes(it, "Ship ");
    await it.pass(1500);
    slowBoard(it, 600);
    await it.starts();
    await it.pass(20);
    becomes(it, "Ship the me");
    const back = hides(side);
    await it.pass(12_000);
    back();
    it.isDirty = true;
    await it.pass(2500);
    if (!isThere(it)) await opens(it, page, "question 10", "side");
    becomes(it, "Ship the menu");
    await it.pass(3000);
    assert.deepEqual(kept(), ["Ship the menu"]);
  }));
// It's drawn with the words from before for one frame then, or it'd lose the keyboard.
for (const how of ["Enter", "Send"])
  test(`${how} sends nothing in the frame a box still shows what it said before it was changed elsewhere`, () =>
    inWindow(async (it, page) => {
      await opens(it, page, "question 10", "side");
      becomes(it, "Ship");
      await it.pass(3000);
      const changed = JSON.stringify(host.state.shared["tc.side.answers"]).replaceAll('"Ship"', '"Do NOT ship"');
      host.state.shared["tc.side.answers"] = JSON.parse(changed);
      for (const panel of it.panels) panel.isDirty = true;
      it.draw();
      assert.equal(it.keyboard.box.value(), "Ship");
      if (how === "Enter") await it.enter();
      else await it.press(it.all(({ id, on }) => /^send-/.test(id ?? "") && on.on_click, page.by.side)[0]);
      await it.pass(8000);
      assert.deepEqual([page.by.got, kept()], [[], ["Do NOT ship"]]);
    }));
test("what's written down stays small however long you type on before the sidebar can take it", () =>
  inWindow(async (it, page) => {
    await opens(it, page, "question 10", "docs");
    const { readTextFile } = host.state,
      until = it.now + 9000;
    host.state.readTextFile = async (path) => {
      while (path.endsWith("/board.md") && it.now < until) await new Promise((resolve) => it.after(100, resolve));
      return readTextFile(path);
    };
    for (const known of [globalThis.tcTold?.by, globalThis.tcKept?.facts]) known?.clear();
    await it.starts();
    await it.pass(20);
    const sizes = [];
    for (let i = 0; i < 80; i++) {
      becomes(it, `${it.keyboard.box.value()}x`);
      await it.pass(100);
      sizes.push(stillDown()[0]?.tried?.length ?? 0);
    }
    assert.ok(Math.max(...sizes) <= 40, `${Math.max(...sizes)} tries`);
    await it.pass(9000);
    assert.deepEqual([kept(), stillDown()], [["x".repeat(80)], []]);
  }));
