// The net under our boxes (word-net.js) on an ordinary day, with the real pages over it: a question HQ puts another way, a comment that's removed, two
// comments that say the same, a page that closes and a save that can't be written. Each was a finding of a review (2027-01-01).
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { host, loadMod } from "./fake-host.mjs";

const get = (path) => import(new URL(path, new URL("../mods/", import.meta.url)).href);
const { Answering } = await get("tc-side/answering.js"),
  { OwnWords, keeps: sideKeeps } = await get("tc-side/own-words.js"),
  { Comments } = await get("tc-docs/comments.js"),
  { Answers } = await get("tc-docs/answers.js"),
  { questionsIn } = await get("tc-docs/questions.js"),
  { answersTo } = await get("../shared/doc-answers.js"),
  { keeps: docKeeps } = await get("tc-docs/keeps.js"),
  { parseDoc } = await get("tc-docs/docs.js"),
  { Editing } = await get("tc-files/editing.js"),
  { take } = await get("tc-files/drafts.js"),
  { commentsOn } = await get("../shared/doc-comments.js"),
  { stillDown } = await get("../shared/written-down.js"),
  { keepBoxes } = await get("../shared/one-box.js"),
  { draftOf, keepDraft } = await get("../shared/request-notes.js"),
  { default: Changes, keeps: codeKeeps } = await loadMod("tc-changes/main.js");
const { WHOLE } = await get("tc-docs/comment-store.js");
const PAGE = {
    ...parseDoc("p.md", "# Page\n\nWords.\n\nMore.\n\nLast.\n"),
    key: "~/p.md",
    path: "/fake/home/p.md",
    hash: "p",
  },
  cx = { notify() {}, spawn() {}, stop_propagation() {}, timer: { after() {}, every() {} } },
  net = (mod) => globalThis[Symbol.for("tc.words.net")][mod],
  { now } = Date,
  { log } = console;
let clock = now();
beforeEach(() => {
  Date.now = () => clock;
  clock += 1e6;
});
afterEach(() => {
  Date.now = now;
  console.log = log;
  delete host.refuseShared;
});
const starts = (mod) => {
  host.reset({ props: null, focused: { pane: "p1", tab: "t1" }, panes: [{ pane: "p1", mod, tab: "t1" }] });
  globalThis.tcComments = undefined;
};
const types = (input, text) => {
  input.text = text;
  input.listeners.change({}, cx);
};
const refuses = () => {
  console.log = () => {};
  host.refuseShared = () => {
    throw new Error("out of memory");
  };
};

test("a question HQ gives other choices while you type keeps what you typed once, and lets you take it out", () => {
  starts("tc-side");
  const asks = (labels) => {
      const options = labels.map((label, i) => ({ letter: "ab"[i], label })),
        key = `7|nav||Which font?|${options.map(({ letter, label }) => letter + label).join("|")}`;
      return [
        {
          id: "hq",
          asks: [{ id: 7, title: "Which font?", who: "nav", path: null, board: options, options, boardKey: key, key }],
        },
      ];
    },
    answering = new Answering(() => groups),
    own = new OwnWords(answering, { groups: () => groups, where: () => ({}), send() {}, left() {} }),
    said = () => answering.kept(groups[0].asks[0]).note;
  let groups = asks(["Serif", "Sans"]);
  const waits = (ms) => {
    for (let at = 0; at < ms; at += 500) {
      clock += 500;
      own.rest(groups);
      sideKeeps.looks();
      for (const one of stillDown())
        if (one.box !== answering.box) answering.takeDown(answering.heir(one.ask, groups) ?? one.ask, one);
    }
  };
  answering.opened = `hq|${groups[0].asks[0].key}`;
  own.follow(groups);
  own.input.listeners.focus({}, cx);
  waits(1000);
  types(own.input, "Ship i");
  groups = asks(["Serif", "Sans, as now"]);
  if (own.strays(groups)) own.follow(groups);
  waits(500);
  types(own.input, "Ship it today");
  waits(30_000);
  assert.equal(said(), "Ship it today");
  types(own.input, "Hold on");
  waits(300_000);
  assert.equal(said(), "Hold on");
});

