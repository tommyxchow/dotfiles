// Follow words by comment id, independently of the editor showing them. RUNS=30000
// exercises both window counts; SEED replays a failure. See last-comment for keyboard handoff.
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../random.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { TextareaState } from "./fake-modules/gpui-base.mjs";
import { KEY, OTHER, kept, open, settle } from "./doc-page.mjs";
import {
  ANSWERS,
  CKEY,
  Comments,
  MOVED,
  cx,
  dc,
  describeStep,
  followMoves,
  keyNow,
  kinds,
  mark,
  mkDoc,
  replay,
  say,
  sidebarMove,
  store,
} from "./comment-saves.fixture.mjs";

let clock = 1_800_000_000_000;
const { THREADS } = await loadMod("../shared/doc-threads.js");
const { keeps, goAlong } = await loadMod("tc-docs/keeps.js");
const { nameOfAsked } = await loadMod("../shared/one-box.js");
function begin({ close = false } = {}) {
  host.reset({ shared: {} });
  const doc = mkDoc("~/a.md", "a"),
    c = new Comments();
  c.ready(doc);
  const type = (text, page = c) => {
    page.input.set_value(text);
    page.input.listeners.change({}, cx);
  };
  c.open(doc, 2);
  type("Original words");
  if (close) c.shut(true);
  else c.add(doc);
  const [saved] = dc.unsentOn(doc);
  c.edit(doc, saved.id);
  return { doc, c, type, saved, id: saved.id };
}
function interrupt(hook, act, at = 1) {
  host[hook] = (key) => {
    if (key === CKEY && --at === 0) throw new Error("write stopped");
  };
  try {
    assert.throws(act, /write stopped/);
  } finally {
    delete host[hook];
  }
}
const invoice = "The whole paragraph I wrote about the invoice";
const erasures = {
  backspace: Array.from({ length: invoice.length }, (_, i) => invoice.slice(0, -1 - i)),
  cut: [""],
  "select all and type": ["a", ""],
  "paste over": ["The pasted version", ""],
  "two stray letters": ["", "u", "um", "u", ""],
  "box undo halfway": ["The whole", "The", "The whole", ""],
  "wrong dictation": ["", "Some wrong phrase", ""],
  "type after deleting": ["The", "The x", ""],
};
for (const [how, changes] of Object.entries(erasures)) {
  test(`leaving the page after ${how} keeps the saved words without Undo`, async () => {
    const page = await open();
    await page.write("First", invoice);
    const saved = structuredClone(kept().list[0]),
      { id } = saved;
    await page.click(`edit-${id}`);
    for (const words of changes) page.type(words);
    page.docs.show(OTHER, page.cx);
    page.docs.show(KEY, page.cx);
    await settle(4);
    assert.equal(page.has(`undo-${id}`), null);
    assert.deepEqual(page.docs.comments.take(page.docs.doc()), [saved]);
  });
  test(`walk saved words through ${how} with a save, reload or leave between changes`, () => {
    const steps = [{ action: "open" }, { action: "type", words: invoice }, { action: "add" }, { action: "open" }];
    for (const action of ["save", "restart", "reopen"]) {
      const path = [...steps];
      for (const [i, words] of changes.entries()) {
        path.push(words ? { action: "type", words } : { action: "clear", words });
        if (i === Math.floor((changes.length - 1) / 2)) {
          path.push({ action });
          if (action !== "save") path.push({ action: "open" });
        }
      }
      path.push(
        { action: "leave" },
        { action: "undo" },
        { action: "open" },
        { action: "cancel" },
        { action: "remove" },
        { action: "undo" },
      );
      for (let n = 1; n <= path.length; n++) {
        const { faults } = replay(
          "saved",
          1,
          path.slice(0, n).map((step) => ({ ...step, who: 0 })),
        );
        assert.deepEqual(faults, [], `${action}, step ${n}: ${faults.join("; ")}`);
      }
    }
  });
}
test("a second refused move write cannot restore the last comment removed between attempts", () => {
  const { doc, c, id } = begin();
  host.state.shared["tc.docs.listed"] = { [doc.key]: doc.hash };
  const next = { ...doc, key: "~/retry.md" };
  const move = () => followMoves([next]);
  interrupt("refuseShared", move);
  c.remove(doc, id);
  interrupt("refuseShared", move);
  move();
  assert.equal(keyNow(doc.key), next.key);
  assert.deepEqual(dc.unsentOn(next), []);
  delete globalThis.tcComments;
  assert.deepEqual(new Comments().take(next), []);
});
for (const cache of ["cached", "refreshed"])
  for (const where of ["same doc", "other doc"])
    test(`an older copy cannot remove a comment just added here: ${cache}, ${where}`, () => {
      const { doc, c, type } = begin();
      c.shut();
      const stale = structuredClone(host.state.shared[CKEY]);
      c.open(doc, 1);
      type("Just added");
      const id = c.box.id;
      c.add(doc);
      const elsewhere = where === "same doc" ? doc : mkDoc("~/else.md", "else");
      host.state.copies = true;
      dc.allComments();
      stale[doc.key].drafts = [{ id: "zz", on: store.anchorOf(doc, 3), text: "Old engine's last letters" }];
      host.state.shared[CKEY] = stale;
      if (cache === "refreshed") dc.refreshComments();
      c.open(elsewhere, 3);
      type("More");
      dc.saveComments(true);
      host.state.copies = false;
      assert.equal(host.state.shared[CKEY][doc.key].list.find((c) => c.id === id)?.text, "Just added");
      const docs = where === "same doc" ? [doc] : [doc, elsewhere];
      const words = docs
        .flatMap((d) => new Comments().take(d))
        .map((c) => c.text)
        .sort();
      assert.deepEqual(words, ["Just added", "More", "Old engine's last letters", "Original words"]);
      c.remove(doc, id);
      c.open(doc, 1);
      type("Later");
      c.keep();
      delete globalThis.tcComments;
      assert.ok(!dc.commentsOn(doc).list.some((c) => c.id === id));
    });
