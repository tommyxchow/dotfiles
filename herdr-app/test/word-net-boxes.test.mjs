// The net under our boxes (word-net.js) on an ordinary day, with the real pages over it: a question HQ puts another way, a comment that's removed, two
// comments that say the same, a page that closes and a save that can't be written. Each was a finding of a review (2027-01-01).
import assert from "node:assert/strict";
import { runsOut } from "./runs-out.mjs";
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
  { answersTo, keepAnswers } = await get("../shared/doc-answers.js"),
  { RequestWords } = await get("../shared/request-words.js"),
  { goesOn, heard, behindOnDisk, lets, savedMark, WordNet } = await get("../shared/word-net.js"),
  { keeps: docKeeps } = await get("tc-docs/keeps.js"),
  { parseDoc } = await get("tc-docs/docs.js"),
  { Editing } = await get("tc-files/editing.js"),
  { take } = await get("tc-files/drafts.js"),
  { commentsOn } = await get("../shared/doc-comments.js"),
  { nextAt, stillDown, writeDown } = await get("../shared/written-down.js"),
  { closeBoxes, nameOfAsked, namesOfAsked, keepBoxes } = await get("../shared/one-box.js"),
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
  for (const disks of Object.values(globalThis[Symbol.for("tc.words.disk")])) disks.clear(); // They went with the storage.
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

