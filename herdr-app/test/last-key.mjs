// The worst moments for what you've typed, like Herdr closing right after a key, one case at a time, where any-order.test.mjs comes by them once in
// hundreds of rounds or not at all. Each simulated restart loads fresh imports that Node keeps until the process exits. The save and restart
// cases run in test files of their own so the first batch's code can go away. Together they filled the 768 MB heap before the last two cases ran.
import assert from "node:assert/strict";
import { STOPPED, Window, heldIn, random } from "./any-order.mjs";
import { host } from "./fake-host.mjs";
import { begins } from "./your-words.mjs";

// Opens the question `place` in `panel` with the keyboard in its box.
export const opens = async (it, { by }, place, panel) => {
  if (!by.boxOf(place, by[panel])) {
    await it.press(by.about(place, by[panel]).find(({ id, on }) => on.on_click && by.ROWS.test(id)));
    await it.pass(500);
  }
  await it.press(by.boxOf(place, by[panel]));
  await it.pass(100);
};
export const inWindow = async (does, more = {}) => {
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
export const becomes = (it, words) => {
  const { box, panel } = it.keyboard;
  box.set_value(words);
  box.set_selected_range({ start: words.length, end: words.length });
  it.tells(box, "change", panel);
};
// What a press on any Send does first. A copy of its own, since this one's boxes are those of the window that's open.
let asks = 0;
export const closes = async (names) => (await import(`../shared/one-box.js?asks=${asks++}`)).closeBoxes(names);
// What's written down for the sidebar and not taken yet (shared/written-down.js).
export const stillDown = () => host.state.shared["tc.words.typed"] ?? [];
// The notes the Inbox keeps, whichever question they're for.
export const notes = () =>
  Object.values(host.state.shared["tc.side.answers"].said).flatMap(({ note }) => (note ? [note] : []));
// Herdr stops what runs too long on a busy computer. Here that's as `at(key, value)` is about to be saved, or right after it with "afterShared", once, and
// then all goes on.
export const stopsAt = (at, stops = "refuseShared") => {
  host[stops] = (key) => {
    if (!at(key)) return;
    delete host[stops];
    throw new Error(STOPPED);
  };
};
export const isSomewhere = ({ by, kept }, word) =>
  by.got.some(({ text }) => text.includes(word)) || heldIn(kept(), word).length > 0;
export const restarts = async (it) => {
  await it.starts({ restart: true });
  await it.pass(4000);
};

export const secondInbox = (it) =>
  it.add(async (cx, load) => {
    const { default: Side } = await load("mods/tc-side/main.js"),
      side = new Side();
    side.init(null, cx);
    return side;
  });
// Until the given time the board takes that long to read, and nothing is found to answer.
export const slowBoard = (it, ms) => {
  const read = host.state.readTextFile,
    until = it.now + ms;
  host.state.readTextFile = async (path) => {
    if (path.endsWith("/board.md") && it.now < until) await new Promise((done) => it.after(until - it.now, done));
    return read(path);
  };
};
// Minimized, a window isn't drawn and its sidebar's looks do nothing.
export const hides = (panel) => {
  const { render } = panel,
    { inbox } = panel.view;
  Object.assign(panel, { render: () => null });
  if (inbox) Object.assign(inbox, { tick() {}, closeIfLeft() {} });
  return () => {
    Object.assign(panel, { render, isDirty: true });
    if (!inbox) return;
    delete inbox.tick;
    delete inbox.closeIfLeft;
  };
};

export const ASKS = "## 7. Which font?\n\n- **a. The old one:** it reads well.\n- **b. The new one:** it's wider.\n";
export const docWith = (asks) => `# Pick a font\n\nVerdict: needs you: question 7\n\n${asks}`;
export const docNotes = () =>
  Object.values(host.state.shared["tc.docs.answers"] ?? {}).flatMap(({ said = {} }) =>
    Object.values(said).flatMap(({ note }) => (note ? [note] : [])),
  );
// One doc that asks something, which Docs shows with the keyboard in its question's box after `opensDoc`, or in one for a comment. `disk` is what there is
// of it: its `text`, or null with the file gone, whether looking for it and reading it `fails`, and how many `ms` that takes.
export async function inADoc(it, page, isComment = false) {
  const disk = { text: docWith(ASKS), fails: false, ms: 20 },
    { exec, readTextFile } = host.state,
    path = "/fake/home/.claude/plans/fonts.md";
  host.state.exec = (command, ...more) =>
    command === "node"
      ? exec(command, ...more)
      : it.answers(disk.ms, () => {
          if (disk.fails) throw new Error("no shell");
          const stdout = disk.text === null ? "" : `${it.now - 60_000} ${disk.text.length} ${path}`;
          return { code: 0, stdout, stderr: "" };
        });
  host.state.readTextFile = async (one) => {
    if (one !== path) return readTextFile(one);
    if (disk.fails) throw new Error("busy");
    return disk.text;
  };
  const { docs } = page.by;
  const opensDoc = async () => {
    // The disk can be slow just then, and here nothing tells Docs that its file is back or asks again.
    const shows = async () => {
      const { view, cx } = docs;
      if (!view.docs?.length) return false;
      view.show(view.docs[0].key, cx);
      await it.pass(700);
      return isComment || view.answers.notes.size > 0;
    };
    if (!docs.view.docs?.length) await it.starts();
    await it.pass(4000);
    for (let i = 0; i < 8 && !(await shows()); i++) {
      await it.starts();
      await it.pass(4000);
    }
    const { view, cx } = docs;
    if (isComment && !view.comments.box) view.comments.open(view.doc(), 1);
    const [note] = view.answers.notes.values();
    if (!isComment) view.answers.writing = { key: note.key, question: note.q.key };
    (isComment ? view.comments : note).input.focus();
    cx.notify();
    await it.pass(200);
  };
  return { disk, docs, opensDoc };
}

export const TEXT = "and tell them about it after that is done, ".repeat(4);
// Types on, a key every 90 ms, till there's no box to type in or `most` are typed. Gives all that was typed.
export const typesOn = async (it, typed, most = TEXT.length) => {
  for (const letter of TEXT.slice(0, most)) {
    if (!it.keyboard) break;
    becomes(it, it.keyboard.box.value() + letter);
    typed += letter;
    await it.pass(90);
  }
  return typed;
};
// Types `text` where the caret is, a key every `ms`, as you do in a box that's given words meanwhile.
export const typesAt = async (it, text, ms) => {
  for (const letter of text) {
    assert.ok(it.keyboard, "a box still has the keyboard");
    const { box, panel } = it.keyboard,
      { start } = box.selected_range(),
      words = box.value();
    box.set_value(words.slice(0, start) + letter + words.slice(start));
    box.set_selected_range({ start: start + 1, end: start + 1 });
    it.tells(box, "change", panel);
    await it.pass(ms);
  }
};
// A doc with the box of its question open, or of a comment, and "Ship " typed in it and kept.
export const inDoc = (does, isComment) =>
  inWindow(async (it, page) => {
    const its = await inADoc(it, page, isComment);
    await its.opensDoc();
    becomes(it, "Ship ");
    await it.pass(1500);
    await does(it, its);
  });

// ---- a box that went, or was never back

export const PLACES = [
  ["question 10", "side"],
  ["question 10", "docs"],
  ["request 1", "side"],
  ["request 1", "docs"],
];
export const isWords = (key) => /^tc\.(asks\.words|side\.answers|words\.typed)$/.test(key);
export const draft = () => host.state.shared["tc.asks.words"]?.drafts[1]?.words ?? "";
export const kept = (place) => (place === "request 1" ? draft() : notes().join(" | "));
export const isThere = (it) => it.boxes.some(({ box }) => box === it.keyboard?.box);
// A start whose box never comes back: a session has the request, or HQ's board can't be read.
export const startsWithout = async (it, by, place, panel) => {
  const { readTextFile } = host.state;
  if (place === "request 1") by.activity(["ask", "1", "working", "Step 1"]);
  else if (panel === "side") slowBoard(it, 30_000);
  else host.state.readTextFile = async (path) => (path.endsWith("/board.md") ? "## Needs you\n" : readTextFile(path));
  await it.starts();
};
// "Ship" is kept, and then "Ship t" at once. Its box is given up on after ten seconds, and the next letter still comes.
export const givenUp = async (
  it,
  by,
  place,
  panel,
  isKept = () => JSON.stringify([kept(place), stillDown()]).includes("Ship t"),
) => {
  await opens(it, { by }, place, panel);
  becomes(it, "Ship");
  await it.pass(1500);
  await startsWithout(it, by, place, panel);
  await it.pass(5000);
  becomes(it, "Ship t");
  const typing = globalThis[Symbol.for("tc.typing")][`tc-${panel}`],
    isGivenUp = () => !typing.left || Boolean(typing.left.real);
  for (let i = 0; i < 9000 && !(isGivenUp() && isKept()); i++) await it.pass(1);
  assert.ok(isGivenUp() && isKept() && isThere(it));
};
export const stopsNext = (times, how) => {
  host[how] = (key) => {
    if (!isWords(key) || times-- <= 0) return;
    throw new Error(STOPPED);
  };
};