// The outgoing engine writes directly to disk without invalidating the
// new one's cache. Walk both writer orders, in the same doc and another.
for (const action of ["remove", "cancel"])
  for (const where of ["same doc", "other doc"])
    for (const order of ["old first", "new first"])
      test(`walk an old engine ${action}, ${where}, ${order}`, () => {
        const { doc, c, id, type } = begin();
        if (action === "cancel") {
          type("Original words WRONG");
          c.keep();
        }
        const elsewhere = where === "same doc" ? doc : mkDoc("~/b.md", "b");
        if (where === "same doc") {
          c.shut();
          c.open(doc, 1);
          type("Keep this one");
          c.add(doc);
        }
        // Both engines inherited these comments before the swap.
        delete globalThis.tcComments;
        const other = new Comments();
        other.ready(elsewhere);
        other.open(elsewhere, 3);
        host.state.copies = true;
        dc.allComments();
        const outgoing = () => {
          const disk = structuredClone(host.state.shared[CKEY]);
          if (action === "remove" && where === "other doc") delete disk[doc.key];
          else if (action === "remove") disk[doc.key].list = disk[doc.key].list.filter((c) => c.id !== id);
          else disk[doc.key].drafts = disk[doc.key].drafts.filter((d) => d.id !== id);
          host.state.shared[CKEY] = disk;
        };
        if (order === "old first") outgoing();
        type("Elsewhere", other);
        if (order === "new first") outgoing();
        dc.saveComments(true);
        host.state.copies = false;
        delete globalThis.tcComments;
        const expected = action === "cancel" ? ["Original words"] : [];
        if (where === "same doc") expected.push("Keep this one");
        const docs = where === "same doc" ? [doc] : [doc, elsewhere];
        assert.deepEqual(
          docs.flatMap((d) => new Comments().take(d).map((c) => c.text)),
          [...expected, "Elsewhere"],
        );
      });
test("a comment not saved yet goes along with two moves, past a path that has another doc's", () => {
  const { doc, type } = begin(),
    there = "~/between.md",
    to = "~/end.md";
  dc.commitComments({
    ...dc.allComments(),
    [there]: { list: [{ id: "theirs", on: { kind: "doc" }, text: "Of another doc", at: 1 }], drafts: [], gone: [] },
  });
  dc.saveComments(true);
  type("Original words and more");
  sidebarMove(doc.key, there);
  sidebarMove(there, to);
  dc.refreshComments();
  dc.saveComments(true);
  assert.deepEqual(
    host.state.shared[CKEY][to].drafts.map((d) => d.text),
    ["Original words and more"],
  );
});
test("an Inbox still showing the old path cannot send a comment erased after the move", () => {
  const { doc, c, id } = begin(),
    next = { ...doc, key: "~/changed.md" };
  sidebarMove(doc.key, next.key);
  c.remove(next, id);
  assert.deepEqual(dc.unsentOn(doc), []);
});
for (const how of ["add", "timer"])
  test(`the ${how} sees a move by another engine while the old path is cached`, () => {
    const { doc, c, type } = begin(),
      to = "~/new-name.md";
    host.state.copies = true;
    type("Original words here");
    sidebarMove(doc.key, to);
    if (how === "add") c.add(doc);
    else dc.saveComments(true);
    host.state.copies = false;
    delete globalThis.tcComments;
    assert.deepEqual(
      new Comments().take({ ...doc, key: to }).map((x) => x.text),
      ["Original words here"],
    );
  });
for (const action of ["add", "idle", "cancel", "remove", "clear"])
  test(`a sidebar rename carries the pending ${action} even before Docs sees it`, () => {
    const { doc, c, id, type } = begin(),
      next = { ...doc, key: "~/renamed.md" };
    type("Original words extended");
    if (action === "cancel" || action === "remove" || action === "clear") {
      c.keep();
      interrupt("refuseShared", () =>
        action === "clear" ? type("") : action === "cancel" ? c.cancel(doc) : c.remove(doc, id),
      );
    }
    sidebarMove(doc.key, next.key);
    if (action === "add") c.add(doc);
    else dc.saveComments(true);
    delete globalThis.tcComments;
    const page = new Comments();
    page.ready(next);
    const expected =
      action === "remove"
        ? []
        : [action === "cancel" || action === "clear" ? "Original words" : "Original words extended"];
    assert.deepEqual(
      page.take(next).map((x) => x.text),
      expected,
    );
    if (action === "clear") {
      page.undo(next, id);
      assert.deepEqual(
        page.take(next).map((x) => x.text),
        ["Original words"],
      );
    }
  });