test("a comment you remove right after the last letter stays removed", () => {
  starts("tc-docs");
  const page = new Comments(),
    waits = (ms) => {
      for (let at = 0; at < ms; at += 500) {
        clock += 500;
        docKeeps.looks();
        page.tick(PAGE);
      }
    };
  page.ready(PAGE);
  page.open(PAGE, 1);
  types(page.input, "First");
  page.add(PAGE);
  waits(3000);
  const [{ id }] = commentsOn(PAGE).list;
  page.edit(PAGE, id);
  waits(1000);
  types(page.input, "First, and more");
  clock += 300;
  page.remove(PAGE, id);
  waits(30_000);
  const { list, drafts } = commentsOn(PAGE);
  assert.deepEqual([...list, ...drafts], []);
});

test("a comment counts as kept once Herdr has it, and not while only we do", () => {
  starts("tc-docs");
  const page = new Comments();
  page.ready(PAGE);
  page.open(PAGE, 1);
  refuses();
  try {
    types(page.input, "Ship it");
  } catch {}
  assert.equal(keepBoxes(), false);
  docKeeps.looks();
  assert.ok(net("tc-docs").some(({ words }) => words === "Ship it"));
  delete host.refuseShared;
  assert.equal(keepBoxes(), true);
  assert.match(JSON.stringify(host.state.shared), /Ship it/);
});

test("an edit in Files counts as kept once it's on disk", async () => {
  let writes = async () => {
    throw new Error("out of memory");
  };
  host.reset({ writeTextFile: (...all) => writes(...all) });
  console.log = () => {};
  const edit = new Editing({}),
    abs = "C:/repos/api/a.js";
  edit.now = { file: { abs, path: "a.js" }, code: { value: () => "typed here" }, base: "was", thrown: [] };
  take(abs, edit.me);
  const settles = () => new Promise((done) => setImmediate(() => setImmediate(() => setImmediate(done))));
  assert.equal(keepBoxes(), false);
  await settles();
  assert.equal(keepBoxes(), false);
  await settles();
  writes = async () => {};
  keepBoxes();
  await settles();
  assert.equal(keepBoxes(), true);
  edit.now = null;
});

// Found by a second review (2027-01-01).
test("an edit in Files isn't kept for its file being closed", async () => {
  let writes = async () => {
    throw new Error("out of memory");
  };
  host.reset({ writeTextFile: (...all) => writes(...all) });
  console.log = () => {};
  const edit = new Editing({}),
    abs = "C:/repos/api/left.js",
    settles = () => new Promise((done) => setTimeout(done, 20));
  edit.now = { file: { abs, path: "left.js" }, code: { value: () => "typed here" }, base: "was", thrown: [] };
  take(abs, edit.me);
  assert.equal(keepBoxes(), false);
  await settles();
  edit.now = null;
  assert.equal(keepBoxes(), false);
  await settles();
  writes = async () => {};
  keepBoxes();
  await settles();
  assert.equal(keepBoxes(), true);
});

test("a sentence you shortened isn't kept while only the longer one is", () => {
  const panel = changes();
  writes(panel, 4, "Do not merge this");
  looks(panel, 3000);
  assert.equal(keepBoxes(), true);
  refuses();
  types(panel.comment, "merge this");
  assert.equal(keepBoxes(), false);
  assert.equal(keepBoxes(), false);
  delete host.refuseShared;
  assert.equal(keepBoxes(), true);
  assert.deepEqual(
    panel.drafts().map(({ words }) => words),
    ["merge this"],
  );
});

const inDocs = (page, doc, ms) => {
  for (let at = 0; at < ms; at += 500) {
    clock += 500;
    docKeeps.looks();
    page.tick(doc());
  }
};
for (const number of ["20. ", ""])
  test(`your note has only its last words after HQ rewords a choice, ${number ? "by number" : "without one"}`, () => {
    starts("tc-docs");
    const worded = (b, hash) => ({
        ...parseDoc(
          "t.md",
          `# Picks\n\nVerdict: needs you: pick.\n\n## ${number}Which font?\n\n- **a. Serif.**\n- **b. ${b}.**\n`,
          2026,
        ),
        path: "/fake/home/t.md",
        key: "~/t.md",
        hash,
      }),
      page = new Answers(null, {});
    let doc = worded("Sans", "1");
    const waits = (ms) => inDocs(page, () => doc, ms),
      box = () => page.notes.get(page.noteKey(doc, questionsIn(doc)[0])).input;
    page.ready(doc);
    box().listeners.focus({}, cx);
    waits(1000);
    clock += 400;
    types(box(), number ? "Ship it" : "Ship i");
    doc = worded("Sans, as now", "2");
    // Seen before the typing has rested.
    for (const ms of [50, 350]) {
      clock += ms;
      docKeeps.looks();
      page.tick(doc);
    }
    clock += 60;
    types(box(), number ? "Ship this it" : "Ship it today");
    waits(1000);
    clock += 100;
    types(box(), "Never mind, do it later");
    waits(60_000);
    const notes = Object.values(answersTo(doc).said).map(({ note }) => note ?? "");
    assert.deepEqual(notes.filter(Boolean), ["Never mind, do it later"]);
    assert.equal(box().text, "Never mind, do it later");
  });

