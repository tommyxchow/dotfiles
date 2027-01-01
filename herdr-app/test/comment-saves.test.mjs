// Follow words by comment id, independently of the editor showing them. RUNS=30000
// exercises both window counts; SEED replays a failure. See last-comment for keyboard handoff.
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { test } from "node:test";
import { random } from "../random.mjs";
import { did, historyOf, inbox, toRecover, toSend } from "./comment-actions.mjs";
import { host, loadMod } from "./fake-host.mjs";
import { TextareaState } from "./fake-modules/gpui-base.mjs";
import { KEY, OTHER, kept, open, settle } from "./doc-page.mjs";
const CKEY = "tc.docs.comments";
let clock = 1_800_000_000_000;
const BODY = (n) => `# Doc ${n}\n\nIntro words.\n\n## One\n\nFirst part.\n\nSecond part.\n\nThird part.\n`;
host.reset({ shared: {} });
const { Comments } = await loadMod("tc-docs/comments.js");
const dc = await loadMod("../shared/doc-comments.js");
const { parseDoc } = await loadMod("tc-docs/docs.js");
const store = await loadMod("tc-docs/comment-store.js");
const { followMoves } = await loadMod("tc-docs/store.js");
const { ANSWERS, MOVED, keyNow, say } = await loadMod("../shared/doc-answers.js");
const { keyOf } = await loadMod("../shared/doc-paths.js");
const { THREADS } = await loadMod("../shared/doc-threads.js");
const { keeps, goAlong } = await loadMod("tc-docs/keeps.js");
const { nameOfAsked } = await loadMod("../shared/one-box.js");
const cx = { notify() {}, timer: { after() {}, every() {} }, stop_propagation() {} };
const mkDoc = (key, n, v = 0) => {
  const d = parseDoc("x.md", BODY(n) + (v ? `\nAdded ${v}.\n` : ""));
  return Object.assign({}, d, { key, blocks: d.blocks, verdict: d.verdict, tldr: d.tldr, hash: n + "-" + v });
};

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

// A sidebar in the outgoing engine can see the move first. All it has to
// copy to the new path is the last successful write, including after a stop.
function sidebarMove(from, to) {
  const shared = host.state.shared;
  const { [to]: _old, ...past } = shared[MOVED] ?? {};
  // As `followMoves` keeps it: each says where its doc is by now.
  shared[MOVED] = {
    ...Object.fromEntries(Object.entries(past).map(([key, at]) => [key, at === from ? to : at])),
    [from]: to,
  };
  const disk = shared[CKEY];
  if (disk) {
    const next = { ...disk };
    if (disk[from]) next[to] = structuredClone(disk[from]);
    else delete next[to];
    shared[CKEY] = next;
  }
}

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

