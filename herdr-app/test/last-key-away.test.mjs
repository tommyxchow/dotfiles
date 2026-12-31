// What you type in a doc's question box or comment while Docs starts over and the doc is gone, asks nothing or can't be read, for a moment or for long. In a
// file of its own for the memory it takes (last-key.mjs).
import assert from "node:assert/strict";
import { test } from "node:test";
import { TEXT, becomes, docNotes, hides, inADoc, inDoc, inWindow, typesOn } from "./last-key.mjs";
import { host } from "./fake-host.mjs";

for (const [how, away, isAsked] of [
  ["can't be read for a while", { fails: true }, true],
  ["is gone for a while", { text: null }, true],
  ["doesn't ask it any more", { text: "# Pick a font\n\nVerdict: good, nothing for you\n" }, false],
])
  test(`what you type in a doc's question box is kept, though the doc ${how}`, () =>
    inDoc(async (it, { disk, opensDoc }) => {
      const was = { ...disk };
      Object.assign(disk, away);
      await it.starts();
      await it.pass(20);
      const typed = await typesOn(it, "Ship ");
      assert.ok(typed.length > 100, `the keyboard stays for ten seconds, and ${typed.length} letters came`);
      await it.pass(3000);
      assert.deepEqual(docNotes(), [typed]);
      if (!isAsked) return;
      await it.pass(20_000);
      Object.assign(disk, was);
      await it.starts();
      await it.pass(4000);
      await opensDoc();
      assert.equal(it.keyboard.box.value(), typed, "and is in its box again");
    }));

for (const [how, away] of [
  ["is gone", { text: null }],
  ["doesn't ask it", { text: "# Pick a font\n\nVerdict: good, nothing for you\n" }],
])
  for (const isComment of [false, true])
    for (const ms of [1500, 6000])
      test(`what you type in a doc's ${isComment ? "comment" : "question box"} goes on in it where the doc ${how} for ${ms} ms`, () =>
        inDoc(async (it, { disk, docs }) => {
          const was = { ...disk };
          Object.assign(disk, away);
          it.after(ms, () => {
            Object.assign(disk, was);
            docs.view.load(docs.cx); // As Docs hears of it.
          });
          await it.starts();
          await it.pass(20);
          const page = docs.view.here(),
            typed = await typesOn(it, "Ship ");
          assert.equal(typed.length, "Ship ".length + TEXT.length, "the keyboard went along");
          await it.pass(3000);
          assert.deepEqual([it.keyboard.box.value(), isComment ? comments() : docNotes()], [typed, [typed]]);
          assert.ok(docs.view.doc(), `the doc is on screen, not ${docs.view.here()}, from ${page}`);
        }, isComment));

const comments = () =>
  Object.values(host.state.shared["tc.docs.comments"] ?? {}).flatMap(({ drafts, list }) =>
    [...drafts, ...list].map(({ text }) => text),
  );
// A second doc, which is there while the first is gone.
const OTHER = "/fake/home/.claude/plans/other.md",
  addsOther = (it) => {
    const { exec, readTextFile } = host.state,
      text = "# Other thing\n\nVerdict: good, nothing for you\n\nSome words here.\n\nAnd more of them there.\n";
    host.state.exec = async (command, ...more) => {
      const said = await exec(command, ...more);
      if (command === "node" || said?.stdout === undefined) return said;
      return {
        ...said,
        stdout: [said.stdout, `${it.now - 90_000} ${text.length} ${OTHER}`].filter(Boolean).join("\n"),
      };
    };
    host.state.readTextFile = async (path) => (path === OTHER ? text : readTextFile(path));
  };