test("a comment left with only its quote is nothing to keep", () => {
  starts("tc-docs");
  const page = new Comments();
  page.ready(PAGE);
  page.quote(PAGE, 1, "Words");
  const quote = page.input.text;
  types(page.input, `${quote}x`);
  clock += 200;
  types(page.input, quote);
  inDocs(page, () => PAGE, 3000);
  page.leave();
  inDocs(page, () => PAGE, 20_000);
  assert.equal(keepBoxes(), true);
  assert.ok(!localStorage.getItem("tc.words.net.tc-docs"));
});

for (const how of ["add", "cancel"])
  test(`a key that comes late after ${how === "add" ? "Add" : "Cancel"} doesn't leave it at "not kept yet"`, () => {
    starts("tc-docs");
    const page = new Comments();
    page.ready(PAGE);
    page.open(PAGE, 1);
    types(page.input, "Ship it");
    inDocs(page, () => PAGE, 3000);
    const { input } = page;
    page[how](PAGE);
    types(input, "Ship itx");
    inDocs(page, () => PAGE, 3000);
    assert.equal(keepBoxes(), true);
  });

const DIFF = ["@@ -1,3 +1,4 @@", " const a = 1;", "-const b = 2;", "+const b = 3;", "+const c = 4;", " const d = 5;"];
function changes() {
  starts("tc-changes");
  const panel = new Changes();
  Object.assign(panel, { view: () => "list", refresh() {} });
  panel.init({ bare: true }, { ...cx, focus_handle: () => ({}) });
  panel.setLines(DIFF);
  return Object.assign(panel, {
    root: "C:/repos/api",
    on: null,
    open: "src/a.js",
    width: 600,
    files: [{ path: "src/a.js", status: "M", add: 2, del: 1 }],
    loading: false,
  });
}
const looks = (panel, ms) => {
  for (let at = 0; at < ms; at += 500) {
    clock += 500;
    panel.followDraft();
    codeKeeps.looks();
  }
};
const writes = (panel, row, text) => {
  panel.sel = { path: "src/a.js", a: row, b: row };
  types(panel.comment, text);
};

test("a code comment isn't kept for another one that says the same", () => {
  const panel = changes();
  writes(panel, 2, "Rename this too");
  panel.submitBox(cx);
  looks(panel, 1000);
  writes(panel, 4, "Rename this");
  refuses();
  assert.equal(keepBoxes(), false);
  delete host.refuseShared;
  assert.equal(keepBoxes(), true);
  assert.deepEqual(
    panel.drafts().map(({ words }) => words),
    ["Rename this"],
  );
});

test("words put back in Changes leave another file's draft alone", () => {
  const panel = changes(),
    key = panel.draftsKey(),
    other = { id: "other", words: "Rename", on: { path: "src/z.js", lines: "line 9", marks: ["+9"] }, edit: null };
  host.state.shared[key] = [other];
  writes(panel, 4, "Rename this to total");
  for (const one of net("tc-changes")) one.input = null; // Its panel is gone.
  for (let i = 0; i < 40; i++) {
    clock += 500;
    codeKeeps.looks();
  }
  const [first, second, ...rest] = host.state.shared[key];
  assert.deepEqual([first, rest], [other, []]);
  assert.deepEqual([second.words, second.on.path], ["Rename this to total", "src/a.js"]);
});

test("a code comment added or edited and then removed at once stays removed", () => {
  for (const edits of [false, true]) {
    const panel = changes();
    writes(panel, 2, "First");
    panel.submitBox(cx);
    clock += 300;
    const [{ id }] = panel.pending();
    if (edits) {
      looks(panel, 2000);
      panel.editComment(id, cx);
      types(panel.comment, "First, and more");
      clock += 300;
    }
    panel.removeComment(id, "list", cx);
    looks(panel, 30_000);
    assert.deepEqual([panel.pending(), panel.drafts()], [[], []], edits ? "edited" : "added");
  }
});

