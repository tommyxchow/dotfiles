import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { findAll, host, text } from "../../test/fake-host.mjs";
import { gitAt } from "../../test/git.mjs";
import { tempFolder } from "../../test/temp-folder.mjs";
import {
  setup,
  URL_OF,
  root,
  shas,
  delayed,
  open,
  press,
  ABOVE,
  go,
  escape,
  listed,
  type,
} from "../../test/focus-view.fixture.mjs";

setup();

test("words whose keeping failed once are still there after another pull request", async () => {
  for (const isAtRest of [true, false]) {
    const it = await open();
    await type(it, "half a thought");
    const { shared } = host.state;
    let fails = 1;
    host.state.shared = new Proxy(shared, {
      set(all, key, value) {
        if (String(key).endsWith("#drafts") && fails-- > 0) throw new Error("full");
        all[key] = value;
        return true;
      },
    });
    if (isAtRest) it.panel.keepDraft();
    await go(it, { pull: ABOVE });
    await go(it, { pull: URL_OF });
    await listed(it);
    assert.equal(it.panel.draft, "half a thought", `${isAtRest}`);
  }
});

test("a pull request written with other capitals is the same one", async () => {
  const it = await open();
  await type(it, "half a thought");
  await go(it, { pull: URL_OF.replace("ada", "Ada").replace("https", "http") });
  await listed(it);
  assert.equal(it.panel.draft, "half a thought");
});

test("an edit is saved and the comment set aside for it waits", async () => {
  for (const words of ["first, and more", ""]) {
    const it = await open(),
      { panel, cx } = it;
    await type(it, "first");
    panel.addComment(cx);
    const on = await type(it, "a new one", 1);
    panel.keepDraft();
    panel.editComment(panel.pending()[0].id, cx);
    panel.setDraft(words);
    panel.typedAt = Date.now();
    await go(it, { pull: ABOVE });
    await go(it, { pull: URL_OF });
    await listed(it);
    assert.equal(panel.pending()[0].text, words || "first"); // As in another folder, an edit is saved, unless it's empty.
    assert.equal(panel.draft, "a new one");
    assert.deepEqual(panel.draftLines(panel.sel), on);
  }
});

test("a comment stays on its own lines while another change shows the same words further down", async () => {
  const it = await open(),
    { panel, cx } = it;
  await type(it, "why the newest?");
  panel.addComment(cx);
  const was = panel.pending();
  assert.equal(was[0].at, shas.head);
  for (const other of [{ pull: ABOVE }, { compare: "branch", pull: null }]) {
    await go(it, other);
    await listed(it);
    assert.deepEqual(panel.pending(), was);
  }
});

test("the same one pressed again puts words set aside before Escape is pressed", async () => {
  for (const over of [{}, { path: "src/net/socket.ts" }])
    for (const isWhole of [false, true]) {
      const it = await open(),
        { panel, cx } = it;
      if (isWhole) panel.wholeFile("src/chat/merge.ts", 3, cx);
      await it.settle();
      await type(it, "half a thought");
      panel.keepDraft();
      await go(it, over);
      assert.equal(panel.view(), "reader");
      escape(it);
      assert.equal(panel.drafts()[0]?.words, "half a thought");
      if (host.state.shared["tc-changes.shown"]) escape(it);
      assert.ok(!host.state.shared["tc-changes.shown"]);
    }
});

test("what was typed since in another copy isn't written over", async () => {
  const it = await open(),
    { panel } = it;
  await type(it, "why the newest?");
  panel.keepDraft();
  const key = Object.keys(host.state.shared).find((name) => name.endsWith("#drafts")),
    [kept] = host.state.shared[key];
  host.state.shared[key] = [{ ...kept, words: "why the newest? and more" }];
  await go(it, { pull: ABOVE });
  assert.equal(host.state.shared[key][0].words, "why the newest? and more");
  await go(it, { pull: URL_OF });
  assert.equal(panel.draft, "why the newest? and more");
});

test("Escape in Reader never drops words whose box isn't there", async () => {
  const it = await open(),
    { panel, cx } = it;
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await type(it, "half a thought");
  panel.keepDraft();
  panel.showView("reader", cx);
  await it.settle();
  escape(it);
  assert.equal(panel.draft, "half a thought");
  assert.equal(panel.drafts().length, 1);
});

test("one that was opened in a tab shows there, and goes when a session is picked", async () => {
  const it = await open({ from: { compare: "pull", pull: URL_OF } });
  assert.match(text(it.draw()), /Merged chats/);
  it.panel.pin(null, it.cx);
  assert.equal(it.panel.options.compare, "branch");
  assert.doesNotMatch(text(it.draw()), /Merged chats|merge\.ts/);
});