test("a refused first draft save follows two moves even when neither path has anything on disk", () => {
  host.reset({ shared: {} });
  const doc = mkDoc("~/start.md", "a"),
    page = new Comments();
  page.ready(doc);
  page.open(doc, 2);
  page.input.set_value("Only in memory");
  page.input.listeners.change({}, cx);
  interrupt("refuseShared", () => page.keep());
  sidebarMove(doc.key, "~/next.md");
  sidebarMove("~/next.md", "~/end.md");
  dc.saveComments(true);
  delete globalThis.tcComments;
  assert.deepEqual(
    new Comments().take({ ...doc, key: "~/end.md" }).map((c) => c.text),
    ["Only in memory"],
  );
});
test("a refused Cancel reaches another window and the Inbox before a tick", () => {
  const { doc, c, type } = begin(),
    other = new Comments();
  type("Discard");
  c.keep();
  c.input.listeners.focus({}, cx);
  other.ready(doc);
  interrupt("refuseShared", () => c.cancel(doc));
  assert.deepEqual(
    dc.unsentOn(doc).map((x) => x.text),
    ["Original words"],
  );
  assert.deepEqual(
    other.take(doc).map((x) => x.text),
    ["Original words"],
  );
});
for (const hook of ["refuseShared", "afterShared"]) {
  test(`a second interruption before a redraw still sends only the accepted version: ${hook}`, () => {
    const { doc, c, type, id } = begin(),
      other = new Comments();
    other.ready(doc);
    other.edit(doc, id);
    interrupt(hook, () => type("Changed"));
    interrupt(hook, () => c.cancel(doc));
    assert.deepEqual(
      other.take(doc).map((x) => x.text),
      ["Original words"],
    );
    dc.saveComments();
    delete globalThis.tcComments;
    assert.deepEqual(
      dc.unsentOn(doc).map((x) => x.text),
      ["Original words"],
    );
  });

  test(`an older writer and a retry both keep their words after a stopped typing save: ${hook}`, () => {
    const { doc, c, type } = begin();
    type("Original words extended");
    c.keep();
    const before = structuredClone(host.state.shared[CKEY]);
    type("Original words extended here");
    interrupt(hook, () => c.keep());
    before[doc.key].drafts[0].text += " there";
    host.state.shared[CKEY] = before;
    dc.saveComments();
    delete globalThis.tcComments;
    const next = new Comments();
    next.ready(doc);
    assert.deepEqual(
      dc.commentsOn(doc).drafts.map((x) => x.text),
      ["Original words extended here", "Original words extended there"],
    );
  });
}
test("Add in the outgoing engine accepts its words and keeps the incoming editor's unfinished addition", () => {
  const { doc, c, type, saved } = begin();
  type("Original words extended");
  c.keep();
  type("Original words extended here");
  host.state.shared[CKEY] = { [doc.key]: { list: [{ ...saved, text: "Original words extended there" }], drafts: [] } };
  c.keep();
  delete globalThis.tcComments;
  const next = new Comments();
  next.ready(doc);
  assert.equal(next.input.value(), "Original words extended here");
  next.cancel(doc);
  assert.deepEqual(
    dc.unsentOn(doc).map((x) => x.text),
    ["Original words extended there"],
  );
});
test("an older panel can extend a stopped write without repeating the words it just read", () => {
  const { doc, c, type } = begin();
  type("Original words extended");
  c.keep();
  type("Original words extended here");
  interrupt("afterShared", () => c.keep());
  const other = structuredClone(host.state.shared[CKEY]);
  other[doc.key].drafts[0].text += " there";
  host.state.shared[CKEY] = other;
  dc.saveComments();
  assert.deepEqual(
    c.take(doc).map((x) => x.text),
    ["Original words extended here there"],
  );
});
for (const action of ["close", "add", "send"])
  test(`${action} includes an older engine's last letters even while the read cache holds the previous draft`, () => {
    const { doc, c, type } = begin();
    type("Original words extended");
    c.keep();
    host.state.copies = true;
    type("Original words extended here");
    const other = structuredClone(host.state.shared[CKEY]);
    other[doc.key].drafts[0].text += " there";
    host.state.shared[CKEY] = other;
    if (action === "close") c.shut(true);
    else if (action === "add") c.add(doc);
    else
      assert.deepEqual(
        c.take(doc).map((x) => x.text),
        ["Original words extended here", "Original words extended there"],
      );
    delete globalThis.tcComments;
    host.state.copies = false;
    const { list, drafts } = dc.commentsOn(doc);
    assert.deepEqual(
      [...list, ...drafts].map((x) => x.text),
      ["Original words extended here", "Original words extended there"],
    );
  });
test("without a redraw Cancel in the page it was open in before takes nothing away in the one that has it now", () => {
  const { doc, c, type } = begin(),
    other = new Comments();
  type("Original words here");
  other.ready(doc);
  type("Original words here there", other);
  c.cancel(doc);
  assert.deepEqual(
    other.take(doc).map((x) => x.text),
    ["Original words here there"],
  );
});
test("without a redraw the other editor's next letter keeps both versions whole", () => {
  const { doc, c, type, id } = begin(),
    other = new Comments();
  other.ready(doc);
  other.edit(doc, id);
  type("Original words here");
  type("Original words there", other);
  assert.deepEqual(
    c.take(doc).map((x) => x.text),
    ["Original words here", "Original words there"],
  );
});
test("a late delivery of the erased version leaves its sent copy after leaving the empty editor", () => {
  const { doc, c, type, saved, id } = begin();
  type("");
  dc.commentsWent(doc, [saved], { at: 7, to: "t14" });
  c.shut();
  c.edit(doc, id);
  assert.equal(c.box.text, "Original words");
  assert.deepEqual(c.take(doc), []);
});
test("a refused Remove survives panel reload and the next tick saves it", () => {
  const { doc, c, id } = begin();
  interrupt("refuseShared", () => c.remove(doc, id));
  const other = new Comments();
  other.ready(doc);
  assert.deepEqual(other.waiting(doc), []);
  other.tick(doc);
  assert.equal(host.state.shared[CKEY][doc.key], undefined);
});
for (const hook of ["refuseShared", "afterShared"])
  test(`Remove in a cleared editor closes it and Undo restores the saved words: ${hook}`, () => {
    const { doc, c, id, type } = begin();
    type("Original words plus");
    type("");
    interrupt(hook, () => c.remove(doc, id));
    assert.equal(c.box, null);
    assert.deepEqual(new Comments().take(doc), []);
    c.undo(doc, id);
    assert.deepEqual(
      c.take(doc).map((x) => x.text),
      ["Original words"],
    );
  });