test("words put back in the comment you have open are still there after your next letter, wherever the first was stopped", () => {
  console.log = () => {};
  let times = 0;
  for (let nth = 1; nth <= 20; nth++)
    for (const goesOn of [false, true, "after", "since"]) {
      starts("tc-docs");
      const page = new Comments(),
        texts = () => commentsOn(PAGE).drafts.map(({ text }) => text);
      page.ready(PAGE);
      page.open(PAGE, 1);
      types(page.input, "Ship");
      page.keep();
      runsOut(nth, goesOn, () => types(page.input, "Ship it today"));
      clock += 600;
      page.tick(PAGE);
      if (page.input.text !== "Ship") continue; // That letter got there, and the next one goes on from it.
      times++;
      for (let at = 0; at < 20_000 && !texts().includes("Ship it today"); at += 500) {
        clock += 500;
        docKeeps.looks();
      }
      types(page.input, "Ship now");
      page.keep();
      assert.deepEqual(texts().sort(), ["Ship it today", "Ship now"], `stopped ${goesOn} ${nth}`);
      page.leave();
      net("tc-docs").length = 0;
    }
  assert.ok(times > 0);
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

// What `keepBoxes` says while you type (each a finding of the read of 2027-01-01, 9:25am).
test("a word you took out is still out after Enter and a box that goes, with its save refused", () => {
  starts("tc-docs");
  keepDraft(5, "Do not merge this");
  const words = new RequestWords({ send: (ask) => words.goWith(ask), left() {}, redraw() {}, keeps: docKeeps });
  words.look([{ number: 5 }], cx);
  words.follow(cx);
  const { input } = words.own;
  input.listeners.focus({}, cx);
  refuses();
  types(input, "merge this");
  types(input, "merge this\n");
  input.range = { start: 11, end: 11 };
  assert.throws(() => input.listeners.submit({}, cx), /out of memory/);
  releases("tc-docs");
  delete host.refuseShared;
  gone(() => docKeeps.looks());
  assert.equal(draftOf(5), "Do not merge this\nmerge this");
  isSettled("tc-docs");
});
test("and after a reload hands it to a stand-in that goes as well", () => {
  starts("tc-docs");
  keepDraft(5, "Do not merge this");
  const open = new Set(),
    make = (text) => {
      const input = { text, value: () => input.text };
      open.add(input);
      docKeeps.watches(input, {
        place: () => ({ page: "home", box: "request", request: 5 }),
        isOpen: () => open.has(input),
        isDone: () => !open.has(input),
        had: () => text,
        keeps() {},
      });
      return input;
    },
    was = make("Do not merge this");
  was.text = "merge this";
  heard(was);
  goesOn(was, make("merge this"));
  open.clear();
  releases("tc-docs");
  gone(() => docKeeps.looks());
  assert.equal(draftOf(5), "Do not merge this\nmerge this");
});
test("a draft that's back in its box after you cancel an edit counts again", () => {
  const panel = changes();
  writes(panel, 2, "First");
  panel.submitBox(cx);
  looks(panel, 1000);
  panel.comment.listeners.focus({}, cx);
  writes(panel, 4, "merge this");
  looks(panel, 3000);
  panel.editComment(panel.pending()[0].id, cx);
  looks(panel, 1000);
  panel.cancelBox(cx);
  looks(panel, 1000);
  assert.equal(panel.comment.text, "merge this");
  assert.equal(keepBoxes(), true);
  const key = panel.draftsKey(); // An older box saves over it.
  host.state.shared[key] = host.state.shared[key].map((one) => ({ ...one, words: "Do not merge this" }));
  assert.equal(keepBoxes(), false);
});
for (const how of ["its tab closed", "it's given up on behind another tab"])
  test(`a stand-in doesn't leave it at "not kept yet" once ${how} and you cancel its comment elsewhere`, () => {
    starts("tc-docs");
    const page = new Comments();
    page.ready(PAGE);
    page.open(PAGE, 1);
    page.input.listeners.focus({}, cx);
    types(page.input, "Ship it");
    inDocs(page, () => PAGE, 3000);
    docKeeps.now.box.by = {};
    Object.assign(docKeeps, { starts: 0, born: Date.now() });
    const back = docKeeps.back();
    releases("tc-docs");
    back.left.input.value = function () {
      return this.text;
    };
    if (how === "its tab closed") {
      host.state.panes = [{ pane: "p9", mod: "tc-docs", tab: "t9" }];
      host.state.focused = { pane: "p9", tab: "t9" };
      gone(() => (docKeeps.closed(), docKeeps.looks()));
    } else {
      clock += 11_000;
      docKeeps.give(back);
    }
    const next = new Comments();
    next.ready(PAGE);
    next.cancel(PAGE);
    inDocs(next, () => PAGE, 60_000);
    assert.equal(keepBoxes(), true);
  });
test("nor does one handed to a box in a hidden tab, with its comment removed elsewhere", () => {
  starts("tc-docs");
  const page = new Comments();
  page.ready(PAGE);
  page.open(PAGE, 1);
  page.input.listeners.focus({}, cx);
  types(page.input, "Ship it");
  inDocs(page, () => PAGE, 3000);
  docKeeps.now.box.by = {};
  Object.assign(docKeeps, { starts: 0, born: Date.now() });
  const back = docKeeps.back();
  releases("tc-docs");
  back.left.input.value = function () {
    return this.text;
  };
  const again = new Comments();
  again.ready(PAGE);
  again.typeOn(PAGE, back);
  assert.equal(keepBoxes(), true);
  new Comments().remove(PAGE, commentsOn(PAGE).drafts[0].id);
  inDocs(again, () => PAGE, 60_000);
  assert.equal(keepBoxes(), true);
  assert.equal(commentsOn(PAGE).drafts.length, 0);
});
// A doc with a question that can leave it.
const docOf = (more, hash) => ({
  ...parseDoc(
    "t.md",
    `# Picks\n\nVerdict: needs you: pick.\n\n## 20. Which?\n\n- **a. Yes.**\n- **b. No.**\n${more}`,
    2026,
  ),
  path: "/fake/home/t.md",
  key: "~/t.md",
  hash,
});
const AFTER = {
  "you dismiss it": (page, now, key) => page.drop(now, { key }),
  "another Docs page dismisses it": (page, now, key) => {
    const other = new Answers(null, {});
    other.ready(now);
    other.drop(now, { key });
  },
  "you use it for another question": (page, now, key) =>
    page.use(now, questionsIn(now)[0], { key, answer: answersTo(now).said[key] }),
  "you use it and its pick stays behind": (page, now, key) => {
    const { said } = answersTo(now);
    keepAnswers(now, { said: { ...said, [key]: { ...said[key], pick: "a" } } });
    page.use(now, questionsIn(now)[0], { key, answer: answersTo(now).said[key] });
  },
};
for (const [how, goes] of Object.entries(AFTER))
  test(`nor does a note whose question left the doc, once ${how}`, () => {
    starts("tc-docs");
    const was = docOf("\n## Font?\n\n- **a. Serif.**\n- **b. Sans.**\n", "1"),
      now = docOf("", "2"),
      page = new Answers(null, {}),
      { key } = questionsIn(was)[1];
    page.ready(was);
    const { input } = page.notes.get(page.noteKey(was, questionsIn(was)[1]));
    input.listeners.focus({}, cx);
    types(input, "Ship it");
    inDocs(page, () => was, 3000);
    inDocs(page, () => now, 5000);
    assert.equal(answersTo(now).said[key].note, "Ship it");
    assert.equal(keepBoxes(), true);
    goes(page, now, key);
    inDocs(page, () => now, 60_000);
    assert.equal(keepBoxes(), true);
  });
test("an empty note whose question is gone for a moment goes on after a reload", () => {
  starts("tc-docs");
  const was = docOf("\n## Font?\n\n- **a. Serif.**\n- **b. Sans.**\n", "1"),
    page = new Answers(null, {}),
    q = questionsIn(was)[1];
  page.ready(was);
  const { input } = page.notes.get(page.noteKey(was, q));
  input.listeners.focus({}, cx);
  inDocs(page, () => was, 2000);
  inDocs(page, () => docOf("", "2"), 500);
  inDocs(page, () => was, 500);
  types(input, "Ship it");
  docKeeps.now.box.by = {};
  Object.assign(docKeeps, { starts: 0, born: Date.now() });
  assert.equal(docKeeps.back()?.input.value(), "Ship it");
});
// Typed in the box itself and taken out again, its own waiting note still has that, and would go over what the box says.
for (const [had, words, isOwn, isKept] of [
  ["merge this", "merge this now", false, true],
  ["Do not merge this", "Do not merge this now", false, false],
  ["merge this", "Do not merge this", true, false],
])
  test(`"${words}" that waits and went on from "${had}"${isOwn ? ", typed in the same box," : ""} is ${isKept ? "kept" : "not kept yet"} beside a box that says "merge this"`, () => {
    starts("tc-side");
    const ask = { key: "q1", boardKey: "q1", title: "Which?", board: [], options: [] },
      answering = new Answering(() => [{ id: "hq", asks: [ask] }]),
      place = { id: "hq|q1", ask, read: null, down: isOwn ? { box: "stand 1" } : undefined },
      input = { text: "Do not merge this", value: () => input.text };
    answering.note(ask, "Do not merge this", "", null);
    sideKeeps.on(input, () => place, { place: () => place, isOpen: () => true, had: () => input.text });
    input.text = "merge this";
    heard(input);
    answering.note(ask, "merge this", "Do not merge this", null);
    writeDown({ box: "stand 1", id: nameOfAsked(ask), key: null, words, had, read: null, ask, at: nextAt() });
    assert.equal(keepBoxes(), isKept);
  });
test("a box in the Inbox keeps its question until the next one is there, wherever closing it is stopped", () => {
  const asks = ["q1", "q2"].map((key) => ({ key, boardKey: key, title: `Which ${key}?`, board: [], options: [] })),
    groups = [{ id: "hq", asks }];
  for (const goesOn of [false, true, "after", "since"])
    for (let nth = 1; nth < 40; nth++) {
      starts("tc-side");
      const answering = new Answering(() => groups),
        own = new OwnWords(answering, { groups: () => groups, where: () => ({}), send() {}, left() {} });
      answering.opened = "hq|q1";
      own.follow(groups);
      own.input.listeners.focus({}, cx);
      types(own.input, "Ship it");
      const { input } = own;
      answering.opened = "hq|q2";
      runsOut(nth, goesOn, () => own.follow(groups));
      if (own.input === input) assert.equal(own.at?.id, "hq|q1", `stopped ${goesOn} ${nth}`);
      own.follow(groups);
      assert.equal(own.at.id, "hq|q2");
      assert.equal(answering.kept(asks[0]).note, "Ship it", `stopped ${goesOn} ${nth}`);
    }
});
test("a letter typed just as the Inbox goes on to the next question counts, though Herdr stopped telling of it", () => {
  starts("tc-side");
  const asks = ["q1", "q2"].map((key) => ({ key, boardKey: key, title: `Which ${key}?`, board: [], options: [] })),
    groups = [{ id: "hq", asks }],
    answering = new Answering(() => groups),
    own = new OwnWords(answering, { groups: () => groups, where: () => ({}), send() {}, left() {} });
  answering.opened = "hq|q1";
  own.follow(groups);
  own.input.listeners.focus({}, cx);
  types(own.input, "Ship it");
  const { input } = own;
  answering.opened = "hq|q2";
  own.follow(groups);
  assert.equal(keepBoxes(), true);
  input.text = "Ship it!"; // Its listener never ran.
  for (let i = 0; i < 3 && keepBoxes() === false; i++);
  const kept = answering.kept(asks[0]).note,
    waits = [...stillDown()].map(({ words }) => words);
  assert.ok(keepBoxes() === false || [kept, ...waits].includes("Ship it!"), `"${kept}" and yes`);
  clock += 20_000;
  sideKeeps.looks?.();
  for (let i = 0; i < 3 && keepBoxes() === false; i++);
  assert.equal(answering.kept(asks[0]).note, "Ship it!");
});
const twoAsked = () => {
  starts("tc-side");
  const asks = ["q1", "q2"].map((key) => ({ key, boardKey: key, title: `Which ${key}?`, board: [], options: [] })),
    groups = [{ id: "hq", asks }],
    answering = new Answering(() => groups),
    own = new OwnWords(answering, { groups: () => groups, where: () => ({}), send() {}, left() {} });
  const opens = (i) => {
    answering.opened = `hq|${asks[i].key}`;
    own.follow(groups);
  };
  const waits = (ms) => {
    for (let at = 0; at < ms; at += 500) {
      clock += 500;
      sideKeeps.looks();
      own.rest(groups);
    }
  };
  return { asks, own, answering, opens, waits, note: (i) => answering.kept(asks[i]).note ?? "" };
};
test("a box that gave way to the next one never speaks for that one's question, wherever it's stopped", () => {
  for (const goesOn of [false, true, "after", "since"])
    for (let nth = 1; nth < 40; nth++) {
      const { asks, answering, own, opens } = twoAsked();
      answering.note(asks[0], "Ship it", "", null);
      opens(1);
      own.input.focus();
      own.input.listeners.focus({}, cx);
      const { input } = own;
      runsOut(nth, goesOn, () => opens(0));
      opens(0);
      const { box } = sideKeeps.now,
        said = own.input !== input && box?.input === input && box.what();
      assert.ok(!said, `stopped ${goesOn} ${nth}: "${said.words}" for ${said.id}`);
    }
});
test("a late letter in a box that closed by itself doesn't bring back what you sent from the next one", () => {
  for (const isHeard of [true, false]) {
    const { asks, own, answering, opens, waits, note } = twoAsked();
    opens(0);
    own.input.focus();
    own.input.listeners.focus({}, cx);
    types(own.input, "Ship it");
    const { input } = own;
    opens(1);
    waits(1000);
    opens(0);
    waits(1000);
    closeBoxes(namesOfAsked(asks[0]));
    answering.note(asks[0], "", "Ship it", null); // It went.
    if (isHeard) types(input, "Ship it!");
    else input.text = "Ship it!";
    waits(20_000);
    assert.deepEqual([note(0), ...stillDown().map(({ words }) => words)], [""], isHeard ? "told of" : "not told of");
  }
});
test("a press that runs out of memory takes no box off the list, so the next one still closes it", () => {
  const { asks, own, opens, note } = twoAsked();
  opens(0);
  own.input.focus();
  own.input.listeners.focus({}, cx);
  types(own.input, "Ship it");
  const { value } = own.input;
  own.input.value = () => {
    throw new Error("out of memory");
  };
  assert.throws(() => closeBoxes(namesOfAsked(asks[0])), /out of memory/);
  assert.equal(keepBoxes(), false);
  own.input.value = value;
  closeBoxes(namesOfAsked(asks[0]));
  assert.equal(own.at, null);
  assert.equal(note(0), "Ship it");
});
test("whether anything was typed, let go of or written to disk since is told, and asking changes nothing", () => {
  const { own, opens } = twoAsked(),
    { net } = sideKeeps;
  const changes = (what, does) => {
    const was = savedMark();
    assert.equal(savedMark(), was);
    clock += 1000;
    does();
    assert.notEqual(savedMark(), was, what);
  };
  opens(0);
  own.input.focus();
  own.input.listeners.focus({}, cx);
  types(own.input, "Ship");
  assert.equal(keepBoxes(), true);
  const before = structuredClone({ ...host.state.shared });
  savedMark();
  assert.deepEqual({ ...host.state.shared }, before);
  changes("a letter", () => types(own.input, "Ship it"));
  changes("written to disk", () => net.writes());
  changes("words found saved", () => keepBoxes());
  own.input.text = "Ship it now"; // Nothing told of it, so it's held.
  changes("a letter nobody told of", () => sideKeeps.looks());
  changes("what was held, let go of with its box", () => lets(own.input));
});
test("words nobody noted as typed when a reload comes are still yours to keep, wherever that was stopped", () => {
  for (const goesOn of [false, true, "after", "since"])
    for (let nth = 1; nth < 40; nth++) {
      const { asks, own, opens } = twoAsked();
      opens(0);
      own.input.focus();
      own.input.listeners.focus({}, cx);
      own.input.text = "Ship it";
      runsOut(nth, goesOn, () => own.input.listeners.change({}, cx));
      const said = sideKeeps.now.box?.input === own.input && sideKeeps.now.box.what();
      if (!said) continue;
      const fresh = new Answering(() => [{ id: "hq", asks }]),
        waits = [...stillDown()].map(({ words }) => words);
      assert.ok([fresh.kept(asks[0]).note, ...waits].includes("Ship it"), `stopped ${goesOn} ${nth}: "${said.words}"`);
    }
});
const lands = () => new Promise((done) => setImmediate(done));
const writesNow = () => {
  clock += 1000;
  sideKeeps.looks();
  return lands();
};
// A closed box with words its page never heard of, so only the net has them.
const leftBehind = () => {
  const { own, opens } = twoAsked();
  opens(0);
  own.input.focus();
  own.input.listeners.focus({}, cx);
  types(own.input, "Ship");
  const { input } = own;
  input.text = "Ship it"; // Nothing told of it.
  sideKeeps.net.looks();
  const one = net("tc-side").find((one) => one.input === input);
  one.input = null; // It went, and the page has the older words again.
  input.text = "Ship";
  return one;
};
const asksDisk = () => {
  assert.equal(keepBoxes(), true);
  return behindOnDisk();
};
test("a mod is named until Herdr says its words are on disk, and again once they change", async () => {
  const one = leftBehind(),
    done = [];
  localStorage.flush = () => new Promise((lands) => done.push(lands));
  clock += 1000;
  sideKeeps.net.writes();
  assert.deepEqual(asksDisk(), ["tc-side"], "on its way");
  const first = done.splice(0);
  Object.assign(one, { words: "Ship it now", isStored: false });
  sideKeeps.net.version++;
  assert.deepEqual(behindOnDisk(), ["tc-side"], "not written yet");
  sideKeeps.net.writes();
  for (const lands of first) lands();
  await lands();
  assert.deepEqual(asksDisk(), ["tc-side"], "only the words before those landed");
  for (const lands of done) lands();
  await lands();
  const mark = savedMark();
  assert.deepEqual(asksDisk(), []);
  assert.equal(savedMark(), mark);
});
test("words you sent or removed have their mod named until they're known to be off the disk", async () => {
  const no = () => {
    throw new Error("no");
  };
  for (const fails of [[], ["setItem", "removeItem"], ["flush"]]) {
    const one = leftBehind();
    clock += 1000;
    sideKeeps.net.writes();
    await lands();
    assert.deepEqual(asksDisk(), [], `${fails} there`);
    const input = { value: () => "Ship it" };
    one.input = input;
    lets(input);
    assert.deepEqual(behindOnDisk(), ["tc-side"], `${fails} still there`);
    if (fails.length) {
      const real = Object.fromEntries(fails.map((name) => [name, localStorage[name]]));
      console.log = () => {};
      for (const name of fails) localStorage[name] = name === "flush" ? async () => no() : no;
      await writesNow();
      assert.deepEqual(behindOnDisk(), ["tc-side"], `${fails} failed`);
      Object.assign(localStorage, real);
    }
    await writesNow();
    assert.deepEqual(behindOnDisk(), [], `${fails} gone`);
  }
});
test("a mod with nothing left to hold is named by another mod's copy too, until what it took off the disk is known to be gone", async () => {
  const { behindOnDisk: asksElsewhere } = await loadMod("../shared/word-net.js"),
    one = leftBehind(),
    input = { value: () => "Ship it" },
    done = [];
  assert.notEqual(asksElsewhere, behindOnDisk);
  clock += 1000;
  sideKeeps.net.writes();
  await lands();
  one.input = input;
  lets(input);
  localStorage.flush = () => new Promise((lands) => done.push(lands));
  one.input = null;
  await writesNow();
  await writesNow();
  assert.ok(!net("tc-side").includes(one));
  net("tc-side").splice(0);
  assert.deepEqual([behindOnDisk(), asksElsewhere()], [["tc-side"], ["tc-side"]]);
  for (const lands of done) lands();
  await lands();
  assert.deepEqual([behindOnDisk(), asksElsewhere()], [[], []]);
});
test("a write that lands after the one that came later doesn't keep its mod named", async () => {
  const one = leftBehind(),
    done = [];
  localStorage.flush = () => new Promise((lands) => done.push(lands));
  for (const words of ["Ship it n", "Ship it now"]) {
    clock += 1000;
    Object.assign(one, { words, isStored: false });
    sideKeeps.net.version++;
    sideKeeps.net.writes();
  }
  for (const lands of done.splice(0).reverse()) {
    lands();
    await null;
  }
  await lands();
  assert.deepEqual(behindOnDisk(), []);
});
test("what a picture window left in its own storage counts for nothing, since no later one opens that again", async () => {
  const one = leftBehind();
  Object.assign(one, { words: "Ship it now", isStored: false });
  sideKeeps.net.version++;
  host.state.props = { overlay: 7 };
  clock += 1000;
  sideKeeps.net.writes();
  await lands();
  host.state.props = null;
  assert.deepEqual(behindOnDisk(), ["tc-side"], "words that are only there");
  await writesNow();
  assert.deepEqual(behindOnDisk(), [], "the sidebar has them on disk as well");
  one.words = null;
  sideKeeps.net.version++;
  await writesNow();
  assert.deepEqual(behindOnDisk(), [], "and what's still there is read by nobody");
});
test("a write nobody heard the end of is done again, less and less often", async () => {
  leftBehind();
  await lands();
  const { setItem } = localStorage;
  let wrote = 0;
  localStorage.setItem = (key, text) => {
    wrote++;
    setItem(key, text);
  };
  localStorage.flush = () => new Promise(() => {});
  const { net } = sideKeeps;
  net.version++;
  net.writes();
  clock += 1000;
  net.isWritten();
  assert.equal(net.isWritten(), true, "it can still land");
  for (let i = 0; i < 7200; i++) {
    clock += 500;
    if (!net.isWritten()) net.writes();
  }
  assert.ok(wrote > 3 && wrote < 15, `${wrote} in an hour`);
  localStorage.flush = async () => {};
  clock += 3_600_000;
  assert.equal(net.isWritten(), false);
  net.writes();
  await lands();
  assert.deepEqual(behindOnDisk(), []);
  net.looks();
});
// As Herdr swaps in a fresh engine, the old one still has the keyboard for a moment.
const startsAnother = () => {
  host.state.shared["tc.words.net.runs"] = `a fresh engine at ${clock}`;
};
test("words you cancel in a panel that was just reloaded are off the disk, though another engine started", async () => {
  const one = leftBehind();
  clock += 1000;
  sideKeeps.net.writes();
  await lands();
  startsAnother();
  const reloaded = new WordNet("tc-side", { has: () => true, kept: () => [], puts() {} }),
    input = { value: () => "Ship it" };
  one.input = input;
  lets(input);
  for (let i = 0; i < 4; i++) {
    clock += 500;
    reloaded.looks();
    await lands();
  }
  const left = localStorage.getItem(reloaded.key);
  for (const held of net("tc-side")) held.net = sideKeeps.net;
  globalThis[Symbol.for("tc.words.newest")]["tc-side"] = sideKeeps.net;
  assert.ok(!left?.includes("Ship it"), left);
});
test("a write that always fails is logged once", async () => {
  leftBehind();
  const logs = [];
  console.log = (line) => logs.push(line);
  localStorage.flush = () => {
    throw new Error("no");
  };
  for (let i = 0; i < 9; i++) {
    clock += 1000;
    sideKeeps.net.version++;
    sideKeeps.net.writes();
  }
  assert.equal(logs.length, 1);
});

for (const [how, swaps] of [
  ["the memory is filled up for one", () => (globalThis.tcEngine = { held: [1] })],
  ["it's handed over with no memory left to fill", () => (globalThis.tcEngine = { held: [], ownAt: clock })],
])
  test(`each letter is written down at once from when ${how}`, (t) => {
    const was = globalThis.tcEngine;
    t.after(() => (globalThis.tcEngine = was));
    const { own, opens } = twoAsked(),
      saved = () => localStorage.getItem(sideKeeps.net.key) ?? "";
    opens(0);
    own.input.listeners.focus({}, cx);
    clock += 1000;
    sideKeeps.looks();
    clock += 1000;
    types(own.input, "S");
    clock += 90;
    types(own.input, "Sh");
    assert.ok(!saved().includes('"Sh"'), "on an ordinary day they wait");
    swaps();
    for (const text of ["Shi", "Ship"]) {
      clock += 90;
      types(own.input, text);
      assert.ok(saved().includes(`"${text}"`), text);
    }
  });