test("the next code comment has a name of its own", () => {
  const panel = changes();
  for (const row of [2, 4]) {
    writes(panel, row, `On ${row}`);
    panel.submitBox(cx);
  }
  assert.equal(new Set(panel.pending().map(({ id }) => id)).size, 2);
});

test("pages that closed don't stay in memory", async () => {
  setFlagsFromString("--expose-gc");
  const collects = runInNewContext("gc"),
    pages = [];
  starts("tc-docs");
  for (let i = 0; i < 50; i++) {
    const page = new Comments();
    page.ready(PAGE);
    page.open(PAGE, 1);
    if (i % 2) page.shut();
    pages.push(new WeakRef(page));
  }
  for (let i = 0; i < 3; i++) {
    await new Promise((done) => setImmediate(done));
    collects();
    clock += 500;
    docKeeps.looks();
  }
  const alive = pages.filter((page) => page.deref()).length;
  assert.ok(alive < 5, `${alive} of 50 pages are still there`);
  assert.ok(net("tc-docs").length < 40, `${net("tc-docs").length} boxes`);
});

test("nor a late key for the box of a part, once you opened the one of the whole doc", () => {
  starts("tc-docs");
  const page = new Comments();
  page.ready(PAGE);
  page.open(PAGE, 1);
  types(page.input, "Ship it");
  inDocs(page, () => PAGE, 3000);
  const { input } = page;
  page.add(PAGE);
  page.open(PAGE, WHOLE);
  assert.notEqual(page.input, input);
  types(input, "Ship itx");
  inDocs(page, () => PAGE, 3000);
  assert.equal(keepBoxes(), true);
});

const releases = (mod) => {
  for (const { input } of net(mod))
    if (input)
      input.value = () => {
        throw new TypeError("this input state has been released");
      };
};
const SHORTER = [
  ["Do not merge this", "merge this"],
  ["Ship it today", "Ship it"],
  ["Yes, but later", "Yes"],
  ["one\ntwo\nthree", "one\nthree"],
];
const gone = (looks) => {
  for (let at = 0; at < 60_000; at += 500) {
    clock += 500;
    looks();
  }
};
const isSettled = (mod) => {
  assert.deepEqual(
    net(mod).filter(({ words }) => words !== null),
    [],
  );
  assert.equal(keepBoxes(), true);
};
// Saved, then made shorter while nothing can be saved, and then its box goes.
for (const [long, short] of SHORTER) {
  const what = `"${long.replaceAll("\n", ", ")}" made shorter as its save is refused is there beside the longer one`;
  test(`${what}, in Changes`, () => {
    const panel = changes();
    writes(panel, 4, long);
    looks(panel, 3000);
    refuses();
    types(panel.comment, short);
    looks(panel, 1000);
    releases("tc-changes");
    delete host.refuseShared;
    gone(() => codeKeeps.looks());
    assert.deepEqual(
      host.state.shared[panel.draftsKey()].map(({ words }) => words),
      [long, short],
    );
    isSettled("tc-changes");
  });
  test(`${what}, in a comment`, () => {
    starts("tc-docs");
    const page = new Comments();
    page.ready(PAGE);
    page.open(PAGE, 1);
    types(page.input, long);
    inDocs(page, () => PAGE, 3000);
    refuses();
    try {
      types(page.input, short);
    } catch {}
    docKeeps.looks();
    releases("tc-docs");
    delete host.refuseShared;
    globalThis.tcComments = undefined; // As a new engine has none of it.
    gone(() => docKeeps.looks());
    assert.deepEqual(
      commentsOn(PAGE)
        .drafts.map(({ text }) => text)
        .sort(),
      [long, short].sort(),
    );
    isSettled("tc-docs");
  });
  test(`${what}, in a note`, () => {
    starts("tc-docs");
    const doc = {
        ...parseDoc(
          "t.md",
          "# Picks\n\nVerdict: needs you: pick.\n\n## 20. Which?\n\n- **a. Yes.**\n- **b. No.**\n",
          2026,
        ),
        path: "/fake/home/t.md",
        key: "~/t.md",
        hash: "1",
      },
      answers = new Answers(null, {}),
      [q] = questionsIn(doc),
      note = () => answersTo(doc).said[q.key]?.note;
    answers.ready(doc);
    const { input } = answers.notes.get(answers.noteKey(doc, q));
    input.listeners.focus({}, cx);
    types(input, long);
    inDocs(answers, () => doc, 3000);
    assert.equal(note(), long);
    refuses();
    types(input, short);
    docKeeps.looks();
    releases("tc-docs");
    delete host.refuseShared;
    const again = new Answers(null, {});
    again.ready(doc);
    gone(() => {
      docKeeps.looks();
      again.tick(doc);
    });
    assert.equal(note(), `${long}\n${short}`);
    isSettled("tc-docs");
  });
  // `keeps` saves what its box has, and `takes` is a page that takes over what's written down for it.
  const withBox = (mod, watches, place, keeps, takes = () => {}) => {
    starts(mod);
    let isOpen = true;
    const input = { text: "", value: () => input.text },
      at = { place: () => place, isOpen: () => isOpen, isDone: () => !isOpen, had: () => "", keeps };
    watches.watches(input, at);
    input.text = long;
    watches.hears(input, at);
    keeps(long);
    watches.looks();
    refuses();
    input.text = short;
    watches.hears(input, at);
    clock += 500;
    watches.looks();
    isOpen = false;
    releases(mod);
    delete host.refuseShared;
    gone(() => {
      watches.looks();
      takes();
    });
  };
  test(`${what}, in a request`, () => {
    withBox("tc-docs", docKeeps, { page: "home", box: "request", request: 5 }, (words) => keepDraft(5, words));
    assert.equal(draftOf(5), `${long}\n${short}`);
    isSettled("tc-docs");
  });
  // There the sidebar joins them, and keeps one where the longer has all of the shorter.
  test(`"${long.replaceAll("\n", ", ")}" made shorter in the Inbox as its save is refused loses nothing, and is settled`, () => {
    const ask = { key: "q1", boardKey: "q1", title: "Which?", board: [], options: [] },
      answering = new Answering(() => [{ id: "hq", asks: [ask] }]),
      keeps = (words) => answering.note(ask, words, answering.kept(ask).note ?? "", null),
      takes = () => stillDown().forEach((one) => answering.takeDown(ask, one));
    withBox("tc-side", sideKeeps, { id: "hq|q1", ask, read: null }, keeps, takes);
    const note = answering.kept(ask).note;
    for (const line of long.split("\n")) assert.ok(note.includes(line), note);
    isSettled("tc-side");
  });
}