test("Undo stopped after restoring leaves no Undo when another window removes", () => {
  const { doc, c, id } = begin();
  c.remove(doc, id);
  interrupt("afterShared", () => c.undo(doc, id));
  new Comments().remove(doc, id);
  c.undo(doc, id);
  assert.deepEqual(c.take(doc), []);
});
test("a receipt for another comment saves a refused Cancel too", () => {
  const { doc, c, id, type, saved } = begin(),
    second = { ...saved, id: "other" };
  dc.keepComments(doc, { list: [saved, second] });
  type("Discard");
  c.keep();
  interrupt("refuseShared", () => c.cancel(doc));
  dc.commentsWent(doc, [second], { at: 12, to: "t14" });
  const { list, drafts } = host.state.shared[CKEY][doc.key];
  assert.deepEqual([list[0].id, list[1].sent, drafts], [id, 12, []]);
});
test("Close with unsaved letters writes once", () => {
  const { c, type } = begin();
  type("Original words plus");
  let writes = 0;
  host.afterShared = (key) => {
    if (key === CKEY) writes++;
  };
  try {
    c.shut(true);
  } finally {
    delete host.afterShared;
  }
  assert.equal(writes, 1);
});
for (const kind of ["saved", "sent", "new", "mark", "drawing"])
  test(`legacy closed ${kind} draft opens as accepted words or bare ink`, () => {
    const { doc, saved } = begin(),
      drawing = kind === "drawing",
      mark = kind === "mark",
      old = {
        ...saved,
        shut: true,
        id: mark ? "mark-not-old" : saved.id,
        text: mark ? "Not this" : drawing ? "" : "Revised",
        on: drawing ? { ...saved.on, spot: { ink: [[1, 2]] } } : saved.on,
      };
    host.reset({
      shared: {
        [CKEY]: {
          [doc.key]: {
            list: kind === "saved" ? [saved] : kind === "sent" ? [{ ...saved, sent: 7 }] : [],
            drafts: [old],
          },
        },
      },
    });
    const { list, drafts } = dc.commentsOn(doc);
    if (drawing)
      assert.deepEqual(
        drafts.map((d) => [d.on.spot.ink, d.shut]),
        [[old.on.spot.ink, undefined]],
      );
    else
      assert.deepEqual([list.map((c) => [c.text, c.was]), drafts], [[[old.text, kind === "sent" ? 7 : undefined]], []]);
  });
test("an older panel saving an open draft beside unsaved typing keeps both additions through an engine swap", () => {
  const { doc, c, type } = begin();
  type("Original words shared");
  c.keep();
  type("Original words shared here");
  const old = structuredClone(host.state.shared[CKEY]);
  old[doc.key].drafts[0].text += " there";
  host.state.shared[CKEY] = old;
  c.keep();
  delete globalThis.tcComments;
  const next = new Comments();
  next.ready(doc);
  assert.deepEqual(
    dc.commentsOn(doc).drafts.map((d) => d.text),
    ["Original words shared here", "Original words shared there"],
  );
});
for (const action of ["close", "add"])
  test(`a stop just after ${action} of an empty edit keeps the saved words`, () => {
    const { doc, c, type, id } = begin();
    type("Longer draft");
    type("");
    interrupt("afterShared", () => (action === "close" ? c.shut(true) : c.add(doc)));
    c.ready(doc);
    c.undo(doc, id);
    assert.equal(dc.unsentOn(doc).find((d) => d.id === id)?.text, "Original words");
  });
test("Undo can be tried again after a refused write", () => {
  const { doc, c, id } = begin();
  c.shut();
  c.remove(doc, id);
  interrupt("refuseShared", () => c.undo(doc, id));
  c.undo(doc, id);
  assert.equal(dc.unsentOn(doc).find((d) => d.id === id)?.text, "Original words");
});
for (const close of [false, true])
  test(`an old reply survives clearing and ${close ? "closing the replacement" : "Cancel"}`, () => {
    const { doc, c, type, id, saved } = begin();
    dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    type("Edited");
    c.add(doc);
    c.edit(doc, id);
    host.state.shared[THREADS] = { [id]: { replies: [{ at: Date.now() - 2 * 86400000, text: "Reply" }], seen: 1 } };
    type("");
    if (close) {
      type("Replacement");
      c.shut(true);
    }
    dc.forgetReplies();
    if (!close) c.cancel(doc);
    assert.equal(host.state.shared[THREADS][id]?.replies[0].text, "Reply");
  });
for (const action of ["Cancel", "Undo"])
  test(`${action} after reopening and clearing a draft that went never repeats it`, () => {
    const { doc, c, type, id, saved } = begin({ close: true });
    dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    type("");
    if (action === "Cancel") c.cancel(doc);
    else {
      c.shut(true);
      c.undo(doc, id);
    }
    assert.equal(dc.listOn(doc).find((d) => d.id === id)?.sent, 5);
    assert.deepEqual(c.take(doc), []);
  });