for (const isComment of [false, true])
  test(`what you type in a doc's ${isComment ? "comment" : "question box"} leaves the comment you begin in another doc while that one is gone`, () =>
    inDoc(async (it, { disk, docs }) => {
      addsOther(it);
      const was = { ...disk };
      disk.text = null;
      it.after(4000, () => {
        Object.assign(disk, was);
        docs.view.load(docs.cx);
      });
      await it.starts();
      await it.pass(20);
      const typed = await typesOn(it, "Ship ", 10),
        { view, cx } = docs;
      view.show(OTHER, cx);
      cx.notify();
      await it.pass(300);
      view.comments.open(view.doc(), 1);
      cx.notify();
      await it.pass(100);
      const more = await typesOn(it, "", 60);
      assert.equal(more.length, 60, "the keyboard stayed there");
      await it.pass(12_000);
      assert.equal(view.doc().path, OTHER);
      assert.deepEqual(
        [docNotes(), comments().sort()],
        isComment ? [["Ship "].slice(1), [typed, more].sort()] : [[typed], [more]],
      );
    }, isComment));
for (const [goes, to] of [
  ["another page", "home"],
  ["the list of docs", null],
])
  test(`a doc's question box that waits for its question gives the keyboard back where you go to ${goes}`, () =>
    inDoc(async (it, { disk, docs }) => {
      disk.text = "# Pick a font\n\nVerdict: good, nothing for you\n";
      await it.starts();
      await it.pass(20);
      const typed = await typesOn(it, "Ship ", 5);
      docs.view.show(to, docs.cx);
      docs.cx.notify();
      await it.pass(500);
      assert.ok(!it.keyboard || !it.boxes.some(({ box }) => box === it.keyboard.box));
      await it.pass(12_000);
      assert.deepEqual([docNotes(), docs.view.here()], [[typed], to]);
    }));
// The second tab's page starts on its own doc, and takes the wait over once you turn to it.
test("a comment whose doc is gone leaves the one you begin in another tab's doc", () =>
  inDoc(async (it, { disk, docs }) => {
    addsOther(it);
    const { state } = host;
    state.panes = [...state.panes, { pane: "p3", tab: "t2", mod: "tc-docs" }];
    state.spaces = state.spaces.map((space) => ({ ...space, tabs: [...space.tabs, { id: "t2", name: "2" }] }));
    const other = await it.add(async (cx, load) => {
      const { default: Docs } = await load("mods/tc-docs/main.js"),
        page = new Docs();
      page.init(null, cx);
      page.isIn("p3");
      return Object.assign(page, { width: 1490, height: 1000 });
    });
    await it.pass(3000);
    other.view.show(OTHER, other.cx, true);
    await it.pass(500);
    const shows = hides(other),
      was = { ...disk };
    docs.view.comments.input.focus();
    docs.cx.notify();
    await it.pass(300);
    disk.text = null;
    it.after(5000, () => {
      Object.assign(disk, was);
      for (const { view, cx } of [docs, other]) view.load(cx);
    });
    await it.starts();
    await it.pass(20);
    const typed = await typesOn(it, "Ship ", 10);
    other.view.show(OTHER, other.cx, true);
    hides(docs);
    shows();
    state.focused = { tab: "t2", pane: "p3" };
    it.isDirty = true;
    await it.pass(400);
    other.view.comments.open(other.view.doc(), 1);
    other.cx.notify();
    await it.pass(100);
    const more = await typesOn(it, "", 60);
    assert.equal(more.length, 60, "the keyboard stayed there");
    await it.pass(12_000);
    assert.deepEqual([other.view.here(), comments().sort()], [OTHER, [typed, more].sort()]);
  }, true));

test("what you type in a comment is kept, though its doc is gone for a while", () =>
  inWindow(async (it, page) => {
    const { disk, opensDoc } = await inADoc(it, page, true);
    await opensDoc();
    becomes(it, "Ship ");
    await it.pass(1500);
    disk.text = null;
    await it.starts();
    await it.pass(20);
    const typed = await typesOn(it, "Ship ");
    assert.ok(typed.length > 100, `${typed.length} letters came`);
    await it.pass(3000);
    assert.deepEqual(comments(), [typed]);
  }));