test("a note on a question with no number is settled once that's reworded, and isn't back after you send it", () => {
  starts("tc-docs");
  const docOf = (yes) => ({
      ...parseDoc(
        "t.md",
        `# Picks\n\nVerdict: needs you: pick.\n\n## Which font?\n\n- **a. ${yes}**\n- **b. No.**\n`,
        2026,
      ),
      path: "/fake/home/t.md",
      key: "~/t.md",
      hash: yes,
    }),
    [was, now] = [docOf("Yes."), docOf("Yes, both.")],
    page = new Answers(null, {}),
    [q] = questionsIn(was);
  page.ready(was);
  const { input } = page.notes.get(page.noteKey(was, q));
  input.listeners.focus({}, cx);
  types(input, "Ship it");
  input.listeners.blur({}, cx);
  assert.equal(answersTo(was).said[q.key]?.note, "Ship it");
  assert.equal(net("tc-docs")[0].words, "Ship it");
  releases("tc-docs"); // Its box goes before the net's next look.
  const again = new Answers(null, {});
  again.ready(now);
  again.tick(now); // Which moves the note to what that is called now.
  inDocs(again, () => now, 90_000);
  assert.deepEqual(
    Object.values(answersTo(now).said)
      .map(({ note }) => note)
      .filter(Boolean),
    ["Ship it"],
  );
  isSettled("tc-docs");
});
test("Remove works on a comment whose older box is gone, with words still held for it", () => {
  starts("tc-docs");
  const page = new Comments();
  page.ready(PAGE);
  page.open(PAGE, 1);
  types(page.input, "Ship it");
  page.add(PAGE);
  const [{ id }] = commentsOn(PAGE).list;
  page.edit(PAGE, id);
  refuses();
  try {
    types(page.input, "Ship it today");
  } catch {}
  delete host.refuseShared;
  releases("tc-docs");
  const next = new Comments(); // Stopped before it took anything over.
  assert.ok(net("tc-docs").some(({ words }) => words === "Ship it today"));
  next.remove(PAGE, id);
  inDocs(next, () => PAGE, 30_000);
  assert.deepEqual(commentsOn(PAGE).list, []);
  assert.deepEqual(commentsOn(PAGE).drafts, []);
});