test("two receipts in reverse order still mark the restored version sent", () => {
  const { doc, c, type, id, saved } = begin();
  type("Next");
  const [next] = c.take(doc);
  c.edit(doc, id);
  type("");
  dc.commentsWent(doc, [next], { at: 5, to: "t14" });
  dc.commentsWent(doc, [saved], { at: 6, to: "t14" });
  c.cancel(doc);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.sent, 5);
});
test("an earlier receipt doesn't replace a different reopened original on Cancel", () => {
  const { doc, c, type, id, saved } = begin({ close: true });
  type("Second draft");
  c.shut(true);
  c.edit(doc, id);
  dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
  c.cancel(doc);
  const [back] = dc.unsentOn(doc);
  assert.deepEqual([back?.text, back?.was], ["Second draft", 5]);
});
test("clearing an older reopened record keeps its different original and the receipt date", () => {
  const { doc, c, type, id, saved } = begin({ close: true });
  // A previous build stored the receipt's text alongside the reopened draft.
  dc.keepComments(doc, {
    list: [{ ...saved, text: "Earlier words", sent: 5, to: "t14" }],
    drafts: [{ ...saved, shut: true }],
  });
  type("");
  c.cancel(doc);
  const [back] = dc.unsentOn(doc);
  assert.deepEqual([back?.id, back?.text, back?.was], [id, saved.text, 5]);
});
for (const action of ["clear", "type"])
  test(`after a close in the first window, ${action} and Cancel in the second keep the closed words`, () => {
    const { doc, c, type, id } = begin(),
      other = new Comments();
    type("Keep these words");
    c.keep();
    c.shut(true);
    other.ready(doc);
    other.edit(doc, id);
    type(action === "clear" ? "" : "More words", other);
    other.keep();
    other.cancel(doc);
    assert.equal(dc.unsentOn(doc).find((d) => d.id === id)?.text, "Keep these words");
  });
for (const stop of ["refuseShared", "afterShared"])
  test(`a stopped close or Undo can't leave a stale Undo over a later edit: ${stop}`, () => {
    const { doc, c, id, type } = begin();
    type("Longer");
    type("");
    if (stop === "refuseShared") {
      interrupt(stop, () => c.shut(true));
      c.shut(true);
      c.undo(doc, id);
    } else {
      c.shut(true);
      c.remove(doc, id);
      interrupt(stop, () => c.undo(doc, id));
    }
    c.ready(doc);
    c.edit(doc, id);
    type("Newest words");
    type("");
    c.shut(true);
    c.undo(doc, id);
    assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
  });
test("a refused clear leaves the saved words intact on retry", () => {
  const { doc, c, type, id } = begin();
  type("Original words and unsaved words");
  interrupt("refuseShared", () => type(""));
  c.keep();
  c.shut(true);
  c.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
});
test("a stopped Undo cannot override a later clear in another window", () => {
  const { doc, c, type, id } = begin();
  type("First draft");
  type("");
  c.shut(true);
  c.remove(doc, id);
  interrupt("afterShared", () => c.undo(doc, id));
  const other = new Comments();
  other.ready(doc);
  other.edit(doc, id);
  type("Last draft", other);
  type("", other);
  other.leave();
  c.ready(doc);
  c.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
});
for (const hook of ["refuseShared", "afterShared"])
  test(`close with unflushed typing retries the single write once: ${hook}`, () => {
    const { doc, c, type, id } = begin();
    type("Original words and more");
    interrupt(hook, () => c.shut(true));
    assert.equal(c.box.text, "Original words and more");
    c.shut(true);
    assert.deepEqual(
      dc.unsentOn(doc).map((d) => [d.id, d.text]),
      [[id, "Original words and more"]],
    );
  });
test("a receipt doesn't expire while another window can still Undo", (t) => {
  const { doc, c, id, saved } = begin();
  c.shut();
  c.remove(doc, id);
  const at = Date.now();
  dc.commentsWent(doc, [saved], { at, to: "t14" });
  t.mock.method(Date, "now", () => at + 2 * 86400000);
  new Comments().ready(doc);
  c.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.sent, at);
});
test("replacing the words then losing the page before blur never sends the old version", () => {
  const { doc, id, type } = begin();
  type("Entirely different");
  assert.deepEqual(dc.unsentOn(doc), []);
  const other = new Comments();
  other.ready(doc);
  assert.deepEqual(
    other.take(doc).map((d) => [d.id, d.text]),
    [[id, "Entirely different"]],
  );
});
test("a key on its way in the page that had a comment isn't lost where the other has just cleared it", () => {
  const { doc, c, type, id, saved } = begin(),
    other = new Comments();
  dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
  other.ready(doc);
  other.edit(doc, id);
  type("");
  type("Original wordsNext", other);
  assert.deepEqual(
    other.take(doc).map((d) => d.text),
    ["Original wordsNext"],
  );
});
test("Send takes the saved words alongside other comments after an edit is emptied", () => {
  const { doc, c, type, id } = begin();
  c.open(doc, 3);
  type("Other");
  c.add(doc);
  c.edit(doc, id);
  type("Longer draft");
  type("");
  assert.deepEqual(
    c.take(doc).map((d) => d.text),
    ["Original words", "Other"],
  );
  assert.deepEqual(dc.commentsOn(doc).drafts, []);
  const other = new Comments();
  other.ready(doc);
  other.edit(doc, id);
  other.cancel(doc);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
});
test("Cancel in the other window keeps a draft closed by hand", () => {
  const { doc, c, type, id } = begin(),
    other = new Comments();
  type("Keep these words");
  c.keep();
  c.shut(true);
  other.ready(doc);
  other.edit(doc, id);
  other.cancel(doc);
  assert.equal(dc.unsentOn(doc).find((d) => d.id === id)?.text, "Keep these words");
});
for (const stop of [false, true])
  test(`Undo after moving and removing a comment keeps its late receipt, interrupted: ${stop}`, () => {
    const { doc, c, id, saved } = begin(),
      moved = mkDoc("~/moved.md", "a");
    c.shut();
    host.state.shared[MOVED] = { [doc.key]: moved.key };
    dc.keepComments(moved, dc.commentsOn(doc));
    c.ready(moved);
    c.remove(moved, id);
    const receipt = () => dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    if (stop) interrupt("afterShared", receipt);
    else receipt();
    c.undo(moved, id);
    assert.equal(dc.listOn(moved).find((d) => d.id === id)?.sent, 5);
  });