// A mark with room for a reason starts as a draft, just as in quick-marks.js.
function mark(page, doc, name, id) {
  page.ownMark = id;
  const { drafts } = dc.commentsOn(doc);
  const on = store.anchorOf(doc, 2);
  dc.keepComments(doc, { drafts: [...drafts, { id, on, text: dc.MARKS[name] }] });
  page.edit(doc, id);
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

// Walk the controls on one comment. The driver can see the editor, the
// rendered rows and what Send actually takes. Only actions go into historyOf.
const stopped = Symbol("stopped");
const kinds = ["saved", "new", "sent", "mark", "legacy", "editing"];
function replay(kind, count, steps, sample, leaf = false) {
  host.reset({ shared: {} });
  globalThis[Symbol.for("tc.boxes")].clear(); // Those of the replay before.
  const original = mkDoc("~/docs/walk.md", "walk");
  let doc = original,
    current = doc,
    retryMove = false;
  const pages = Array.from({ length: count }, () => new Comments()),
    history = historyOf(kind),
    a = pages[0],
    jobs = [];
  for (const p of pages) p.ready(doc);
  const type = (p, text) => {
    p.input.set_value(text);
    p.input.listeners.change({}, cx);
    p.keep();
  };
  let id;
  if (kind === "legacy" || kind === "editing") {
    id = "legacy";
    const saved = { id, on: store.anchorOf(doc, 2), text: "Saved" };
    host.state.shared[CKEY] = {
      [doc.key]:
        kind === "legacy"
          ? { list: [], drafts: [{ ...saved, shut: true }] }
          : { list: [saved], drafts: [{ ...saved, text: "Unfinished" }] },
    };
    pages[0] = new Comments();
    pages[0].ready(doc);
  } else if (kind === "mark") {
    id = dc.markId("not") + "walk";
    mark(a, doc, "not", id);
  } else {
    a.open(doc, 2);
    id = a.box.id;
    if (kind !== "new") {
      type(a, "Saved");
      a.add(doc);
      if (kind === "sent") dc.commentsWent(doc, a.take(doc), { at: 5, to: "t14" });
    }
  }
  const faults = [];
  // Compare the two sides of the operation directly. This observation
  // never supplies a word to the action model.
  let beforeRemove,
    restored = false;
  function checkSend(taken, expected, where) {
    if (expected === null ? taken.length : taken.length !== 1 || taken[0].id !== id || taken[0].text !== expected)
      faults.push(`${where} expected ${JSON.stringify(expected)}, took ${JSON.stringify(taken.map((c) => c.text))}`);
    if (taken.length && kind !== "mark" && store.placeOf(current, taken[0].on).index !== 2)
      faults.push(`${where} lost the comment's paragraph`);
  }
  let writes = 0,
    choices;
  const going = (_doc, c) => (jobs.some((j) => j.comment.text === c.text) ? 10 : 0);
  const receipt = (sent, where = doc) => dc.commentsWent(where, sent, { at: Date.now(), to: "t14" });
  if (sample) sample(available(0));
  for (const [index, step] of steps.entries()) {
    const { action, who, words, stop, nth } = step,
      page = pages[who];
    let sent,
      interrupted = false;
    page.since = going;
    writes = 0;
    const hook = stop === "before" ? "refuseShared" : "afterShared";
    const moving = action === "Docs move" || action === "retry move";
    host[hook] = (key) => {
      if ((moving || key === CKEY) && ++writes === nth) throw stopped;
    };
    try {
      switch (action) {
        case "old cancel":
        case "old remove": {
          delete globalThis.tcComments; // Both engines inherited the starting comment.
          // The outgoing engine acts after this one has read the doc.
          // Saving an unrelated key mustn't restore its old copy.
          const other = new Comments(),
            elsewhere = mkDoc("~/other.md", "other");
          other.ready(elsewhere);
          other.open(elsewhere, 2);
          host.state.copies = true;
          try {
            dc.allComments();
            const disk = structuredClone(host.state.shared[CKEY]);
            if (action === "old cancel") disk[doc.key].drafts = [];
            else delete disk[doc.key];
            host.state.shared[CKEY] = disk;
            type(other, "Elsewhere");
          } finally {
            host.state.copies = false;
          }
          break;
        }
        case "Docs move":
        case "retry move": {
          if (!retryMove) {
            host.state.shared["tc.docs.listed"] = { [original.key]: original.hash };
            host.state.shared[ANSWERS] = { [original.key]: { said: {} } };
          }
          retryMove = true;
          followMoves([{ ...current, key: "~/docs/sub/walk.md" }]);
          retryMove = false;
          break;
        }
        case "sidebar move":
        case "rename": {
          const from = current.key,
            to = action === "rename" ? "~/docs/renamed.md" : "~/docs/sub/walk.md";
          current = { ...current, key: to };
          sidebarMove(from, to);
          break;
        }
        case "change heading":
        case "change paragraph": {
          const [before, after] =
            action === "change heading" ? ["One", "Changed heading"] : ["First part.", "Changed paragraph."];
          current = doc = {
            ...current,
            blocks: current.blocks.map((b) => (b.text === before ? { ...b, text: after } : b)),
          };
          page.ready(doc);
          break;
        }
        case "reopen":
        case "revisit":
          page.leave();
          pages[who] = new Comments();
          break;
        case "other account": {
          // Claude accounts on the same computer share Herdr's home.
          host.state.terminals = [
            {
              address: "t14",
              state: "live",
              program: { key: "claude" },
              labels: { "tc.agent": "hq", "tc.account": "claude2" },
            },
          ];
          const path = current.key.replace("~", "/fake/home");
          doc = { ...current, key: keyOf(path) };
          pages[who] = new Comments();
          pages[who].ready(doc);
          break;
        }
        case "open":
          page.edit(doc, id);
          break;
        case "save":
          page.keep();
          break;
        case "type":
        case "clear":
          type(page, words);
          break;
        case "backspace":
        case "cut and mistype": {
          const before = page.input.value();
          const changes =
            action === "backspace"
              ? Array.from({ length: before.length }, (_, i) => before.slice(0, -1 - i))
              : ["", "x", ""];
          for (const text of changes) {
            page.input.set_value(text);
            // A stopped handler does not stop the next physical key.
            try {
              page.input.listeners.change({}, cx);
            } catch (e) {
              if (e !== stopped) throw e;
              interrupted = true;
            }
          }
          page.keep();
          break;
        }
        case "letters then other cancel":
        case "letters":
          page.input.set_value(page.input.value() + words);
          page.input.listeners.change({}, cx);
          if (action === "letters then other cancel") pages[1 - who].cancel(doc);
          break;
        case "add":
          page.add(doc);
          break;
        case "leave":
          page.shut();
          break;
        case "close":
          page.shut(true);
          break;
        case "cancel":
          page.cancel(doc);
          break;
        case "remove":
          beforeRemove = structuredClone(dc.commentsOn(current));
          restored = false;
          page.remove(doc, id);
          break;
        case "undo":
          page.undo(doc, id);
          break;
        case "reload":
          pages[who] = new Comments();
          break;
        case "restart":
          dc.saveComments(true);
          delete globalThis.tcComments;
          for (let i = 0; i < count; i++) pages[i] = new Comments();
          break;
        case "reload both":
          for (let i = 0; i < count; i++) pages[i] = new Comments();
          break;
        case "failed":
          jobs.shift();
          break;
        case "late":
        case "reverse": {
          const job = action === "late" ? jobs.shift() : jobs.pop();
          sent = [job.comment];
          receipt(sent, { key: job.key });
          break;
        }
        case "inbox":
        case "queue":
        case "send":
          sent = action === "inbox" ? dc.unsentOn(doc).filter((c) => !going(doc, c)) : page.take(doc);
          checkSend(sent, action === "inbox" ? inbox(history) : toSend(history), action);
          if (action === "queue") jobs.push(...sent.map((comment) => ({ comment, key: doc.key })));
          else if (sent.length) receipt(sent);
          break;
      }
    } catch (error) {
      if (error !== stopped) throw error;
      interrupted = true;
    } finally {
      delete host[hook];
    }
    if (sample && !interrupted) delete step.stop;
    else if (Boolean(stop) !== interrupted) throw new Error(`missed stop at ${action} ${nth}`);
    if (!(interrupted && action === "restart")) did(history, step, sent ? undefined : step.stop);
    // A refused Undo still counts immediately. A subsequent save or
    // reload must give us the same record, too.
    if (action === "undo") restored = steps[index - 1]?.action === "remove" && steps[index - 1].who === who;
    else if (!["save", "restart", "reload", "reload both"].includes(action)) restored = false;
    if (restored && !isDeepStrictEqual(dc.commentsOn(current), beforeRemove))
      faults.push(`Remove then Undo changed the record at ${action}`);
    if (moving) {
      current = { ...current, key: keyNow(original.key) };
      if (!interrupted && current.key !== "~/docs/sub/walk.md") faults.push("move never reached the destination");
    }
    if (action !== "sidebar move" && action !== "rename") {
      doc = current;
      const next = steps[index + 1];
      for (const [window, p] of pages.entries()) if (!next?.beforeRedraw || next.who !== window) p.ready(doc);
    }
    if (sample) {
      const next = available(index + 1);
      if (faults.length) break;
      sample(next);
    }
  }
  function available(length) {
    const choices = [];
    // The expectation comes solely from successful user actions. Check
    // even while a replacement is hiding the saved words from Send.
    if (history.accepted) {
      const saved = dc.commentsOn(current).list.find((c) => c.id === id);
      if (saved?.text !== history.accepted) faults.push(`Saved words expected ${history.accepted}, saw ${saved?.text}`);
    }
    if (history.words && history.words !== history.accepted) {
      const shown = pages[0].all(current).find((c) => c.id === id);
      if (shown?.text !== history.words) faults.push(`Draft expected ${history.words}, saw ${shown?.text}`);
    }
    checkSend(
      dc.unsentOn(current).filter((c) => !going(current, c)),
      inbox(history),
      "Inbox",
    );
    if (original.key !== current.key)
      checkSend(
        dc.unsentOn(original).filter((c) => !going(original, c)),
        inbox(history),
        "Inbox before refresh",
      );
    for (const [who, p] of pages.entries()) {
      p.since = going;
      p.look(doc);
      const rows = [...p.now.values()].flat().filter((r) => !r.leaves);
      const choose = (action, words) => choices.push({ action, who, words });
      if (p.box) {
        choose("type", `Typed ${length + 1}`);
        choose("letters", ` more${length + 1}`);
        if (pages[1 - who]?.box && history.accepted && history.words && !history.mark)
          choose("letters then other cancel", ` more${length + 1}`);
        if (p.input.value()) {
          choose("clear", "");
          choose("backspace");
          choose("cut and mistype");
        }
        choose("close");
        choose("add");
        choose("leave");
        choose("cancel");
        if (history.accepted) choose("remove");
      } else if (rows.some((r) => !r.removed)) {
        choose("open");
        choose("remove");
      }
      const undo = rows.filter((r) => r.removed && r.c.id === id),
        reasons = rows
          .filter((r) => r.removed && r.c.id !== id)
          .map((r) => r.c.text)
          .sort();
      if (JSON.stringify(reasons) !== JSON.stringify([...history.reasons[who]].sort()))
        faults.push(`Reason Undo in ${who} expected ${history.reasons[who]}, saw ${reasons}`);
      if (undo.length) choose("undo");
      const held = p.removed.filter((r) => r.comment.id === id);
      if (held.length !== history.recoverable[who].length)
        faults.push(`Window ${who} kept ${held.length} of ${history.recoverable[who].length} removals`);
      for (const [index, expected] of history.recoverable[who].entries()) {
        const back = held[index];
        const reachable = [back?.comment.text];
        if (back?.record)
          for (const { item } of [...back.record.list, ...back.record.drafts])
            if (item.id === id) reachable.push(item.text.trim());
        if ([expected.accepted, expected.words].some((w) => w && !reachable.includes(w)))
          faults.push(`Undo in ${who} expected ${JSON.stringify(expected)}, saw ${JSON.stringify(reachable)}`);
      }
      const offered = toRecover(history, who);
      if (!p.box && undo.length !== Number(!!offered)) faults.push(`Wrong Undo count in ${who}`);
      if (undo.length && undo[0].c.text !== (offered?.words ?? offered?.accepted))
        faults.push(`Wrong Undo preview in ${who}`);
      if (rows.filter((r) => r.c.id === id && !r.removed).length > 1) faults.push(`Duplicate comment in ${who}`);
      choose("send");
      if (toSend(history)) choose("queue");
      choose("reload");
      choose(p.box ? "reopen" : "revisit");
    }
    if (!length && kind === "editing") choices.push({ action: "old cancel", who: 0 });
    if (!length && ["editing", "saved", "sent"].includes(kind)) choices.push({ action: "old remove", who: 0 });
    if (retryMove) choices.push({ action: "retry move", who: 0 });
    else if (current.key === original.key)
      for (const action of ["sidebar move", "Docs move", "rename"]) choices.push({ action, who: 0 });
    if (current.blocks.some((b) => b.text === "One")) choices.push({ action: "change heading", who: 0 });
    if (current.blocks.some((b) => b.text === "First part.")) choices.push({ action: "change paragraph", who: 0 });
    if (count === 2 && !host.state.terminals.length) choices.push({ action: "other account", who: 1 });
    if (inbox(history)) choices.push({ action: "inbox", who: 0 });
    if (jobs.length)
      for (const action of jobs.length > 1 ? ["reverse", "late", "failed"] : ["late", "failed"])
        choices.push({ action, who: 0 });
    choices.push({ action: "restart", who: 0 });
    if (count === 2) choices.push({ action: "reload both", who: 0 });
    return choices;
  }
  choices = available(steps.length);
  const names = new Map();
  const state =
    sample || leaf
      ? null
      : JSON.stringify(
          [
            doc.key,
            current.key,
            host.state.shared[MOVED],
            retryMove,
            host.state.shared["tc.docs.listed"],
            current.blocks.map((b) => b.text),
            host.state.terminals.length,
            host.state.shared[CKEY],
            globalThis.tcComments?.now,
            history,
            jobs,
            pages.map((p) => [p.box && [p.source, p.box.text, p.box.isTaken, !!p.box.typed], p.ownMark, p.removed]),
          ],
          (k, v) =>
            k === "on"
              ? [v.index, v.key, v.section, v.above, v.below]
              : k === "at" || k === "due" || k === "deadline" || k === "sent" || k === "was"
                ? Boolean(v)
                : v === id
                  ? "id"
                  : v,
        ).replace(/Typed \d+|more\d+/g, (w) => {
          if (!names.has(w)) names.set(w, names.size);
          return "word" + names.get(w);
        });
  // A destructive probe is safe here: each continuation starts from a
  // fresh replay. A real Send at any position is checked before its receipt.
  const who = steps.at(-1)?.who ?? 0;
  checkSend(pages[who].take(doc), toSend(history), "Next Send");
  return { faults, choices, writes, state };
}

const describeStep = ({ action, who, stop, nth }) =>
  `${who ? "B" : "A"} ${action}${stop ? ` ${stop} write ${nth}` : ""}`;
// WALK_DEPTH=5 WALK_PART=1/8 through 8/8 split the same tree across processes.
// WALK_MS instead keeps expanding all starting cases in breadth-first order
// until there are no new states or the time budget runs out.
// WALK_TRACE=1 prints each mismatch as JSON. Stop at the first mismatch on
// a path and count a sequence once even when two checks disagree.
// Stop on both sides of every write, including a second stop before retry.
// At a repeated state only a shorter path can uncover more continuations.
test("walk comment actions and stop each write", async (t) => {
  // Both histories need more steps than the default depth. Check every
  // intermediate state as well as the final Send.
  const a = (action) => ({ action, who: 0 });
  const check = (kind, count, path) => {
    const { faults } = replay(kind, count, path, () => {});
    assert.deepEqual(faults, [], path.map(describeStep).join(", "));
  };
  check("saved", 1, ["queue", "remove", "late", "undo"].map(a));
  const twice = [
    { action: "open", who: 1 },
    a("remove"),
    { action: "type", who: 1, words: "Second window", beforeRedraw: true },
    a("remove"),
    a("undo"),
    a("undo"), // The older Undo waits while the new draft stands.
    a("open"),
    a("cancel"),
    a("undo"),
    a("restart"),
    a("open"), // The page that loads last has the box.
    a("cancel"),
  ];
  check("editing", 2, twice);
  for (const [index, step] of twice.entries())
    if (step.action === "remove" || step.action === "undo")
      for (const stop of ["before", "after"]) check("editing", 2, twice.with(index, { ...step, stop, nth: 1 }));
  const budget = Number(process.env.WALK_MS),
    deadline = budget ? performance.now() + budget : Infinity,
    depth = budget ? Infinity : Number(process.env.WALK_DEPTH ?? 3),
    [part, total] = (process.env.WALK_PART ?? "1/1").split("/").map(Number);
  const examples = new Map(),
    queue = [];
  let roots = 0,
    reached = 0,
    states = 0,
    paths = 0,
    stops = 0,
    failures = 0;
  for (const count of [1, 2])
    for (const kind of kinds) {
      const visited = new Set();
      function walk(steps, cut) {
        const { choices, faults, writes, state } = replay(kind, count, steps, null, steps.length === depth);
        if (steps.length) {
          paths++;
          if (cut) stops++;
          if (faults.length) {
            failures++;
            if (process.env.WALK_TRACE === "1") console.log(JSON.stringify({ kind, count, steps, faults }));
            const label = `${kind} ${count}: ${steps.map(describeStep).join(", ")}: ${faults.join("; ")}`,
              reason = [kind, faults[0].split(" ")[0], steps.find((s) => s.stop)?.action, steps.at(-1).action].join(
                "/",
              );
            if (!examples.has(reason) || examples.get(reason).length > label.length) examples.set(reason, label);
          }
          if (cut < 2 && !steps.at(-1).stop)
            for (let nth = 1; nth <= writes; nth++)
              for (const stop of ["before", "after"])
                walk([...steps.slice(0, -1), { ...steps.at(-1), stop, nth }], cut + 1);
        }
        if (steps.length === depth || faults.length) return;
        const key = cut + state;
        if (visited.has(key)) return;
        visited.add(key);
        queue.push({ steps, cut, choices, walk });
      }
      walk([], 0);
    }
  for (const { steps, cut, choices, walk } of queue) {
    if (performance.now() >= deadline) break;
    // The pages of a replay are only let go once the script rests, since each was in a list of weak references (one-box.js).
    await new Promise((rests) => setImmediate(rests));
    states++;
    for (const choice of choices) {
      if (!steps.length && roots++ % total !== part - 1) continue;
      reached = steps.length + 1;
      walk([...steps, choice], cut);
    }
  }
  t.diagnostic(
    `depth ${reached}${states < queue.length ? " (partial)" : ""}, part ${part}/${total}: ${paths} sequences, ${stops} interrupted, ${states} states expanded, ${failures} failures`,
  );
  assert.equal(failures, 0, [...examples.values()].join("\n"));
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