test("a slow one holds up nothing that's gone to instead", async () => {
  const it = await open({ isUp: false }),
    { panel, cx } = it;
  writeFileSync(join(root, "loose.txt"), "x\n");
  try {
    panel.setOption("compare", "uncommitted", cx);
    await it.settle();
    panel.showView("list", cx);
    await it.settle();
    let answer;
    delayed.held = new Promise((done) => {
      answer = done;
    });
    press({ pull: ABOVE });
    it.draw();
    await new Promise((done) => setTimeout(done, 60));
    delete host.state.shared["tc-changes.shown"];
    assert.doesNotMatch(text(it.draw()), /No uncommitted changes/);
    for (let i = 0; i < 100 && !panel.files.length; i++) await new Promise((done) => setTimeout(done, 20));
    assert.deepEqual([panel.files.map(({ path }) => path), panel.loading], [["loose.txt"], false]);
    answer();
    await it.settle();
    assert.equal(panel.files.length, 1);
  } finally {
    delayed.held = null;
    rmSync(join(root, "loose.txt"));
  }
});

test("a session keeps the view it was left in, whatever a whole file was looked at from", async () => {
  const mine = { compare: "pull", pull: URL_OF, target: "t1" };
  const it = await open({ isUp: false }),
    { panel, cx } = it;
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await go(it, mine);
  await go(it, null);
  assert.equal(panel.view(), "reader");
  panel.showView("list", cx);
  await it.settle();
  await go(it, mine);
  assert.equal(panel.view(), "reader");
  panel.wholeFile("src/chat/merge.ts", 3, cx);
  await it.settle();
  await go(it, null);
  assert.equal(panel.view(), "list");
});

test("a whole file looked at from Reader ends once you're at another session, whose first press on Reader opens it", async () => {
  const other = tempFolder("focus-view-other-").replaceAll("\\", "/");
  await gitAt(other, "init", "-q", "-b", "main");
  writeFileSync(join(other, "a.txt"), "one\n");
  for (const cwd of [other, root]) {
    const it = await open({ isUp: false }),
      { panel, cx } = it,
      at = async (terminal, cwd) => {
        host.state.focused = { terminal, cwd };
        it.draw();
        await it.settle();
      };
    host.state.terminals = [...host.state.terminals, { ...host.state.terminals[0], address: "t2", cwd, name: "b" }];
    await at("t2", cwd);
    panel.showView("list", cx);
    await it.settle();
    await at("t1", root);
    panel.wholeFile("src/chat/merge.ts", 3, cx);
    await it.settle();
    assert.deepEqual([panel.view(), panel.options.wholeFile], ["list", true]);
    await at("t2", cwd);
    assert.deepEqual([panel.view(), panel.options.wholeFile], ["list", false], "in List as it was left");
    panel.showView("reader", cx);
    assert.equal(panel.view(), "reader");
    await it.settle();
    await at("t1", root);
    assert.equal(panel.view(), "reader", "where the look at the whole file began");
  }
});

test("Escape still closes it once the session a whole file was looked at from has ended", async () => {
  const it = await open({ isUp: false });
  await go(it, { compare: "branch", pull: null, target: "t1" });
  it.panel.wholeFile("src/chat/merge.ts", 3, it.cx);
  await it.settle();
  host.state.terminals = [];
  for (let i = 0; i < 2; i++) {
    escape(it);
    await it.settle();
  }
  assert.ok(!host.state.shared["tc-changes.shown"]);
});

test("the last of several quick presses is what shows", async () => {
  for (const ms of [0, 5, 20]) {
    const it = await open(),
      pause = () => new Promise((done) => setTimeout(done, ms));
    for (const next of [{ pull: ABOVE }, { compare: "uncommitted", pull: null }, { compare: "pull", pull: ABOVE }]) {
      press(next);
      it.draw();
      await pause();
    }
    await it.settle();
    assert.match(text(it.draw()), /The one above/);
    assert.doesNotMatch(text(it.draw()), /Merged chats/);
  }
});

test("a line can't hold up the panel, however its quotes are written", async () => {
  const { namesOn } = await import("./deeper.js"),
    from = performance.now();
  namesOn(`'${"\\".repeat(60)}`);
  namesOn(`'${"\\a".repeat(20_000)}`);
  namesOn("'".repeat(50_000) + "a".repeat(50_000));
  assert.ok(performance.now() - from < 200);
  assert.deepEqual(namesOn(`const kept = mergeChats("older \\"one\\"", newer) // byNewest`), [
    "mergeChats",
    "newer",
    "kept",
  ]);
});

test("every row has an id of its own", async () => {
  const it = await open();
  it.panel.reader.toggle("rest", it.cx);
  const ids = findAll(it.draw(), (node) => node.elementId).map((node) => node.elementId);
  assert.deepEqual(
    ids.filter((id, i) => ids.indexOf(id) !== i),
    [],
  );
});