for (const kind of ["saved", "new", "sent", "mark"])
  test(`a refused Cancel of a ${kind} comment must leave a retry or keep the words out of Send`, () => {
    const { doc, c, type, id, saved } = begin();
    if (kind === "new" || kind === "mark") {
      c.shut();
      c.remove(doc, id);
      if (kind === "mark") mark(c, doc, "not", dc.markId("not") + "test");
      else c.open(doc, 3);
    }
    if (kind === "sent") dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    if (kind !== "mark") type("Changed");
    c.keep();
    interrupt("refuseShared", () => c.cancel(doc));
    c.ready(doc);
    if (c.box) c.cancel(doc);
    assert.deepEqual(
      c.take(doc).map((d) => d.text),
      kind === "saved" ? [saved.text] : [],
    );
  });
for (const hook of ["refuseShared", "afterShared"]) {
  for (const kind of ["saved", "new", "sent", "sent then cleared"])
    test(`Cancel after a stopped Close of a ${kind} comment: ${hook}`, () => {
      const { doc, c, type, id, saved } = begin();
      if (kind === "new") {
        c.remove(doc, id);
        c.open(doc, 3);
      } else if (kind.startsWith("sent")) {
        dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
        if (kind === "sent then cleared") type("");
      }
      const edited = c.box.id;
      type("Changed");
      c.keep();
      interrupt(hook, () => c.shut(true));
      c.ready(doc);
      assert.equal(c.box?.text, "Changed");
      c.cancel(doc);
      c.ready(doc);
      assert.deepEqual(
        c.take(doc).map((d) => [d.id, d.text]),
        kind === "saved" ? [[id, saved.text]] : [],
      );
      if (kind === "new") {
        c.undo(doc, edited);
        assert.deepEqual(
          c.take(doc).map((d) => [d.id, d.text]),
          [[edited, "Changed"]],
        );
      } else if (kind.startsWith("sent")) {
        c.edit(doc, id);
        assert.equal(c.box.text, saved.text);
      }
    });

  test(`Cancel keeps the original across an interrupted restore: ${hook}`, () => {
    const { doc, c, type, id } = begin();
    type("Longer");
    type("");
    type("Next");
    interrupt(hook, () => c.cancel(doc));
    const other = new Comments();
    other.ready(doc);
    if (other.box) other.cancel(doc);
    assert.deepEqual(
      dc.listOn(doc).map((d) => [d.id, d.text]),
      [[id, "Original words"]],
    );
  });
  test(`reloading while replacing sent words retries a stopped stand-in write once: ${hook}`, () => {
    const { doc, c, type, id, saved } = begin();
    dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    type("");
    c.input.listeners.focus({}, cx);
    const handoff = keeps.now.box.what();
    interrupt(hook, () => keeps.keeps(handoff, "Next", ""));
    keeps.keeps(handoff, "Next word", "");
    keeps.forget(c.input);
    assert.equal(dc.commentsOn(doc).drafts.find((d) => d.id === id)?.text, "Next word");
  });
}
test("an Undo row from the previous panel still restores the comment and its replies in order", () => {
  const { doc, c, saved, id } = begin();
  c.remove(doc, id);
  const along = ["one", "two"].map((text) => ({ ...saved, id: text, text, on: { ...saved.on, re: id }, sent: 3 }));
  const older = { comment: saved, before: [], along };
  globalThis.tcComments.now.undo.set(c.undoKey, [older]);
  c.undo(doc, id);
  assert.deepEqual(dc.commentsOn(doc).list, [saved, ...along]);
});
test("reloading while the Undo row is open lets both versions go without saving an Undo row", () => {
  const { doc, c, id, type } = begin();
  type("Unfinished rewrite");
  c.remove(doc, id);
  assert.equal(host.state.shared[CKEY][doc.key], undefined);
  delete globalThis.tcComments;
  const other = new Comments();
  other.ready(doc);
  other.undo(doc, id);
  assert.deepEqual(other.removed, []);
  assert.deepEqual(other.all(doc), []);
});
test("removing a comment in A keeps its Undo when B types over it and cancels", () => {
  const { doc, c: b, type, id } = begin(),
    a = new Comments();
  const draw = () => {
    for (const page of [a, b]) {
      page.ready(doc);
      page.look(doc);
    }
  };
  draw();
  a.remove(doc, id);
  draw();
  type("Hm");
  b.keep();
  draw();
  b.cancel(doc);
  draw();
  a.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
});
test("cancelling an untouched copy after removal cannot bring a sent comment back as unsent", () => {
  const { doc, c, id, saved } = begin(),
    other = new Comments();
  dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
  other.ready(doc);
  other.remove(doc, id);
  c.ready(doc);
  c.cancel(doc);
  c.undo(doc, id);
  assert.deepEqual(dc.unsentOn(doc), []);
  other.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.sent, 5);
});
test("the window that removed a sent comment can cancel a later edit and still Undo the removal", () => {
  const { doc, c, type, id, saved } = begin(),
    other = new Comments();
  dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
  other.ready(doc);
  other.remove(doc, id);
  type("Different words");
  other.ready(doc);
  other.edit(doc, id);
  other.cancel(doc);
  other.undo(doc, id);
  const [back] = dc.listOn(doc);
  assert.deepEqual([back?.id, back?.text, back?.sent], [id, saved.text, 5]);
});
test("a stopped Undo followed by a new clear leaves no Removed row", () => {
  const { doc, c, id, type } = begin();
  c.shut();
  c.remove(doc, id);
  interrupt("afterShared", () => c.undo(doc, id));
  c.ready(doc);
  c.edit(doc, id);
  type("Later words");
  type("");
  c.look(doc);
  assert.ok([...c.now.values()].flat().some((e) => e.box && !e.removed && e.c.id === id));
  c.shut();
  c.look(doc);
  assert.deepEqual(
    [...c.now.values()]
      .flat()
      .filter((e) => e.removed)
      .map((e) => e.c.text),
    [],
  );
  c.undo(doc, id);
  assert.equal(dc.listOn(doc).find((d) => d.id === id)?.text, "Original words");
});
test("cancelling a quick mark after another window left it takes it out of Inbox Send", () => {
  host.reset({ shared: {} });
  const doc = mkDoc("~/a.md", "a"),
    a = new Comments(),
    b = new Comments(),
    id = dc.markId("not") + "1";
  a.ready(doc);
  mark(a, doc, "not", id);
  b.ready(doc);
  b.open(doc, 3);
  a.ready(doc);
  a.edit(doc, id);
  a.cancel(doc);
  assert.deepEqual(dc.unsentOn(doc), []);
  a.undo(doc, id);
  assert.equal(dc.unsentOn(doc).find((d) => d.id === id)?.text, "Not this");
});
for (const action of ["click away", "send"])
  test(`after clearing a sent comment and ${action}, the pencil opens its words`, () => {
    const { doc, c, type, saved, id } = begin();
    dc.commentsWent(doc, [saved], { at: 5, to: "t14" });
    type("");
    if (action === "send") assert.deepEqual(c.take(doc), []);
    else c.open(doc, 3);
    c.edit(doc, id);
    assert.equal(c.box.text, saved.text);
  });
test("continuous typing reaches disk within two seconds of the first unsaved key", (t) => {
  let now = clock;
  t.mock.method(Date, "now", () => now);
  const { doc, c, type, saved } = begin();
  // A minute at five keys a second, with comments on 300 docs.
  for (let i = 1; i < 300; i++)
    host.state.shared[CKEY][`~/other${i}.md`] = { list: [{ ...saved, id: `other${i}` }], drafts: [] };
  host.state.copies = true;
  const times = [];
  let text = saved.text,
    pending,
    longest = 0,
    writes = 0;
  for (let i = 0; i < 300; i++) {
    now += 200;
    pending ??= now;
    text += i % 5 ? "a" : " ";
    const start = performance.now();
    type(text);
    times.push(performance.now() - start);
    c.tick(doc);
    dc.saveComments();
    if (host.state.shared[CKEY][doc.key].drafts[0]?.text === text) {
      writes++;
      pending = null;
    } else longest = Math.max(longest, now - pending);
  }
  now += 500;
  c.tick(doc);
  times.sort((a, b) => a - b);
  t.diagnostic(`${writes} saves in 60 seconds; key p95 ${times[284].toFixed(3)}ms, max ${times.at(-1).toFixed(3)}ms`);
  assert.ok(longest < 2000, `still waiting after ${longest}ms`);
  assert.equal(host.state.shared[CKEY][doc.key].drafts[0].text, text);
});
test("inserting four letters in the middle waits for a pause before saving", () => {
  const { doc, c, type, id } = begin();
  let writes = 0;
  host.afterShared = (key) => {
    if (key === CKEY) writes++;
  };
  try {
    for (const more of ["n", "ne", "new", "new "]) type(`Original ${more}words`);
    assert.equal(writes, 0);
    c.keep();
    assert.equal(writes, 1);
    assert.equal(dc.commentsOn(doc).drafts.find((d) => d.id === id)?.text, "Original new words");
  } finally {
    delete host.afterShared;
  }
});
for (const hook of ["afterShared", "refuseShared"])
  for (const words of ["Original words with more", "Replacement"])
    test(`Cancel after a stopped save keeps "${words}" out of Send: ${hook}`, () => {
      const { doc, c, type, id, saved } = begin();
      interrupt(hook, () => {
        type(words);
        c.keep();
      });
      c.cancel(doc);
      c.ready(doc);
      assert.deepEqual(
        c.take(doc).map((d) => [d.id, d.text]),
        [[id, saved.text]],
      );
    });
// Random continuations and the exhaustive walk use exactly the same oracle.
// Never reconstruct expectations from the saved record after a stop.
function run(seed, { two }) {
  const r = random(seed * 7919 + 13),
    pick = (xs) => xs[Math.floor(r() * xs.length)],
    count = two ? 2 : 1,
    kind = pick(kinds),
    steps = [];
  const { faults } = replay(kind, count, steps, (choices) => {
    if (steps.length === 60) return;
    const useful = choices.filter(
      (s) => !["reload", "reload both", "restart", "send", "inbox", "queue"].includes(s.action),
    );
    const choice = pick(useful.length && r() < 0.7 ? useful : choices);
    if (r() < 0.2) {
      choice.stop = r() < 0.5 ? "before" : "after";
      choice.nth = 1;
    }
    steps.push(choice);
  });
  return { bad: faults, trace: [kind, ...steps.map(describeStep)], cuts: steps.filter((s) => s.stop).length };
}
for (const two of [false, true])
  test(`comment saves in ${two ? "two windows" : "one window"}`, (t) => {
    t.mock.method(Date, "now", () => clock);
    const start = Number(process.env.SEED ?? 1),
      count = Number(process.env.RUNS ?? (process.env.SEED ? 1 : 80));
    const seeds = Array.from({ length: count }, (_, i) => start + i);
    if (!process.env.RUNS && !process.env.SEED)
      seeds.push(
        38600,
        39613,
        112,
        201,
        236,
        241,
        394,
        736,
        789,
        987,
        1690,
        2501,
        2858,
        3418,
        3724,
        5217,
        5351,
        7910,
        8165,
        9644,
        11313,
        11489,
        13411,
        15243,
        17057,
        20613,
        24039,
        7081576,
        7093202,
        7101154,
        7112484,
        7114529,
        7123416,
        7132606,
        8121279,
      );
    const examples = new Map();
    let failures = 0,
      cuts = 0;
    for (const seed of seeds) {
      const { bad, trace, cuts: stops } = run(seed, { two });
      cuts += stops;
      if (!bad.length) continue;
      if (process.env.WALK_TRACE === "1") console.log(JSON.stringify({ seed, two, bad, trace }));
      failures++;
      const reason = bad[0].split(" ")[0];
      if (!examples.has(reason)) examples.set(reason, `seed ${seed}: ${bad.join("; ")}\n${trace.join("\n")}`);
    }
    t.diagnostic(`${seeds.length} runs, ${cuts} stopped writes, ${failures} failures`);
    assert.equal(failures, 0, [...examples.values()].join("\n"));
  });
// Docs is loading again and a stand-in has the letters. Another window sees the doc move, and later another doc is written where it was.
for (const box of ["comment", "note"])
  for (const typesAsItMoves of [true, false])
    test(`a ${box} typed as Docs loads goes on with its doc, not with a new one at its old path${typesAsItMoves ? "" : ", also with no letter in between"}`, () => {
      const { doc, c, id } = begin(),
        { on, quote } = c.box,
        to = "~/sub/a.md",
        was = {
          page: doc.key,
          box,
          ...(box === "comment"
            ? { comment: { id, key: doc.key, on, quote, isNew: false } }
            : { key: "20 which", words: "draft", asked: null }),
        },
        left = { was, wrote: "draft", had: { words: "draft" }, input: TextareaState.new({ value: "draft" }) },
        its = box === "note" ? keeps.saver(left) : null,
        types = (words) => {
          left.had = { words };
          keeps.writes(left);
          if (its) {
            its.words = words;
            its.keep();
          }
        },
        says = (key) =>
          box === "note"
            ? host.state.shared[ANSWERS]?.[key]?.said["20 which"]?.note
            : dc.commentsOn({ key }).drafts[0]?.text;
      c.shut();
      left.its = its;
      keeps.now.left = left;
      followMoves([doc]);
      if (box === "comment") dc.keepComments(doc, { drafts: [{ id, on, quote, text: "draft", at: 1 }] });
      const moved = { ...doc, key: to };
      followMoves([moved]);
      if (typesAsItMoves) types("draft1");
      else goAlong();
      followMoves([moved, mkDoc(doc.key, "a", 2)]);
      assert.equal(keyNow(doc.key), doc.key);
      types("draft12");
      assert.deepEqual([says(to), says(doc.key)], ["draft12", undefined]);
      if (its)
        assert.ok(its.isFor([nameOfAsked({ path: "/fake/home/sub/a.md", key: "20 which" })]), "a Send there closes it");
      keeps.now.left = null;
    });
// A note's stand-in as Docs loads, and a Send from the Inbox, which closes the boxes by the name it last drew.
const standsIn = (page, asked = null) => {
  const input = TextareaState.new({ value: "draft" }),
    was = { page, box: "note", key: "20 which", words: "draft", asked },
    left = { was, wrote: "draft", had: { words: "draft" }, input },
    its = keeps.saver(left);
  left.its = its;
  keeps.now.left = left;
  return {
    types: (more) => {
      its.words = `${left.had.words}${more}`;
      left.had = { words: its.words };
      keeps.writes(left);
      its.keep();
    },
    sends: (path, key) => its.isFor([nameOfAsked({ path: `/fake/home/${path}`, key })]),
    ends: () => (keeps.now.left = null),
  };
};
for (const hasLetter of [true, false])
  test(`a Send from an Inbox that has a doc where it was closes the note's box as Docs loads${hasLetter ? ", also after a letter" : ""}`, () => {
    const { doc } = begin(),
      moved = { ...doc, key: "~/sub/a.md" };
    followMoves([doc]);
    say(doc, { key: "20 which" }, { note: "draft", sent: null });
    const { types, sends, ends } = standsIn(doc.key);
    followMoves([moved]);
    if (hasLetter) types("1");
    else goAlong();
    assert.ok(sends("a.md", "20 which"), "where it was");
    assert.ok(sends("sub/a.md", "20 which"), "where it is");
    followMoves([moved, mkDoc(doc.key, "a", 2)]);
    goAlong();
    assert.ok(!sends("a.md", "20 which"), "that's another doc by now");
    ends();
  });
test("a note of a question that's worded another way keeps its name as another doc moves while Docs loads", () => {
  const { doc } = begin(),
    other = mkDoc("~/b.md", "b"),
    asked = { id: "20", title: "Which way?" };
  followMoves([doc, other]);
  say(doc, { key: "20 which new" }, { note: "draft", sent: null, asked });
  const { sends, ends } = standsIn(doc.key, asked);
  assert.ok(sends("a.md", "20 which new"));
  followMoves([doc, { ...other, key: "~/sub/b.md" }]);
  goAlong();
  assert.ok(sends("a.md", "20 which new"));
  ends();
});
